// test/analyticsCableado.test.js â€” analÃ­tica y botÃ³n de instalar conectados (2026-12-13).
// Se corre desde la raÃ­z con: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.join(__dirname, '..');
const leer = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');

test('las tres cÃ¡scaras cargan analytics.js antes de app.js', () => {
  for (const f of ['index.html', 'electripower.html', 'delmar.html']) {
    const h = leer(f);
    const a = h.indexOf('<script src="analytics.js"></script>');
    const app = h.indexOf('<script src="app.js"></script>');
    assert.ok(a >= 0 && app > a, f + ': analytics.js tiene que ir antes de app.js');
  }
});

test('el service worker cachea analytics.js y subiÃ³ la versiÃ³n', () => {
  const sw = leer('sw.js');
  assert.ok(sw.includes("'/analytics.js'"), 'falta analytics.js en ARMAZON');
  assert.ok(sw.includes("const CACHE = 'tienda-3b-v101'"));
});

test('app.js mide producto, carrito, checkout, bÃºsquedas y compartir', () => {
  const app = leer('app.js');
  for (const evento of ['producto_visto', 'agregar_carrito', 'abrir_carrito', 'pedido_whatsapp', 'busqueda_sin_resultados', 'compartir_foto', 'compartir_whatsapp', 'vendedor_ref']) {
    assert.ok(app.includes("metrica('" + evento + "'"), 'falta el evento ' + evento);
  }
});

test('el pie tiene el botÃ³n de instalar y escucha el instalador del navegador', () => {
  const app = leer('app.js');
  assert.ok(app.includes('id="pie-instalar"'));
  assert.ok(app.includes('beforeinstallprompt') && app.includes('appinstalled'));
  assert.ok(app.includes('pintarBotonInstalar()') && app.includes("instalar_pwa_click"));
});

test('analytics.js no usa cookies ni manda datos personales', () => {
  const a = leer('analytics.js');
  assert.ok(a.includes('window.va'), 'tiene que usar Vercel Analytics');
  assert.ok(!/document\.cookie|localStorage|telCliente|telefono/i.test(a), 'no debe tocar cookies ni datos personales');
});
