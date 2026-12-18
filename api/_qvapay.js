'use strict';
// api/_qvapay.js — lógica pura/compartida de la mini-app de QvaPay (3B Store).
// El navegador nunca decide precios, envío ni el estado de un pago.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const API = 'https://api.qvapay.com';
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RE_CODIGO = /^[A-Z0-9]{2,12}$/;
const MAX_BODY = 16 * 1024;

function redondear2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function r2(n) {
  return redondear2(n);
}

function leerJson(nombre) {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), nombre), 'utf8'));
}

function cargarCatalogo() {
  return leerJson('catalogo.json');
}

function cargarConfig() {
  return normalizarConfig(leerJson('qvapay-config.json'));
}

function normalizarConfig(raw) {
  const e = (raw && raw.envio) || {};
  const zonas = (Array.isArray(e.zonas) ? e.zonas : [])
    .map((z) => ({
      id: String((z && z.id) || '').trim(),
      nombre: String((z && z.nombre) || '').trim(),
      provincia: String((z && z.provincia) || '').trim(),
      municipio: String((z && z.municipio) || '').trim(),
      precioUSD: redondear2(z && z.precioUSD),
      activo: !(z && z.activo === false),
    }))
    .filter((z) => z.activo && z.id && z.nombre && z.provincia && z.municipio && Number.isFinite(z.precioUSD) && z.precioUSD >= 0);
  const defecto = String(e.porDefecto || '').trim();
  const porDefecto = zonas.some((z) => z.id === defecto) ? defecto : ((zonas[0] && zonas[0].id) || '');
  return {
    activo: !(raw && raw.activo === false),
    moneda: 'USD',
    maxArticulos: Math.max(1, Math.min(99, Math.floor(Number(raw && raw.maxArticulos) || 30))),
    envio: { zonas, porDefecto },
  };
}

function esDe3B(p) {
  const n = String((p && p.negocio) || '3b').trim().toLowerCase();
  return n === '3b' || n === '';
}

function opcionesVariante(p) {
  if (!p || !p.variantes) return [];
  const m = p.maxOpciones && typeof p.maxOpciones === 'object' ? p.maxOpciones : null;
  if (m) return Object.keys(m).filter((k) => Number(m[k]) > 0);
  const ops = Array.isArray(p.variantes.opciones) ? p.variantes.opciones : [];
  return ops.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
}

function claveItem(it) {
  return `${String(it.codigo || '').toUpperCase()}|${String(it.variante || '')}`;
}

