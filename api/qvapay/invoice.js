'use strict';
const q = require('../_qvapay');

function json(res, status, objeto) {
  try {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(objeto));
  } catch (_) { /* respuesta ya cerrada */ }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
  const body = await q.leerCuerpo(req);
  if (!body || typeof body !== 'object') return json(res, 400, { ok: false, error: 'Solicitud inválida.' });

  let catalogo;
  let config;
  try {
    catalogo = q.cargarCatalogo();
    config = q.cargarConfig();
  } catch (_) {
    return json(res, 500, { ok: false, error: 'No pude leer el catálogo de 3B Store.' });
  }
  if (!config.activo) return json(res, 503, { ok: false, error: 'La tienda no está recibiendo pedidos.' });

  const v = q.validarCompra(body, catalogo, config);
  if (!v.ok) return json(res, 400, { ok: false, error: v.errores.join(' ') });

  const env = process.env;
  if (!String(env.QVAPAY_APP_ID || '').trim() || !String(env.QVAPAY_APP_SECRET || '').trim()) {
    return json(res, 503, { ok: false, error: 'Falta configurar QvaPay en el servidor.' });
  }
  if (!q.queueActiva(env)) {
    return json(res, 503, { ok: false, error: 'Falta configurar la cola de pedidos.' });
  }

  const c = v.compra;
  const draft = {
    v: 1,
    id: q.nuevoId(),
    webId: q.nuevoWebId(),
    createdAt: Date.now(),
    status: 'pendiente_pago',
    origen: 'qvapay',
    nombre: c.nombre,
    telefono: c.telefono,
    direccion: c.direccion,
    horario: c.horario,
    nota: c.nota,
    zona: c.zona,
    zonaNombre: c.zonaNombre,
    provincia: c.provincia,
    municipio: c.municipio,
    aceptaRevision: c.aceptaRevision === true,
    items: c.items,
    subtotalUSD: c.subtotalUSD,
    shippingUSD: c.shippingUSD,
    totalUSD: c.totalUSD,
    moneda: 'USD',
  };

  let ruta = '';
  try {
    ruta = await q.encolar(env, 'qvapay-pedidos', `${draft.webId}.json`, draft);
  } catch (_) {
    return json(res, 502, { ok: false, error: 'No pude preparar el pedido. Inténtalo de nuevo.' });
  }

  let factura;
  try {
    factura = await q.crearFactura(env, draft);
  } catch (e) {
    try { await q.borrar(env, ruta); } catch (_) { /* el borrador se descarta al vencer */ }
    const status = Number(e && e.status) === 400 ? 400 : 502;
    console.error('qvapay invoice:', String((e && e.message) || e).slice(0, 200));
    return json(res, status, { ok: false, error: 'No pude crear la factura de QvaPay. Inténtalo de nuevo.' });
  }

  return json(res, 200, {
    ok: true,
    orderId: draft.id,
    webId: draft.webId,
    transaction_uuid: factura.transactionUuid,
    amount: factura.amount,
    totalUSD: draft.totalUSD,
    subtotalUSD: draft.subtotalUSD,
    shippingUSD: draft.shippingUSD,
    url: factura.url,
  });
};
