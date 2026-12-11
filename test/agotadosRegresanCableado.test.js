// test/agotadosRegresanCableado.test.js — la sección «Agotados que regresan» está conectada.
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
    assert.ok(h.includes('id="agotados-regresan"'), f + ' no tiene la sección');
    assert.ok(h.includes('id="agotados-regresan-tira"'), f + ' no tiene la tira');
    assert.ok(h.includes('Agotados que regresan'), f + ' no tiene el título');
  }
});

test('renderAgotadosRegresan usa los agotados de la página y el mismo formato compacto', () => {
  const c = cuerpo('renderAgotadosRegresan');
  assert.ok(c.includes('agotadosDeLaPagina()'), 'tiene que usar los agotados de esta página');
  assert.ok(c.includes('completar-card'), 'tiene que reusar la tarjeta compacta');
  assert.ok(c.includes('data-agotado-regresa'), 'falta el dato para abrir el aviso');
  assert.ok(c.includes('rel-nom') && c.includes('rel-precio'), 'mismo formato que recientes/nuevos');
});

test('renderGrid pinta la sección y el clic abre el aviso de agotado', () => {
  assert.ok(cuerpo('renderGrid').includes('renderAgotadosRegresan();'), 'renderGrid no la pinta');
  assert.ok(APP.includes("getElementById('agotados-regresan-tira')"), 'falta el listener de la tira');
  assert.match(APP, /data-agotado-regresa[\s\S]{0,500}abrirAgotado\(a\)/, 'el clic debe abrir abrirAgotado');
});
