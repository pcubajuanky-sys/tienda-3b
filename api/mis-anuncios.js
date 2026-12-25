'use strict';
const crypto = require('node:crypto');
const auth = require('./_mercaditoAuth');
const intentosAccion = new Map();
const VENTANA_ACCION = 60 * 60 * 1000;
const MAX_ACCION = 30;

function permitirAccion(req) {
  const xf = String((req && req.headers && req.headers['x-forwarded-for']) || '');
  const ip = xf.split(',')[0].trim() || 'desconocida';
  const ahora = Date.now();
  const previos = (intentosAccion.get(ip) || []).filter((t) => ahora - t < VENTANA_ACCION);
  if (previos.length >= MAX_ACCION) {
    intentosAccion.set(ip, previos);
    return false;
  }
  previos.push(ahora);
  intentosAccion.set(ip, previos);
  return true;
}

function json(res, status, objeto) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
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

async function vendedorDe(req) {
  const token = auth.cookiesDe(req)[auth.COOKIE];
  const sesion = auth.leerSesion(token, process.env);
  if (!sesion) return null;
  const snap = await auth.leerSnapshot(process.env);
  const v = snap && snap.vendedores && snap.vendedores[sesion.hash];
  return v || null;
}

module.exports = async function handler(req, res) {
  if (!req) return json(res, 400, { ok: false, error: 'Solicitud inválida.' });
  if (req.method === 'GET') {
    try {
      const v = await vendedorDe(req);
      if (!v) return json(res, 401, { ok: false, error: 'Entra con tu teléfono y tu clave.' });
      return json(res, 200, {
        ok: true,
        telefono: v.telefono || '',
        anuncios: Array.isArray(v.anuncios) ? v.anuncios : [],
      });
    } catch (e) {
      return json(res, 502, { ok: false, error: 'No pude leer tus anuncios. Inténtalo de nuevo.' });
    }
  }

  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
  if (!permitirAccion(req)) {
    return json(res, 429, { ok: false, error: 'Demasiadas acciones seguidas. Espera unos minutos.' });
  }
  const body = await leerCuerpo(req);
  if (!body || typeof body !== 'object') return json(res, 400, { ok: false, error: 'Solicitud inválida.' });

  const accion = String(body.accion || '').trim();
  const codigo = String(body.codigo || '').trim().toUpperCase();
  const cantidad = Math.floor(Number(body.cantidad));
  const comentarioId = String(body.comentarioId || '').trim();
  const texto = String(body.texto || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!['renovar', 'vendido', 'retirar', 'stock', 'responder'].includes(accion) || !/^[A-Z0-9]{4,8}$/.test(codigo)) {
    return json(res, 400, { ok: false, error: 'Acción inválida.' });
  }
  if (accion === 'stock' && (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99)) {
    return json(res, 400, { ok: false, error: 'La cantidad debe ser un número entre 1 y 99.' });
  }
  if (accion === 'responder' && (!/^[a-zA-Z0-9_-]{2,40}$/.test(comentarioId) || texto.length < 2)) {
    return json(res, 400, { ok: false, error: 'Escribe una respuesta válida.' });
  }

  try {
    const v = await vendedorDe(req);
    if (!v) return json(res, 401, { ok: false, error: 'Entra con tu teléfono y tu clave.' });
    const anuncio = (v.anuncios || []).find((a) => String(a.codigo || '').toUpperCase() === codigo);
    if (!anuncio) return json(res, 404, { ok: false, error: 'Ese anuncio no es tuyo.' });

    const permitido = (accion === 'renovar' && anuncio.status === 'caducado')
      || (accion === 'vendido' && ['publicado', 'reservado'].includes(anuncio.status))
      || (accion === 'retirar' && ['publicado', 'reservado', 'pausado'].includes(anuncio.status))
      || (accion === 'stock' && ['publicado', 'reservado', 'pausado'].includes(anuncio.status))
      || (accion === 'responder' && ['publicado', 'reservado', 'pausado'].includes(anuncio.status));
    if (!permitido) return json(res, 409, { ok: false, error: 'Ese anuncio ya no permite esa acción.' });

    const nombre = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}.json`;
    const accionGuardada = {
      v: 1,
      telefono: v.telefono,
      codigo,
      accion,
      ts: Date.now(),
      origen: 'mis-anuncios',
    };
    if (accion === 'stock') accionGuardada.cantidad = cantidad;
    if (accion === 'responder') {
      accionGuardada.comentarioId = comentarioId;
      accionGuardada.texto = texto;
    }
    await auth.escribirRepo(process.env, `acciones-mercadito/${nombre}`, accionGuardada, `mercadito: ${accion} ${codigo}`);
    return json(res, 202, { ok: true, mensaje: 'Acción recibida. Se aplicará en el próximo minuto.' });
  } catch (e) {
    return json(res, 502, { ok: false, error: 'No pude procesar la acción. Inténtalo de nuevo.' });
  }
};