function texto(valor, max) {
  return String(valor == null ? '' : valor)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function soloDigitos(valor) {
  return String(valor == null ? '' : valor).replace(/\D/g, '');
}

function validarCompra(body, catalogo, config) {
  const errores = [];
  const b = body && typeof body === 'object' ? body : {};
  const zonas = config.envio.zonas;
  const provincia = texto(b.provincia, 80);
  const municipio = texto(b.municipio, 80);
  const zona = zonas.find((z) => z.provincia === provincia && z.municipio === municipio) || null;
  if (!provincia || !municipio) errores.push('Elige la provincia y el municipio de entrega.');
  else if (!zona) errores.push('No tenemos entrega habilitada en esa localidad.');
  if (b.aceptaRevision !== true) errores.push('Debes confirmar que revisarás la mercancía delante del mensajero y que no hay garantía.');
  if (b.website) errores.push('Solicitud inválida.');

  const nombre = texto(b.nombre, 80);
  if (nombre.length < 2) errores.push('Escribe tu nombre.');
  const telefono = soloDigitos(b.telefono);
  if (telefono.length < 7 || telefono.length > 15) errores.push('El teléfono no es válido.');
  const direccion = texto(b.direccion, 160);
  if (direccion.length < 5) errores.push('Escribe la dirección de entrega.');
  const horario = texto(b.horario, 80);
  const nota = texto(b.nota, 200);

  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) errores.push('El carrito está vacío.');
  if (items.length > config.maxArticulos) errores.push(`Máximo ${config.maxArticulos} productos distintos.`);

  const porCodigo = new Map();
  for (const p of Array.isArray(catalogo && catalogo.items) ? catalogo.items : []) {
    if (!p || !p.codigo || !esDe3B(p)) continue;
    const k = String(p.codigo).toUpperCase();
    if (!porCodigo.has(k)) porCodigo.set(k, []);
    porCodigo.get(k).push(p);
  }

  const juntados = new Map();
  for (const raw of items) {
    const codigo = String(raw && raw.codigo || '').trim().toUpperCase();
    if (!RE_CODIGO.test(codigo)) { errores.push('Uno de los productos no es válido.'); continue; }
    const cand = porCodigo.get(codigo) || [];
    if (cand.length !== 1) { errores.push(`El producto ${codigo} no está disponible.`); continue; }
    const p = cand[0];
    if (p.espera) { errores.push(`${p.name || codigo} está apartado y no se puede comprar ahora.`); continue; }
    if (p.envioAparte) { errores.push(`${p.name || codigo} necesita transporte aparte y no está disponible en la mini-app.`); continue; }
    const precio = redondear2(p.precioUSD);
    if (!(precio > 0)) { errores.push(`${p.name || codigo} no tiene precio en USD.`); continue; }

    let variante = texto(raw && raw.variante, 80);
    let max = 10;
    if (p.variantes) {
      const ops = opcionesVariante(p);
      if (!variante || !ops.includes(variante)) { errores.push(`${p.name || codigo}: elige una variante disponible.`); continue; }
      const cap = p.maxOpciones && Number(p.maxOpciones[variante]);
      max = Number.isFinite(cap) && cap > 0 ? Math.min(10, Math.floor(cap)) : 0;
      if (!max) { errores.push(`${p.name || codigo} (${variante}) está agotado.`); continue; }
    } else {
      variante = '';
      const cap = Number(p.max);
      max = Number.isFinite(cap) && cap > 0 ? Math.min(10, Math.floor(cap)) : 10;
    }

    const cantidad = Math.floor(Number(raw && raw.cantidad));
    if (!Number.isInteger(cantidad) || cantidad < 1) { errores.push(`Cantidad inválida en ${p.name || codigo}.`); continue; }
    const k = `${codigo}|${variante}`;
    const prev = juntados.get(k);
    const totalCantidad = (prev ? prev.cantidad : 0) + cantidad;
    if (totalCantidad > max) { errores.push(`${p.name || codigo}${variante ? ' (' + variante + ')' : ''}: solo quedan ${max}.`); continue; }
    juntados.set(k, {
      codigo,
      variante,
      cantidad: totalCantidad,
      nombre: String(p.name || codigo).slice(0, 120),
      precioUSD: precio,
    });
  }

  const lista = [...juntados.values()];
  if (!lista.length) errores.push('No hay productos válidos en el carrito.');
  if (lista.length > config.maxArticulos) errores.push(`Máximo ${config.maxArticulos} productos distintos.`);

  const subtotalUSD = redondear2(lista.reduce((s, it) => s + it.precioUSD * it.cantidad, 0));
  const shippingUSD = zona ? redondear2(zona.precioUSD) : 0;
  const totalUSD = redondear2(subtotalUSD + shippingUSD);
  if (totalUSD < 0.01) errores.push('El total es demasiado pequeño.');
  if (totalUSD > 100000) errores.push('El total supera el máximo permitido.');

  return {
    ok: errores.length === 0,
    errores,
    compra: {
      nombre,
      telefono,
      direccion,
      horario,
      nota,
      zona: zona ? zona.id : '',
      zonaNombre: zona ? zona.nombre : '',
      provincia: zona ? zona.provincia : provincia,
      municipio: zona ? zona.municipio : municipio,
      aceptaRevision: b.aceptaRevision === true,
      items: lista,
      subtotalUSD,
      shippingUSD,
      totalUSD,
    },
  };
}

function nuevoId() {
  return `QV${Date.now().toString(36).toUpperCase()}${randomChars(6)}`;
}

function nuevoWebId() {
  return randomChars(6);
}

function randomChars(n) {
  const bytes = crypto.randomBytes(n * 2);
  let s = '';
  for (let i = 0; i < bytes.length && s.length < n; i += 1) {
    s += ALFABETO[bytes[i] % ALFABETO.length];
  }
  return s.slice(0, n);
}

function repoDe(env) {
  const e = env || {};
  const particulares = String(e.PARTICULARES_REPO || '').trim() && String(e.PARTICULARES_TOKEN || '').trim();
  const repo = String((particulares ? e.PARTICULARES_REPO : e.BUZON_REPO) || '').trim();
  const token = String((particulares ? e.PARTICULARES_TOKEN : e.BUZON_TOKEN) || '').trim();
  const branch = String((particulares ? e.PARTICULARES_BRANCH : e.BUZON_BRANCH) || '').trim();
  return { repo, token, branch };
}

function queueActiva(env) {
  const { repo, token } = repoDe(env);
  return !!(repo && token && /^[^/\s]+\/[^/\s]+$/.test(repo));
}

