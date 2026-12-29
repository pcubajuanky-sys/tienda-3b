'use strict';
// api/consulta-particular.js — consulta de disponibilidad de un anuncio, SIN pedido.
//
// El comprador deja su nombre, WhatsApp y una duda opcional. Mía le pregunta al
// vendedor si sigue disponible y le lleva la respuesta. No crea pedido, no reserva
// stock y no toca la vitrina. La cola privada es `consultas-particulares/`.

const crypto = require('node:crypto');

const MAX_BODY = 16 * 1024;
const VENTANA_MS = 60 * 60 * 1000;
const MAX_POR_IP = 8;
const MAX_POR_HORA = 30;
const CARPETA = 'consultas-particulares';
const RE_CODIGO = /^[A-Z0-9]{4,12}$/;
const RE_TEL = /^[+()\d\s-]+$/;
const RE_REPO = /^[^/\s]+\/[^/\s]+$/;

function limpiar(valor, max) {
  return String(valor == null ? '' : valor)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function validarConsulta(body) {
  const errores = [];
  const b = body && typeof body === 'object' ? body : {};
  const codigo = limpiar(b.codigo, 12).toUpperCase();
  if (!RE_CODIGO.test(codigo)) errores.push('El código del anuncio no es válido.');
  const nombre = limpiar(b.nombre, 80);
  if (nombre.length < 2) errores.push('Escribe tu nombre.');
  const telefonoTxt = String(b.telefono == null ? '' : b.telefono).trim();
  const telefono = RE_TEL.test(telefonoTxt) ? telefonoTxt.replace(/\D/g, '') : '';
  if (telefono.length < 7 || telefono.length > 15) errores.push('El teléfono no es válido.');
  const nota = limpiar(b.nota, 300);
  if (limpiar(b.website, 40)) errores.push('Solicitud inválida.');
  return {
    ok: errores.length === 0,
    errores,
    datos: { codigo, nombre, telefono, nota },
  };
}

function json(res, status, objeto) {
  try {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(objeto));
  } catch (_) { /* respuesta ya cerrada */ }
}

async function leerCuerpo(req) {
  const b = req && req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return { ok: true, body: b };
  if (Buffer.isBuffer(b) || typeof b === 'string') {
    const texto = Buffer.isBuffer(b) ? b.toString('utf8') : b;
    if (Buffer.byteLength(texto, 'utf8') > MAX_BODY) return { ok: false, status: 413, error: 'El envío es demasiado grande.' };
    try { return { ok: true, body: JSON.parse(texto) }; } catch (_) { return { ok: false, status: 400, error: 'JSON inválido.' }; }
  }
  if (!req || typeof req.on !== 'function') return { ok: false, status: 400, error: 'Falta el cuerpo.' };
  return new Promise((resolve) => {
    const trozos = [];
    let total = 0;
    let fin = false;
    const cerrar = (v) => { if (!fin) { fin = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BODY) { cerrar({ ok: false, status: 413, error: 'El envío es demasiado grande.' }); return; }
      trozos.push(c);
    });
    req.on('end', () => {
      try { cerrar({ ok: true, body: JSON.parse(Buffer.concat(trozos).toString('utf8')) }); }
      catch (_) { cerrar({ ok: false, status: 400, error: 'JSON inválido.' }); }
    });
    req.on('error', () => cerrar({ ok: false, status: 400, error: 'Error leyendo el envío.' }));
  });
}

function ipDe(req) {
  const xf = req && req.headers && req.headers['x-forwarded-for'];
  const primera = typeof xf === 'string' ? xf.split(',')[0].trim() : '';
  return primera || (req && req.socket && req.socket.remoteAddress) || 'desconocida';
}

function hashIp(ip, env) {
  const sal = String((env && env.IP_HASH_SALT) || 'vende-3b');
  return crypto.createHash('sha256').update(`${ip}|${sal}`).digest('hex').slice(0, 32);
}

async function encolar(item, env, f) {
  const repo = String(env.PARTICULARES_REPO || '').trim();
  const token = String(env.PARTICULARES_TOKEN || '').trim();
  if (!repo || !token || !RE_REPO.test(repo)) return { ok: false, status: 503, error: 'Falta configurar la cola de particulares.' };
  const ruta = `${CARPETA}/${item.ts}-${item.id}.json`;
  const url = `https://api.github.com/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  const cuerpo = {
    message: `consulta-particular: ${item.id}`,
    content: Buffer.from(JSON.stringify(item), 'utf8').toString('base64'),
  };
  const rama = String(env.PARTICULARES_BRANCH || '').trim();
  if (rama) cuerpo.branch = rama;
  try {
    const r = await f(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'tienda-3b-consulta-particular',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cuerpo),
    });
    if (r && (r.status === 200 || r.status === 201)) return { ok: true };
    return { ok: false, error: `GitHub respondió ${r ? r.status : '?'}` };
  } catch (_) {
    return { ok: false, error: 'No pude registrar la consulta.' };
  }
}

function crearHandler(deps = {}) {
  const f = deps.fetch || globalThis.fetch;
  const env = deps.env || process.env;
  const ahora = typeof deps.ahora === 'function' ? deps.ahora : Date.now;
  const golpes = new Map();
  const global = [];

  function permitir(ip) {
    const t = ahora();
    const previos = (golpes.get(ip) || []).filter((x) => t - x < VENTANA_MS);
    if (previos.length >= MAX_POR_IP) { golpes.set(ip, previos); return false; }
    while (global.length && t - global[0] >= VENTANA_MS) global.shift();
    if (global.length >= MAX_POR_HORA) return false;
    previos.push(t);
    golpes.set(ip, previos);
    global.push(t);
    return true;
  }

  return async function handler(req, res) {
    if (!req || req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
    const ip = ipDe(req);
    if (!permitir(ip)) return json(res, 429, { ok: false, error: 'Demasiadas consultas. Espera unos minutos.' });

    const leido = await leerCuerpo(req);
    if (!leido.ok) return json(res, leido.status, { ok: false, error: leido.error });
    const body = leido.body && typeof leido.body === 'object' ? leido.body : {};
    if (body.website) return json(res, 400, { ok: false, error: 'Solicitud inválida.' });

    const v = validarConsulta(body);
    if (!v.ok) return json(res, 400, { ok: false, errores: v.errores });

    const id = crypto.randomUUID();
    const ts = ahora();
    const item = {
      v: 1,
      tipo: 'consulta-particular',
      id,
      ts,
      datos: v.datos,
      ipHash: hashIp(ip, env),
      ua: limpiar(req.headers && req.headers['user-agent'], 200),
    };
    const cola = await encolar(item, env, f);
    if (!cola.ok) return json(res, cola.status || 502, { ok: false, error: cola.error });

    return json(res, 202, { ok: true, id, mensaje: 'Consulta recibida. El vendedor te responde por WhatsApp.' });
  };
}

// Vercel Hobby permite 12 funciones y la tienda ya está en el tope: el comentario
// se atiende desde ESTA función y la URL /api/comentario-particular llega por rewrite
// con ?accion=comentario. _comentario-particular.js empieza por _ y no cuenta como función.
const comentarioHandler = require('./_comentario-particular');
const consultaHandler = crearHandler();

module.exports = async function handler(req, res) {
  if (req && req.query && req.query.accion === 'comentario') return comentarioHandler(req, res);
  return consultaHandler(req, res);
};
module.exports.crearHandler = crearHandler;
module.exports.validarConsulta = validarConsulta;
module.exports.ipDe = ipDe;
module.exports.crearComentario = comentarioHandler.crearHandler;
module.exports.validarComentario = comentarioHandler.validarComentario;
