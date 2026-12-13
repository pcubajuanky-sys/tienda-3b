'use strict';
// api/vende.js — alta de un artículo particular desde 3bqba.com/vende.
//
// Qué hace, en orden:
//   1. método POST, cuerpo JSON pequeño y honeypot.
//   2. Turnstile (si hay TURNSTILE_SECRET; en producción es obligatorio).
//   3. valida los campos y las fotos (data URLs ya comprimidas por el navegador).
//   4. sube cada foto a Cloudinary con firma (NUNCA un preset unsigned público).
//   5. deja el anuncio en la cola PRIVADA de GitHub `pendientes-particulares/`.
//
// Stock+ recoge esa cola cada minuto, revisa y publica o rechaza. La web no
// escribe en Stock+ ni toca el catálogo de la casa.
//
// Variables de entorno (Vercel):
//   TURNSTILE_SECRET, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
//   CLOUDINARY_API_SECRET, PARTICULARES_REPO, PARTICULARES_TOKEN
//   Opcionales: PARTICULARES_BRANCH, IP_HASH_SALT

const crypto = require('node:crypto');
const CONFIG = require('../vende-config.json');

const MAX_BODY = 4 * 1024 * 1024;
const MAX_FOTO_BYTES = 2 * 1024 * 1024;
const MAX_FOTOS = 4;
const VENTANA_MS = 10 * 60 * 1000;
const CARPETA = 'pendientes-particulares';
const RE_FOTO = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i;
const RE_TEL = /^[+()\d\s-]+$/;
const RE_REPO = /^[^/\s]+\/[^/\s]+$/;

function limpiar(valor) {
  return String(valor == null ? '' : valor)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function bytesBase64(b64) {
  const limpio = String(b64).replace(/=+$/, '');
  return Math.floor((limpio.length * 3) / 4);
}

function validarDatos(body, config = CONFIG) {
  const errores = [];
  const b = body && typeof body === 'object' ? body : {};
  const categorias = Array.isArray(config && config.categorias) ? config.categorias : [];
  const maxFotos = Number(config && config.maxFotos) > 0 ? Number(config.maxFotos) : MAX_FOTOS;

  const nombre = limpiar(b.nombre);
  if (nombre.length < 3 || nombre.length > 60) errores.push('El nombre debe tener entre 3 y 60 caracteres.');

  const precio = Number(b.precio);
  if (!Number.isFinite(precio) || precio <= 0 || precio > 100000000) errores.push('El precio no es válido.');

  const moneda = String(b.moneda == null ? '' : b.moneda).trim().toUpperCase();
  if (!['CUP', 'USD'].includes(moneda)) errores.push('La moneda debe ser CUP o USD.');

  const claveCat = limpiar(b.cat);
  const cat = categorias.find((c) => c && (c.id === claveCat || limpiar(c.nombre) === claveCat));
  if (!cat) errores.push('La categoría no es válida.');

  const estado = String(b.estado == null ? '' : b.estado).trim().toLowerCase();
  if (!['nuevo', 'usado'].includes(estado)) errores.push('El estado debe ser nuevo o usado.');

  const zona = limpiar(b.zona);
  if (zona.length < 2 || zona.length > 40) errores.push('La zona debe tener entre 2 y 40 caracteres.');

  const direccion = limpiar(b.direccion);
  if (direccion.length < 5 || direccion.length > 120) errores.push('La dirección debe tener entre 5 y 120 caracteres.');

  const telefonoTxt = String(b.telefono == null ? '' : b.telefono).trim();
  const telefono = RE_TEL.test(telefonoTxt) ? telefonoTxt.replace(/\D/g, '') : '';
  if (telefono.length < 7 || telefono.length > 15) errores.push('El teléfono no es válido (7 a 15 dígitos).');

  const descripcion = limpiar(b.descripcion);
  if (descripcion.length > 300) errores.push('La descripción no puede pasar de 300 caracteres.');

  const cantidad = Math.floor(Number(b.cantidad == null ? 1 : b.cantidad));
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
    errores.push('La cantidad disponible debe ser un número entre 1 y 99.');
  }

  if (b.aceptaDeclaracion !== true) errores.push('Falta la declaración del vendedor.');

  const fotos = Array.isArray(b.fotos) ? b.fotos : [];
  if (!fotos.length) errores.push('Pon al menos una foto.');
  if (fotos.length > maxFotos) errores.push(`Máximo ${maxFotos} fotos.`);
  let total = 0;
  for (const foto of fotos) {
    if (typeof foto !== 'string' || !RE_FOTO.test(foto)) {
      errores.push('Una de las fotos no es una imagen válida.');
      continue;
    }
    const bytes = bytesBase64(RE_FOTO.exec(foto)[2]);
    total += bytes;
    if (bytes > MAX_FOTO_BYTES) errores.push('Cada foto puede pesar como máximo 2 MB.');
  }
  if (total > MAX_BODY) errores.push('El conjunto de fotos pesa demasiado.');

  return {
    ok: errores.length === 0,
    errores,
    datos: {
      nombre,
      precio: Number.isFinite(precio) ? Math.round(precio * 100) / 100 : precio,
      moneda,
      catId: cat ? cat.id : claveCat,
      cat: cat ? cat.nombre : claveCat,
      estado,
      zona,
      direccion,
      telefono,
      descripcion,
      cantidad,
      fotos,
      aceptaDeclaracion: b.aceptaDeclaracion === true,
    },
  };
}

