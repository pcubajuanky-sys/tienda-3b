'use strict';
const crypto = require('node:crypto');
const auth = require('./_mercaditoAuth');

const intentos = new Map();
const VENTANA = 10 * 60 * 1000;
const MAX = 5;

function ipDe(req) {
  const xf = String((req && req.headers && req.headers['x-forwarded-for']) || '');
  return xf.split(',')[0].trim() || 'desconocida';
}

function permitir(llave) {
  const ahora = Date.now();
  const previos = (intentos.get(llave) || []).filter((t) => ahora - t < VENTANA);
  if (previos.length >= MAX) {
    intentos.set(llave, previos);
    return false;
  }
  previos.push(ahora);
  intentos.set(llave, previos);
  return true;
}

function json(res, status, objeto, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(objeto));
}

async function leerCuerpo(req) {
  const b = req && req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b;
  if (Buffer.isBuffer(b) || typeof b === 'string') {
    try { return JSON.parse(Buffer.isBuffer(b) ? b.toString('utf8') : b); } catch (_) { return null; }
  }
  if (!req || typeof req.on !== 'function') return null;
  return new Promise((resolve) => {
    const trozos = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > 4096) { resolve(null); return; }
      trozos.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(trozos).toString('utf8'))); } catch (_) { resolve(null); }
    });
    req.on('error', () => resolve(null));
  });
}

module.exports = async function handler(req, res) {
  if (!req || req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
  const body = await leerCuerpo(req);
  if (!body || typeof body !== 'object') return json(res, 400, { ok: false, error: 'Solicitud inválida.' });

  if (body.accion === 'logout') {
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookieBorrada() });
  }

  const telefono = auth.normalizarTelefono(body.telefono);
  const clave = String(body.clave == null ? '' : body.clave).trim();
  const llave = `${ipDe(req)}|${telefono || 'sin-telefono'}`;
  if (!permitir(llave)) {
    return json(res, 429, { ok: false, error: 'Demasiados intentos. Espera unos minutos.' });
  }
  if (telefono.length < 7 || !/^\d{4}$/.test(clave)) {
    return json(res, 400, { ok: false, error: 'Teléfono o clave incorrectos.' });
  }

  try {
    const { hash, cuenta } = await auth.leerCuenta(telefono, process.env);
    if (!cuenta || !cuenta.pinSalt || !cuenta.pinHash) {
      return json(res, 401, { ok: false, error: 'Teléfono o clave incorrectos.' });
    }
    const calculada = auth.hashClave(clave, cuenta.pinSalt);
    if (!auth.iguales(calculada, cuenta.pinHash)) {
      return json(res, 401, { ok: false, error: 'Teléfono o clave incorrectos.' });
    }
    intentos.delete(llave);
    const token = auth.crearSesion(hash, process.env);
    return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookieSesion(token, true) });
  } catch (e) {
    const detalle = String((e && e.message) || '');
    console.error('cuenta-mercadito:', detalle);
    const codigo = (detalle.match(/GitHub (\d{3})/) || [])[1] || 'error';
    return json(res, 502, { ok: false, error: 'No pude consultar la cuenta. Inténtalo de nuevo.', codigo, detalle: detalle.slice(0, 160) });
  }
};
