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
  if (req.method !== 'GET') return json(res, 405, { ok: false, error: 'Método no permitido.' });
  const uuid = String((req.query && req.query.uuid) || '').trim();
  if (!/^[0-9a-f-]{20,}$/i.test(uuid)) return json(res, 400, { ok: false, error: 'Transacción inválida.' });
  const env = process.env;
  if (!String(env.QVAPAY_APP_ID || '').trim() || !String(env.QVAPAY_APP_SECRET || '').trim()) {
    return json(res, 503, { ok: false, error: 'Falta configurar QvaPay.' });
  }
  try {
    const tx = await q.consultarTransaccion(env, uuid);
    if (!tx) return json(res, 404, { ok: false, error: 'Transacción no encontrada.' });
    const status = String(tx.status || '').toLowerCase();
    return json(res, 200, { ok: true, status, paid: status === 'paid', remoteId: String(tx.remote_id || ''), amount: Number(tx.amount) || 0 });
  } catch (e) {
    console.error('qvapay estado:', String((e && e.message) || e).slice(0, 200));
    return json(res, 502, { ok: false, error: 'No pude consultar la transacción.' });
  }
};
