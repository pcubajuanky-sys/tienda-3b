'use strict';
const auth = require('./_mercaditoAuth');

function json(res, status, objeto) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(objeto));
}

module.exports = async function handler(req, res) {
  if (!req || req.method !== 'GET') return json(res, 405, { ok: false, error: 'Método no permitido.' });
  const token = auth.cookiesDe(req)[auth.COOKIE];
  const sesion = auth.leerSesion(token, process.env);
  if (!sesion) return json(res, 401, { ok: false, error: 'Entra con tu teléfono y tu clave.' });

  try {
    const snap = await auth.leerSnapshot(process.env);
    const vendedor = snap && snap.vendedores && snap.vendedores[sesion.hash];
    if (!vendedor) return json(res, 200, { ok: true, anuncios: [], telefono: '' });
    return json(res, 200, {
      ok: true,
      telefono: vendedor.telefono || '',
      anuncios: Array.isArray(vendedor.anuncios) ? vendedor.anuncios : [],
    });
  } catch (e) {
    return json(res, 502, { ok: false, error: 'No pude leer tus anuncios. Inténtalo de nuevo.' });
  }
};
