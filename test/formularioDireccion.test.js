// test/formularioDireccion.test.js â€” el formulario de entrega pide calle, nÃºmero y entrecalles
// (2026-12-02). Antes era un solo campo libre y la clienta se saltaba el nÃºmero y las entrecalles.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const PAGINAS = ['index.html', 'electripower.html', 'delmar.html'];
const IDS = ['c-dir-calle', 'c-dir-num', 'c-dir-entre', 'c-dir-sin-entre', 'c-dir-ref'];

test('las tres pÃ¡ginas traen los campos nuevos y ya no el campo libre c-dir', () => {
  for (const f of PAGINAS) {
    const h = leer(f);
    for (const id of IDS) assert.ok(h.includes(`id="${id}"`), f + ': falta ' + id);
    assert.ok(!h.includes('id="c-dir"'), f + ': el campo libre viejo no puede quedarse');
    for (const err of ['err-dir-calle', 'err-dir-num', 'err-dir-entre', 'err-dir-ref']) {
      assert.ok(h.includes(`id="${err}"`), f + ': falta ' + err);
    }
    assert.ok(h.includes('id="c-dir-num"') && !/id="c-dir-num"[^>]*inputmode="numeric"/.test(h), f + ': el NÃºmero no puede forzar teclado numÃ©rico (hay que poder escribir S/N)');
    assert.ok(h.includes('No las sÃ© / no tiene entrecalles'), f);
  }
});

test('app.js compone y valida la direcciÃ³n con Direcciones (nada de c-dir)', () => {
  const app = leer('app.js');
  assert.ok(app.includes('window.Direcciones.validar('));
  assert.ok(app.includes('window.Direcciones.partir('));
  assert.ok(app.includes("document.getElementById('c-dir-sin-entre')"));
  assert.ok(app.includes('engancharDireccion();'));
  assert.ok(!app.includes("getElementById('c-dir')"), 'quedÃ³ una lectura del campo viejo');
});

test('la libreta guarda la lÃ­nea compuesta y el mensaje sigue mandando `DirecciÃ³n:`', () => {
  const app = leer('app.js');
  assert.ok(app.includes('`DirecciÃ³n: ${dir}`'));
  assert.ok(app.includes('dir: dir, horario: horario'));
});

test('el service worker sube la versiÃ³n para que el formulario nuevo llegue a los mÃ³viles', () => {
  const sw = leer('sw.js');
  assert.ok(/tienda-3b-v91/.test(sw), 'hay que subir CACHE al cambiar HTML/CSS/JS');
  assert.ok(sw.includes("'/direcciones.js'"));
});
