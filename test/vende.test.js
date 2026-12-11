// test/vende.test.js — API de alta de particulares (sin red real).
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { crearHandler, validarDatos, firmaCloudinary } = require('../api/vende');

const FOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const CONFIG = {
  categorias: [
    { id: 'hogar', nombre: 'Hogar', emoji: '🏠' },
    { id: 'ropa', nombre: 'Ropa', emoji: '👕' },
  ],
  maxPorIP: 10,
  maxPorHora: 20,
  maxFotos: 4,
  turnstileSiteKey: '',
};
const ENV = {
  NODE_ENV: 'production',
  TURNSTILE_SECRET: 'secreto-turnstile',
  CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
  PARTICULARES_REPO: 'dueno/cola',
  PARTICULARES_TOKEN: 'ghp_token',
};

function cuerpo(extra = {}) {
  return {
    nombre: 'Lámpara de mesa',
    precio: 1500,
    moneda: 'CUP',
    cat: 'hogar',
    estado: 'usado',
    zona: 'Centro',
    direccion: 'Calle 1 #2, entre A y B',
    telefono: '+53 5555 1234',
    descripcion: 'Funciona bien',
    fotos: [FOTO],
    aceptaDeclaracion: true,
    captcha: 'token-turnstile',
    website: '',
    ...extra,
  };
}

function req(body) {
  return {
    method: 'POST',
    headers: { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'test' },
    socket: { remoteAddress: '1.2.3.4' },
    body,
  };
}

function res() {
  const r = {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(k, v) { r.headers[String(k).toLowerCase()] = v; },
    end(t) { r.body = t; },
    json() { return JSON.parse(r.body); },
  };
  return r;
}

function fetchFalso(opciones = {}) {
  const llamadas = [];
  const f = async (url, init = {}) => {
    llamadas.push({ url, init });
    if (url.includes('challenges.cloudflare.com')) {
      if (opciones.turnstileRed) throw new Error('sin red');
      return { ok: true, status: 200, json: async () => ({ success: opciones.turnstile !== false }) };
    }
    if (url.includes('api.cloudinary.com')) {
      if (opciones.cloudinaryFalla) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ secure_url: 'https://res.cloudinary.com/demo/image/upload/x.jpg' }) };
    }
    if (url.includes('api.github.com')) {
      if (opciones.githubFalla) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 201, json: async () => ({}) };
    }
    throw new Error(`URL inesperada: ${url}`);
  };
  return { f, llamadas };
}

function handlerCon(opciones = {}) {
  const fake = fetchFalso(opciones);
  const handler = crearHandler({
    fetch: fake.f,
    env: { ...ENV, ...(opciones.env || {}) },
    ahora: () => 1000,
    config: { ...CONFIG, ...(opciones.config || {}) },
  });
  return { handler, fake };
}

test('un alta válida sube la foto, encola y responde 202', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo()), r);

  assert.strictEqual(r.statusCode, 202, r.body);
  const respuesta = r.json();
  assert.strictEqual(respuesta.ok, true);
  assert.ok(respuesta.id);

  const subida = fake.llamadas.find((x) => x.url.includes('api.cloudinary.com'));
  assert.ok(subida);
  const cola = fake.llamadas.find((x) => x.url.includes('api.github.com'));
  assert.ok(cola);
  const sobre = JSON.parse(cola.init.body);
  const item = JSON.parse(Buffer.from(sobre.content, 'base64').toString('utf8'));
  assert.strictEqual(item.tipo, 'particular');
  assert.strictEqual(item.datos.telefono, '5355551234');
  assert.strictEqual(item.datos.catId, 'hogar');
  assert.strictEqual(item.datos.cat, 'Hogar');
  assert.strictEqual(item.fotos.length, 1);
  assert.strictEqual(item.fotos[0], 'https://res.cloudinary.com/demo/image/upload/x.jpg');
  assert.strictEqual(item.telefonoVerificado, false);
  assert.strictEqual(String(item.ipHash).includes('1.2.3.4'), false);
});

test('rechaza el honeypot antes de llamar a nadie', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo({ website: 'http://spam' })), r);
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(fake.llamadas.length, 0);
});

test('sin captcha se acepta y queda marcado para revisión', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo({ captcha: '' })), r);
  assert.strictEqual(r.statusCode, 202, r.body);
  const cola = fake.llamadas.find((x) => x.url.includes('api.github.com'));
  const sobre = JSON.parse(cola.init.body);
  const item = JSON.parse(Buffer.from(sobre.content, 'base64').toString('utf8'));
  assert.strictEqual(item.captchaOmitido, true);
});

