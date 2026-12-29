// test/particularesVitrina.test.js — la vitrina lee particulares.json y no el spike.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const RAIZ = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(RAIZ, 'mercadito.html'), 'utf8');
const js = fs.readFileSync(path.join(RAIZ, 'particulares-vitrina.js'), 'utf8');
const css = fs.readFileSync(path.join(RAIZ, 'particulares-vitrina.css'), 'utf8');
const index = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const vercel = fs.readFileSync(path.join(RAIZ, 'vercel.json'), 'utf8');
const redirects = fs.readFileSync(path.join(RAIZ, '_redirects'), 'utf8');

test('/mercadito abre la vitrina y /particulares queda como atajo', () => {
  assert.match(vercel, /"source": "\/mercadito", "destination": "\/mercadito\.html"/);
  assert.match(vercel, /"source": "\/mercadito\/mis-anuncios", "destination": "\/mis-anuncios\.html"/);
  assert.match(vercel, /"source": "\/particulares", "destination": "\/mercadito\.html"/);
  assert.match(redirects, /^\/mercadito\s+\/mercadito\.html\s+200/m);
  assert.match(redirects, /^\/mercadito\/mis-anuncios\s+\/mis-anuncios\.html\s+200/m);
  assert.match(redirects, /^\/particulares\s+\/mercadito\.html\s+200/m);
});

test('la vitrina carga sus archivos y no el CSS del formulario', () => {
  assert.match(html, /href="\/particulares-vitrina\.css"/);
  assert.match(html, /src="\/particulares-vitrina\.js(\?[^"]*)?"/);
  assert.match(html, /id="grid"/);
  assert.match(html, /id="pedido-form"/);
  assert.ok(css.length > 1000);
});

test('el service worker refresca particulares.json desde la red', () => {
  const sw = fs.readFileSync(path.join(RAIZ, 'sw.js'), 'utf8');
  assert.match(sw, /const VITRINA = '\/particulares\.json'/);
  assert.match(sw, /url\.pathname === VITRINA/);
});

