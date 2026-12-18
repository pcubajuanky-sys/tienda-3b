'use strict';
const q = require('../_qvapay');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'Método no permitido.' });
  }
  try {
    const c = q.cargarConfig();
    return res.status(200).json({
      ok: true,
      activo: c.activo,
      moneda: c.moneda,
      maxArticulos: c.maxArticulos,
      envio: c.envio,
    });
  } catch (_) {
    return res.status(500).json({ ok: false, error: 'No pude leer la configuración de envíos.' });
  }
};
