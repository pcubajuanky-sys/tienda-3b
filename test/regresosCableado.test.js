// test/regresosCableado.test.js — la sección «Productos que regresan» está conectada.
// Se corre desde la raíz del repo con: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(RAIZ, 'app.js'), 'utf8');

function cuerpo(nombre) {
  const i = APP.indexOf('function ' + nombre + '(');
  assert.ok(i >= 0, 'no existe function ' + nombre);
  const sig = APP.indexOf('\nfunction ', i + 1);
  return APP.slice(i, sig < 0 ? undefined : sig);
}

test('las tres cáscaras tienen la sección y su tira', () => {
  for (const f of ['index.html', 'electripower.html', 'delmar.html']) {
    const h = fs.readFileSync(path.join(RAIZ, f), 'utf8');
    assert.ok(h.includes('id="regresos"'), f + ' no tiene la sección');
    assert.ok(h.includes('id="regresos-tira"'), f + ' no tiene la tira');
    assert.ok(h.includes('Productos que regresan'), f + ' no tiene el título');
  }
});

test('renderRegresos usa los productos con `regreso` y el mismo formato compacto', () => {
  const c = cuerpo('renderRegresos');
  assert.ok(c.includes('p.regreso'), 'tiene que usar el dato regreso de Stock+');
  assert.ok(c.includes('CAT.items'), 'sale del catálogo publicado');
  assert.ok(c.includes('completar-card'), 'tiene que reusar la tarjeta compacta');
  assert.ok(c.includes('data-regreso'), 'falta el dato para abrir el detalle');
  assert.ok(c.includes('rel-nom') && c.includes('rel-precio') && c.includes('precioCorto'), 'mismo formato que recientes/nuevos');
});

test('renderGrid pinta la sección y el clic abre el detalle del producto', () => {
  assert.ok(cuerpo('renderGrid').includes('renderRegresos();'), 'renderGrid no la pinta');
  assert.ok(APP.includes("getElementById('regresos-tira')"), 'falta el listener de la tira');
  assert.match(APP, /data-regreso[\s\S]{0,300}abrirDetalle\(b\.dataset\.regreso\)/, 'el clic debe abrir el detalle');
});