test('la vitrina lee particulares.json y el catálogo, no el JSON del spike', () => {
  assert.match(js, /fetch\('\/particulares\.json/);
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
  assert.match(js, /localStorage\.getItem\('ref'\)/);
  assert.match(html, /id="p-zona"/);
  assert.strictEqual(html.includes('ok-enlace'), false);
});

test('el HTML no dice que sea un spike ni un pedido de prueba', () => {
  assert.strictEqual(html.toLowerCase().includes('spike'), false);
  assert.strictEqual(html.includes('pedido de prueba'), false);
  assert.strictEqual(html.includes('no se crea ningún pedido'), false);
});

test('la portada de la tienda enlaza 3B Mercadito junto a Taxi', () => {
  assert.match(index, /href="\/mercadito"/);
  assert.match(index, /logo-mercadito\.png/);
  assert.match(index, /mundo-mercadito/);
  assert.match(index, /mercadito-ref\.js/);
  assert.match(index, /href="\/vende"/);
  assert.strictEqual(index.includes('particulares-acceso'), false);
  assert.strictEqual(fs.existsSync(path.join(RAIZ, 'particulares-acceso.css')), false);
  assert.strictEqual(fs.existsSync(path.join(RAIZ, 'particulares-acceso.js')), false);
  const ref = fs.readFileSync(path.join(RAIZ, 'mercadito-ref.js'), 'utf8');
  assert.match(ref, /get\('ref'\)/);
  assert.match(ref, /localStorage\.getItem\('ref'\)/);
  assert.match(ref, /\/mercadito\?ref=/);
});

test('Mis anuncios está arriba, al lado de Publicar, con el mismo botón', () => {
  assert.match(html, /class="btn-mini btn-mis"/);
  assert.match(html, /href="\/mercadito\/mis-anuncios"/);
  assert.match(html, /href="\/vende" class="btn-mini">Publicar/);
  assert.strictEqual(html.includes('Vende lo tuyo'), false);
  assert.match(css, /\.btn-mini\s*\{[^}]*display:\s*inline-flex/s);
  assert.match(css, /\.btn-mis\s*\{[^}]*display:\s*inline-flex/s);
  assert.match(css, /\.topnav\s*\{[^}]*flex-wrap:\s*nowrap/s);
  assert.strictEqual(/\.btn-mis\s*\{[^}]*background:/s.test(css), false, 'Mis anuncios debe heredar el botón de Publicar');
});

test('la vitrina usa el logo de 3B Mercadito', () => {
  assert.match(html, /class="marca-logo"/);
  assert.match(html, /src="\/logo-mercadito\.png"/);
  assert.match(html, /3B Mercadito/);
  assert.ok(fs.existsSync(path.join(RAIZ, 'logo-mercadito.png')));
});

test('la ficha se puede compartir a WhatsApp, Facebook, foto y enlace', () => {
  for (const id of ['compartir-foto', 'compartir-wa', 'compartir-fb', 'compartir-link', 'compartir-aviso']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(js, /navigator\.share/);
  assert.match(js, /wa\.me\/\?text=/);
  assert.match(js, /facebook\.com\/sharer\/sharer\.php/);
  assert.match(js, /mercadito\?codigo=/);
  assert.match(js, /estado\.grupoLink/);
  assert.strictEqual((html.match(/icono-marca/g) || []).length, 2, 'WhatsApp y Facebook llevan logo de marca');
  assert.match(css, /#compartir-wa\s*\{[^}]*background:/s);
  assert.match(css, /#compartir-fb\s*\{[^}]*background:/s);
  assert.match(css, /\.compartir-btn\s*\{[^}]*border-radius:\s*999px/s);
});

test('el pedido elige cantidad y respeta el stock disponible', () => {
  assert.match(html, /id="p-cantidad"/);
  assert.match(html, /id="p-stock"/);
  assert.match(html, /id="p-total"/);
  assert.match(js, /stockDisponible/);
  assert.match(js, /cantidad/);
  assert.match(js, /actualizarTotalPedido/);
});

test('el pedido usa los turnos reales de la tienda', () => {
  assert.match(html, /id="p-turno"/);
  assert.match(html, /entregas\.js/);
  assert.match(js, /pintarTurnos/);
  assert.match(js, /turnoClave/);
  assert.strictEqual(html.includes('id="p-horario"'), false);
});

test('la vitrina tiene filtros por zona, precio, estado y orden', () => {
  for (const id of ['f-zona', 'f-estado', 'f-min', 'f-max', 'f-orden']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  assert.match(js, /estado\.zona/);
  assert.match(js, /estado\.condicion/);
  assert.match(js, /precioCUP/);
  assert.match(js, /precio-asc/);
  assert.match(js, /limpiarFiltros/);
});

test('la vitrina guarda favoritos y los muestra en tarjeta y ficha', () => {
  assert.match(html, /id="btn-favoritos"/);
  assert.match(html, /id="fav-n"/);
  assert.match(html, /id="modal-fav"/);
  assert.match(js, /mercadito-favoritos/);
  assert.match(js, /localStorage/);
  assert.match(js, /card-fav/);
  assert.match(js, /data-fav/);
  assert.match(js, /alternarFavorito/);
  assert.match(css, /\.card-fav\s*\{/);
  assert.match(css, /\.filtros-merc\s*\{/);
});

test('la ficha y la tarjeta muestran Nuevo o Usado', () => {
  assert.match(js, /estado-sello/);
  assert.match(js, /estadoSello/);
  assert.match(js, /foto-sellos/);
  assert.match(css, /\.foto-sellos/);
  assert.match(css, /\.estado-sello\.nuevo/);
  assert.match(css, /\.estado-sello\.usado/);
});

test('la ficha muestra todas las fotos del anuncio', () => {
  assert.match(html, /id="foto-prev"/);
  assert.match(html, /id="foto-next"/);
  assert.match(html, /id="foto-miniaturas"/);
  assert.match(html, /id="foto-contador"/);
  assert.match(js, /function fotosDe/);
  assert.match(js, /function mostrarFoto/);
  assert.match(js, /data-foto-idx/);
  assert.match(js, /ArrowLeft/);
});

test('la galería se cierra con X y con el atrás del móvil', () => {
  assert.match(js, /history\.pushState/);
  assert.match(js, /addEventListener\('popstate'/);
  assert.match(js, /cerrarDetalle\(true\)/);
  assert.match(css, /\.modal-cerrar\s*\{[^}]*position:\s*fixed/s);
});

test('particulares-vitrina.js compila (sin ejecutarlo)', () => {
  assert.doesNotThrow(() => new vm.Script(js, { filename: 'particulares-vitrina.js' }));
});

test('la comisión de 3B es 5% y el total publicado con el gestor es 10%', () => {
  const vende = fs.readFileSync(path.join(RAIZ, 'vende.html'), 'utf8');
  const terminos = fs.readFileSync(path.join(RAIZ, 'terminos.html'), 'utf8');
  const publico = JSON.parse(fs.readFileSync(path.join(RAIZ, 'particulares.json'), 'utf8'));
  const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'vende-config.json'), 'utf8'));
  assert.strictEqual(publico.comisionPct, 5);
  assert.strictEqual(publico.gestorPct, 5);
  assert.strictEqual(config.comisionPct, 5);
  assert.match(html, /5% de servicio 3B \+ 5% del gestor/);
  assert.match(vende, /<strong>10%<\/strong> \(5% de servicio 3B \+ 5% del gestor\)/);
  assert.match(terminos, /<strong>10%<\/strong> del precio: 5% de servicio de 3B y 5% del gestor/);
  assert.strictEqual(html.includes('15%'), false);
  assert.strictEqual(vende.includes('15%'), false);
  assert.strictEqual(terminos.includes('15%'), false);
});

test('la vitrina avisa que 3B no vende ni conoce el estado del artículo', () => {
  assert.match(html, /No conocemos el estado real de los artículos/);
  assert.match(html, /revísalos bien delante de la mensajera antes de pagar/);
});

test('términos: si el comprador devuelve el artículo, la mensajería sí se paga', () => {
  const terminos = fs.readFileSync(path.join(RAIZ, 'terminos.html'), 'utf8');
  assert.match(terminos, /se devuelve y no se cobra el artículo; la mensajería sí se paga/);
});
