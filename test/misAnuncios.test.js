'use strict';
const test = require('node:test');
const assert = require('node:assert');
const auth = require('../api/_mercaditoAuth');

const ENV = { PARTICULARES_TOKEN: 'token-privado' };

test('la sesión de Mis anuncios firma y expira', () => {
  const token = auth.crearSesion('abc123', ENV, 1000);
  assert.deepStrictEqual(auth.leerSesion(token, ENV, 1000), {
    hash: 'abc123',
    exp: 1000 + 30 * 24 * 60 * 60 * 1000,
  });
  assert.strictEqual(auth.leerSesion(token, ENV, 1000 + 31 * 24 * 60 * 60 * 1000), null);
  assert.strictEqual(auth.leerSesion(`${token}x`, ENV, 1000), null);
});

test('el teléfono y la clave se normalizan y comparan', () => {
  assert.strictEqual(auth.normalizarTelefono('5555-1234'), '5355551234');
  const hash = auth.hashClave('1234', 'sal');
  assert.ok(auth.iguales(hash, auth.hashClave('1234', 'sal')));
  assert.strictEqual(auth.iguales(hash, auth.hashClave('4321', 'sal')), false);
});

test('la cookie es HttpOnly, Secure y SameSite Lax', () => {
  const c = auth.cookieSesion('abc', true);
  assert.match(c, /HttpOnly/);
  assert.match(c, /Secure/);
  assert.match(c, /SameSite=Lax/);
  assert.match(c, /Max-Age=/);
});
