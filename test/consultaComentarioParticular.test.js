'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { crearHandler: crearConsulta, validarConsulta } = require('../api/consulta-particular');
const { crearHandler: crearComentario, validarComentario } = require('../api/_comentario-particular');

const ENV = { PARTICULARES_REPO: 'dueno/cola', PARTICULARES_TOKEN: 'ghp_token' };

function req(body, extra = {}) {
  return {
    method: 'POST',
    headers: { 'x-forwarded-for': '1.2.3.4', 'user-agent': 'test', ...extra },
    socket: { remoteAddress: '1.2.3.4' },
    body,
  };
}
function res() {
  const r = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { r.headers[String(k).toLowerCase()] = v; }, end(t) { r.body = t; }, json() { return JSON.parse(r.body); } };
  return r;
}
function fetchFalso() {
  const llamadas = [];
  const f = async (url, init = {}) => { llamadas.push({ url, init }); return { ok: true, status: 201, json: async () => ({}) }; };
  f.llamadas = llamadas;
  return f;
}

test('consulta válida: encola en consultas-particulares y responde 202', async () => {
  const fake = fetchFalso();
  const handler = crearConsulta({ env: ENV, fetch: fake, ahora: () => 1_800_000_000_000 });
  const r = res();
  await handler(req({ codigo: 'VW92', nombre: 'Ana', telefono: '+53 5555 1234', nota: '¿De pollo?', website: '' }), r);
  assert.strictEqual(r.statusCode, 202);
  assert.strictEqual(fake.llamadas.length, 1);
  assert.match(fake.llamadas[0].url, /consultas-particulares/);
  const enviado = JSON.parse(Buffer.from(JSON.parse(fake.llamadas[0].init.body).content, 'base64').toString('utf8'));
  assert.strictEqual(enviado.tipo, 'consulta-particular');
  assert.strictEqual(enviado.datos.codigo, 'VW92');
  assert.strictEqual(enviado.datos.telefono, '5355551234');
  assert.strictEqual(enviado.datos.direccion, undefined);
});

test('consulta con honeypot o datos inválidos no encola', async () => {
  const fake = fetchFalso();
  const handler = crearConsulta({ env: ENV, fetch: fake, ahora: () => 1 });
  let r = res();
  await handler(req({ codigo: 'VW92', nombre: 'Ana', telefono: '+53 5555 1234', website: 'spam' }), r);
  assert.strictEqual(r.statusCode, 400);
  r = res();
  await handler(req({ codigo: 'VW92', nombre: 'A', telefono: '1' }), r);
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(fake.llamadas.length, 0);
  assert.strictEqual(validarConsulta({ codigo: 'VW92', nombre: 'Ana', telefono: '55551234' }).ok, true);
});

test('comentario válido: encola en comentarios-particulares y responde 202', async () => {
  const fake = fetchFalso();
  const handler = crearComentario({ env: ENV, fetch: fake, ahora: () => 1_800_000_000_000 });
  const r = res();
  await handler(req({ codigo: 'VW92', nombre: 'Luis', texto: '¿Son de pollo?', website: '' }), r);
  assert.strictEqual(r.statusCode, 202);
  assert.match(fake.llamadas[0].url, /comentarios-particulares/);
  const enviado = JSON.parse(Buffer.from(JSON.parse(fake.llamadas[0].init.body).content, 'base64').toString('utf8'));
  assert.strictEqual(enviado.tipo, 'comentario-particular');
  assert.strictEqual(enviado.datos.texto, '¿Son de pollo?');
});

test('comentario inválido o vacío se rechaza', () => {
  assert.strictEqual(validarComentario({ codigo: 'VW92', nombre: 'Luis', texto: 'x' }).ok, false);
  assert.strictEqual(validarComentario({ codigo: 'VW92', nombre: 'Luis', texto: 'Pregunta' }).ok, true);
});

test('el límite por IP frena la ráfaga de consultas', async () => {
  const fake = fetchFalso();
  const handler = crearConsulta({ env: ENV, fetch: fake, ahora: () => 1_800_000_000_000 });
  const body = { codigo: 'VW92', nombre: 'Ana', telefono: '+53 5555 1234' };
  let ultimo = null;
  for (let i = 0; i < 9; i += 1) {
    ultimo = res();
    await handler(req(body), ultimo);
  }
  assert.strictEqual(ultimo.statusCode, 429);
  assert.strictEqual(fake.llamadas.length, 8);
});
