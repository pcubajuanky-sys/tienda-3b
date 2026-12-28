const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const catalogo = JSON.parse(fs.readFileSync(path.join(raiz, 'catalogo.json'), 'utf8'));
const app = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');

test('los productos con cats incluyen la principal, sin duplicados ni categorías de otro producto', () => {
  const conCats = (catalogo.items || []).filter((p) => Array.isArray(p.cats) && p.cats.length);
  assert.ok(conCats.length > 0, 'debe haber al menos un producto multicategoría publicado');
  const nombres = new Set((catalogo.categorias || []).map((c) => c.n));
  for (const p of conCats) {
    assert.ok(p.cats.includes(p.cat), `${p.name}: cats debe incluir la principal`);
    assert.strictEqual(new Set(p.cats).size, p.cats.length, `${p.name}: cats no debe repetir`);
    assert.ok(p.cats.length <= 3, `${p.name}: máximo 3 categorías`);
    for (const c of p.cats) assert.ok(nombres.has(c), `${p.name}: categoría desconocida ${c}`);
  }
});

test('la tienda usa cats para filtrar, contar y listar categorías', () => {
  assert.match(app, /function catsDe\(p\)/);
  assert.match(app, /catsDe\(p\)\.includes\(filtroCat\)/);
  assert.match(app, /function itemsDeCategoria\(catName\) \{\s*return \(CAT\.items \|\| \[\]\)\.filter\(\(p\) => catsDe\(p\)\.includes\(catName\)\)/);
  assert.match(app, /items\.filter\(\(p\) => catsDe\(p\)\.includes\(c\.n\)\)/);
});
