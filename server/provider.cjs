'use strict';
const {HttpError} = require('./validation.cjs');

// Official reference: https://docs.facturapi.io/en/api/ (CFDI 4.0, checked 2026-10-04).
// Never retries POST automatically. Uncertain results are recovered with GET external_id.
function createProvider(env = process.env, fetchFn = fetch) {
  const key = env.FACTURAPI_SECRET_KEY || '', mode = env.FACTURAPI_MODE || 'disabled';
  const prefix = mode === 'live' ? 'sk_live_' : mode === 'test' ? 'sk_test_' : null;
  const configured = Boolean(prefix && key.startsWith(prefix) && key.length > prefix.length + 8 && (mode !== 'live' || env.FACTURAPI_ALLOW_LIVE === 'true'));
  const info = {configured, mode: configured ? mode : 'disabled'};
  let branchZips = {};
  try { branchZips = JSON.parse(env.FACTURAPI_BRANCH_ZIPS || '{}'); } catch { throw new Error('FACTURAPI_BRANCH_ZIPS debe ser un objeto JSON de sucursal a código postal.'); }
  if (!branchZips || Array.isArray(branchZips) || typeof branchZips !== 'object' || Object.values(branchZips).some(zip => typeof zip !== 'string' || !/^\d{5}$/.test(zip))) throw new Error('FACTURAPI_BRANCH_ZIPS contiene un código postal inválido.');
  function assertReady(invoice) {
    if (!configured) throw new HttpError(503, 'El proveedor de facturación no está configurado.', 'provider_disabled');
    if (!branchZips[invoice.branchId]) throw new HttpError(503, 'Falta confirmar el código postal de expedición de esta sucursal en el servidor.', 'provider_configuration');
  }
  async function request(path, method = 'GET', body, binary = false) {
    if (!configured) throw new HttpError(503, 'Facturación desactivada. Configura el proveedor y su ambiente en el servidor.', 'provider_disabled');
    let response;
    try {
      response = await fetchFn(`https://www.facturapi.io/v2${path}`, {
        method, headers: {Authorization: `Bearer ${key}`, Accept: binary ? '*/*' : 'application/json', ...(body ? {'Content-Type': 'application/json'} : {})},
        body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000), redirect: 'error'
      });
    } catch {
      throw new HttpError(502, 'No se pudo confirmar la respuesta del proveedor. Consulta el estado antes de cualquier nuevo intento.', 'provider_uncertain');
    }
    if (!response.ok) {
      // Do not persist/return provider text: it may include the RFC, API keys, or raw payload.
      const definite = [400, 401, 402, 403, 404, 422].includes(response.status);
      throw new HttpError(502, definite ? `El proveedor rechazó la operación (HTTP ${response.status}). Revisa los datos y la configuración.` : `El proveedor no confirmó la operación (HTTP ${response.status}). Consulta el estado.`, definite ? 'provider_rejected' : 'provider_uncertain');
    }
    if (binary) {
      const result = Buffer.from(await response.arrayBuffer());
      if (result.length > 15000000) throw new HttpError(502, 'Archivo del proveedor demasiado grande.', 'provider_response');
      return result;
    }
    let result; try { result = await response.json(); } catch { throw new HttpError(502, 'Respuesta del proveedor no reconocida; consulta el estado.', 'provider_uncertain'); }
    return result;
  }
  return {
    info, assertReady,
    async create(invoice, ticket) {
      assertReady(invoice);
      const customer = {legal_name: invoice.legalName, tax_id: invoice.rfc, tax_system: invoice.taxRegime, address: {zip: invoice.postalCode, country: 'MEX'}};
      if (invoice.email) customer.email = invoice.email;
      return request('/invoices', 'POST', {
        type: 'I', customer, use: invoice.cfdiUse, payment_form: ticket.paymentForm, payment_method: 'PUE', currency: 'MXN',
        external_id: invoice.id, idempotency_key: invoice.idempotencyKey, address: {zip: branchZips[invoice.branchId], country: 'MEX'},
        items: [{quantity: 1, product: {description: ticket.description, product_key: ticket.productKey, unit_key: ticket.unitKey,
          price: ticket.totalCents / 100, tax_included: true, taxability: '02', taxes: [{type: 'IVA', rate: ticket.taxRate}]}}]
      });
    },
    get(id) { return request(`/invoices/${encodeURIComponent(id)}`); },
    async find(externalId) {
      const response = await request(`/invoices?external_id=${encodeURIComponent(externalId)}&limit=2`);
      const matches = (response.data || []).filter(item => item.external_id === externalId);
      if (matches.length > 1) throw new HttpError(409, 'Hay más de una factura para esta solicitud en el proveedor; requiere conciliación manual.', 'provider_duplicates');
      return matches[0] || null;
    },
    cancel(id, motive, substitution) {
      const query = new URLSearchParams({motive}); if (substitution) query.set('substitution', substitution);
      return request(`/invoices/${encodeURIComponent(id)}?${query}`, 'DELETE');
    },
    download(id, format) { return request(`/invoices/${encodeURIComponent(id)}/${format}`, 'GET', undefined, true); },
    email(id, email) { return request(`/invoices/${encodeURIComponent(id)}/email`, 'POST', {email}); }
  };
}
module.exports = {createProvider};
