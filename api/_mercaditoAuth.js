'use strict';
// api/_mercaditoAuth.js — cuentas y sesión de "Mis anuncios".
// La cuenta la crea Stock+ SOLO después de verificar el WhatsApp del vendedor.
// Aquí solo se valida la clave y se lee el snapshot privado del repo de la cola.
const crypto = require('node:crypto');
const API = 'https://api.github.com';
const COOKIE = 'mc_session';
const DIAS = 30;

function secreto(env) {
  const e = env || {};
  const dedicado = String(e.MERCADITO_SESSION_SECRET || '').trim();
  if (dedicado) return dedicado;
  const token = String(e.PARTICULARES_TOKEN || '').trim();
  if (token) return token;
  if (e.VERCEL || e.NODE_ENV === 'production') {
    throw new Error('Falta MERCADITO_SESSION_SECRET en el entorno.');
  }
  return 'mercadito-local';
}

function normalizarTelefono(valor) {
  let d = String(valor == null ? '' : valor).replace(/\D/g, '');
  if (d.length === 8) d = `53${d}`;
  return d;
}

function hashTelefono(telefono, env) {
  const tel = normalizarTelefono(telefono);
  return crypto.createHmac('sha256', secreto(env)).update(`cuenta|${tel}`).digest('hex').slice(0, 32);
}

function hashClave(clave, salt) {
  return crypto.scryptSync(String(clave), String(salt), 64).toString('hex');
}

function iguales(a, b) {
  const x = Buffer.from(String(a || ''), 'hex');
  const y = Buffer.from(String(b || ''), 'hex');
  return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y);
}

function repoDe(env) {
  const e = env || {};
  return {
    repo: String(e.PARTICULARES_REPO || '').trim(),
    token: String(e.PARTICULARES_TOKEN || '').trim(),
  };
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'tienda-3b-mercadito',
  };
}

async function leerRepo(env, ruta, f = globalThis.fetch) {
  const { repo, token } = repoDe(env);
  if (!repo || !token) return null;
  const url = `${API}/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  const r = await f(url, { headers: headers(token) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const j = await r.json();
  try {
    return JSON.parse(Buffer.from(j.content || '', 'base64').toString('utf8'));
  } catch (_) {
    return null;
  }
}

async function leerCuenta(telefono, env, f = globalThis.fetch) {
  const hash = hashTelefono(telefono, env);
  const cuenta = await leerRepo(env, `mercadito-cuentas/${hash}.json`, f);
  return { hash, cuenta };
}

async function leerSnapshot(env, f = globalThis.fetch) {
  return leerRepo(env, 'mercadito-vendedores.json', f);
}

async function escribirRepo(env, ruta, objeto, mensaje, f = globalThis.fetch) {
  const { repo, token } = repoDe(env);
  if (!repo || !token) throw new Error('Falta la cola privada.');
  const url = `${API}/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  for (let intento = 0; intento < 2; intento += 1) {
    let sha = null;
    const actual = await f(url, { headers: headers(token) });
    if (actual.status === 200) {
      const j = await actual.json();
      sha = j.sha || null;
    } else if (actual.status !== 404) {
      throw new Error(`GitHub ${actual.status}`);
    }
    const cuerpo = {
      message: mensaje || 'mercadito accion',
      content: Buffer.from(JSON.stringify(objeto), 'utf8').toString('base64'),
    };
    if (sha) cuerpo.sha = sha;
    const r = await f(url, {
      method: 'PUT',
      headers: { ...headers(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    if (r.status === 200 || r.status === 201) return true;
    if (r.status === 409 && intento === 0) continue;
    throw new Error(`GitHub ${r.status}`);
  }
  return false;
}

function base64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function firmar(payload, env) {
  return crypto.createHmac('sha256', secreto(env)).update(payload).digest('base64url');
}

function crearSesion(hash, env, ahora = Date.now()) {
  const exp = ahora + DIAS * 24 * 60 * 60 * 1000;
  const payload = base64url(JSON.stringify({ h: String(hash), exp }));
  return `${payload}.${firmar(payload, env)}`;
}

function leerSesion(token, env, ahora = Date.now()) {
  const t = String(token || '');
  const punto = t.lastIndexOf('.');
  if (punto <= 0) return null;
  const payload = t.slice(0, punto);
  const firma = t.slice(punto + 1);
  const esperada = firmar(payload, env);
  if (firma.length !== esperada.length) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) return null;
    const j = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!j || typeof j.h !== 'string' || Number(j.exp) <= ahora) return null;
    return { hash: j.h, exp: Number(j.exp) };
  } catch (_) {
    return null;
  }
}

function cookiesDe(req) {
  const raw = String((req && req.headers && req.headers.cookie) || '');
  const out = {};
  for (const parte of raw.split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    try {
      out[parte.slice(0, i).trim()] = decodeURIComponent(parte.slice(i + 1).trim());
    } catch (_) { /* cookie malformada: se ignora */ }
  }
  return out;
}

function cookieSesion(token, secure = true) {
  const partes = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${DIAS * 24 * 60 * 60}`,
  ];
  if (secure) partes.push('Secure');
  return partes.join('; ');
}

function cookieBorrada() {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`;
}

module.exports = {
  COOKIE,
  normalizarTelefono,
  hashTelefono,
  hashClave,
  iguales,
  leerCuenta,
  leerSnapshot,
  escribirRepo,
  crearSesion,
  leerSesion,
  cookiesDe,
  cookieSesion,
  cookieBorrada,
};
