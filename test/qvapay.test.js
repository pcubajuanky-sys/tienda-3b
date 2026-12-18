'use strict';
const test = require('node:test');
const assert = require('node:assert');
const q = require('../api/_qvapay');
const fs = require('node:fs');
const path = require('node:path');

const catalogo = q.cargarCatalogo();
const config = q.cargarConfig();

function compraBase(extra = {}) {
  return {
    items: [{ codigo: 'CLFT', cantidad: 1 }],
    provincia: 'Artemisa', municipio: 'San Antonio de los Baños',
    aceptaRevision: true,
    nombre: 'Cliente Prueba', telefono: '55551234',
    direccion: 'Calle 1 entre 2 y 3', horario: '', nota: '', website: '',
    ...extra,
  };
}

test('la config de envío de San Antonio es 0.20 USD', () => {
  assert.strictEqual(config.moneda, 'USD');
  assert.ok(config.envio.zonas.some((z) => z.id === 'san-antonio' && z.provincia === 'Artemisa' && z.municipio === 'San Antonio de los Baños' && z.precioUSD === 0.2));
});

test('el backend calcula productos + envío y no acepta precios del navegador', () => {
  const r = q.validarCompra(compraBase({
    items: [{ codigo: 'CLFT', cantidad: 1, precioUSD: 0.01 }],
  }), catalogo, config);
  assert.strictEqual(r.ok, true, r.errores.join(' '));
  assert.strictEqual(r.compra.subtotalUSD, 20);
  assert.strictEqual(r.compra.shippingUSD, 0.2);
  assert.strictEqual(r.compra.totalUSD, 20.2);
  assert.strictEqual(r.compra.provincia, 'Artemisa');
  assert.strictEqual(r.compra.municipio, 'San Antonio de los Baños');
});

test('exige variante cuando el producto la tiene', () => {
  const p = (catalogo.items || []).find((x) => x.variantes && Object.keys(x.maxOpciones || {}).length);
  const base = compraBase({ items: [{ codigo: p.codigo, cantidad: 1 }] });
  assert.strictEqual(q.validarCompra(base, catalogo, config).ok, false);
  const op = Object.keys(p.maxOpciones).find((k) => Number(p.maxOpciones[k]) > 0);
  const ok = q.validarCompra({ ...base, items: [{ codigo: p.codigo, variante: op, cantidad: 1 }] }, catalogo, config);
  assert.strictEqual(ok.ok, true, ok.errores.join(' '));
});

test('rechaza localidad fuera de cobertura, telefono invalido y falta de aceptacion', () => {
  const fuera = q.validarCompra(compraBase({
    provincia: 'Camagüey', municipio: 'Camagüey', telefono: '12',
  }), catalogo, config);
  assert.strictEqual(fuera.ok, false);
  assert.ok(fuera.errores.some((e) => /entrega habilitada/i.test(e)));
  const sinAceptar = q.validarCompra(compraBase({ aceptaRevision: false }), catalogo, config);
  assert.strictEqual(sinAceptar.ok, false);
  assert.ok(sinAceptar.errores.some((e) => /garantía/i.test(e)));
});

test('cualquier zona inactiva no se ofrece', () => {
  const cfg = q.normalizarConfig({
    envio: { zonas: [
      { id: 'san-antonio', nombre: 'San Antonio de los Baños', provincia: 'Artemisa', municipio: 'San Antonio de los Baños', precioUSD: 0.2, activo: true },
      { id: 'camaguey', nombre: 'Camagüey', provincia: 'Camagüey', municipio: 'Camagüey', precioUSD: 0.5, activo: false },
    ] },
  });
  assert.strictEqual(cfg.envio.zonas.length, 1);
  assert.strictEqual(cfg.envio.zonas[0].id, 'san-antonio');
});

