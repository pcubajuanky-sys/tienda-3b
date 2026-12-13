// test/analytics.test.js — analítica: encola antes de que cargue y vacía cuando está lista.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function cargar() {
  const enviados = [];
  const timers = [];
  const sandbox = {
    window: null,
    location: { hostname: 'localhost' },
    document: {
      querySelector: () => null,
      createElement: () => ({ setAttribute() {}, onload: null, src: '', defer: false }),
      head: { appendChild() {} },
    },
    setInterval: (fn) => { timers.push(fn); return 1; },
    setTimeout: (fn) => { timers.push(fn); return 1; },
    console,
  };
  sandbox.window = {
    addEventListener() {},
    va: undefined,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'analytics.js'), 'utf8'), sandbox);
  return { T: sandbox.window.TiendaAnalytics, enviados, sandbox, timers };
}

test('los eventos se encolan si Vercel Analytics todavía no cargó', () => {
  const { T, enviados } = cargar();
  T.evento('producto_visto', { codigo: 'ABCD', tel: '5351234567', anidado: { no: 'pasa' } });
  assert.equal(T.cola.length, 1);
  assert.equal(T.cola[0].name, 'producto_visto');
  assert.equal(T.cola[0].data.codigo, 'ABCD');
  assert.equal(T.cola[0].data.tel, '5351234567');
  assert.equal(T.cola[0].data.anidado, undefined, 'no manda objetos anidados');
  assert.equal(enviados.length, 0);
});

test('cuando window.va está disponible, vacía la cola', () => {
  const { T, enviados, sandbox } = cargar();
  T.evento('agregar_carrito', { codigo: 'ABCD' });
  sandbox.window.va = (tipo, evt) => enviados.push({ tipo, evt });
  T.vaciar();
  assert.equal(T.cola.length, 0);
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].tipo, 'event');
  assert.equal(enviados[0].evt.name, 'agregar_carrito');
});

test('un evento inválido no rompe la tienda', () => {
  const { T } = cargar();
  assert.doesNotThrow(() => T.evento('x', null));
  assert.doesNotThrow(() => T.evento('', {}));
});
