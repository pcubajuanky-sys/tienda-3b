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
  const transactionUuid = String((body && (body.transaction_uuid || body.transactionUuid)) || '').trim();
  if (!/^[0-9a-f-]{20,}$/i.test(transactionUuid)) return json(res, 400, { ok: false, error: 'Transacción inválida.' });

  const env = process.env;
  if (!String(env.QVAPAY_APP_ID || '').trim() || !String(env.QVAPAY_APP_SECRET || '').trim()) {
    return json(res, 503, { ok: false, error: 'Falta configurar QvaPay.' });
  }
  if (!q.queueActiva(env)) return json(res, 503, { ok: false, error: 'Falta configurar la cola de pagos.' });

  // La firma del webhook es una ayuda; la verdad se confirma consultando la
  // transacción a QvaPay con las credenciales de la App. Un webhook falso no
  // convierte una factura pendiente en pagada.
  let tx;
  try {
    tx = await q.consultarTransaccion(env, transactionUuid);
  } catch (e) {
    console.error('qvapay webhook transacción:', String((e && e.message) || e).slice(0, 200));
    return json(res, 502, { ok: false, error: 'No pude verificar la transacción.' });
  }
  if (!tx) return json(res, 404, { ok: false, error: 'Transacción no encontrada.' });
  if (String(tx.status || '').toLowerCase() !== 'paid') return json(res, 200, { ok: true, ignored: true });

  const pago = {
    v: 1,
    transactionUuid,
    remoteId: String(tx.remote_id || ''),
    amount: Number(tx.amount) || 0,
    status: 'paid',
    receivedAt: Date.now(),
    updatedAt: String(tx.updated_at || tx.updatedAt || ''),
  };
  try {
    await q.encolar(env, 'qvapay-pagos', `${transactionUuid}.json`, pago);
  } catch (_) {
    return json(res, 502, { ok: false, error: 'No pude anotar el pago.' });
  }
  return json(res, 200, { ok: true });
};
