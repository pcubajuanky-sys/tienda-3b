const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const vitrinas = JSON.parse(fs.readFileSync(path.join(raiz, 'vitrinas.json'), 'utf8'));
const catalogo = JSON.parse(fs.readFileSync(path.join(raiz, 'catalogo.json'), 'utf8'));
const app = fs.readFileSync(path.join(raiz, 'app.js'), 'utf8');
const vercel = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));

function slug(s) {
  return String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

test('cada vitrina de categoría corresponde a una categoría real del catálogo', () => {
  const nombres = new Set((catalogo.categorias || []).map((c) => c.n));
  for (const [s, c] of Object.entries(vitrinas.categorias || {})) {
    assert.strictEqual(slug(c.nombre), s, `slug ${s} vs ${c.nombre}`);
    assert.ok(nombres.has(c.nombre), `categoría inexistente: ${c.nombre}`);
    assert.ok(c.h1 && c.titulo && c.descripcion, `faltan textos en ${s}`);
  }
});

test('las vitrinas de colección y ofertas apuntan a datos reales', () => {
  const cols = new Set((catalogo.colecciones || []).map((c) => c.id));
  for (const [s, v] of Object.entries(vitrinas.vitrinas || {})) {
    assert.ok(v.h1 && v.titulo, `faltan textos en ${s}`);
    if (v.tipo === 'coleccion') assert.ok(cols.has(v.id), `colección inexistente: ${v.id}`);
    else assert.strictEqual(v.tipo, 'oferta');
  }
});

test('la app carga vitrinas.json, aplica la ruta y usa el filtro de colección', () => {
  assert.match(app, /fetch\('vitrinas\.json/);
  assert.match(app, /function aplicarRutaVitrina/);
  assert.match(app, /function renderVitrina/);
  assert.match(app, /function irACategoria/);
  assert.match(app, /filtroColeccion/);
  assert.match(app, /body\.classList\.add\('modo-vitrina'\)/);
});

test('el CTA Ver productos no se pierde por <base href="/">', () => {
  assert.match(app, /function rutaVitrinaActual\(\)/);
  assert.match(app, /href="' \+ rutaVitrinaActual\(\) \+ '#grid"/);
  assert.doesNotMatch(app, /href="#grid"/, 'con <base href="/"> un hash suelto manda a la portada');
  assert.match(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), /<base href="\/">/);
});

test('volver/cerrar vitrina y cambiar de categoría navegan sin recargar', () => {
  assert.match(app, /function navegarRuta\(/);
  assert.match(app, /function sincronizarRuta\(/);
  assert.match(app, /function aplicarInicio\(/);
  assert.match(app, /function volverATienda\(/);
  assert.match(app, /id="vitrina-cerrar"/);
  assert.match(app, /aria-label="Cerrar vitrina y volver a la tienda"/);
  assert.match(app, /data-vitrina-volver/);
  assert.match(app, /history\.pushState\(\{ capas: \[\] \}, '', ruta\)/);
  assert.match(app, /sincronizarRuta\(\);/);
  assert.match(app, /navegarRuta\(url, 'c'/);
  assert.doesNotMatch(app, /if \(url\) location\.href = url/, 'irACategoria ya no debe recargar');
});

test('compartir vitrina es discreto, accesible y con aviso temporal', () => {
  const css = fs.readFileSync(path.join(raiz, 'vitrinas.css'), 'utf8');
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  assert.match(app, /class="vitrina-icon-btn"[^>]*id="vitrina-compartir"[^>]*aria-label="Compartir vitrina"/);
  assert.match(app, /class="vitrina-icon-btn"[^>]*id="vitrina-copiar"[^>]*aria-label="Copiar enlace de la vitrina"/);
  assert.match(app, /function avisoVitrina/);
  assert.match(app, /avisoVitrina\('Enlace copiado'\)/);
  assert.doesNotMatch(app, /vitrina-nota/, 'no debe quedar la nota fija con la URL');
  assert.match(app, /btn-contraste/, 'el CTA usa el botón de portada, no el primario genérico');
  assert.match(css, /\.vitrina-icon-btn\s*\{[^}]*width:\s*44px/s, 'los iconos deben tener objetivo táctil de 44px');
  assert.match(css, /\.vitrina-toast/);
  assert.match(css, /var\(--hero-1\)/, 'el hero debe usar los tonos de la portada');
  assert.ok(sw.includes("'/vitrinas.css'"), 'vitrinas.css debe estar en el precache');
  assert.ok(sw.includes("'/vitrinas.json'"), 'vitrinas.json debe estar en el precache');
});

test('todas las categorias del catalogo tienen su vitrina y responden', () => {
  const nombres = (catalogo.categorias || []).map((c) => c.n);
  assert.strictEqual(nombres.length, 22);
  assert.strictEqual(Object.keys(vitrinas.categorias || {}).length, 22);
  assert.strictEqual(Object.keys(vitrinas.vitrinas || {}).length, 3);
  const titulos = new Set();
  const handler = require(path.join(raiz, 'api', 'producto.js'));
  for (const n of nombres) {
    const s = slug(n);
    const c = vitrinas.categorias[s];
    assert.ok(c, `falta la vitrina de ${n} (${s})`);
    assert.strictEqual(c.nombre, n);
    assert.ok(c.h1 && c.titulo && c.descripcion && c.intro, `textos incompletos en ${s}`);
    assert.ok(!titulos.has(c.titulo), `título repetido en ${s}`);
    titulos.add(c.titulo);
    let out = '', status = 200, loc = '';
    const res = {
      set statusCode(v) { status = v; }, get statusCode() { return status; },
      setHeader(k, v) { if (k === 'Location') loc = v; },
      end(x) { out = x || ''; },
    };
    handler({ query: { tipo: 'c', slug: s } }, res);
    assert.strictEqual(status, 200, `/${s} debería responder 200 (loc=${loc})`);
    assert.ok(out.includes('<title>' + c.titulo + '</title>'), `título SEO de ${s}`);
    assert.ok(out.includes('rel="canonical" href="https://www.3bqba.com/c/' + s + '"'), `canonical de ${s}`);
  }
});

test('vercel y _redirects enrutan /c y /v a la funcion existente api/producto', () => {
  const rewrites = (vercel.rewrites || []).map((r) => r.source);
  assert.ok(rewrites.includes('/c/:slug'));
  assert.ok(rewrites.includes('/v/:slug'));
  const c = (vercel.rewrites || []).find((r) => r.source === '/c/:slug');
  assert.strictEqual(c.destination, '/api/producto?tipo=c&slug=:slug');
  assert.ok(!vercel.functions['api/vitrina.js'], 'no debe haber una función nueva: Vercel tiene tope');
  assert.match(vercel.functions['api/producto.js'].includeFiles, /vitrinas\.json/);
});

test('api/producto atiende las vitrinas con SEO y OG', () => {
  const handler = require(path.join(raiz, 'api', 'producto.js'));
  function pedir(q) {
    let out = '', status = 200, loc = '';
    const headers = {};
    const res = {
      set statusCode(v) { status = v; }, get statusCode() { return status; },
      setHeader(k, v) { headers[k] = v; if (k === 'Location') loc = v; },
      end(s) { out = s || ''; },
    };
    handler({ query: q }, res);
    return { out, status, loc };
  }
  const barberia = pedir({ tipo: 'c', slug: 'barberia', ref: 'abc123' });
  assert.strictEqual(barberia.status, 200);
  assert.match(barberia.out, /<title>Barbería en 3B/);
  assert.match(barberia.out, /<link rel="canonical" href="https:\/\/www\.3bqba\.com\/c\/barberia\?ref=ABC123">/);
  assert.match(barberia.out, /<meta property="og:image" content="https:\/\//);
  assert.match(barberia.out, /"@type":"CollectionPage"/);

  const regalos = pedir({ tipo: 'v', slug: 'regalos' });
  assert.strictEqual(regalos.status, 200);
  assert.match(regalos.out, /<title>Regalos en 3B/);
  assert.match(regalos.out, /3bqba\.com\/v\/regalos/);

  const malo = pedir({ tipo: 'c', slug: 'no-existe' });
  assert.strictEqual(malo.status, 302);
  assert.strictEqual(malo.loc, '/');
});