async function github(env, method, ruta, body, f = globalThis.fetch) {
  const { repo, token } = repoDe(env);
  if (!repo || !token) throw new Error('Falta la cola privada.');
  const url = `https://api.github.com/repos/${repo}/contents/${ruta.split('/').map(encodeURIComponent).join('/')}`;
  const r = await f(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'tienda-3b-qvapay',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 404) return { ok: false, ausente: true };
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  try { return { ok: true, json: await r.json() }; } catch (_) { return { ok: true, json: null }; }
}

async function encolar(env, carpeta, nombre, objeto, f = globalThis.fetch) {
  const { branch } = repoDe(env);
  const ruta = `${carpeta}/${Date.now()}-${nombre}.json`;
  const cuerpo = {
    message: `qvapay: ${carpeta}`,
    content: Buffer.from(JSON.stringify(objeto), 'utf8').toString('base64'),
  };
  if (branch) cuerpo.branch = branch;
  const r = await github(env, 'PUT', ruta, cuerpo, f);
  if (!r.ok) throw new Error('No se pudo guardar en la cola.');
  return ruta;
}

async function borrar(env, ruta, f = globalThis.fetch) {
  const { branch } = repoDe(env);
  const actual = await github(env, 'GET', ruta, null, f);
  if (!actual.ok) return;
  const sha = actual.json && actual.json.sha;
  if (!sha) return;
  const cuerpo = { message: 'qvapay: descartado', sha };
  if (branch) cuerpo.branch = branch;
  await github(env, 'DELETE', ruta, cuerpo, f);
}

async function crearFactura(env, draft, f = globalThis.fetch) {
  const appId = String(env.QVAPAY_APP_ID || '').trim();
  const appSecret = String(env.QVAPAY_APP_SECRET || '').trim();
  if (!appId || !appSecret) throw new Error('Falta configurar QvaPay.');
  const webhook = String(env.QVAPAY_WEBHOOK_URL || 'https://www.3bqba.com/api/qvapay/webhook').trim();
  const r = await f(`${API}/v2/create_invoice`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'app-id': appId, 'app-secret': appSecret },
    body: JSON.stringify({
      amount: draft.totalUSD,
      description: `3B Store · Pedido ${draft.webId}`.slice(0, 255),
      remote_id: draft.id,
      webhook,
      expire_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.transaction_uuid) {
    const e = new Error((j && j.error) || `QvaPay respondió ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return { transactionUuid: String(j.transaction_uuid), url: String(j.url || ''), amount: Number(j.amount) || draft.totalUSD };
}

async function consultarTransaccion(env, uuid, f = globalThis.fetch) {
  const appId = String(env.QVAPAY_APP_ID || '').trim();
  const appSecret = String(env.QVAPAY_APP_SECRET || '').trim();
  if (!appId || !appSecret) throw new Error('Falta configurar QvaPay.');
  const r = await f(`${API}/v2/transactions/${encodeURIComponent(uuid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'app-id': appId, 'app-secret': appSecret },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error((j && j.error) || `QvaPay respondió ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j && j.transaction ? j.transaction : null;
}

async function leerCuerpo(req, max = MAX_BODY) {
  const b = req && req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) {
    try { return Buffer.byteLength(JSON.stringify(b), 'utf8') > max ? null : b; } catch (_) { return null; }
  }
  if (Buffer.isBuffer(b) || typeof b === 'string') {
    const text = Buffer.isBuffer(b) ? b.toString('utf8') : b;
    if (Buffer.byteLength(text, 'utf8') > max) return null;
    try { return JSON.parse(text); } catch (_) { return null; }
  }
  if (!req || typeof req.on !== 'function') return null;
  return new Promise((resolve) => {
    const trozos = [];
    let total = 0;
    let fin = false;
    const cerrar = (v) => { if (!fin) { fin = true; resolve(v); } };
    req.on('data', (c) => {
      total += c.length;
      if (total > max) { cerrar(null); return; }
      trozos.push(c);
    });
    req.on('end', () => {
      try { cerrar(JSON.parse(Buffer.concat(trozos).toString('utf8'))); } catch (_) { cerrar(null); }
    });
    req.on('error', () => cerrar(null));
  });
}

module.exports = {
  MAX_BODY,
  redondear2,
  r2,
  normalizarConfig,
  cargarConfig,
  cargarCatalogo,
  esDe3B,
  opcionesVariante,
  validarCompra,
  nuevoId,
  nuevoWebId,
  repoDe,
  queueActiva,
  encolar,
  borrar,
  crearFactura,
  consultarTransaccion,
  leerCuerpo,
};