test('un captcha inválido se rechaza', async () => {
  const { handler } = handlerCon({ turnstile: false });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 400);
  assert.match(r.json().error, /anti-robots/);
});

test('si Turnstile no responde, 502', async () => {
  const { handler } = handlerCon({ turnstileRed: true });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 502);
});

test('sin secreto de Turnstile también se acepta (modo móvil)', async () => {
  const { handler } = handlerCon({ env: { TURNSTILE_SECRET: '' } });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 202, r.body);
});

test('en desarrollo, sin secreto de Turnstile se permite (API local)', async () => {
  const { handler } = handlerCon({ env: { NODE_ENV: 'test', TURNSTILE_SECRET: '' } });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 202, r.body);
});

test('con el marketplace apagado no acepta altas', async () => {
  const { handler, fake } = handlerCon({ config: { activo: false } });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 503);
  assert.match(r.json().error, /apagado/);
  assert.strictEqual(fake.llamadas.length, 0);
});

test('valida los campos y las fotos', async () => {
  const { handler } = handlerCon({ config: { maxPorIP: 100 } });
  const casos = [
    { nombre: 'X' },
    { precio: 0 },
    { cat: 'no-existe' },
    { moneda: 'EUR' },
    { estado: 'roto' },
    { zona: '' },
    { direccion: 'Casa' },
    { telefono: 'abc' },
    { aceptaDeclaracion: false },
    { fotos: [] },
    { fotos: ['https://example.com/x.jpg'] },
  ];
  for (const cambio of casos) {
    const r = res();
    await handler(req(cuerpo(cambio)), r);
    assert.strictEqual(r.statusCode, 400, JSON.stringify(cambio));
  }
});

test('no acepta más fotos de las configuradas', async () => {
  const { handler } = handlerCon();
  const r = res();
  await handler(req(cuerpo({ fotos: [FOTO, FOTO, FOTO, FOTO, FOTO] })), r);
  assert.strictEqual(r.statusCode, 400);
});

test('una foto de más de 2 MB se rechaza', async () => {
  const { handler } = handlerCon();
  const enorme = 'data:image/png;base64,' + 'A'.repeat(3 * 1024 * 1024);
  const r = res();
  await handler(req(cuerpo({ fotos: [enorme] })), r);
  assert.strictEqual(r.statusCode, 400);
});

test('si Cloudinary falla, 502 y no encola', async () => {
  const { handler, fake } = handlerCon({ cloudinaryFalla: true });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 502);
  assert.strictEqual(fake.llamadas.some((x) => x.url.includes('api.github.com')), false);
});

test('si GitHub falla, 502', async () => {
  const { handler } = handlerCon({ githubFalla: true });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 502);
  assert.match(r.json().error, /GitHub/);
});

test('el límite por IP devuelve 429', async () => {
  const { handler } = handlerCon({ config: { maxPorIP: 2 } });
  const r1 = res();
  const r2 = res();
  const r3 = res();
  await handler(req(cuerpo({ nombre: 'X' })), r1);
  await handler(req(cuerpo({ nombre: 'X' })), r2);
  await handler(req(cuerpo({ nombre: 'X' })), r3);
  assert.strictEqual(r1.statusCode, 400);
  assert.strictEqual(r2.statusCode, 400);
  assert.strictEqual(r3.statusCode, 429);
});

test('un método distinto de POST se rechaza', async () => {
  const { handler } = handlerCon();
  const r = res();
  await handler({ method: 'GET', headers: {}, body: {} }, r);
  assert.strictEqual(r.statusCode, 405);
});

test('firmaCloudinary firma los parámetros ordenados', () => {
  const firma = firmaCloudinary({ timestamp: 1000, folder: 'particulares' }, 'secret');
  const esperada = crypto.createHash('sha1').update('folder=particulares&timestamp=1000' + 'secret').digest('hex');
  assert.strictEqual(firma, esperada);
});

test('validarDatos normaliza el teléfono y resuelve la categoría', () => {
  const r = validarDatos(cuerpo(), CONFIG);
  assert.strictEqual(r.ok, true, (r.errores || []).join(' '));
  assert.strictEqual(r.datos.telefono, '5355551234');
  assert.strictEqual(r.datos.catId, 'hogar');
  assert.strictEqual(r.datos.cat, 'Hogar');
});

test('validarDatos acepta la categoría por nombre', () => {
  const r = validarDatos(cuerpo({ cat: 'Ropa' }), CONFIG);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.datos.catId, 'ropa');
});