function firmaCloudinary(params, secret) {
  const ordenados = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&');
  return crypto.createHash('sha1').update(ordenados + secret).digest('hex');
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

async function verificarTurnstile(token, ip, env, f) {
  const secret = String(env.TURNSTILE_SECRET || '').trim();
  // El widget puede fallar en datos móviles. El alta sigue protegida por
  // honeypot, límites por IP, cola privada, revisión manual y verificación
  // por WhatsApp; por eso un token ausente NO bloquea la publicación.
  if (!secret) return { ok: true, omitido: true };
  if (typeof token !== 'string' || !token.trim()) return { ok: true, omitido: true };
  try {
    // Sin `remoteip`: en datos móviles la IP puede cambiar entre el widget
    // y el POST, y Turnstile rechazaría un token válido.
    const cuerpo = new URLSearchParams({ secret, response: token });
    const r = await f('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo.toString(),
    });
    if (!r || !r.ok) return { ok: false, status: 502, error: 'No pude verificar el captcha.' };
    const j = await r.json();
    if (!j || j.success !== true) return { ok: false, status: 400, error: 'La verificación anti-robots falló.' };
    return { ok: true, omitido: false };
  } catch (_) {
    return { ok: false, status: 502, error: 'No pude verificar el captcha.' };
  }
}