test('el catálogo trae los datos de 3B, grupo y garantía para la mini-app', () => {
  assert.ok(String(catalogo.tienda && catalogo.tienda.quienSomos || '').length > 20);
  assert.match(String(catalogo.tienda && catalogo.tienda.grupoWA || ''), /^https:\/\/chat\.whatsapp\.com\//);
  assert.ok(String(catalogo.tienda && (catalogo.tienda.garantia || catalogo.tienda.politica) || '').length > 20);
  assert.ok(String(catalogo.whatsapp || '').replace(/\D/g, '').length >= 8);
});

test('la página de QvaPay es propia de 3B Store y usa el SDK de QvaPay', () => {
  const root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'qvapay.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'qvapay.js'), 'utf8');
  const vercel = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
  const headers = fs.readFileSync(path.join(root, '_headers'), 'utf8');
  assert.match(html, /sdk-sim\.js/);
  assert.match(html, /\/qvapay\.js/);
  assert.match(html, /id="novedades"/);
  assert.match(html, /Recién llegado/);
  assert.match(html, /id="hero-count"/);
  assert.match(html, /id="categorias"/);
  assert.match(html, /id="cats-ver-todas"/);
  assert.match(html, /id="catalogo-count"/);
  assert.match(html, /id="cobertura-banner"/);
  assert.match(html, /id="provincia"/);
  assert.match(html, /id="municipio"/);
  assert.match(html, /id="acepta-revision"/);
  assert.match(html, /No ofrecemos garantía/);
  assert.match(html, /id="grupo-card"/);
  assert.match(html, /Términos y condiciones/);
  assert.match(html, /id="quienes-texto"/);
  assert.match(html, /id="contacto-wa"/);
  assert.match(js, /quienSomos/);
  assert.match(js, /grupoWA/);
  assert.match(js, /renderNovedades/);
  assert.match(js, /renderCategorias/);
  assert.match(js, /renderCobertura/);
  assert.match(js, /renderProvincias/);
  assert.match(js, /aceptaRevision/);
  assert.match(js, /productos disponibles/);
  assert.match(js, /openLink/);
  assert.match(js, /\/api\/qvapay\/config/);
  assert.match(js, /\/api\/qvapay\/invoice/);
  assert.match(js, /payInvoice/);
  assert.match(js, /\/api\/qvapay\/estado/);
  assert.match(vercel, /"source": "\/qvapay", "destination": "\/qvapay\.html"/);
  assert.match(vercel, /api\/qvapay\/invoice\.js/);
  for (const t of [vercel, headers]) {
    assert.match(t, /script-src 'self' https:\/\/www\.qvapay\.com/);
    assert.match(t, /frame-ancestors 'self' https:\/\/www\.qvapay\.com/);
    assert.strictEqual(t.includes('X-Frame-Options'), false, 'QvaPay necesita incrustar la mini-app en su simulador');
  }
});

test('crea factura QvaPay con el monto total y remote_id, sin exponer el secreto al body', async () => {
  let visto;
  const fake = async (url, init) => {
    visto = { url, headers: init.headers, body: JSON.parse(init.body) };
    return { ok: true, status: 200, json: async () => ({ transaction_uuid: '6f0d7e4c-1111-2222-3333-444455556666', amount: 20.2, url: 'https://www.qvapay.com/pay/x' }) };
  };
  const r = await q.crearFactura({ QVAPAY_APP_ID: 'app-id', QVAPAY_APP_SECRET: 'app-secret' }, {
    id: 'QV1', webId: 'ABC234', totalUSD: 20.2,
  }, fake);
  assert.match(r.transactionUuid, /^[0-9a-f-]+$/i);
  assert.strictEqual(visto.headers['app-secret'], 'app-secret');
  assert.strictEqual(visto.body.amount, 20.2);
  assert.strictEqual(visto.body.remote_id, 'QV1');
  assert.strictEqual(JSON.stringify(visto.body).includes('app-secret'), false);
  assert.match(visto.body.webhook, /^https:\/\/www\.3bqba\.com\/api\/qvapay\/webhook$/);
});
