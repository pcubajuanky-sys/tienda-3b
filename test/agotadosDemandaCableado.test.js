// test/agotadosDemandaCableado.test.js — «Se agotaron» visible y aviso al cliente (2026-12-13).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const STOCK = path.join(RAIZ, '..', 'inventario-stockmas');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const leerStock = (f) => fs.readFileSync(path.join(STOCK, f), 'utf8');
const APP = leer('app.js');

test('las tres cáscaras tienen la tira de agotados', () => {
  for (const f of ['index.html', 'electripower.html', 'delmar.html']) {
    const h = leer(f);
    assert.ok(h.includes('id="agotados-demanda"'), f + ' no tiene la sección');
    assert.ok(h.includes('id="agotados-demanda-tira"'), f + ' no tiene la tira');
    assert.ok(h.includes('Se agotaron'), f + ' no tiene el título');
  }
});

test('renderAgotadosDemanda usa los agotados y muestra cuántos esperan', () => {
  const i = APP.indexOf('function renderAgotadosDemanda(');
  assert.ok(i >= 0);
  const c = APP.slice(i, APP.indexOf('\nfunction ', i + 1));
  assert.ok(c.includes('agotadosDeLaPagina()'));
  assert.ok(c.includes('a.esperando') && c.includes('esperando'));
  assert.ok(c.includes('data-agotado-demanda'));
  assert.ok(APP.includes('renderAgotadosDemanda();'), 'renderGrid no la pinta');
  assert.ok(APP.includes("getElementById('agotados-demanda-tira')"), 'falta el listener');
  assert.match(APP, /data-agotado-demanda[\s\S]{0,500}abrirAgotado\(a\)/);
});

test('Stock+ marca el aviso como automático y publica el conteo de espera', () => {
  const s = leerStock('server.js');
  const cat = leerStock('lib/catalogoWeb.js');
  assert.ok(s.includes('avisarVueltaAutomatico'), 'falta el aviso automático');
  assert.ok(s.includes('avisosVueltaEnviados'));
  assert.ok(s.includes('esperandoPorPid'));
  assert.ok(cat.includes('esperandoPorPid') || cat.includes('(opts || {}).esperando'));
  assert.ok(cat.includes('o.esperando'));
});
