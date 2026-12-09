// test/particularesVitrina.test.js — la vitrina lee particulares.json y no el spike.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'particulares.html'), 'utf8');
const js = fs.readFileSync(path.join(RAIZ, 'particulares-vitrina.js'), 'utf8');
const css = fs.readFileSync(path.join(RAIZ, 'particulares-vitrina.css'), 'utf8');
const index = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const vercel = fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8');
const redirects = fs.readFileSync(path.join(RAIZ, '_redirects'), 'utf8');

test('/particulares abre la vitrina', () => {
  assert.match(vercel, /"source": "\/particulares", "destination": "\/particulares\.html"/);
  assert.match(redirects, /^\/particulares\s+\/particulares\.html\s+200/m);
});

test('la vitrina carga sus archivos y no el CSS del formulario', () => {
  assert.match(html, /href="\/particulares-vitrina\.css"/);
  assert.match(html, /src="\/particulares-vitrina\.js"/);
  assert.match(html, /id="grid"/);
  assert.match(html, /id="pedido-form"/);
  assert.ok(css.length > 1000);
});

test('la vitrina lee particulares.json y el catálogo, no el JSON del spike', () => {
  assert.match(js, /fetch\('\/particulares\.json'/);
  assert.match(js, /fetch\('\/catalogo\.json'/);
  assert.strictEqual(js.includes('/api/publico'), false);
  assert.strictEqual(js.includes('spike'), false);
});

test('la vitrina respeta la bandera activo y no pinta anuncios si está apagada', () => {
  assert.match(js, /datos\.activo === true/);
  assert.match(js, /Marketplace apagado/);
});

test('la vitrina manda el pedido al API y pide la zona', () => {
  assert.match(js, /fetch\('\/api\/pedido-particular'/);
  assert.match(js, /p-zona/);
  assert.match(js, /zonasMensajeria/);
  assert.match(js, /estado\.ref/);
  assert.match(html, /id="p-zona"/);
  assert.strictEqual(js.includes('api.whatsapp.com/send'), false);
  assert.strictEqual(html.includes('ok-enlace'), false);
});

test('el HTML no dice que sea un spike ni un pedido de prueba', () => {
  assert.strictEqual(html.toLowerCase().includes('spike'), false);
  assert.strictEqual(html.includes('pedido de prueba'), false);
  assert.strictEqual(html.includes('no se crea ningún pedido'), false);
});

test('la portada de la tienda enlaza la vitrina', () => {
  assert.match(index, /href="\/particulares"/);
  assert.match(index, /href="\/vende"/);
});

test('la vitrina y los negocios muestran el logo y el acceso directo', () => {
  assert.match(html, /class="marca-logo"/);
  assert.match(html, /src="\/logo-3b\.png"/);
  for (const nombre of ['index.html', 'taxi.html', 'electripower.html', 'delmar.html']) {
    const pagina = fs.readFileSync(path.join(RAIZ, nombre), 'utf8');
    assert.match(pagina, /particulares-acceso\.css/, nombre);
    assert.match(pagina, /particulares-acceso\.js/, nombre);
    assert.match(pagina, /class="banda-particulares"/, nombre);
    assert.match(pagina, /href="\/particulares"/, nombre);
    assert.match(pagina, /logo-3b\.png/, nombre);
  }
  assert.ok(fs.existsSync(path.join(RAIZ, 'particulares-acceso.css')));
  assert.ok(fs.existsSync(path.join(RAIZ, 'particulares-acceso.js')));
});

test('el acceso conserva el ref del gestor', () => {
  const acceso = fs.readFileSync(path.join(RAIZ, 'particulares-acceso.js'), 'utf8');
  assert.match(acceso, /get\('ref'\)/);
  assert.match(acceso, /\/particulares\?ref=/);
});

test('particulares-vitrina.js compila (sin ejecutarlo)', () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'particulares-vitrina.js' }));
});
