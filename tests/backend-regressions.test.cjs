'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createApp} = require('../server.cjs');
const {createProvider} = require('../server/provider.cjs');

const testEnv = {
  FACTURAPI_SECRET_KEY: 'sk_test_local-fixture-never-real',
  FACTURAPI_MODE: 'test',
  FACTURAPI_BRANCH_ZIPS: '{"carranza":"50130","lerma":"52000"}'
};
const invoice = {
  id: 'SOL-regression', idempotencyKey: 'stable-request-key', branchId: 'carranza',
  legalName: 'RECEPTOR DE PRUEBA', rfc: 'GODE561231GR8', taxRegime: '612',
  postalCode: '50000', cfdiUse: 'G03', email: ''
};
const ticket = {
  totalCents: 11601, paymentForm: '03', description: 'Consumo de prueba',
  productKey: '90101501', unitKey: 'E48', taxRate: 0.16
};
function rawRequest(port, route, {cookie, method = 'GET', body} = {}) {
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({hostname: '127.0.0.1', port, path: route, method,
      headers: {...(cookie ? {Cookie: cookie} : {}), ...(serialized ? {'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(serialized)} : {})}
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        try { resolve({status: res.statusCode, headers: res.headers, body: JSON.parse(Buffer.concat(chunks).toString('utf8'))}); }
        catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.setTimeout(5000, () => req.destroy(new Error('Local request timed out')));
    req.end(serialized);
  });
}

test('MFA obligatorio protege rutas HTTP crudas que contienen segmentos punto', async () => {
  const app = createApp({database: ':memory:', env: {REQUIRE_MFA: 'true'}});
  try {
    app.createUser('regression-admin', 'local-test-password-123', 'admin');
    const {port} = await app.listen(0);
    const login = await rawRequest(port, '/api/auth/login', {method: 'POST', body: {username: 'regression-admin', password: 'local-test-password-123'}});
    assert.equal(login.status, 200);
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    // fetch() normalizes these paths before sending; use node:http to preserve raw paths.
    for (const route of ['/api/admin/requests', '/api/public/../admin/requests', '/api/auth/%2e%2e/admin/requests', '/api/public/./../admin/users']) {
      const response = await rawRequest(port, route, {cookie});
      assert.equal(response.status, 403, route);
      assert.equal(response.body.code, 'mfa_required', route);
    }
    // Enrollment remains reachable, so a new administrator can satisfy the policy.
    assert.equal((await rawRequest(port, '/api/auth/security', {cookie})).status, 200);
  } finally { await app.close(); }
});

test('sirve únicamente los SVG originales autorizados sin abrir archivos privados', async () => {
  const app = createApp({database: ':memory:', env: {}});
  try {
    const {port} = await app.listen(0);
    const base = `http://127.0.0.1:${port}`;
    const originals = ['trompo/contacto.svg', 'trompo/facturacion.svg', 'trompo/menu.svg', 'trompo/quienes somos.svg', 'trompo/Servicos.svg', 'trompo/sucursales.svg', 'mascota.svg', 'mascota-blanca.svg'];
    for (const asset of originals) {
      const response = await fetch(`${base}/assets/${asset.split('/').map(encodeURIComponent).join('/')}`);
      assert.equal(response.status, 200, asset);
      assert.equal(response.headers.get('content-type'), 'image/svg+xml', asset);
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff', asset);
      const original = await fs.readFile(path.join(__dirname, '../tacos-nativitas/assets', asset));
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), original, `SVG original sin transformación: ${asset}`);
    }
    for (const blocked of ['/assets/trompo/servicos.svg', '/assets/trompo/desconocido.svg', '/assets/trompo/..%2f..%2f..%2fserver.cjs', '/assets/media/InstruccionesProyectoE1.pdf', '/server.cjs', '/data/content.json', '/var/nativitas.sqlite', '/.env']) {
      assert.equal((await fetch(base + blocked)).status, 404, blocked);
    }
  } finally { await app.close(); }
});

test('proveedor bloquea ambientes y claves incompatibles sin realizar llamadas', async () => {
  let calls = 0;
  const noNetwork = async () => { calls++; throw new Error('Unexpected provider call'); };
  for (const env of [
    {},
    {...testEnv, FACTURAPI_MODE: 'disabled'},
    {...testEnv, FACTURAPI_MODE: 'live'},
    {...testEnv, FACTURAPI_SECRET_KEY: 'sk_live_local-fixture-never-real'},
    {...testEnv, FACTURAPI_SECRET_KEY: 'sk_live_local-fixture-never-real', FACTURAPI_MODE: 'live', FACTURAPI_ALLOW_LIVE: 'false'}
  ]) {
    const provider = createProvider(env, noNetwork);
    assert.equal(provider.info.configured, false);
    await assert.rejects(provider.create(invoice, ticket), {code: 'provider_disabled'});
  }
  assert.equal(calls, 0);
});

test('código postal de expedición inválido o ausente impide enviar al proveedor', async () => {
  for (const value of ['{', 'null', '[]', '{"carranza":50130}', '{"carranza":"5013"}', '{"carranza":"ABCDE"}']) {
    assert.throws(() => createProvider({...testEnv, FACTURAPI_BRANCH_ZIPS: value}, async () => { throw new Error('Unexpected provider call'); }), /FACTURAPI_BRANCH_ZIPS/);
  }
  let calls = 0;
  const provider = createProvider({...testEnv, FACTURAPI_BRANCH_ZIPS: '{"lerma":"52000"}'}, async () => { calls++; });
  assert.throws(() => provider.assertReady(invoice), {code: 'provider_configuration'});
  await assert.rejects(provider.create(invoice, ticket), {code: 'provider_configuration'});
  assert.equal(calls, 0);
});

test('payload conserva idempotencia, importe y códigos postales independientes; correo es explícito', async () => {
  const calls = [];
  const provider = createProvider(testEnv, async (url, options) => {
    calls.push({url, ...options, data: JSON.parse(options.body)});
    return new Response(JSON.stringify({id: 'local_invoice', status: 'pending'}), {status: 200});
  });
  await provider.create(invoice, ticket);
  await provider.create(invoice, ticket);
  const first = calls[0];
  assert.equal(first.url, 'https://www.facturapi.io/v2/invoices');
  assert.equal(first.method, 'POST');
  assert.equal(first.redirect, 'error');
  assert.equal(first.data.idempotency_key, invoice.idempotencyKey);
  assert.equal(first.data.external_id, invoice.id);
  assert.deepEqual(calls[1].data, first.data);
  assert.deepEqual(first.data.address, {zip: '50130', country: 'MEX'});
  assert.deepEqual(first.data.customer.address, {zip: '50000', country: 'MEX'});
  assert.equal(first.data.customer.tax_id, invoice.rfc);
  assert.equal(Object.hasOwn(first.data.customer, 'email'), false);
  assert.equal(first.data.items[0].product.price, 116.01);
  assert.equal(first.data.items[0].product.tax_included, true);
  assert.equal(first.data.payment_form, '03');
  assert.equal(first.data.payment_method, 'PUE');
  assert.deepEqual(first.data.items[0].product.taxes, [{type: 'IVA', rate: 0.16}]);

  await provider.create({...invoice, branchId: 'lerma', email: 'cliente@example.invalid'}, ticket);
  assert.equal(calls[2].data.address.zip, '52000');
  assert.equal(calls[2].data.customer.email, 'cliente@example.invalid');
  assert.equal(calls.length, 3, 'Crear factura no debe enviar un correo adicional por sí mismo');
  await provider.email('invoice/id', 'cliente@example.invalid');
  assert.equal(calls[3].url, 'https://www.facturapi.io/v2/invoices/invoice%2Fid/email');
  assert.equal(calls[3].method, 'POST');
  assert.deepEqual(calls[3].data, {email: 'cliente@example.invalid'});
});

test('timeout de emisión no reintenta POST ni filtra datos del proveedor', async () => {
  let calls = 0;
  const provider = createProvider(testEnv, async () => { calls++; throw new Error('Datos internos RFC-no-exponer'); });
  await assert.rejects(provider.create(invoice, ticket), error => {
    assert.equal(error.code, 'provider_uncertain');
    assert.doesNotMatch(error.message, /RFC-no-exponer/);
    return true;
  });
  assert.equal(calls, 1);
  const rejected = createProvider(testEnv, async () => new Response('{"message":"RFC-no-exponer"}', {status: 422}));
  await assert.rejects(rejected.create(invoice, ticket), error => {
    assert.equal(error.code, 'provider_rejected');
    assert.doesNotMatch(error.message, /RFC-no-exponer/);
    return true;
  });
});
