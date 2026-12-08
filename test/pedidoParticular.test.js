'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { crearHandler, validarPedido } = require('../api/pedido-particular');

const ENV = {
  PARTICULARES_REPO: 'dueno/cola',
  PARTICULARES_TOKEN: 'ghp_token',
};

function cuerpo(extra = {}) {
  return {
    codigo: 'ABCD',
    nombre: 'Ana',
    telefono: '+53 5555 9999',
    direccion: 'Calle 2 #3, Centro',
    zona: 'San Antonio',
    horario: 'En la tarde',
    nota: '',
    website: '',
    ...extra,
  };
}

function req(body, method = 'POST') {
  return {
    method,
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
    if (opciones.falla) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 201, json: async () => ({ content: { sha: 'x' } }) };
  };
  f.llamadas = llamadas;
  return f;
}

function handlerCon(opciones = {}) {
  const fake = opciones.fetch || fetchFalso(opciones);
  const handler = crearHandler({
    env: opciones.env || ENV,
    fetch: fake,
    ahora: opciones.ahora || (() => 1_800_000_000_000),
  });
  return { handler, fake };
}

test('un pedido válido encola y responde 202', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 202);
  const j = r.json();
  assert.strictEqual(j.ok, true);
  assert.ok(j.id);
  assert.strictEqual(fake.llamadas.length, 1);
  const url = fake.llamadas[0].url;
  assert.match(url, /pedidos-particulares/);
  const enviado = JSON.parse(Buffer.from(JSON.parse(fake.llamadas[0].init.body).content, 'base64').toString('utf8'));
  assert.strictEqual(enviado.tipo, 'pedido-particular');
  assert.strictEqual(enviado.datos.codigo, 'ABCD');
  assert.strictEqual(enviado.datos.telefono, '5355559999');
});

test('el honeypot se rechaza antes de encolar', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo({ website: 'spam' })), r);
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(fake.llamadas.length, 0);
});

test('valida los campos y el código', async () => {
  const { handler, fake } = handlerCon();
  const r = res();
  await handler(req(cuerpo({ codigo: '12', telefono: '123' })), r);
  assert.strictEqual(r.statusCode, 400);
  assert.ok(r.json().errores.length >= 2);
  assert.strictEqual(fake.llamadas.length, 0);
});

test('sin cola configurada responde 503', async () => {
  const { handler } = handlerCon({ env: {} });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 503);
});

test('si GitHub falla, 502 y no dice que se recibió', async () => {
  const { handler } = handlerCon({ falla: true });
  const r = res();
  await handler(req(cuerpo()), r);
  assert.strictEqual(r.statusCode, 502);
  assert.strictEqual(r.json().ok, false);
});

test('solo POST', async () => {
  const { handler } = handlerCon();
  const r = res();
  await handler(req(cuerpo(), 'GET'), r);
  assert.strictEqual(r.statusCode, 405);
});

test('el límite por IP devuelve 429', async () => {
  const { handler } = handlerCon();
  let ultimo;
  for (let i = 0; i < 21; i += 1) {
    ultimo = res();
    await handler(req(cuerpo()), ultimo);
  }
  assert.strictEqual(ultimo.statusCode, 429);
});

test('validarPedido acepta el ref del gestor', () => {
  const v = validarPedido(cuerpo({ ref: 'abc' }));
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.datos.ref, 'ABC');
  assert.strictEqual(validarPedido(cuerpo({ ref: 'a b' })).ok, false);
});

test('validarPedido normaliza el teléfono y el código', () => {
  const v = validarPedido(cuerpo({ codigo: ' abcd ', telefono: '+53 (5555) 99-99' }));
  assert.strictEqual(v.ok, true);
  assert.strictEqual(v.datos.codigo, 'ABCD');
  assert.strictEqual(v.datos.telefono, '5355559999');
  assert.strictEqual(validarPedido(null).ok, false);
});