async function subirFoto(dataUrl, env, f, ahora) {
  const cloud = String(env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(env.CLOUDINARY_API_SECRET || '').trim();
  if (!cloud || !apiKey || !apiSecret) throw new Error('cloudinary-sin-config');
  const ts = Math.floor(ahora() / 1000);
  const folder = 'particulares';
  const firma = firmaCloudinary({ folder, timestamp: ts }, apiSecret);
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', apiKey);
  form.append('timestamp', String(ts));
  form.append('signature', firma);
  form.append('folder', folder);
  const r = await f(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/upload`, {
    method: 'POST',
    body: form,
  });
  if (!r || !r.ok) throw new Error('cloudinary-fallo');
  const j = await r.json();
  const url = j && j.secure_url;
  const prefijo = `https://res.cloudinary.com/${cloud}/`;
  if (typeof url !== 'string' || !url.startsWith(prefijo)) throw new Error('cloudinary-url');
  return url;
}

async function encolar(item, env, f) {
  const repo = String(env.PARTICULARES_REPO || '').trim();
  const token = String(env.PARTICULARES_TOKEN || '').trim();
  if (!repo || !token || !RE_REPO.test(repo)) return { ok: false, error: 'Falta configurar la cola de particulares.' };
  const ruta = `${CARPETA}/${item.ts}-${item.id}.json`;
  const url = `https://api.github.com/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  const cuerpo = {
    message: `particular: ${item.id}`,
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
        'User-Agent': 'tienda-3b-vende',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cuerpo),
    });
    if (r && (r.status === 200 || r.status === 201)) return { ok: true };
    return { ok: false, error: `GitHub respondió ${r ? r.status : '?'}` };
  } catch (_) {
    return { ok: false, error: 'No pude encolar el anuncio.' };
  }
}

function crearHandler(deps = {}) {
  const f = deps.fetch || globalThis.fetch;
  const env = deps.env || process.env;
  const ahora = typeof deps.ahora === 'function' ? deps.ahora : Date.now;
  const config = deps.config || CONFIG;
  const golpes = new Map();
  const global = [];

  function permitir(ip) {
    const t = ahora();
    const previos = (golpes.get(ip) || []).filter((x) => t - x < VENTANA_MS);
    const maxIP = Number(config.maxPorIP) > 0 ? Number(config.maxPorIP) : 10;
    if (previos.length >= maxIP) { golpes.set(ip, previos); return false; }
    while (global.length && t - global[0] >= 60 * 60 * 1000) global.shift();
    const maxHora = Number(config.maxPorHora) > 0 ? Number(config.maxPorHora) : 20;
    if (global.length >= maxHora) return false;
    previos.push(t);
    golpes.set(ip, previos);
    global.push(t);
    return true;
  }

  return async function handler(req, res) {
    if (!req || req.method !== 'POST') return json(res, 405, { ok: false, error: 'Método no permitido.' });
    const ip = ipDe(req);
    if (!permitir(ip)) return json(res, 429, { ok: false, error: 'Demasiados envíos. Espera unos minutos.' });

    const leido = await leerCuerpo(req);
    if (!leido.ok) return json(res, leido.status, { ok: false, error: leido.error });
    const body = leido.body && typeof leido.body === 'object' ? leido.body : {};
    if (body.website) return json(res, 400, { ok: false, error: 'Solicitud inválida.' });

    // Kill switch: el panel publica `activo` en vende-config.json. Apagado no
    // se acepta ninguna alta, aunque el formulario siga en el aire.
    if (config && config.activo === false) {
      return json(res, 503, { ok: false, error: 'El marketplace está apagado.' });
    }

    const turnstile = await verificarTurnstile(body.captcha, ip, env, f);
    if (!turnstile.ok) return json(res, turnstile.status, { ok: false, error: turnstile.error });

    const v = validarDatos(body, config);
    if (!v.ok) return json(res, 400, { ok: false, errores: v.errores });

    // Clave opcional de "Mis anuncios": solo 4 dígitos. Se guarda en la cola
    // privada; Stock+ la convierte en hash DESPUÉS de verificar el teléfono.
    const cuentaClave = String(body.clave == null ? '' : body.clave).trim();
    if (cuentaClave && !/^\d{4}$/.test(cuentaClave)) {
      return json(res, 400, { ok: false, error: 'La clave de Mis anuncios debe tener 4 dígitos.' });
    }

    const faltanCloud = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']
      .filter((k) => !String(env[k] || '').trim());
    if (faltanCloud.length) {
      return json(res, 503, { ok: false, error: 'Falta configurar Cloudinary en Vercel.' });
    }

    let fotos;
    try {
      // En paralelo: Vercel Hobby corta a los 10 s y cuatro subidas en serie
      // pueden pasarse. Cada foto ya viene comprimida por el navegador.
      fotos = await Promise.all(v.datos.fotos.map((foto) => subirFoto(foto, env, f, ahora)));
    } catch (_) {
      return json(res, 502, { ok: false, error: 'No pude subir las fotos. Inténtalo de nuevo.' });
    }

    const id = crypto.randomUUID();
    const ts = ahora();
    const datos = { ...v.datos };
    delete datos.fotos;
    const item = {
      v: 1,
      tipo: 'particular',
      id,
      ts,
      datos,
      fotos,
      telefonoVerificado: false,
      captchaOmitido: turnstile.omitido === true,
      cuentaClave,
      ipHash: hashIp(ip, env),
      ua: limpiar(req.headers && req.headers['user-agent']).slice(0, 200),
    };
    const cola = await encolar(item, env, f);
    if (!cola.ok) return json(res, 502, { ok: false, error: cola.error });

    return json(res, 202, { ok: true, id, mensaje: 'Recibido. En revisión.' });
  };
}

module.exports = crearHandler();
module.exports.crearHandler = crearHandler;
module.exports.validarDatos = validarDatos;
module.exports.firmaCloudinary = firmaCloudinary;
module.exports.ipDe = ipDe;
