// test/combos.test.js — "Comprados juntos": combos curados, con stock real del catálogo
// y cableado en la ficha y el carrito (se corre desde la raíz con `node --test`).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const raiz = path.join(__dirname, '..');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(raiz, 'combos.js'), 'utf8'), sandbox);
const { COMBOS, disponibles, porId, paraProducto, paraCarrito } = sandbox.window.Combos;

const catalogo = JSON.parse(fs.readFileSync(path.join(raiz, 'catalogo.json'), 'utf8'));
const items = catalogo.items || [];

test('todos los combos son reales: códigos del catálogo, sin variantes y con precio', () => {
  assert.ok(COMBOS.length >= 10, 'deben quedar combos suficientes para varias categorías');
  const mapa = new Map(items.map((p) => [p.codigo, p]));
  const vistos = new Set();
  for (const c of COMBOS) {
    assert.ok(c.id && c.titulo, 'combo con id y título');
    assert.ok(c.codigos.length >= 2 && c.codigos.length <= 3, c.id + ': 2 o 3 productos');
    assert.strictEqual(new Set(c.codigos).size, c.codigos.length, c.id + ': códigos repetidos');
    assert.ok(!vistos.has(c.id), 'id repetido: ' + c.id);
    vistos.add(c.id);
    for (const cod of c.codigos) {
      const p = mapa.get(cod);
      assert.ok(p, c.id + ': código inexistente en el catálogo: ' + cod);
      assert.ok(!p.variantes, c.id + ': ' + cod + ' tiene variantes y no se puede añadir de un toque');
      assert.ok(!p.espera && !p.envioAparte, c.id + ': ' + cod + ' no es sumable');
      assert.ok(Number(p.precioCUP) > 0, c.id + ': ' + cod + ' sin precio CUP');
    }
  }
  assert.strictEqual(disponibles(items).length, COMBOS.length, 'todos los combos deben estar disponibles hoy');
});

test('en la ficha: el combo contiene el producto abierto y no lo repite en faltan', () => {
  const r = paraProducto('Z9ND', items);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].combo.id, 'basicos-invisibles');
  assert.strictEqual(r[0].actual.codigo, 'Z9ND');
  assert.strictEqual(r[0].faltan.map((p) => p.codigo).join(','), '4A9Y,YL97');
  assert.strictEqual(paraProducto('NOEXISTE', items).length, 0);
  assert.strictEqual(paraProducto('', items).length, 0);
});

test('en el carrito: ofrece el combo si falta alguno y lo calla si ya está completo', () => {
  const uno = paraCarrito(['Z9ND'], items);
  assert.strictEqual(uno.length, 1);
  assert.strictEqual(uno[0].combo.id, 'basicos-invisibles');
  assert.strictEqual(uno[0].faltan.map((p) => p.codigo).join(','), '4A9Y,YL97');

  const dos = paraCarrito(['Z9ND', '4A9Y'], items);
  assert.strictEqual(dos[0].faltan.map((p) => p.codigo).join(','), 'YL97');

  assert.strictEqual(paraCarrito(['Z9ND', '4A9Y', 'YL97'], items).length, 0, 'completo: no hay nada que ofrecer');
  assert.strictEqual(paraCarrito([], items).length, 0);
  assert.strictEqual(paraCarrito(['NOEXISTE'], items).length, 0);
});

test('si un producto del combo se agota o pasa a variantes, el combo desaparece entero', () => {
  const sin = items.filter((p) => p.codigo !== 'YL97');
  assert.strictEqual(paraCarrito(['Z9ND'], sin).length, 0);
  const conVar = items.map((p) => (p.codigo === 'YL97' ? { ...p, variantes: { ejes: ['Color'] } } : p));
  assert.strictEqual(paraCarrito(['Z9ND'], conVar).length, 0);
  assert.strictEqual(porId('basicos-invisibles').titulo, 'Básicos invisibles');
  assert.strictEqual(porId('no-existe'), null);
});

test('la vieja tira de "completa el envío" fue sustituida en las tres páginas y en el SW', () => {
  const app = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  assert.match(app, /function pintarCombos\(/);
  assert.match(app, /function combosCarritoHtml\(/);
  assert.match(app, /function addComboAlCarrito\(/);
  assert.match(app, /data-combo-add/);
  assert.match(app, /window\.Combos\.paraCarrito/);
  assert.doesNotMatch(app, /window\.Completar|Añade uno de estos y la mensajería te sale gratis/);
  for (const pagina of ['index.html', 'electripower.html', 'delmar.html']) {
    const html = fs.readFileSync(path.join(raiz, pagina), 'utf8');
    assert.ok(html.includes('src="combos.js"'), pagina + ' no carga combos.js');
    assert.ok(!html.includes('completar.js'), pagina + ' todavía carga completar.js');
    assert.ok(html.includes('id="modal-combos"'), pagina + ' sin sección Comprados juntos');
  }
  for (const pagina of ['index.html', 'delmar.html']) {
    const html = fs.readFileSync(path.join(raiz, pagina), 'utf8');
    assert.ok(html.includes('id="combos-envio"'), pagina + ' sin combos en el carrito');
    assert.ok(html.includes('id="lateral-combos"'), pagina + ' sin combos en el lateral');
  }
  assert.ok(sw.includes("'/combos.js'"));
  assert.ok(!sw.includes("'/completar.js'"));
  assert.ok(sw.includes("tienda-3b-v101"));
});
