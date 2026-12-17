// test/vendeCableado.test.js — el alta web está cableada y sin preset unsigned.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');
const vercel = fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8');
const headers = fs.readFileSync(path.join(RAIZ, '_headers'), 'utf8');
const redirects = fs.readFileSync(path.join(RAIZ, '_redirects'), 'utf8');
const html = fs.readFileSync(path.join(RAIZ, 'vende.html'), 'utf8');
const js = fs.readFileSync(path.join(RAIZ, 'particulares.js'), 'utf8');
const api = fs.readFileSync(path.join(RAIZ, 'api', 'vende.js'), 'utf8');
const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vende-config.json'), 'utf8'));

test('/vende abre el formulario, no la portada', () => {
  assert.match(vercel, /"source": "\/vende", "destination": "\/vende\.html"/);
  assert.match(redirects, /^\/vende\s+\/vende\.html\s+200/m);
});

test('api/vende.js incluye su configuración en el despliegue', () => {
  assert.match(vercel, /"api\/vende\.js": \{ "includeFiles": "vende-config\.json" \}/);
});

test('la CSP ya no permite Turnstile ni scripts inline', () => {
  for (const texto of [vercel, headers]) {
    assert.strictEqual(texto.includes('challenges.cloudflare.com'), false, 'Turnstile se retiró');
    assert.match(texto, /script-src 'self'/);
    assert.strictEqual(texto.includes('unsafe-hashes'), false);
    assert.match(texto, /object-src 'none'/);
  }
});

test('el formulario carga sus archivos y no depende de Turnstile', () => {
  assert.match(html, /<form id="formulario"/);
  assert.match(html, /href="\/particulares\.css"/);
  assert.match(html, /src="\/particulares\.js(\?[^"]*)?"/);
  assert.strictEqual(html.includes('turnstile'), false);
  assert.match(html, /No necesitas resolver ningún captcha/);
  assert.match(html, /id="fotos"/);
});

test('el JS del formulario habla con el API y lee la configuración', () => {
  assert.match(js, /fetch\('\/api\/vende'/);
  assert.match(js, /fetch\('\/vende-config\.json'/);
  assert.match(js, /prepararFoto/);
  assert.match(html, /id="cantidad"/);
  assert.match(html, /name="estado" value="nuevo"/);
  assert.match(html, /name="estado" value="usado"/);
  assert.match(js, /input\[name="estado"\]:checked/);
  assert.match(js, /cantidad: datos\.cantidad/);
  assert.match(js, /cantidad: Number\(\$\('cantidad'\)\.value\)/);
  assert.match(js, /toDataURL\('image\/jpeg'/);
});

test('el API firma Cloudinary y no usa un preset unsigned', () => {
  assert.match(api, /firmaCloudinary/);
  assert.match(api, /createHash\('sha1'\)/);
  assert.strictEqual(api.includes('CLOUDINARY_UPLOAD_PRESET'), false);
  assert.strictEqual(api.includes('upload_preset'), false);
});

test('la configuración tiene las categorías y el máximo de fotos', () => {
  assert.ok(Array.isArray(config.categorias));
  assert.ok(config.categorias.length >= 11);
  assert.ok(config.categorias.some((c) => c.id === 'comida-elaborada'));
  assert.ok(config.categorias.some((c) => c.id === 'comida-sin-elaborar'));
  assert.strictEqual(config.maxFotos, 4);
  assert.strictEqual(config.recogidaCUP, 150);
  assert.strictEqual(typeof config.activo, 'boolean');
});

test('el formulario explica lo que recibe el vendedor y lo calcula', () => {
  assert.match(html, /id="calc-recibe"/);
  assert.match(html, /id="calc-comision"/);
  assert.match(html, /id="calc-recogida"/);
  assert.match(js, /calcularRecibes/);
  assert.match(js, /comisionPct/);
  assert.match(js, /recogidaCUP/);
});

test('particulares.js compila (sin ejecutarlo)', () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'particulares.js' }));
});
