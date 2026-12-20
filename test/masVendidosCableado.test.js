// test/masVendidosCableado.test.js
// La fila de más vendidos dejó de ser una marca manual (`destacado`): Stock+ publica
// `masVendidos` con las ventas reales de los últimos 30 días y la tienda lo consume.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

test('la tienda pinta los más vendidos desde el ranking de Stock+, no desde destacado', () => {
  const app = leer('app.js');
  const html = leer('index.html');
  assert.match(html, /id="mv-titulo" class="mv-titulo">Los más vendidos</);
  assert.match(html, /id="seleccion-titulo" class="mv-titulo">Selección 3B</);
  assert.ok(app.includes('Array.isArray(CAT && CAT.masVendidos)'));
  assert.ok(app.includes('itemsMasVendidos()'));
  assert.ok(!app.includes('⭐ MÁS VENDIDO'));
  assert.ok(!app.includes('(p) => p.destacado'));
});

test('Selección 3B sigue siendo la fila curada y la parrilla no duplica ninguna de las dos filas', () => {
  const app = leer('app.js');
  assert.ok(app.includes('function itemsSeleccion()'));
  assert.ok(app.includes('p.destacado && !p.espera'));
  assert.ok(app.includes('renderSeleccion();'));
  assert.ok(app.includes('[...itemsSeleccion(), ...itemsMasVendidos()]'));
});
