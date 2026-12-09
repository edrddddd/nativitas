'use strict';

class HttpError extends Error {
  constructor(status, message, code = 'invalid_request') { super(message); this.status = status; this.code = code; }
}
const fail = (message, status = 400, code) => { throw new HttpError(status, message, code); };
const text = (value, name, max = 200, optional = false) => {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail(`${name}: texto inválido (máximo ${max} caracteres).`);
  return value.trim();
};
function cents(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(value)) fail('El importe debe ser una cadena decimal positiva, sin comas, con máximo dos decimales.');
  const [whole, part = ''] = value.split('.');
  const result = Number(whole) * 100 + Number(part.padEnd(2, '0'));
  if (result <= 0 || result > 100000000) fail('El importe debe ser mayor que cero y máximo 1,000,000.00.');
  return result;
}
const money = value => `${Math.trunc(value / 100)}.${String(value % 100).padStart(2, '0')}`;
function date(value, name = 'Fecha') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) fail(`${name} inválida.`);
  return value;
}
const regimes = new Set('601 603 605 606 607 608 610 611 612 614 615 616 620 621 622 623 624 625 626'.split(' '));
const uses = new Set('G01 G02 G03 I01 I02 I03 I04 I05 I06 I07 I08 D01 D02 D03 D04 D05 D06 D07 D08 D09 D10 S01'.split(' '));
const payments = new Set('01 02 03 04 05 06 08 12 13 14 15 17 23 24 25 26 27 28 29 30 31'.split(' '));
function fiscal(input) {
  const rfc = text(input.rfc, 'RFC', 13).toUpperCase();
  if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc)) fail('El RFC debe tener 12 o 13 caracteres con formato válido.');
  if (['XAXX010101000', 'XEXX010101000'].includes(rfc)) fail('El RFC genérico requiere atención de la contadora; este formulario es para facturas nominativas.');
  const month = Number(rfc.slice(-7, -5)), day = Number(rfc.slice(-5, -3));
  if (month < 1 || month > 12 || day < 1 || day > 31) fail('La fecha contenida en el RFC no es válida.');
  const legalName = text(input.legalName, 'Nombre o razón social', 250).toUpperCase();
  const postalCode = text(input.postalCode, 'Código postal', 5);
  if (!/^\d{5}$/.test(postalCode)) fail('El código postal debe tener cinco dígitos.');
  const taxRegime = text(input.taxRegime, 'Régimen fiscal', 3), cfdiUse = text(input.cfdiUse, 'Uso CFDI', 3);
  if (!regimes.has(taxRegime) || !uses.has(cfdiUse)) fail('Régimen fiscal o uso CFDI fuera del catálogo admitido.');
  const physical = rfc.length === 13;
  if (!physical && /^D\d\d$/.test(cfdiUse)) fail('Las deducciones personales corresponden a personas físicas.');
  if (taxRegime === '616' && cfdiUse !== 'S01') fail('El régimen 616 requiere uso S01.');
  // The accountant and PAC validate the current RFC/regime/use compatibility catalog.
  const email = text(input.email, 'Correo electrónico', 254, true);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('Correo electrónico inválido.');
  return {rfc, legalName, postalCode, taxRegime, cfdiUse, email};
}
function sale(input, content) {
  const branchId = text(input.branchId, 'Sucursal', 60), ticketNumber = text(input.ticketNumber, 'Folio del ticket', 80);
  if (!content.branches.some(b => b.id === branchId)) fail('Sucursal desconocida.');
  if (!/^[\w\-/]+$/.test(ticketNumber)) fail('Folio inválido; usa letras, números, guion o diagonal.');
  const ticketDate = date(input.ticketDate, 'Fecha de compra');
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date());
  if (ticketDate > today || ticketDate < '2000-01-01') fail('La fecha de compra no puede ser futura ni anterior a 2000.');
  return {branchId, ticketNumber, ticketDate, total: money(cents(input.total)), totalCents: cents(input.total)};
}
function ticket(input, content) {
  const result = sale(input, content);
  const paymentForm = text(input.paymentForm, 'Forma de pago', 2), description = text(input.description, 'Descripción fiscal', 1000);
  if (!payments.has(paymentForm)) fail('Forma de pago no admitida para venta pagada (PUE).');
  const productKey = text(input.productKey, 'Clave SAT producto', 8), unitKey = text(input.unitKey, 'Clave SAT unidad', 3);
  if (!/^\d{8}$/.test(productKey) || !/^[A-Z0-9]{2,3}$/.test(unitKey)) fail('Claves SAT de producto o unidad inválidas; la contadora debe verificarlas.');
  const taxRate = text(input.taxRate, 'Tasa IVA', 4);
  if (!['0', '0.00', '0.08', '0.16'].includes(taxRate)) fail('Tasa IVA admitida: 0, 0.08 o 0.16. Operaciones exentas o mixtas requieren desglose externo.');
  if (!['true', 'false'].includes(String(input.alreadyInvoiced).toLowerCase())) fail('alreadyInvoiced debe ser true o false (incluye factura global).');
  return {...result, paymentForm, description, productKey, unitKey, taxRate: Number(taxRate), alreadyInvoiced: String(input.alreadyInvoiced).toLowerCase() === 'true'};
}
function parseCsv(source) {
  if (typeof source !== 'string' || source.length > 1500000) fail('CSV inválido o demasiado grande (máximo 1.5 MB).');
  source = source.replace(/^\uFEFF/, '');
  const rows = []; let row = [], field = '', quoted = false, afterQuote = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { quoted = false; afterQuote = true; }
      else field += ch;
    } else if (ch === '"' && field === '' && !afterQuote) quoted = true;
    else if (ch === ',') { row.push(field); field = ''; afterQuote = false; }
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(field); if (row.some(cell => cell !== '')) rows.push(row); row = []; field = ''; afterQuote = false;
    } else { if (afterQuote || ch === '"') fail('CSV mal formado: comillas sin escape.'); field += ch; }
  }
  if (quoted) fail('CSV mal formado: comilla sin cerrar.');
  if (field || row.length) { row.push(field); rows.push(row); }
  if (rows.length < 2 || rows.length > 5001) fail('El CSV debe contener encabezado y entre 1 y 5000 ventas.');
  const header = rows.shift().map(v => v.trim());
  const expected = 'branchId,ticketNumber,ticketDate,total,paymentForm,description,productKey,unitKey,taxRate,alreadyInvoiced'.split(',');
  if (header.length !== expected.length || new Set(header).size !== header.length || expected.some(k => !header.includes(k))) fail(`Encabezados requeridos: ${expected.join(',')}`);
  return rows.map((cells, index) => ({line: index + 2, value: cells.length === header.length ? Object.fromEntries(header.map((k, i) => [k, cells[i].trim()])) : null}));
}
function contentValue(value) {
  if (!value || typeof value !== 'object' || !value.site || !Array.isArray(value.branches) || !Array.isArray(value.categories) || !Array.isArray(value.products)) fail('Contenido incompleto.');
  if (JSON.stringify(value).length > 500000) fail('Contenido demasiado grande.');
  const content = JSON.parse(JSON.stringify(value)); delete content.version;
  const ids = new Set();
  for (const list of [content.branches, content.categories, content.products]) {
    ids.clear(); for (const item of list) {
      if (!item || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(item.id) || ids.has(item.id)) fail('ID de contenido inválido o repetido.');
      ids.add(item.id); text(item.name, 'Nombre', 200);
    }
  }
  text(content.site.name, 'Nombre del sitio');
  if (!content.branches.length || !content.categories.length) fail('Conserva al menos una sucursal y una categoría.');
  text(content.site.privacyText, 'Privacidad', 10000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(content.site.email || '')) fail('Correo de contacto inválido.');
  for (const branch of content.branches) {
    if (typeof branch.phone !== 'string' || !/^\d{10}$/.test(branch.phone)) fail('El teléfono de sucursal debe tener diez dígitos.');
    text(branch.address, 'Dirección', 500); text(branch.hours, 'Horario', 300);
  }
  for (const product of content.products) {
    if (!content.categories.some(c => c.id === product.categoryId)) fail('Categoría de producto inexistente.');
    if (product.price !== null && product.price !== '' && product.price !== undefined) cents(product.price);
    if (product.variants && !Array.isArray(product.variants)) fail('Variantes inválidas.');
    for (const variant of product.variants || []) { text(variant.name, 'Nombre de variante'); if (variant.price !== null && variant.price !== '') cents(variant.price); }
    if (product.image && !/^\/assets\/optimized\/[a-zA-Z0-9_-]+\.(webp|avif|jpg|png)$/.test(product.image)) fail('Imagen fuera de la carpeta optimizada.');
  }
  function safeFields(obj) {
    if (!obj || typeof obj !== 'object') return;
    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'string' && /[<>\u0000]/.test(val)) fail('El contenido debe ser texto sin HTML.');
      if (typeof val === 'string' && /(?:url|facebook)$/i.test(key) && val && !/^https:\/\//i.test(val)) fail('Los enlaces deben usar https.');
      safeFields(val);
    }
  }
  safeFields(content); return content;
}
module.exports = {HttpError, fail, text, cents, money, date, fiscal, sale, ticket, parseCsv, contentValue};
