// app.js — tienda 3B. Lee catalogo.json y pinta el catálogo.
// Sin dependencias, sin backend: todo pasa en el navegador del cliente.
let CAT = null;          // el catalogo.json cargado
// De quien es ESTA pagina: lo dice <body data-negocio>. index.html no lo lleva
// (= la casa); electripower.html lo lleva.
const NEGOCIO = window.Negocio ? window.Negocio.deLaPagina(document) : '3b';
const CLAVE_CARRITO = window.Negocio ? window.Negocio.claveCarrito(NEGOCIO) : 'carrito';
// ¿Esta pagina es la de la casa? Lo usan las reglas que SOLO valen para 3B.
function esCasaWeb() {
  return NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b');
}
// La pagina de este negocio, para el historial de capas y para prepararHistorial.
const RAIZ = NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b') ? '/' : '/' + NEGOCIO;
// Marca de "ya envie mi pedido" (traspedido.js). Por negocio, por lo mismo que el
// carrito: la de la casa se queda con el nombre de siempre, asi 3B se comporta
// exactamente igual que ahora.
const CLAVE_ENVIADO = NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b')
  ? 'pedidoEnviado'
  : 'pedidoEnviado:' + NEGOCIO;
// Marca de «la ultima vez que estuvo aqui» (regreso.js). Por negocio, por lo mismo que
// el carrito y la marca de pedido enviado.
const CLAVE_VISITA = NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b')
  ? 'ultimaVisita'
  : 'ultimaVisita:' + NEGOCIO;
// Favoritos y «vistos hace poco» (buscar.js / favoritos.js). Por negocio, como el carrito:
// los de la casa conservan el nombre sin sufijo.
const CLAVE_FAV = NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b') ? 'favoritos' : 'favoritos-' + NEGOCIO;
const CLAVE_RECIENTES = NEGOCIO === (window.Negocio ? window.Negocio.CASA : '3b') ? 'recientes' : 'recientes-' + NEGOCIO;
const VACIO_TEXTO = 'No hay productos que coincidan con tu búsqueda.';
const SIN_FAVORITOS_TEXTO = 'Todavía no tienes favoritos. Toca el ♡ de un producto para guardarlo.';
// 🔴 localStorage LANZA en incognito o con los datos bloqueados: todo va en try/catch y la
// pagina funciona igual sin el.
function cargarFav() { try { return window.Buscar.cargarLista(localStorage.getItem(CLAVE_FAV)); } catch (e) { return []; } }
function guardarFav() { try { localStorage.setItem(CLAVE_FAV, JSON.stringify(favoritos)); } catch (e) { /* sin almacenamiento: vive solo en esta visita */ } }
function cargarRecientes() { try { return window.Buscar.cargarLista(localStorage.getItem(CLAVE_RECIENTES)); } catch (e) { return []; } }
function guardarRecientes() { try { localStorage.setItem(CLAVE_RECIENTES, JSON.stringify(recientes)); } catch (e) { /* idem */ } }
let gestorRecargo = null;   // el gestor cuyos precios se estan enseñando, si los hay
let filtroCat = '';      // categoría activa ('' = todas)
let filtroOferta = false;
let filtroColeccion = '';   // vitrina de colección activa ('' = ninguna)
let VITRINAS = { categorias: {}, vitrinas: {} };   // copy de /c/ y /v/ (vitrinas.json)
let vitrinaActual = null;   // { tipo, slug, nombre, copy } cuando la página es una vitrina
let ordenSel = 'az';          // criterio de orden elegido; 'az' es el de siempre
let soloEnvioGratis = false;  // filtro de mensajería gratis incondicional
let busqueda = '';
let soloFavoritos = false;
let rangoPrecio = '';
let favoritos = cargarFav();
let recientes = cargarRecientes();
let elementoAnteriorFoco = null;   // para devolver el foco al cerrar modal/carrito
let productoModal = null;
let seleccionVar = [];   // un valor por eje, del producto abierto en el detalle
let catsExpandidas = false;   // estado de "Ver todas" en categorías (solo escritorio); sobrevive a los re-render
const CATS_VISIBLES_PLEGADO = 8;   // debe coincidir con :nth-child(n+9) en estilos.css
const CTA_GRUPO_TRAS_N = 14;   // «Únete a nuestro grupo» entra tras estos (lejos de la de gestores)
const CTA_COMI_TRAS_N = 6;   // «Gana dinero con 3B» entra en la parrilla tras estos productos

// Destino de pago fijo en el código, NO en el catálogo (2026-08-16).
// El panel de Stock+ que genera catalogo.json NO tiene autenticación de
// servidor — cualquiera en la red local o el tailnet puede llamar a
// PUT /api/config — así que confiar en tienda.pagoUrl tal cual viene del
// catálogo no es seguro. Y una lista de dominios permitidos tampoco basta:
// alguien podría poner un dominio LEGÍTIMO de QvaPay pero de OTRO usuario
// (ej. https://otrousuario.qvpay.me) y los clientes le pagarían a un
// tercero. Por eso el destino real vive aquí, fijo: cambiarlo exige tocar
// el código y queda como un commit visible. Si el dueño cambia de página
// de cobro, se cambia ESTA constante (ver pagoDestinoAutorizado más abajo).
const PAGO_URL_FIJA = 'https://j3b.qvpay.me';
const PAGO_DOMINIO_FIJO = new URL(PAGO_URL_FIJA).hostname;

// ── Utilidades ──

function fmt(n) { return Number(n).toLocaleString('es-MX', { maximumFractionDigits: 0 }); }

// Búsqueda insensible a acentos: "audifonos" debe encontrar "Audífonos".
function normaliza(s) {
  return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function metrica(nombre, datos) {
  try { if (window.TiendaAnalytics) window.TiendaAnalytics.evento(nombre, datos || {}); } catch (e) { /* nunca rompe la tienda */ }
}

function escapeHtml(s) {
  return (s || '').toString()
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// El código del vendedor puede venir por ?ref=CODIGO (enlaces viejos, siguen valiendo)
// o por el path (www.3bqba.com/CODIGO, vía el rewrite de vercel.json). Sobrevive a la
// navegación porque se guarda al entrar.
function codigoDeLaUrl() {
  const q = new URLSearchParams(location.search).get('ref');
  if (q) return q;
  // Un solo segmento y sin punto: los archivos reales llevan extensión y no llegan aquí.
  const seg = location.pathname.split('/').filter(Boolean);
  if (seg.length === 1 && seg[0].indexOf('.') === -1) return seg[0];
  return '';
}

function resolverVendedor() {
  const url = codigoDeLaUrl();
  if (url) localStorage.setItem('ref', url.toUpperCase());
  const code = localStorage.getItem('ref') || '';
  const v = (CAT.vendedores || []).find((x) => x.code === code);
  if (!v) { localStorage.removeItem('ref'); return null; }   // código inválido o dado de baja
  return v;
}

// Quien pone el precio, atiende: si la visita entro por la pagina de un gestor con
// recargo, lo que se le escriba va a SU WhatsApp; si no, al numero de la casa.
//
// 🔴 ESTE ES EL UNICO SITIO donde se decide ese destino. Antes la expresion estaba
// copiada en el pedido y en la busqueda sin resultados, y test/negocio.test.js contaba
// las copias para que ninguna se quedara sin la guarda. Al aparecer un tercer sitio (el
// boton de preguntar de la ficha, 2026-10-22) se extrajo aqui: ahora olvidarse de la
// guarda es imposible, no solo detectable. NO vuelvas a copiar la expresion.
//
// 🔴 La guarda esCasaWeb() no es opcional: en la tienda de un negocio asociado NO cae
// recargo y precios-gestores.json no lleva sus productos, asi que el gestor no pone ese
// precio y el mensaje tiene que ir al numero de la casa.
function destinoWhatsApp() {
  return (esCasaWeb() && gestorRecargo && gestorRecargo.telPublico) || (CAT && CAT.whatsapp);
}

// ── Cloudinary: transformación de URL (rendimiento en móvil) ──
// Guarda: solo se toca si la URL trae /image/upload/ y NO trae ya una transformación.
// Los 2 productos que no están en Cloudinary se sirven tal cual (no entran a esta rama).
function esCloudinary(url) {
  return !!url && url.indexOf('/image/upload/') !== -1;
}

function fotoUrl(url, transform) {
  const marcador = '/image/upload/';
  const i = url.indexOf(marcador);
  if (i === -1) return url;
  const despues = url.slice(i + marcador.length);
  const primerSegmento = despues.split('/')[0];
  const yaTransformada = !/^v\d+$/.test(primerSegmento) &&
    primerSegmento.split(',').every((tok) => /^[a-z]+_[\w.:]+$/i.test(tok));
  if (yaTransformada) return url;
  return url.slice(0, i + marcador.length) + transform + '/' + despues;
}

function fotoCard(url) {
  if (!esCloudinary(url)) return { src: url, srcset: '' };
  // `ar_1:1,c_pad,b_auto` en vez de `c_limit`: la tarjeta ya era cuadrada por CSS
  // (`aspect-ratio:1` + `object-fit:cover`), así que lo que hacía era RECORTAR —medido el
  // 2026-10-15: 10 % de media y hasta un 33 % en una foto de 536×800—. Rellenando, el
  // producto se ve entero y el borde lo pone Cloudinary con el color de la propia foto.
  const w400 = fotoUrl(url, 'f_auto,q_auto,w_400,ar_1:1,c_pad,b_auto');
  const w800 = fotoUrl(url, 'f_auto,q_auto,w_800,ar_1:1,c_pad,b_auto');
  return { src: w400, srcset: `${w400} 400w, ${w800} 800w` };
}

function fotoDetalle(url) {
  // Misma razón que en la tarjeta, y aquí pesa más: la ficha es donde se decide la compra,
  // y `.modal-foto` también recorta con `object-fit:cover`.
  return esCloudinary(url) ? fotoUrl(url, 'f_auto,q_auto,w_900,ar_1:1,c_pad,b_auto') : url;
}

function fotoMosaico(url) {
  return esCloudinary(url) ? fotoUrl(url, 'f_auto,q_auto:eco,w_120,c_limit') : url;
}

// Marcador con la inicial cuando la foto no carga (tarjetas de producto y modal).
// Las fotos del mosaico de categorías usan su propio fallback: cat3dImgFallback.
//
// 🔴 NO se sustituye el contenido del contenedor. Hacerlo destruía `<img id="modal-img">`
// para siempre y la SIGUIENTE ficha que se abriera reventaba al buscarlo (fallo real
// encontrado el 2026-10-14: el cliente perdía ese producto y el siguiente). Además
// borraba los sellos OFERTA / NUEVO, que son hermanos de la imagen.
// Ahora se oculta la imagen y se le pone un hermano: el <img> sobrevive y los sellos
// también. El `hidden` necesita ayuda del CSS, porque `.card-foto img` y `.modal-foto img`
// declaran `display:block`, que gana sobre el atributo (ver estilos.css).
function imgFallback(img) {
  // `.linea` es el carrito: su imagen cuelga directa de ahí y antes la función salía por el
  // `return`, así que esas fotos rotas enseñaban el icono roto del navegador.
  const cont = img.closest('.card-foto') || img.closest('.modal-foto') || img.closest('.linea');
  if (!cont) return;
  img.hidden = true;
  if (cont.querySelector('.inicial')) return;   // ya puesto: no duplicar
  const nombre = (img.alt || '').trim();
  const inicial = nombre.charAt(0).toUpperCase() || '?';
  const marca = document.createElement('div');
  marca.className = 'inicial';
  marca.setAttribute('aria-hidden', 'true');
  marca.textContent = inicial;
  // En la línea del carrito (fila flex) el marcador tiene que ocupar el HUECO de la foto: con
  // appendChild iría al final de la fila, a la derecha del subtotal.
  if (cont.classList.contains('linea')) img.after(marca); else cont.appendChild(marca);
}

// Devuelve la imagen a la vista y quita el marcador. Se llama ANTES de poner un `src`
// nuevo: si no, una foto rota dejaría su inicial encima de la foto siguiente.
function limpiarFallback(img) {
  if (!img) return;
  img.hidden = false;
  // Mismo contenedor que en imgFallback (incluye `.linea`, el carrito).
  const cont = img.closest('.card-foto') || img.closest('.modal-foto') || img.closest('.linea');
  const marca = cont && cont.querySelector('.inicial');
  if (marca) marca.remove();
}

// ── Filtro y búsqueda ──

// Categorías de un producto: principal + secundarias publicadas (`cats`). Los
// productos sin `cats` siguen funcionando igual con su `cat` de siempre.
function catsDe(p) {
  const c = Array.isArray(p && p.cats) ? p.cats.filter(Boolean) : [];
  if (c.length) return c;
  return p && p.cat ? [p.cat] : [];
}

// ── Vitrinas /c/<categoría> y /v/<vitrina> (2026-12-29) ──
function slugDeCategoria(nombre) {
  return String(nombre || '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function refActual() {
  try {
    const r = new URLSearchParams(location.search).get('ref') || '';
    return /^[A-Za-z0-9]{1,10}$/.test(r) ? r.toUpperCase() : '';
  } catch (e) { return ''; }
}
function queryRef() { const r = refActual(); return r ? '?ref=' + encodeURIComponent(r) : ''; }
function urlCategoria(nombre) {
  const slug = slugDeCategoria(nombre);
  return VITRINAS && VITRINAS.categorias && VITRINAS.categorias[slug] ? '/c/' + slug + queryRef() : '';
}
// Aplica la vitrina solo al estado (sin tocar la URL ni repintar): la usan la carga
// inicial y la navegación interna. Devuelve false si el slug no existe.
function aplicarVitrina(tipo, slug) {
  if (tipo === 'c') {
    const cat = (CAT.categorias || []).find((c) => slugDeCategoria(c.n) === slug);
    const copy = VITRINAS && VITRINAS.categorias && VITRINAS.categorias[slug];
    if (!cat || !copy) return false;
    filtroCat = cat.n; filtroOferta = false; filtroColeccion = '';
    vitrinaActual = { tipo: 'categoria', slug, nombre: cat.n, copy };
  } else {
    const v = VITRINAS && VITRINAS.vitrinas && VITRINAS.vitrinas[slug];
    if (!v) return false;
    if (v.tipo === 'coleccion') { filtroColeccion = v.id; filtroCat = ''; filtroOferta = false; }
    else if (v.tipo === 'oferta') { filtroOferta = true; filtroCat = ''; filtroColeccion = ''; }
    vitrinaActual = { tipo: 'vitrina', slug, nombre: v.nombre, copy: v };
  }
  document.body.classList.add('modo-vitrina');
  return true;
}
function aplicarInicio() {
  filtroCat = ''; filtroOferta = false; filtroColeccion = '';
  vitrinaActual = null;
  document.body.classList.remove('modo-vitrina');
  return true;
}
function aplicarRutaVitrina() {
  const m = location.pathname.match(/^\/([cv])\/([^/]+)\/?$/);
  if (!m) return false;
  return aplicarVitrina(m[1], decodeURIComponent(m[2]).toLowerCase());
}
function pintarRutaVitrina() {
  renderVitrina();
  renderFiltroPill();
  renderCategorias3D();
  renderGrid();
}
// Cambia de vitrina (o vuelve a la tienda) SIN recargar: el catálogo ya está en memoria
// y la portada/vitrina comparten el mismo HTML. Antes cada categoría era una carga
// completa y con mala conexión se hacía eterno; esta es la ruta rápida.
function navegarRuta(ruta, tipo, slug) {
  if (!CAT || !CAT.items || !VITRINAS || capasAbiertas.length) { location.href = ruta; return; }
  const ok = tipo === 'inicio' ? aplicarInicio() : aplicarVitrina(tipo, slug);
  if (!ok) { location.href = ruta; return; }
  history.pushState({ capas: [] }, '', ruta);
  rutaActual = location.pathname + location.search;
  pintarRutaVitrina();
  window.scrollTo(0, 0);
}
// El navegador cambió de URL (atrás/adelante, o un enlace interno): pon la vista de
// acuerdo. Las URLs de ficha (/p/...) y carrito las maneja el historial de capas y aquí
// se ignoran. Si algo falla, se recarga como antes.
function sincronizarRuta() {
  const r = location.pathname + location.search;
  if (r === rutaActual) return;
  const m = location.pathname.match(/^\/([cv])\/([^/]+)\/?$/);
  if (!m && location.pathname !== '/' && location.pathname !== '/index.html') return;
  if (!CAT || !CAT.items || !VITRINAS || capasAbiertas.length) return;
  const ok = m ? aplicarVitrina(m[1], decodeURIComponent(m[2]).toLowerCase()) : aplicarInicio();
  if (!ok) {
    aplicarInicio();
    history.replaceState({ capas: [] }, '', '/');
    rutaActual = '/';
    pintarRutaVitrina();
    return;
  }
  rutaActual = r;
  pintarRutaVitrina();
}
function irACategoria(nombre) {
  const url = urlCategoria(nombre);
  if (url) navegarRuta(url, 'c', slugDeCategoria(nombre)); else setCat(nombre);
}
function irAVitrina(slug) {
  if (VITRINAS && VITRINAS.vitrinas && VITRINAS.vitrinas[slug]) navegarRuta('/v/' + slug + queryRef(), 'v', slug);
  else setOferta();
}
function volverATienda() {
  navegarRuta('/' + queryRef(), 'inicio');
}
const SVG_VITRINA = {
  volver: '<svg class="vitrina-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>',
  cerrar: '<svg class="vitrina-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  compartir: '<svg class="vitrina-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>',
  copiar: '<svg class="vitrina-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.5-1.5"/></svg>',
};
function renderVitrina() {
  const el = document.getElementById('vitrina-hero');
  if (!el) return;
  if (!vitrinaActual) { el.hidden = true; el.innerHTML = ''; return; }
  const v = vitrinaActual; const c = v.copy || {};
  el.hidden = false;
  el.innerHTML =
    '<div class="vitrina-top">' +
      '<a class="vitrina-volver" href="/' + queryRef() + '" data-vitrina-volver>' + SVG_VITRINA.volver + 'Volver a la tienda</a>' +
      '<div class="vitrina-acciones-icono">' +
        '<button type="button" class="vitrina-icon-btn" id="vitrina-compartir" aria-label="Compartir vitrina" title="Compartir vitrina">' + SVG_VITRINA.compartir + '</button>' +
        '<button type="button" class="vitrina-icon-btn" id="vitrina-copiar" aria-label="Copiar enlace de la vitrina" title="Copiar enlace">' + SVG_VITRINA.copiar + '</button>' +
        '<button type="button" class="vitrina-icon-btn" id="vitrina-cerrar" aria-label="Cerrar vitrina y volver a la tienda" title="Cerrar y volver a la tienda">' + SVG_VITRINA.cerrar + '</button>' +
      '</div>' +
    '</div>' +
    '<p class="vitrina-kicker">' + (v.tipo === 'categoria' ? 'Categoría' : 'Vitrina') + '</p>' +
    '<h1>' + escapeHtml(c.h1 || v.nombre) + '</h1>' +
    '<p class="vitrina-intro">' + escapeHtml(c.intro || '') + '</p>' +
    '<div class="vitrina-acciones"><a class="btn btn-contraste" href="' + rutaVitrinaActual() + '#grid">Ver productos</a></div>';
  const b = document.getElementById('vitrina-compartir'); if (b) b.addEventListener('click', compartirVitrina);
  const c2 = document.getElementById('vitrina-copiar'); if (c2) c2.addEventListener('click', copiarEnlaceVitrina);
  const volver = el.querySelector('[data-vitrina-volver]');
  if (volver) volver.addEventListener('click', (e) => { e.preventDefault(); volverATienda(); });
  const cerrar = document.getElementById('vitrina-cerrar');
  if (cerrar) cerrar.addEventListener('click', volverATienda);
  metrica('vitrina_vista', { tipo: v.tipo, vitrina: v.slug });
}
let temporizadorVitrina = null;
function avisoVitrina(texto) {
  let t = document.getElementById('vitrina-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'vitrina-toast'; t.className = 'vitrina-toast';
    t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite');
    document.body.appendChild(t);
  }
  t.textContent = texto;
  t.classList.add('visible');
  clearTimeout(temporizadorVitrina);
  temporizadorVitrina = setTimeout(() => t.classList.remove('visible'), 2400);
}
// OJO: index.html lleva <base href="/">. Un enlace con solo el hash #grid se
// resolvería como /#grid y mandaría a la portada; el CTA debe usar la ruta actual + #grid.
function rutaVitrinaActual() { return location.pathname + queryRef(); }
function urlVitrinaActual() { return location.origin + rutaVitrinaActual(); }
async function compartirVitrina() {
  const url = urlVitrinaActual();
  const texto = 'Mira ' + ((vitrinaActual && vitrinaActual.copy && vitrinaActual.copy.h1) || 'esta vitrina') + ' en 3B';
  metrica('vitrina_compartir', { vitrina: vitrinaActual && vitrinaActual.slug });
  try {
    if (navigator.share) { await navigator.share({ title: document.title, text: texto, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(texto + ' ' + url), '_blank', 'noopener');
}
async function copiarEnlaceVitrina() {
  const url = urlVitrinaActual();
  metrica('vitrina_copiar', { vitrina: vitrinaActual && vitrinaActual.slug });
  const ok = await copiarAlPortapapeles(url);
  if (ok) avisoVitrina('Enlace copiado');
  else window.prompt('Copia el enlace de la vitrina:', url);
}

function visibles() {
  const lista = (CAT.items || []).filter((p) => {
    if (filtroOferta && !p.enOferta) return false;
    if (!filtroOferta && filtroCat && !catsDe(p).includes(filtroCat)) return false;
    if (filtroColeccion && !(Array.isArray(p.colecciones) && p.colecciones.includes(filtroColeccion))) return false;
    if (soloFavoritos && favoritos.indexOf(p.id) === -1) return false;
    if (!busqueda.trim()) return true;
    return window.Buscar.coincide(p.name + ' ' + p.notes + ' ' + p.subcat + ' ' + catsDe(p).join(' '), busqueda, p.name + ' ' + p.subcat);
  });
  return window.Orden.filtrarPrecio(lista, rangoPrecio);
}

function setCat(n) { agotadosVerTodos = ''; filtroCat = n; filtroOferta = false; filtroColeccion = ''; renderFiltroPill(); renderCategorias3D(); renderGrid(); }
function setOferta() { agotadosVerTodos = ''; filtroOferta = true; filtroCat = ''; filtroColeccion = ''; renderFiltroPill(); renderCategorias3D(); renderGrid(); }

// Píldora de estado junto al encabezado de la parrilla: no es un menú, solo
// dice qué filtro está puesto (si hay alguno) y deja quitarlo con la ✕.
// Elegir el filtro se hace SOLO desde las tarjetas de categoría de arriba.
function renderFiltroPill() {
  const pill = document.getElementById('filtro-pill');
  if (!pill) return;
  // Mismo criterio que las tarjetas de categoría: la cifra es la de lo que se ve.
  const items = window.Orden.filtrar(CAT.items || [], soloEnvioGratis);
  const activo = filtroOferta || filtroCat !== '';
  pill.hidden = !activo;
  if (!activo) return;
  const texto = filtroOferta
    ? `🏷️ Ofertas (${items.filter((p) => p.enOferta).length})`
    : `${filtroCat} (${items.filter((p) => catsDe(p).includes(filtroCat)).length})`;
  document.getElementById('filtro-pill-texto').textContent = texto;
  pill.setAttribute('aria-label', `Quitar filtro: ${texto}`);
}

// ── Categorías 3D (portada) ──
// Únicas: sustituyen del todo a la barra de chips (ver renderFiltroPill).
// Tarjetas a media escala (2026-08-15, pedido del dueño): a 78px/66px de
// ancho el mosaico 2×2 deja de leerse (cada foto quedaría en ~39px), así que
// cada tarjeta muestra UNA sola foto — la primera de las que ya calcula
// mosaicoFotos()/categoriaFotos()/fotosOferta() (mismo origen y mismo orden
// que el mosaico viejo, sin duplicar esa lógica: solo se toma fotos[0]).
// Reversible: para volver al mosaico 2×2 basta con quitar el .slice(0,1) de
// las dos llamadas a cat3dFotoHtml() en renderCategorias3D() — nada más: el
// tercer argumento (los repuestos) se anula solo cuando hay más de una foto.

// Cuántas fotos distintas puede llegar a probar una tarjeta antes de rendirse
// al emoji (ver cat3dImgFallback). Tope bajo a propósito: si están todas
// muertas, son 4 peticiones fallidas y para, no una por producto.
const CAT3D_MAX_INTENTOS = 4;

// Las fotos candidatas de un grupo, en el orden que ya usaba el mosaico:
// primero las de Cloudinary y, si no hay ninguna, las que tengan foto igual.
function mosaicoFuente(items) {
  const conFoto = items.filter((p) => esCloudinary(p.photo));
  const fuente = conFoto.length ? conFoto : items.filter((p) => p.photo);
  return fuente.map((p) => fotoMosaico(p.photo));
}

function mosaicoFotos(items) {
  const fuente = mosaicoFuente(items);
  if (!fuente.length) return [];
  const salida = [];
  for (let i = 0; i < 4; i++) salida.push(fuente[i % fuente.length]);
  return salida;
}

function itemsDeCategoria(catName) {
  return (CAT.items || []).filter((p) => catsDe(p).includes(catName));
}

function itemsEnOferta() {
  return (CAT.items || []).filter((p) => p.enOferta);
}

function categoriaFotos(catName) {
  return mosaicoFotos(itemsDeCategoria(catName));
}

function fotosOferta() {
  return mosaicoFotos(itemsEnOferta());
}

// Una foto que no carga solo se cae ella. En el mosaico (4 fotos, modo
// reversible) queda una celda vacía porque las otras 3 bastan; en la
// tarjeta pequeña actual (1 sola foto) no hay otras 3 que salven la tarjeta,
// así que cae a la inicial/emoji — igual que cat3dFotoHtml() cuando no hay
// fotos. Se distingue mirando si el <img> es hijo único de .cat3d-foto.
function cat3dImgFallback(img) {
  // Una foto muerta (borrada en Cloudinary → 404) no debe tumbar la tarjeta
  // entera cuando la categoría tiene más fotos sanas: se prueba la siguiente
  // y solo se cae a la inicial/emoji cuando se acaban los repuestos.
  const repuesto = (img.dataset.repuesto || '').split(' ').filter(Boolean);
  if (repuesto.length) {
    img.dataset.repuesto = repuesto.slice(1).join(' ');
    img.src = repuesto[0];
    return;
  }
  if (img.parentElement && img.parentElement.children.length === 1) {
    const inicial = document.createElement('span');
    inicial.className = 'inicial';
    inicial.setAttribute('aria-hidden', 'true');
    inicial.textContent = img.dataset.marcador || '?';
    img.replaceWith(inicial);
    return;
  }
  const celda = document.createElement('span');
  celda.className = 'cat3d-celda-vacia';
  celda.setAttribute('aria-hidden', 'true');
  img.replaceWith(celda);
}

function cat3dFotoHtml(fotos, marcador, alternas) {
  if (!fotos.length) return `<span class="inicial" aria-hidden="true">${marcador}</span>`;
  // Los repuestos solo tienen sentido con UNA foto en la tarjeta (modo actual):
  // en el mosaico de 4 la celda que falla se vacía y las otras 3 sostienen la
  // tarjeta, así que ahí este atributo no se emite y el comportamiento es el de antes.
  const repuesto = fotos.length === 1
    ? [...new Set(alternas || [])].filter((f) => f !== fotos[0]).slice(0, CAT3D_MAX_INTENTOS - 1)
    : [];
  const attr = repuesto.length ? ` data-repuesto="${escapeHtml(repuesto.join(' '))}"` : '';
  return fotos.map((f) => `<img src="${f}" alt="" loading="lazy" data-marcador="${marcador}"${attr} onerror="cat3dImgFallback(this)">`).join('');
}

function renderCategorias3D() {
  const cont = document.getElementById('categorias-3d');
  if (!cont) return;
  // Las cifras tienen que describir lo que el cliente VA A VER: si el chip 🛵 está
  // puesto, contar sobre el catálogo entero hace que una categoría prometa 8 y la
  // parrilla enseñe 2 (fallo real, 2026-10-14, «Ropa Interior»). Con el filtro puesto,
  // una categoría que se queda sin productos desaparece de la tira: es lo mismo que hace
  // `cats` cuando una categoría está vacía, y evita que se pueda entrar a una nada.
  const items = window.Orden.filtrar(CAT.items || [], soloEnvioGratis);
  const cats = (CAT.categorias || []).filter((c) => items.some((p) => catsDe(p).includes(c.n)));
  const nOfertas = items.filter((p) => p.enOferta).length;
  const totalTarjetas = (nOfertas === 0 ? 0 : 1) + cats.length;

  // El nombre va DEBAJO del círculo, fuera de la caja (2026-08-15, pedido
  // del dueño): .cat3d-info ya NO vive dentro de .cat3d-inner, es hermano —
  // así el círculo (foto) y el texto (nombre + contador) se apilan con el
  // flex column de .cat3d, sin quedar "dentro de un recuadro".
  const tarjetaOferta = nOfertas === 0 ? '' : (() => {
    const activo = filtroOferta;
    return `<button class="cat3d ${activo ? 'on' : ''}" type="button" data-oferta="1" aria-pressed="${activo}">` +
      `<span class="cat3d-inner">` +
      `<span class="cat3d-foto" data-ph="🏷️">${cat3dFotoHtml(fotosOferta().slice(0, 1), '🏷️', mosaicoFuente(itemsEnOferta()))}</span>` +
      `</span>` +
      `<span class="cat3d-info">` +
      `<span class="cat3d-nombre">Ofertas</span>` +
      `<span class="cat3d-n">${nOfertas} producto${nOfertas === 1 ? '' : 's'}</span>` +
      `</span></button>`;
  })();

  const tarjetasCat = cats.map((c) => {
    const n = items.filter((p) => catsDe(p).includes(c.n)).length;
    const activo = !filtroOferta && filtroCat === c.n;
    const marcador = escapeHtml(c.e || c.n.charAt(0).toUpperCase());
    return `<button class="cat3d ${activo ? 'on' : ''}" type="button" data-cat="${escapeHtml(c.n)}" aria-pressed="${activo}">` +
      `<span class="cat3d-inner">` +
      `<span class="cat3d-foto" data-ph="${marcador}">${cat3dFotoHtml(categoriaFotos(c.n).slice(0, 1), marcador, mosaicoFuente(itemsDeCategoria(c.n)))}</span>` +
      `</span>` +
      `<span class="cat3d-info">` +
      `<span class="cat3d-nombre">${escapeHtml(c.n)}</span>` +
      `<span class="cat3d-n">${n} producto${n === 1 ? '' : 's'}</span>` +
      `</span></button>`;
  }).join('');

  cont.innerHTML = tarjetaOferta + tarjetasCat;

  // "Ver todas (N)" — visible en todos los anchos (2026-08-16). En
  // escritorio oculta las tarjetas 13+ (regla dentro de @media
  // min-width:760px); en móvil las 21 ya estaban todas en la tira, así que
  // aquí solo cambia la presentación (tira ↔ rejilla, ver estilos.css
  // @media max-width:759px). El estado (catsExpandidas) es de módulo:
  // sobrevive a que setCat()/setOferta() vuelvan a llamar
  // renderCategorias3D() al filtrar.
  cont.classList.toggle('plegada', !catsExpandidas);
  const boton = document.getElementById('btn-cats-ver-todas');
  if (boton) {
    boton.hidden = totalTarjetas <= CATS_VISIBLES_PLEGADO;
    boton.setAttribute('aria-expanded', String(catsExpandidas));
    boton.textContent = catsExpandidas ? 'Ver menos' : `Ver todas (${totalTarjetas})`;
  }
}

function toggleCatsExpandidas() {
  catsExpandidas = !catsExpandidas;
  renderCategorias3D();
}

// ── Parrilla ──

// ── Variantes (2026-09-07) ──
// Un producto puede tener uno o dos ejes (Talla, Color…). El catálogo trae
// `variantes: {ejes:['Talla','Color'], opciones:['M / ROJO','L / ROJO']}` — solo las
// combinaciones DISPONIBLES, nunca las cantidades.
// El carrito se indexa por `id` para los productos sin variantes (compatible con lo
// que ya haya guardado el navegador) y por `id|CLAVE` para los que las llevan.
const SEP_VAR = ' / ';
function variantesDe(p) {
  const v = p && p.variantes;
  return (v && Array.isArray(v.opciones) && v.opciones.length) ? v : null;
}
function productoDe(id) { return (CAT.items || []).find((x) => x.id === id) || null; }
function claveCarrito(id, clave) { return clave ? id + '|' + clave : id; }
function idDeClave(k) { return String(k).split('|')[0]; }

// Unidades de ESTE producto en el carrito, sumando todas sus combinaciones. Es lo que
// se enseña en la tarjeta de la parrilla, donde no hay una combinación que enseñar.
function qtyEnCarrito(id) {
  return Object.entries(carrito).reduce((s, [k, q]) => (k === id || k.startsWith(id + '|')) ? s + q : s, 0);
}

// Tope de existencias (2026-10-07). El catálogo solo publica lo que queda BAJO: un producto
// sin `max` está bien surtido y no tiene límite aquí. Con variantes el tope va por
// combinación en `maxOpciones` (misma clave que `variantes.opciones`), NO en `variantes`.
// Devuelve null = sin límite. El servidor sigue siendo quien manda al recibir el pedido.
function topeDe(id, clave) {
  const p = productoDe(id);
  if (!p) return null;
  const t = variantesDe(p) ? (clave && p.maxOpciones ? p.maxOpciones[clave] : undefined) : p.max;
  return (typeof t === 'number' && isFinite(t) && t > 0) ? Math.floor(t) : null;
}

// Combinaciones con existencias MÁS las agotadas (`variantes.agotadas`, solo nombres). Las
// agotadas se siguen ofreciendo como chip, tachadas y elegibles, para pedir el aviso.
function todasLasClaves(v) {
  const ag = Array.isArray(v.agotadas) ? v.agotadas.filter((k) => v.opciones.indexOf(k) === -1) : [];
  return v.opciones.concat(ag);
}

// Todos los valores que existen en el eje i (con existencias o agotados).
function valoresDeEje(v, i) {
  const out = [];
  for (const clave of todasLasClaves(v)) {
    const val = clave.split(SEP_VAR)[i];
    if (val && !out.includes(val)) out.push(val);
  }
  return out;
}

// ¿Ese valor del eje i sigue siendo posible con lo ya elegido en los OTROS ejes? Es lo
// que hace que, al elegir la talla M, se apaguen los colores que no vienen en M.
function valorPosible(v, i, val, seleccion) {
  return todasLasClaves(v).some((clave) => {
    const partes = clave.split(SEP_VAR);
    if (partes[i] !== val) return false;
    return partes.every((p, j) => j === i || !seleccion[j] || seleccion[j] === p);
  });
}

// Posible, pero SOLO en combinaciones agotadas con lo ya elegido: se ve tachado y se puede
// elegir (no está deshabilitado) para pedir el aviso. Distinto de lo imposible.
function valorAgotado(v, i, val, seleccion) {
  if (!valorPosible(v, i, val, seleccion)) return false;
  return !v.opciones.some((clave) => {
    const partes = clave.split(SEP_VAR);
    if (partes[i] !== val) return false;
    return partes.every((p, j) => j === i || !seleccion[j] || seleccion[j] === p);
  });
}

// La combinación elegida cuando existe pero está agotada (para el botón de aviso).
function claveAgotadaElegida(v, seleccion) {
  if (!v || !Array.isArray(v.agotadas)) return null;
  if (seleccion.length !== v.ejes.length || seleccion.some((x) => !x)) return null;
  const k = seleccion.join(SEP_VAR);
  return (v.opciones.indexOf(k) === -1 && v.agotadas.indexOf(k) !== -1) ? k : null;
}

// La combinación elegida, solo si están todos los ejes y esa combinación existe.
function claveElegida(v, seleccion) {
  if (!v) return null;
  if (seleccion.length !== v.ejes.length || seleccion.some((x) => !x)) return null;
  const k = seleccion.join(SEP_VAR);
  return v.opciones.includes(k) ? k : null;
}

// Sin la combinación completa, un producto con variantes NO se puede añadir: el botón
// manda al detalle, que es donde hay sitio para los selectores y la foto grande.
function accionHtml(id, clave) {
  if (cerrada()) return '';          // tienda cerrada: la tarjeta informa, no vende
  const p = productoDe(id);
  // Pedido y esperando confirmación: se ve, pero no se vende (decisión de Ruth,
  // 2026-10-20). Mismo criterio que `cerrada()` arriba: la tarjeta informa, no vende.
  if (Espera.enEspera(p, clave || null)) {
    return `<button class="btn add" type="button" disabled>${Espera.AVISO_BOTON}</button>`;
  }
  // 🔴 Combinación AGOTADA elegida: en vez de «Añadir», el aviso. Va SIEMPRE al número de la
  // casa (CAT.whatsapp), igual que el resto de avisos (contrato con lib/avisoVuelta.js).
  if (clave && window.Aviso.esAgotada(p, clave)) {
    const avA = avisoConBuzon(p, clave);
    return avA
      ? `<a class="btn btn-suave aviso-talla" href="${escapeHtml(avA.url)}"${avA.attrs} target="_blank" rel="noopener">${escapeHtml(window.Aviso.textoBotonTalla(p, clave))}</a>`
      : `<button class="btn add" type="button" disabled>Agotada</button>`;
  }
  const v = variantesDe(p);
  if (v && !clave) {
    const q = qtyEnCarrito(id);
    const que = v.ejes.join(' y ').toLowerCase();
    return `<button class="btn btn-primario add" data-detalle="${id}">${q ? `Añadir otra (${q})` : `Elegir ${que}`}</button>`;
  }
  const k = claveCarrito(id, clave);
  const q = carrito[k] || 0;
  if (q === 0) return `<button class="btn btn-primario add" data-add="${k}">Añadir</button>`;
  const tope = topeDe(id, clave);
  const alTope = tope !== null && q >= tope;
  return `<div class="qty">` +
    `<button data-minus="${k}" aria-label="Quitar una unidad">−</button>` +
    `<strong aria-hidden="true">${q}</strong><span class="sr-only">${q} en el pedido</span>` +
    `<button data-plus="${k}" aria-label="Añadir una unidad"${alTope ? ' disabled' : ''}>+</button>` +
    `</div>` +
    (alTope ? `<p class="tope-aviso" role="status">Es todo lo que queda</p>` : '');
}

// Precio: cada producto manda su moneda (2026-08-16, contrato tienda.ter.1 de
// catalogo.json: p.moneda = 'usd'|'cup', derivado de fixedCurrency en Stock+).
// moneda:'usd' ⇒ el USD es la fuente de verdad (precio grande) y el CUP es
// una conversión que cambia con la tasa (chico, debajo); moneda:'cup' (o
// ausente, comportamiento de siempre) ⇒ al revés. El tachado de las ofertas
// sigue la misma moneda que el precio efectivo. Una sola función pinta la
// tarjeta y el detalle: nunca se duplica esta lógica en dos sitios.
// `conDescuento` solo lo pide la ficha: en la parrilla el porcentaje ya lo grita el sello
// de la foto, y repetirlo al lado del precio seria decir dos veces lo mismo en 165 px.
function precioHtml(p, conDescuento) {
  const usd = `$${p.precioUSD}`;
  const cup = `${fmt(p.precioCUP)} CUP`;
  const esUsd = p.moneda === 'usd';
  const principal = esUsd ? usd : cup;
  const secundario = esUsd ? cup : usd;
  // 🔴 El tachado solo cuando el «antes» es MAYOR. Hay un producto en el catalogo cuya
  // «oferta» sube el precio (595 -> 612 CUP): tacharle un 595 encima de un 612 es
  // mentir. Lo decide descuento.js; el dato lo arregla Ruth en Stock+.
  const tachado = window.Descuento.hayRebaja(p)
    ? `<span class="tachado">${esUsd ? `$${p.precioNormalUSD}` : `${fmt(p.precioNormalCUP)} CUP`}</span>`
    : '';
  const pct = conDescuento ? window.Descuento.porciento(p) : null;
  const chip = pct !== null ? `<span class="precio-desc">Ahorras ${pct}%</span>` : '';
  return tachado + `<span class="precio">${principal}<span class="usd">· ${secundario}</span></span>` + chip;
}

// Precio de una sola cifra para las franjas «Recién llegado» y «Vistos hace poco»
// (decisión de Ruth, 2026-11-11): la MISMA moneda que el precio grande de la tarjeta
// (precioHtml), no siempre CUP. moneda:'usd' ⇒ $X; si no, X CUP.
function precioCorto(p) {
  return p.moneda === 'usd' ? `$${p.precioUSD}` : `${fmt(p.precioCUP)} CUP`;
}

// Cuántas quedan, solo cuando de verdad quedan pocas.
//
// 🔴 Hasta 3 y no más: Stock+ publica `max` siempre que queden menos de 10, y hoy eso son
// 152 productos de 240 (46 con 1, 24 con 2, 22 con 3, y el resto hasta 9). «Quedan 9» no es
// urgencia, es ruido, y un aviso que sale en medio catálogo enseña al cliente a no mirarlo.
//
// 🔴 Los productos con variantes se quedan fuera: publican `maxOpciones` (cuánto queda de
// cada combinación) y sumarlas sería mentir — «Quedan 3» cuando es 1 roja y 2 azules engaña
// a quien quiere la roja.
const QUEDAN_AVISO_MAX = 3;

function avisoQuedanHtml(p) {
  // La marca de pedido manda sobre el «Queda 1»: decir las dos cosas a la vez sería
  // contradictorio («queda 1» invita a comprar lo que no se puede comprar).
  if (Espera.enEspera(p, null)) return `<div class="card-espera">${Espera.AVISO_CORTO}</div>`;
  if (variantesDe(p)) return '';
  const n = Number(p.max);
  if (!(n > 0) || n > QUEDAN_AVISO_MAX) return '';
  return `<div class="card-quedan">${n === 1 ? 'Queda 1' : `Quedan ${n}`}</div>`;
}

function botonFavHtml(id) {
  const esFav = favoritos.indexOf(id) !== -1;
  return `<button type="button" class="card-fav" data-fav="${escapeHtml(id)}" aria-pressed="${esFav}" aria-label="${esFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}">${esFav ? '♥' : '♡'}</button>`;
}

// ── Opiniones con estrellas (2026-11-08) ──
// Las publica Stock+ solo cuando Ruth las aprueba: `p.estrellas = {prom, n}` en cada producto y
// `CAT.opiniones[codigo] = [{nombre, e, t, f, v}]` en la raíz. Ausentes ≡ no se pinta nada, salvo
// el botón «Dejar mi opinión». Todo texto del cliente va escapado. El clic va por data-opinion.
// 🔴 La opinión viaja SIEMPRE al número de la casa (CAT.whatsapp), nunca al del gestor (opinion.js).
const OPINIONES_VISIBLES = 5;
let opinionForm = null;       // null = cerrado | { estrellas: 0 } = formulario abierto
let opinionTodas = false;     // «Ver todas»
let opinionGracias = false;   // acaba de enviar

function estrellasTarjetaHtml(p) {
  const r = window.Opinion.resumen(p);
  if (!r) return '';
  return '<div class="card-estrellas" aria-label="' + escapeHtml('Valoración ' + r.replace('⭐ ', '')) + '">' + escapeHtml(r) + '</div>';
}

function opinionesDe(p) {
  const l = p && CAT && CAT.opiniones && CAT.opiniones[p.codigo];
  return Array.isArray(l) ? l.filter((o) => o && o.e >= 1) : [];
}

function fechaOpinion(f) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

function opinionItemHtml(o) {
  const fecha = fechaOpinion(o.f);
  return '<li class="op-item">' +
    '<div class="op-cab"><span class="op-nombre">' + escapeHtml(o.nombre || 'Cliente') + '</span>' +
    (o.v ? '<span class="op-verif">✔ Compra verificada</span>' : '') + '</div>' +
    '<div class="op-meta"><span class="op-estrellas" aria-label="' + escapeHtml(o.e + ' estrellas') + '">' +
    escapeHtml(window.Opinion.estrellasTexto(o.e)) + '</span>' +
    (fecha ? ' <span class="op-fecha">' + escapeHtml(fecha) + '</span>' : '') + '</div>' +
    (o.t ? '<p class="op-texto">' + escapeHtml(o.t) + '</p>' : '') + '</li>';
}

// El nombre ya escrito en el pedido, o el de la primera dirección guardada.
function opinionNombreGuardado() {
  const c = document.getElementById('c-nombre');
  if (c && c.value.trim()) return c.value.trim();
  try {
    const d = leerDirecciones()[0];
    return d && d.nombre ? String(d.nombre) : '';
  } catch (e) { return ''; }
}

function opinionFormHtml() {
  const n = (opinionForm && opinionForm.estrellas) || 0;
  let est = '';
  for (let i = 1; i <= 5; i++) {
    est += '<button type="button" class="op-estrella' + (i <= n ? ' on' : '') + '" data-opinion="estrella" data-n="' + i +
      '" aria-label="' + i + (i === 1 ? ' estrella' : ' estrellas') + '" aria-pressed="' + (i === n ? 'true' : 'false') + '">' +
      (i <= n ? '★' : '☆') + '</button>';
  }
  return '<div class="op-form">' +
    '<div class="op-estrellas-fila" role="group" aria-label="Tu nota">' + est + '</div>' +
    '<label class="op-label" for="op-nombre">Tu nombre (opcional)</label>' +
    '<input type="text" id="op-nombre" class="op-campo" maxlength="40" autocomplete="name" value="' + escapeHtml(opinionNombreGuardado()) + '">' +
    '<label class="op-label" for="op-texto">Tu opinión (opcional)</label>' +
    '<textarea id="op-texto" class="op-campo" rows="4" maxlength="' + window.Opinion.MAX_TEXTO + '"></textarea>' +
    '<div class="op-contador" id="op-contador" aria-live="polite">0/' + window.Opinion.MAX_TEXTO + '</div>' +
    '<div class="op-acciones">' +
    '<button type="button" class="btn btn-primario op-enviar" data-opinion="enviar"' + (n ? '' : ' disabled') + '>Enviar por WhatsApp</button>' +
    '<button type="button" class="btn btn-texto op-cancelar" data-opinion="cancelar">Cancelar</button></div>' +
    '</div>';
}

function pintarOpiniones(id) {
  const caja = document.getElementById('modal-opiniones');
  if (!caja) return;
  const p = productoDe(id);
  if (!p) { caja.hidden = true; caja.innerHTML = ''; return; }
  const lista = opinionesDe(p);
  const puedeOpinar = !!(CAT && CAT.whatsapp && p.codigo);
  if (!lista.length && !puedeOpinar) { caja.hidden = true; caja.innerHTML = ''; return; }
  const resumen = window.Opinion.resumen(p);
  let h = '<h3 class="op-titulo">Opiniones' + (resumen ? ' <span class="op-resumen">' + escapeHtml(resumen) + '</span>' : '') + '</h3>';
  if (lista.length) {
    const vis = opinionTodas ? lista : lista.slice(0, OPINIONES_VISIBLES);
    h += '<ul class="op-lista">' + vis.map(opinionItemHtml).join('') + '</ul>';
    if (!opinionTodas && lista.length > OPINIONES_VISIBLES) {
      h += '<button type="button" class="btn btn-texto op-mas" data-opinion="todas">Ver todas (' + lista.length + ')</button>';
    }
  } else {
    h += '<p class="op-vacio">Todavía no hay opiniones. ¡Sé la primera persona en opinar!</p>';
  }
  if (puedeOpinar) {
    if (opinionGracias) h += '<p class="op-gracias" role="status">¡Gracias! La revisamos antes de publicarla.</p>';
    if (opinionForm) h += opinionFormHtml();
    else h += '<button type="button" class="btn btn-suave op-abrir" data-opinion="abrir">' + escapeHtml(window.Opinion.TEXTO_BOTON) + '</button>';
  }
  caja.hidden = false;
  caja.innerHTML = h;
}

function reiniciarOpiniones() { opinionForm = null; opinionTodas = false; opinionGracias = false; }

// Un solo punto para todos los clics de la sección (el CSP prohíbe onclick=).
function alPulsarOpinion(e) {
  const b = e.target.closest('[data-opinion]');
  if (!b || !productoModal) return false;
  const accion = b.dataset.opinion;
  if (accion === 'abrir') {
    opinionForm = { estrellas: 0 };
    opinionGracias = false;
    pintarOpiniones(productoModal);
  } else if (accion === 'cancelar') {
    opinionForm = null;
    pintarOpiniones(productoModal);
  } else if (accion === 'todas') {
    opinionTodas = true;
    pintarOpiniones(productoModal);
  } else if (accion === 'estrella' && opinionForm) {
    opinionForm.estrellas = Number(b.dataset.n) || 0;
    // Se actualizan las estrellas en el sitio: repintar todo borraría lo que ya escribió.
    document.querySelectorAll('#modal-opiniones .op-estrella').forEach((el) => {
      const i = Number(el.dataset.n);
      el.classList.toggle('on', i <= opinionForm.estrellas);
      el.textContent = i <= opinionForm.estrellas ? '★' : '☆';
      el.setAttribute('aria-pressed', i === opinionForm.estrellas ? 'true' : 'false');
    });
    const env = document.querySelector('#modal-opiniones .op-enviar');
    if (env) env.disabled = !opinionForm.estrellas;
  } else if (accion === 'enviar' && opinionForm && opinionForm.estrellas) {
    enviarOpinion();
  }
  return true;
}

// 🔴 Todo síncrono: NINGÚN await entre el clic y window.open (el bloqueador de ventanas de iOS).
function enviarOpinion() {
  const p = productoDe(productoModal);
  if (!p || !opinionForm || !opinionForm.estrellas) return;
  const datosOp = {
    producto: p.name,
    codigo: p.codigo,
    estrellas: opinionForm.estrellas,
    nombre: (document.getElementById('op-nombre') || {}).value || '',
    texto: (document.getElementById('op-texto') || {}).value || ''
  };
  const idOp = window.Buzon.nuevoId();
  const url = window.Opinion.enlace(CAT && CAT.whatsapp, datosOp, idOp);
  if (!url) return;
  // Copia en el buzón (mismo texto que va a WhatsApp, con su `Código:`). Síncrono.
  window.Buzon.enviar('opinion', idOp, window.Buzon.conCodigo(window.Opinion.mensaje(datosOp), idOp));
  window.open(url, '_blank', 'noopener');
  opinionForm = null;
  opinionGracias = true;
  pintarOpiniones(p.id);
}

// 🔔 «Avísame»: enlace de WhatsApp con su `Código:` y los atributos que reconoce el escuchador
// delegado (engancharBuzonAvisos) para dejar la copia en el buzón al pulsar. Sin enlace: null.
function avisoConBuzon(item, clave) {
  const id = window.Buzon.nuevoId();
  const url = window.Aviso.enlace(CAT && CAT.whatsapp, item, clave || null, id);
  return url ? { url, id, attrs: ' data-buzon="aviso" data-buzon-id="' + id + '"' } : null;
}

// Un solo escuchador para TODOS los «Avísame» (son <a href> y se repintan a menudo). Saca el texto
// del propio enlace (parámetro `text`) y manda la copia al buzón; el enlace sigue su camino.
function engancharBuzonAvisos() {
  document.addEventListener('click', (e) => {
    try {
      const a = e.target && e.target.closest ? e.target.closest('a[data-buzon="aviso"]') : null;
      if (!a) return;
      const id = a.getAttribute('data-buzon-id');
      const texto = new URL(a.href, location.href).searchParams.get('text');
      if (id && texto) window.Buzon.enviar('aviso', id, texto);
    } catch (err) { /* el buzón nunca estorba al enlace de WhatsApp */ }
  });
}

// 📉 «Avísame si baja de precio»: igual que avisoConBuzon, SIEMPRE al número de la casa (CAT.whatsapp),
// nunca a destinoWhatsApp() (contrato con lib/avisoBaja.js de Stock+).
function bajaConBuzon(item) {
  const id = window.Buzon.nuevoId();
  const url = window.Baja.enlace(CAT, item, id);
  return url ? { url, id, attrs: ' data-buzon="baja" data-buzon-id="' + id + '"' } : null;
}

// Mismo escuchador delegado que los avisos, para el tipo 'baja' (el enlace sigue su camino).
function engancharBuzonBaja() {
  document.addEventListener('click', (e) => {
    try {
      const a = e.target && e.target.closest ? e.target.closest('a[data-buzon="baja"]') : null;
      if (!a) return;
      const id = a.getAttribute('data-buzon-id');
      const texto = new URL(a.href, location.href).searchParams.get('text');
      if (id && texto) window.Buzon.enviar('baja', id, texto);
    } catch (err) { /* el buzón nunca estorba al enlace de WhatsApp */ }
  });
}

// Botón discreto de la ficha. Solo con producto a la venta y SIN oferta (si ya está rebajado no
// tiene sentido) y sin elegir una combinación agotada (ahí ya va «Avísame cuando haya»).
function pintarBajaFicha(id, clave) {
  const caja = document.getElementById('ficha-baja');
  if (!caja) return;
  const p = productoDe(id);
  const ok = !!p && window.Baja.puede(p, {
    cerrada: cerrada(),
    enEspera: Espera.enEspera(p, clave || null) || !!(clave && window.Aviso.esAgotada(p, clave))
  });
  const b = ok ? bajaConBuzon(p) : null;
  if (!b) { caja.hidden = true; caja.innerHTML = ''; return; }
  caja.hidden = false;
  caja.innerHTML = '<a class="btn btn-suave btn-secundario ficha-baja-btn" href="' + escapeHtml(b.url) + '"' +
    b.attrs + ' target="_blank" rel="noopener">' + escapeHtml(window.Baja.TEXTO_BOTON) + '</a>';
}

function tarjetaHtml(p) {
  const foto = fotoCard(p.photo);
  const nuevo = window.Novedades.esNuevo(p, Date.now());
  const hoy = esOfertaDiaHoy(p);
  return `
    <div class="card" data-id="${p.id}" role="button" tabindex="0" aria-label="Ver detalle de ${escapeHtml(p.name)}">
      <div class="card-foto">
        <img src="${foto.src}" ${foto.srcset ? `srcset="${foto.srcset}" sizes="(max-width:480px) 45vw, 220px"` : ''}
             alt="${escapeHtml(p.name)}" loading="lazy" decoding="async" onerror="imgFallback(this)">
        ${botonFavHtml(p.id)}
        ${p.enOferta || nuevo ? `<div class="card-sellos">
          ${hoy ? `<span class="card-oferta">🔥 HOY</span>` : ''}
          ${window.Descuento.sello(p) ? `<span class="card-oferta">${window.Descuento.sello(p)}</span>` : ''}
          ${nuevo ? `<span class="card-nuevo">NUEVO</span>` : ''}
        </div>` : ''}
      </div>
      <div class="body">
        <div class="nom">${escapeHtml(p.name)}</div>
        ${estrellasTarjetaHtml(p)}
        ${p.notes ? `<div class="desc">${escapeHtml(p.notes)}</div>` : ''}
        <div class="precio-linea">${precioHtml(p)}</div>
        ${avisoQuedanHtml(p)}
        ${p.envio ? `<div class="envio-chip${/desde/i.test(p.envio.corto) ? ' envio-chip-cond' : ''}">${escapeHtml(p.envio.corto)}</div>` : ''}
        <div class="card-accion" id="acc-${p.id}">${accionHtml(p.id)}</div>
      </div>
    </div>`;
}

// Reclamo de gestores. Es un <button>, no una .card: la rejilla delega los
// clics con closest('.card'), así que esto no puede confundirse con un producto.
// Sin cifra de comisión a propósito (decisión del usuario): lo que se publica en
// Internet compromete, y los porcentajes se hablan con Ruth caso por caso.
// Enlace del grupo de ESTA página (''= no se enseña nada del grupo). Solo la casa tiene el suyo
// salvo que el bloque de un socio traiga el propio (ver grupo.js).
function enlaceGrupo() {
  return window.Grupo.enlaceDe(CAT && CAT.tienda, NEGOCIO);
}

function tarjetaGrupoHtml(url) {
  return `<a class="cta-grupo" id="cta-grupo" href="${escapeHtml(url)}" target="_blank" rel="noopener">
    <span class="cta-grupo-txt">
      <span class="cta-grupo-tit">👥 Únete a nuestro grupo de WhatsApp</span>
      <span class="cta-grupo-sub">Las ofertas y novedades llegan primero ahí.</span>
    </span>
    <span class="btn cta-grupo-btn">Unirme al grupo</span>
  </a>`;
}

function tarjetaComisionistaHtml() {
  return `<button type="button" class="cta-comi" id="cta-comi">
    <span class="cta-comi-txt">
      <span class="cta-comi-tit">Gana dinero con 3B</span>
      <span class="cta-comi-sub">Comparte los productos con tu gente y cobra tu comisión por cada venta que entre por tu enlace.</span>
    </span>
    <span class="btn cta-comi-btn">Quiero mi enlace</span>
  </button>`;
}

// Los «más vendidos» son los que publica Stock+ con las ventas reales de los últimos
// 30 días (CAT.masVendidos = códigos en orden de unidades vendidas). No es la marca
// manual `destacado`. La fila los pinta y la parrilla los omite para no duplicar ids
// `acc-<id>`: si el mismo producto se pintara dos veces, refrescarAcciones solo
// encontraría el primero y la cantidad de la otra copia dejaría de actualizarse.
function itemsMasVendidos() {
  const codigos = Array.isArray(CAT && CAT.masVendidos) ? CAT.masVendidos : [];
  if (!codigos.length) return [];
  // Los productos en `espera` no se pueden añadir: no se recomiendan como compra.
  const publicados = new Map((CAT.items || [])
    .filter((p) => p && !p.espera)
    .map((p) => [p.codigo, p]));
  return codigos
    .map((codigo) => publicados.get(String(codigo).toUpperCase()))
    .filter(Boolean);
}

function itemsSeleccion() {
  // La selección es curada a mano (destacado). Si un producto también está en el ranking
  // real, se queda solo en «Los más vendidos» para no pintar dos veces la misma ficha.
  const enMasVendidos = new Set(itemsMasVendidos().map((p) => p.id));
  return (CAT.items || [])
    .filter((p) => p && p.destacado && !p.espera && !enMasVendidos.has(p.id));
}

function renderSeleccion() {
  const sec = document.getElementById('seleccion-3b');
  if (!sec) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const seleccion = window.Orden.filtrar(itemsSeleccion(), soloEnvioGratis);
  const mostrar = !buscando && seleccion.length > 0;
  sec.hidden = !mostrar;
  if (mostrar) document.getElementById('seleccion-tira').innerHTML = seleccion.map(tarjetaHtml).join('');
  else document.getElementById('seleccion-tira').innerHTML = '';
}

function renderMasVendidos() {
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  // El chip de mensajería manda también aquí: con el filtro puesto, un carrusel de
  // productos que NO la llevan contradice lo que el cliente acaba de pedir. Si no queda
  // ninguno, la sección entera se esconde sola (lo decide `mostrar`, más abajo).
  // El ORDEN no se toca a propósito: es el ranking de ventas que publica Stock+.
  const vendidos = window.Orden.filtrar(itemsMasVendidos(), soloEnvioGratis);
  const sec = document.getElementById('mas-vendidos');
  const mostrar = !buscando && vendidos.length > 0;
  sec.hidden = !mostrar;
  if (mostrar) document.getElementById('mv-tira').innerHTML = vendidos.map(tarjetaHtml).join('');
  else document.getElementById('mv-tira').innerHTML = '';
}

// Pinta los controles de orden y filtro según lo que soporte el catálogo cargado. Si no
// hay ninguna opción útil, la fila entera queda oculta: mientras Stock+ no publique
// `creado` ni `envioGratis`, la tienda se ve exactamente como antes.
function renderControles() {
  const cont = document.getElementById('controles');
  const sel = document.getElementById('orden-sel');
  const chip = document.getElementById('btn-envio-gratis');
  if (!cont || !sel || !chip) return;
  const items = CAT.items || [];
  const ops = window.Orden.opcionesUtiles(items);
  sel.innerHTML = ops.map((o) => `<option value="${o.id}">${escapeHtml(o.texto)}</option>`).join('');
  sel.value = ops.some((o) => o.id === ordenSel) ? ordenSel : 'az';
  ordenSel = sel.value;   // si la opción elegida ya no existe en este catálogo, vuelve a A–Z
  const hayEnvio = window.Orden.hayEnvioGratis(items);
  chip.hidden = !hayEnvio;
  if (!hayEnvio) soloEnvioGratis = false;   // chip oculto => filtro apagado, o la parrilla quedaría vacía sin salida
  chip.setAttribute('aria-pressed', String(soloEnvioGratis));
  const selP = document.getElementById('precio-sel');
  if (selP) {
    const rs = window.Orden.rangosUtiles(items);
    selP.hidden = rs.length === 0;
    if (!rs.length) rangoPrecio = '';
    selP.innerHTML = '<option value="">Cualquier precio</option>' +
      rs.map((r) => `<option value="${r.id}">${escapeHtml(r.texto)}</option>`).join('');
    selP.value = rs.some((r) => r.id === rangoPrecio) ? rangoPrecio : '';
    rangoPrecio = selP.value;
  }
  // Con una sola opción de orden y sin filtro no hay nada que elegir: fuera. Lo decide
  // renderChipFav() porque el chip de favoritos y el filtro de precio también cuentan.
  renderChipFav();
}

// Chip de favoritos, enlace «Enviar mi lista» y visibilidad de la fila de controles.
// 🔴 renderControles() escondia #controles entero si no habia orden ni mensajeria: el chip
// de favoritos y el select de precio tienen que contar, o quedarian invisibles.
function renderChipFav() {
  if (!CAT) return;
  const cont = document.getElementById('controles');
  const chip = document.getElementById('btn-favoritos');
  const selP = document.getElementById('precio-sel');
  const items = CAT.items || [];
  const vigentes = window.Favoritos.vigentes(favoritos, items);
  if (chip) {
    chip.hidden = !(vigentes.length > 0 || soloFavoritos);
    chip.setAttribute('aria-pressed', String(soloFavoritos));
    const n = document.getElementById('fav-n');
    if (n) n.textContent = String(vigentes.length);
  }
  if (cont) {
    const sinOrden = window.Orden.opcionesUtiles(items).length < 2;
    const sinEnvio = !window.Orden.hayEnvioGratis(items);
    cont.hidden = sinOrden && sinEnvio && (!chip || chip.hidden) && (!selP || selP.hidden);
  }
  const caja = document.getElementById('fav-enviar');
  if (caja) {
    const a = caja.querySelector('a');
    const destino = destinoWhatsApp();
    const prods = vigentes.map(productoDe).filter(Boolean);
    const ok = soloFavoritos && prods.length > 0 && !!destino && !!a;
    caja.hidden = !ok;
    if (ok) a.href = 'https://api.whatsapp.com/send?phone=' + destino + '&text=' + encodeURIComponent(window.Favoritos.mensaje(prods, fmt));
  }
}

function alternarFav(id) {
  favoritos = window.Favoritos.alternar(favoritos, id);
  guardarFav();
  const esFav = favoritos.indexOf(id) !== -1;
  document.querySelectorAll('[data-fav]').forEach((b) => {
    if (b.dataset.fav !== id) return;
    b.setAttribute('aria-pressed', String(esFav));
    b.setAttribute('aria-label', esFav ? 'Quitar de favoritos' : 'Guardar en favoritos');
    b.textContent = esFav ? '♥' : '♡';
    if (esFav) {
      b.classList.remove('late');
      void b.offsetWidth;   // reinicia la animacion si se marca dos veces seguidas
      b.classList.add('late');
      b.addEventListener('animationend', () => b.classList.remove('late'), { once: true });
    }
  });
  pintarFichaFav();
  renderChipFav();
  if (soloFavoritos) renderGrid();   // el que se quito tiene que desaparecer
}

// Boton «Guardar» de la ficha.
function pintarFichaFav() {
  const b = document.getElementById('ficha-fav');
  if (!b) return;
  const esFav = !!productoModal && favoritos.indexOf(productoModal) !== -1;
  b.setAttribute('aria-pressed', String(esFav));
  b.textContent = esFav ? '♥ Guardado' : '♡ Guardar';
}

// «Vistos hace poco». Marcado compacto (rel-card) y SIN botones de cantidad: pintar aqui
// la tarjeta completa duplicaria el id acc-<id> de la parrilla.
function renderRecientes() {
  const sec = document.getElementById('recientes');
  const tira = document.getElementById('recientes-tira');
  if (!sec || !tira || !CAT) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const prods = recientes.map(productoDe).filter(Boolean).slice(0, 10);
  const mostrar = !buscando && prods.length > 0;
  sec.hidden = !mostrar;
  tira.innerHTML = mostrar ? prods.map((x) =>
    '<button type="button" class="rel-card completar-card" data-reciente="' + escapeHtml(x.id) + '">' +
    '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
    '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
    '<span class="rel-precio">' + precioCorto(x) + '</span>' +
    '</button>').join('') : '';
}

// ── 🔥 Oferta del día (ofertadia.js) ──
// Corrige la hora del telefono con la cabecera Date de catalogo.json (DESFASE_RELOJ).
// Marcado SIN botones de cantidad: la tarjeta completa duplicaria el id acc-<id> de la
// parrilla. Todo con addEventListener (el CSP bloquea los manejadores en linea).
let DESFASE_RELOJ = 0;
let ofertaDiaActual = null;      // {item, hasta} mientras hay una oferta viva en pantalla
let relojOfertaDia = null;       // id del setInterval de 1 s
function ahoraCorregido() { return Date.now() + DESFASE_RELOJ; }

function esOfertaDiaHoy(p) {
  return !!(p && window.OfertaDia && CAT && window.OfertaDia.vigente({ ofertaDia: CAT.ofertaDia, items: [p] }, ahoraCorregido()));
}

function pararRelojOfertaDia() {
  if (relojOfertaDia) { clearInterval(relojOfertaDia); relojOfertaDia = null; }
}

function tickOfertaDia() {
  const el = document.getElementById('od-reloj');
  if (!el || !ofertaDiaActual) { pararRelojOfertaDia(); return; }
  const r = window.OfertaDia.restante(ofertaDiaActual.hasta, ahoraCorregido());
  if (!r.terminada) { el.textContent = 'Termina en ' + window.OfertaDia.formato(r); return; }
  // Llego a cero: el bloque lo dice y el catalogo se vuelve a pedir (la publicacion de la
  // oferta nueva tarda ~1 min, por eso dos reintentos). Si el catalogo aun trae la vieja,
  // vigente() la descarta porque hasta ya paso: el reloj no se reinicia.
  pararRelojOfertaDia();
  el.textContent = 'Esta oferta terminó. Mañana hay otra 🔥';
  const ver = document.getElementById('od-ver');
  if (ver) ver.hidden = true;
  ofertaDiaActual = null;
  [75000, 180000].forEach((ms) => setTimeout(() => { ultimaRevalidacion = 0; revalidarCierre(); }, ms));
}

function renderOfertaDia() {
  const sec = document.getElementById('oferta-dia');
  if (!sec || !CAT || !window.OfertaDia) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const v = buscando ? null : window.OfertaDia.vigente(CAT, ahoraCorregido());
  pararRelojOfertaDia();
  ofertaDiaActual = v;
  sec.hidden = !v;
  if (!v) return;
  const p = v.item;
  const foto = fotoCard(p.photo);
  const img = document.getElementById('od-foto');
  img.src = foto.src;
  if (foto.srcset) img.srcset = foto.srcset; else img.removeAttribute('srcset');
  img.alt = p.name;
  document.getElementById('od-nom').textContent = p.name;
  document.getElementById('od-precio').innerHTML = precioHtml(p, false);
  document.getElementById('od-sello').textContent = window.Descuento.sello(p) || '';
  const ver = document.getElementById('od-ver');
  ver.hidden = false;
  ver.dataset.id = p.id;
  tickOfertaDia();
  if (ofertaDiaActual && !document.hidden) relojOfertaDia = setInterval(tickOfertaDia, 1000);
}

// «Productos que regresan» (2026-12-10): misma tira compacta que «Vistos hace poco» y
// «Recién llegado», pero solo con los productos que estuvieron agotados y volvieron a
// entrar. Stock+ publica `regreso` (fecha del movimiento de entrada) en el catálogo.
// Solo en la portada, sin búsqueda ni filtros, igual que las otras tiras.
function renderRegresos() {
  const sec = document.getElementById('regresos');
  const tira = document.getElementById('regresos-tira');
  if (!sec || !tira || !CAT) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const prods = buscando ? [] : (CAT.items || [])
    .filter((p) => p && Number(p.regreso) > 0)
    .sort((a, b) => Number(b.regreso) - Number(a.regreso))
    .slice(0, 10);
  const mostrar = prods.length > 0;
  sec.hidden = !mostrar;
  tira.innerHTML = mostrar ? prods.map((x) =>
    '<button type="button" class="rel-card completar-card" data-regreso="' + escapeHtml(x.id) + '">' +
    '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
    '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
    '<span class="rel-precio">' + precioCorto(x) + '</span>' +
    '</button>').join('') : '';
}

// «Se agotaron — avísame cuando vuelvan» (2026-12-13): misma tira compacta que las demás,
// para que el cliente vea que el producto existe aunque hoy no haya y deje su aviso. Si
// Stock+ publica cuánta gente espera, se muestra el número (sin nombres).
function renderAgotadosDemanda() {
  const sec = document.getElementById('agotados-demanda');
  const tira = document.getElementById('agotados-demanda-tira');
  if (!sec || !tira || !CAT) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const prods = buscando ? [] : agotadosDeLaPagina().slice(0, 10);
  const mostrar = prods.length > 0;
  sec.hidden = !mostrar;
  tira.innerHTML = mostrar ? prods.map((a) => {
    const foto = a.foto ? fotoMosaico(a.foto) : '';
    const espera = Number(a.esperando) || 0;
    const pie = espera > 0 ? '🔔 ' + espera + ' esperando' : '🔔 Avísame';
    return '<button type="button" class="rel-card completar-card" data-agotado-demanda="' + escapeHtml(a.codigo) + '">' +
      '<span class="rel-foto">' + (foto ? '<img src="' + escapeHtml(foto) + '" alt="" loading="lazy">' : '') + '</span>' +
      '<span class="rel-nom">' + escapeHtml(a.name) + '</span>' +
      '<span class="rel-precio">' + escapeHtml(pie) + '</span>' +
      '</button>';
  }).join('') : '';
}

// «Recién llegado». Gemela de renderRecientes: marcado compacto, SIN botones de cantidad
// (la tarjeta completa duplicaría el id acc-<id> de la parrilla).
function renderNuevos() {
  const sec = document.getElementById('nuevos');
  const tira = document.getElementById('nuevos-tira');
  if (!sec || !tira || !CAT) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const prods = window.Novedades.lista(window.Orden.filtrar(CAT.items || [], soloEnvioGratis), Date.now());
  const mostrar = !buscando && prods.length >= 2;
  sec.hidden = !mostrar;
  tira.innerHTML = mostrar ? prods.map((x) =>
    '<button type="button" class="rel-card completar-card" data-nuevo="' + escapeHtml(x.id) + '">' +
    '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
    '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
    '<span class="rel-precio">' + precioCorto(x) + '</span>' +
    '</button>').join('') : '';
  const ver = document.getElementById('nuevos-ver-todo');
  if (ver) ver.hidden = !mostrar || !window.Orden.opcionesUtiles(CAT.items || []).some((o) => o.id === 'nuevo');
}

// Colecciones de la portada (2026-11-19). Gemela de renderNuevos: marcado compacto, SIN botones
// de cantidad. Solo existe en index.html: si el elemento no esta, no se pinta.
function renderColecciones() {
  if (!CAT || !window.Colecciones) return;
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  const cols = buscando ? [] : window.Colecciones.deCatalogo({
    colecciones: CAT.colecciones,
    items: window.Orden.filtrar(CAT.items || [], soloEnvioGratis),
  });
  ['regalar', 'apagones'].forEach((id) => {
    const sec = document.getElementById('col-' + id);
    const tira = document.getElementById('col-' + id + '-tira');
    const tit = document.getElementById('col-' + id + '-tit');
    if (!sec || !tira) return;
    const c = cols.find((x) => x.id === id);
    sec.hidden = !c;
    if (tit) tit.textContent = c ? c.titulo : '';
    tira.innerHTML = c ? c.items.map((x) =>
      '<button type="button" class="rel-card completar-card" data-col="' + escapeHtml(x.id) + '">' +
      '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
      '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
      '<span class="rel-precio">' + precioCorto(x) + '</span>' +
      '</button>').join('') : '';
  });
}

// ── Sugerencias del buscador ──
let sugActiva = -1;

function resaltar(nombre, t) {
  const n = window.Buscar.normaliza(nombre);
  const q = window.Buscar.normaliza(t).trim();
  const i = n.length === nombre.length ? n.indexOf(q) : -1;   // si la normalizacion cambia el largo, sin resaltar
  if (i < 0) return escapeHtml(nombre);
  return escapeHtml(nombre.slice(0, i)) + '<b>' + escapeHtml(nombre.slice(i, i + q.length)) + '</b>' + escapeHtml(nombre.slice(i + q.length));
}

function ocultarSugerencias() {
  const box = document.getElementById('sugerencias');
  if (!box) return;
  box.hidden = true;
  box.innerHTML = '';
  sugActiva = -1;
}

function pintarSugerencias(valor) {
  const box = document.getElementById('sugerencias');
  if (!box) return;
  const lista = CAT ? window.Buscar.sugerencias(CAT.items || [], valor) : [];
  sugActiva = -1;
  if (!lista.length) { ocultarSugerencias(); return; }
  const t = valor.trim();
  box.innerHTML = lista.map((p) =>
    '<button type="button" class="sug" role="option" data-sug="' + escapeHtml(p.id) + '">' +
    '<span class="sug-nom">' + resaltar(p.name, t) + '</span>' +
    '<span class="sug-precio">' + fmt(p.precioCUP) + ' CUP</span></button>').join('') +
    '<button type="button" class="sug sug-todos" data-sug-todos="1">Ver todos los resultados de «' + escapeHtml(t) + '»</button>';
  box.hidden = false;
}

function moverSugerencia(delta) {
  const box = document.getElementById('sugerencias');
  if (!box || box.hidden) return;
  const botones = box.querySelectorAll('.sug');
  if (!botones.length) return;
  botones.forEach((b) => b.classList.remove('activa'));
  sugActiva = (sugActiva + delta + botones.length) % botones.length;
  botones[sugActiva].classList.add('activa');
  botones[sugActiva].scrollIntoView({ block: 'nearest' });
}

// Buscó algo que no está: en vez de un callejón sin salida, un botón que abre WhatsApp
// con lo que escribió. El destino es el mismo criterio que el del pedido —quien pone el
// precio, atiende—: el gestor con recargo si se entró por su página, y si no, la casa.
function pintarPregunta(termino) {
  const caja = document.getElementById('vacio-pregunta');
  if (!caja) return;
  const t = window.Faltante.limpiar(termino);
  // 🔴 "Quien pone precio, atiende" vale para la mercancia de la CASA. En la tienda
  // de un negocio asociado no cae recargo ninguno (lo apaga lib/catalogoWeb.js) y
  // precios-gestores.json no lleva sus productos: el gestor no pone ese precio, asi
  // que el pedido va al numero de la casa, donde el bot lo anota y lo reenvia al socio.
  // (El ?ref= y la linea `Vendedor:` NO se tocan: el gestor sigue cobrando su comision.)
  const destino = destinoWhatsApp();
  const url = window.Faltante.enlace(destino, t);
  if (!url) { caja.hidden = true; caja.innerHTML = ''; return; }   // vacío por el chip, no por una búsqueda
  caja.hidden = false;
  caja.innerHTML = '<a class="btn btn-primario" href="' + escapeHtml(url) +
    '" target="_blank" rel="noopener">Pregúntanos por «' + escapeHtml(t) + '»</a>' +
    '<p class="vacio-sub">Te decimos si lo tenemos o si te lo podemos conseguir.</p>';
}

function renderGrid() {
  const items = visibles();
  const buscando = busqueda.trim() !== '' || filtroCat !== '' || filtroOferta || filtroColeccion !== '' || soloFavoritos || rangoPrecio !== '';
  // En la portada los productos de Selección 3B y Los más vendidos viven en sus
  // carruseles; aquí se omiten para no duplicar ids. Al buscar o filtrar no hay
  // carruseles, así que entran.
  const enFila = new Set([...itemsSeleccion(), ...itemsMasVendidos()].map((p) => p.id));
  const base = buscando ? items : items.filter((p) => !enFila.has(p.id));
  const lista = window.Orden.ordenar(window.Orden.filtrar(base, soloEnvioGratis), ordenSel);
  // Búsquedas sin resultado: solo una vez por combinación de búsqueda/filtros, para no
  // llenar la analítica con el mismo evento cada vez que se repinta la parrilla.
  if (buscando && lista.length === 0) {
    const claveBusqueda = busqueda.trim().toLowerCase() + '|' + filtroCat + '|' + (filtroOferta ? 'oferta' : '') + '|' + (soloEnvioGratis ? 'envio' : '');
    if (window.__ultimaBusquedaSinResultados !== claveBusqueda) {
      window.__ultimaBusquedaSinResultados = claveBusqueda;
      metrica('busqueda_sin_resultados', { q: busqueda.trim(), cat: filtroCat || '' });
    }
  } else {
    window.__ultimaBusquedaSinResultados = '';
  }
  // El aviso de «sin resultados» se decide con la lista FINAL, ya filtrada y ordenada, y
  // el chip de mensajería cuenta como filtro: si no, al dejar la parrilla vacía solo con
  // el chip, el cliente se queda ante una pantalla en blanco sin explicación.
  document.getElementById('vacio').hidden = !(lista.length === 0 && (buscando || soloEnvioGratis));
  const vacioP = document.querySelector('#vacio > p');
  if (vacioP) vacioP.textContent = (soloFavoritos && window.Favoritos.vigentes(favoritos, CAT.items || []).length === 0) ? SIN_FAVORITOS_TEXTO : VACIO_TEXTO;
  pintarPregunta(busqueda);
  pintarAgotadosBusqueda(lista.length === 0);
  const tarjetas = lista.map(tarjetaHtml);
  // El reclamo de gestores va DENTRO de la parrilla, ocupando una fila entera
  // (.cta-comi trae grid-column:1/-1). Antes vivía en un hueco aparte: pegado
  // encima del catálogo competía con la tarjeta de encargos, y debajo quedaba
  // detrás de 224 productos y no lo veía nadie. Al buscar o filtrar no sale.
  // El grupo va primero (posición mayor) para no desplazar la de gestores al insertar.
  const urlGrupo = enlaceGrupo();
  if (!buscando && urlGrupo && tarjetas.length > CTA_GRUPO_TRAS_N) {
    tarjetas.splice(CTA_GRUPO_TRAS_N, 0, tarjetaGrupoHtml(urlGrupo));
  }
  if (!buscando && tarjetas.length > CTA_COMI_TRAS_N) {
    tarjetas.splice(CTA_COMI_TRAS_N, 0, tarjetaComisionistaHtml());
  }
  document.getElementById('grid').innerHTML = tarjetas.join('');
  renderSeleccion();
  renderMasVendidos();
  renderOfertaDia();
  renderNuevos();
  renderRecientes();
  renderRegresos();
  renderAgotadosDemanda();
  renderChipFav();
}

// El aviso largo de la ficha. Se repinta junto a la acción porque la combinación elegida
// puede estar pedida aunque el producto tenga otras libres.
function pintarEsperaFicha(id, clave) {
  const el = document.getElementById('espera-ficha');
  if (!el) return;
  if (Espera.enEspera(productoDe(id), clave || null)) {
    el.textContent = Espera.AVISO_LARGO;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

// El botón de preguntar de la ficha. Se repinta junto a la acción porque el texto cambia
// si la combinación elegida está pedida.
//
// 🔴 El destino sale de destinoWhatsApp(), el mismo que usan el pedido y la búsqueda sin
// resultados: quien pone el precio, atiende.
function pintarPreguntarProducto(id, clave) {
  const caja = document.getElementById('ficha-preguntar');
  if (!caja) return;
  const p = productoDe(id);
  // Combinación agotada: el aviso ya va en la acción principal; no se duplica otro botón.
  if (clave && window.Aviso.esAgotada(p, clave) && window.Aviso.enlace(CAT && CAT.whatsapp, p, clave)) {
    caja.hidden = true; caja.innerHTML = ''; return;
  }
  const esperando = Espera.enEspera(p, clave || null);
  // 🔴 Lo que está en espera pide «avísame»: eso lo anota Stock+ solo (aviso.js, contrato con
  // lib/avisoVuelta.js) y por eso va SIEMPRE al número de la casa, nunca al del gestor.
  if (esperando) {
    const avisoB = avisoConBuzon(p, clave);
    if (avisoB) {
      caja.hidden = false;
      caja.innerHTML = '<a class="btn btn-suave btn-secundario ficha-preguntar-btn" href="' +
        escapeHtml(avisoB.url) + '"' + avisoB.attrs + ' target="_blank" rel="noopener">' + escapeHtml(window.Aviso.TEXTO_BOTON_ESPERA) + '</a>';
      return;
    }
  }
  const destino = destinoWhatsApp();
  const url = window.Preguntar.enlace(destino, p, esperando);
  if (!url) { caja.hidden = true; caja.innerHTML = ''; return; }   // sin número no se enseña
  const texto = esperando ? window.Preguntar.TEXTO_BOTON_ESPERA : window.Preguntar.TEXTO_BOTON;
  caja.hidden = false;
  caja.innerHTML = '<a class="btn btn-suave btn-secundario ficha-preguntar-btn" href="' +
    escapeHtml(url) + '" target="_blank" rel="noopener">💬 ' + escapeHtml(texto) + '</a>';
}

// «⚡ Pedir solo este» (2026-11-07): boton secundario bajo la accion de la ficha. Solo sale cuando
// el producto se puede vender ahora. Es un <button> con `data-solo` (el CSP prohibe onclick).
function pintarSoloFicha(id, clave) {
  const caja = document.getElementById('modal-solo');
  if (!caja) return;
  const p = productoDe(id);
  const ok = !!p && window.PedidoSolo.puede({
    cerrada: cerrada(),
    enEspera: Espera.enEspera(p, clave || null),
    agotada: !!(clave && window.Aviso.esAgotada(p, clave)),
    conVariantes: !!variantesDe(p),
    clave: clave || null,
    tope: topeDe(id, clave || null)
  });
  if (!ok) { caja.hidden = true; caja.innerHTML = ''; return; }
  caja.hidden = false;
  caja.innerHTML = '<button type="button" class="btn btn-suave ficha-solo-btn" data-solo="' +
    escapeHtml(claveCarrito(id, clave || null)) + '">' + window.PedidoSolo.TEXTO_BOTON + '</button>';
}

// La confirmación de la ficha: «✓ Listo — ver mi pedido (N)». Solo sale si ESTE producto
// tiene alguna línea en el pedido (con o sin combinación elegida).
//
// 🔴 Es un <button>, no un <a>: abre el carrito, que es una capa del historial. Un enlace
// metería una entrada de más y el «atrás» dejaría de cerrar bien.
function pintarListoFicha(id) {
  const caja = document.getElementById('ficha-listo');
  if (!caja) return;
  // Tienda cerrada: la ficha informa, no vende — mismo criterio que accionHtml(), que
  // devuelve vacío, y que la barra inferior, que se esconde. Sin esto el botón sería el
  // único camino al pedido que queda abierto justo cuando el negocio está cerrado.
  if (cerrada()) { caja.hidden = true; caja.innerHTML = ''; return; }
  const hay = window.Listo.enElPedido(id, carrito);
  const txt = hay ? window.Listo.texto(unidadesEnCarrito()) : '';
  if (!txt) { caja.hidden = true; caja.innerHTML = ''; return; }
  caja.hidden = false;
  caja.innerHTML = '<button type="button" class="btn btn-primario ficha-listo-btn" ' +
    'data-ver-pedido="1">' + escapeHtml(txt) + '</button>';
}

// La frase del umbral en la ficha: «añádelo y te faltarán X para la mensajería gratis».
// Se repinta junto a la accion porque depende del carrito, y el carrito cambia sin
// cerrar la ficha (el boton «Añadir» esta justo encima de esta linea).
//
// 🔴 El umbral y el elegible salen de envioGratis() / totalCarritoElegible(), que ya
// descuentan el transporte aparte. No se recalculan aqui: si cambia la regla del
// umbral, cambia en un solo sitio.
//
// 🔴 Con la tienda cerrada no se empuja a comprar: mismo criterio que accionHtml() y
// que pintarListoFicha().
function pintarUmbralFicha(id, clave) {
  const caja = document.getElementById('ficha-umbral');
  if (!caja) return;
  const p = productoDe(id);
  const eg = envioGratis();
  const txt = cerrada() ? '' : window.Umbral.mensaje({
    activo: eg.activo,
    umbral: eg.umbral,
    elegible: totalCarritoElegible(),
    precio: p && p.precioCUP,
    aparte: esAparte(p),
    espera: Espera.enEspera(p, clave || null) || !!(clave && window.Aviso.esAgotada(p, clave)),
    formato: faltaEnvioTexto
  });
  caja.hidden = !txt;
  caja.textContent = txt;
}

function refrescarAcciones(id) {
  const el = document.getElementById('acc-' + id);
  if (el) el.innerHTML = accionHtml(id);
  if (productoModal === id) {
    const v = variantesDe(productoDe(id));
    const m = document.getElementById('modal-accion');
    const claveActual = claveElegida(v, seleccionVar) || claveAgotadaElegida(v, seleccionVar);
    if (m) m.innerHTML = accionHtml(id, claveActual);
    pintarEsperaFicha(id, claveActual);
    pintarPreguntarProducto(id, claveActual);
    pintarListoFicha(id);
    pintarSoloFicha(id, claveActual);
    pintarBajaFicha(id, claveActual);
    pintarUmbralFicha(id, claveActual);
    pintarChipsVariante(id);
  }
}

// Una fila de chips POR EJE. Los valores que no existen con lo ya elegido en el otro
// eje salen deshabilitados: así el cliente ve que ese color no viene en esa talla, en
// vez de poder elegirlo y llevarse un chasco.
function pintarChipsVariante(id) {
  const wrap = document.getElementById('modal-tallas');
  if (!wrap) return;
  const v = variantesDe(productoDe(id));
  if (!v) { wrap.hidden = true; wrap.innerHTML = ''; return; }
  wrap.hidden = false;
  wrap.innerHTML = v.ejes.map((eje, i) => {
    const chips = valoresDeEje(v, i).map((val) => {
      const sel = seleccionVar[i] === val;
      const posible = valorPosible(v, i, val, seleccionVar);
      const agot = posible && valorAgotado(v, i, val, seleccionVar);
      return `<button type="button" class="chip-var${agot ? ' chip-agotada' : ''}" data-eje="${i}" data-val="${escapeHtml(val)}"` +
        ` aria-pressed="${sel}"${agot ? ` aria-label="${escapeHtml(val)}, agotada"` : ''}${posible ? '' : ' disabled'}>${escapeHtml(val)}</button>`;
    }).join('');
    return `<div class="var-fila"><div class="var-tit">${escapeHtml(eje)}:</div>${chips}</div>`;
  }).join('');
}

// ── Detalle de producto (modal) ──

// Relacionados de la ficha abierta. Con menos de dos candidatos la seccion no se pinta
// (lo decide relacionados.js, no esta funcion).
function pintarRelacionados(p) {
  const sec = document.getElementById('modal-rel');
  const tira = document.getElementById('rel-tira');
  if (!sec || !tira) return;
  const lista = window.Relacionados.elegir(p, CAT.items || [], 6);
  if (!lista.length) { sec.hidden = true; tira.innerHTML = ''; return; }
  sec.hidden = false;
  tira.innerHTML = lista.map((x) =>
    `<button type="button" class="rel-card" data-rel="${x.id}">` +
    `<span class="rel-foto"><img src="${fotoMosaico(x.photo)}" alt="" loading="lazy"></span>` +
    `<span class="rel-nom">${escapeHtml(x.name)}</span>` +
    `<span class="rel-precio">${window.Relacionados.precioTexto(x)}</span>` +
    `</button>`).join('');
}

// Galería de la ficha: las fotos del producto abierto y cuál se está viendo.
let galeriaFotos = [];
let galeriaIndice = 0;

// Pinta la tira y pone la foto `i` en grande. Con una sola foto la tira queda oculta:
// un carrusel de un elemento es ruido.
function pintarGaleria(i) {
  galeriaIndice = i;
  const img = document.getElementById('modal-img');
  const tira = document.getElementById('modal-miniaturas');
  limpiarFallback(img);   // por si la foto anterior falló: si no, su inicial tapa esta
  const grande = fotoDetalle(galeriaFotos[i]);
  const rapida = fotoCard(galeriaFotos[i]).src;
  img.src = rapida;
  if (grande !== rapida) {
    const pre = new Image();
    // Solo se cambia si la ficha sigue mostrando ESTA foto (no se cerró ni se pasó a otra).
    pre.onload = () => { if (img.getAttribute('src') === rapida) img.src = grande; };
    pre.src = grande;
  }
  if (galeriaFotos.length < 2) { tira.hidden = true; tira.innerHTML = ''; return; }
  tira.hidden = false;
  tira.innerHTML = galeriaFotos.map((u, n) =>
    `<button type="button" class="modal-miniatura" data-foto="${n}" aria-current="${n === i}" aria-label="Ver foto ${n + 1}">` +
    `<img src="${fotoMosaico(u)}" alt="" loading="lazy"></button>`).join('');
}

// Deslizar sobre la foto grande para pasar a la siguiente. Eventos de PUNTERO: el mismo
// codigo sirve para el dedo y para el raton.
//
// 🔴 Aqui NO se llama a preventDefault() ni se toca touch-action, a proposito: el
// navegador sigue mandando sobre el desplazamiento vertical de la pagina. Si decide que
// el gesto es un scroll suyo, emite 'pointercancel' y nosotros abandonamos. Esa es la
// señal, y por eso el cliente puede seguir bajando por la ficha con el dedo encima de la
// foto. Quien cambie esto por touchstart/touchmove con preventDefault, lo romperá.
let gestoX = null;
let gestoY = null;

function engancharGestoGaleria() {
  const caja = document.querySelector('.modal-foto');
  if (!caja) return;
  caja.addEventListener('pointerdown', (e) => {
    if (galeriaFotos.length < 2) return;
    gestoX = e.clientX;
    gestoY = e.clientY;
  });
  caja.addEventListener('pointercancel', () => { gestoX = null; gestoY = null; });
  caja.addEventListener('pointerup', (e) => {
    if (gestoX === null) return;
    const paso = window.Galeria.pasoDelGesto(e.clientX - gestoX, e.clientY - gestoY);
    gestoX = null;
    gestoY = null;
    if (!paso) return;
    pintarGaleria(window.Galeria.indiceSiguiente(galeriaIndice, galeriaFotos.length, paso));
  });
}

// ── Historial: el boton "atras" cierra lo que esta abierto ──
// Cada capa abierta (ficha, carrito) es una entrada del historial. Abrir hace
// pushState; cerrar hace history.back() y es el popstate quien cierra de verdad.
// 🔴 Nunca ocultes una capa a mano fuera de sincronizarCapas: dejarias una entrada
// del historial sin nada que cerrar y el siguiente "atras" sacaria al cliente.
let capasAbiertas = [];
let rutaActual = '';   // última ruta (portada/vitrina) pintada; la usa sincronizarRuta()

function sincronizarCapas(destino) {
  const plan = window.Historial.transicion(capasAbiertas, destino);
  plan.cerrar.forEach((k) => {
    if (k === 'carrito') ocultarCarrito(); else ocultarDetalle();
  });
  plan.abrir.forEach((c) => {
    if (c.tipo === 'carrito') mostrarCarrito(); else mostrarDetalle(c.id);
  });
  capasAbiertas = (destino || []).filter(Boolean);
  // La ficha es UN solo modal: cerrar la de arriba lo oculta entero, aunque debajo
  // quede otra ficha (pasa al volver atras desde "Mas de esta categoria"). Si en el
  // destino queda una ficha y el modal esta oculto, se repinta la que toca.
  const fichaViva = capasAbiertas.filter((c) => c.tipo === 'ficha').pop();
  if (fichaViva && document.getElementById('modal-detalle').hidden) mostrarDetalle(fichaViva.id);
}

function abrirCapa(capa) {
  const destino = capasAbiertas.concat([capa]);
  history.pushState({ capas: destino }, '', window.Historial.rutaDe(destino, location.search, RAIZ));
  sincronizarCapas(destino);
}

// Cierra la capa `tipo` SOLO si es la de arriba. Si no lo es (o el historial se
// perdio: una restauracion de pestaña, otro script que pisara el state...), se oculta
// a mano sin tocar el historial, que es preferible a arrastrarse otra capa por
// delante con un back() a ciegas.
function pedirCierreCapa(tipo) {
  const st = history.state;
  const capas = (st && Array.isArray(st.capas)) ? st.capas : [];
  const arriba = capas[capas.length - 1];
  if (arriba && arriba.tipo === tipo) { history.back(); return; }
  if (tipo === 'carrito') ocultarCarrito(); else ocultarDetalle();
  capasAbiertas = capasAbiertas.filter((c) => c.tipo !== tipo);
}

// El cliente dio "atras" (o "adelante"): el navegador ya cambio la URL; aqui solo
// se pone la pantalla de acuerdo con el punto del historial al que ha llegado.
function alCambiarHistorial(e) {
  const st = e.state;
  sincronizarCapas((st && Array.isArray(st.capas)) ? st.capas : []);
  sincronizarRuta();
}

// Punto de partida: la entrada actual es "nada abierto". Si se entro por /p/CODIGO
// la URL vuelve a la raiz AQUI y la ficha se apila encima (Step 5), para que el
// primer "atras" lleve al catalogo y no fuera de la tienda.
function prepararHistorial() {
  const esFicha = /^\/p\//.test(location.pathname);
  const base = esFicha ? RAIZ + location.search : location.pathname + location.search;
  history.replaceState({ capas: [] }, '', base);
  rutaActual = location.pathname + location.search;
}

function abrirDetalle(id) {
  const p = (CAT.items || []).find((x) => x.id === id);
  if (!p) return;
  abrirCapa({ tipo: 'ficha', id: id, codigo: p.codigo });
}

// Del Mar: la mercancia viaja en nevera. El texto lo escribe el dueno en Stock+ y llega en
// el bloque del negocio (tienda.neveraTexto). Solo se enseña en productos de Del Mar.
function neveraHtml(p) {
  const txt = String((CAT && CAT.tienda && CAT.tienda.neveraTexto) || '').trim();
  if (!txt || !p || p.negocio !== 'delmar') return '';
  return `<div class="envio-detalle nevera-detalle">${escapeHtml(txt)}</div>`;
}

// Pinta la ficha. NO toca el historial: la llama sincronizarCapas.
function mostrarDetalle(id) {
  const p = (CAT.items || []).find((x) => x.id === id);
  if (!p) return;
  metrica('producto_visto', { codigo: p.codigo, cat: p.cat, negocio: p.negocio || '3b' });
  productoModal = id;
  recientes = window.Buscar.anotarReciente(recientes, id);
  guardarRecientes();
  renderRecientes();
  pintarFichaFav();
  document.getElementById('modal-img').alt = p.name;
  document.getElementById('modal-img').setAttribute('onerror', 'imgFallback(this)');
  galeriaFotos = window.Galeria.fotosDe(p);
  pintarGaleria(0);
  const catsFicha = catsDe(p).map((c) => {
    const u = urlCategoria(c);
    return u ? '<a href="' + u + '">' + escapeHtml(c) + '</a>' : escapeHtml(c);
  });
  document.getElementById('modal-cat').innerHTML = catsFicha.join(' · ');
  document.getElementById('modal-nombre').textContent = p.name;
  document.getElementById('modal-desc').textContent = p.notes || '';
  document.getElementById('modal-precio').innerHTML = precioHtml(p, true) +
    (p.envio ? `<div class="envio-detalle">${escapeHtml(p.envio.largo)}</div>` : '') +
    neveraHtml(p);
  seleccionVar = [];
  pintarChipsVariante(id);
  document.getElementById('modal-accion').innerHTML = accionHtml(id, null);
  pintarEsperaFicha(id, null);
  pintarPreguntarProducto(id, null);
  pintarListoFicha(id);
  pintarSoloFicha(id, null);
  pintarBajaFicha(id, null);
  pintarUmbralFicha(id, null);
  reiniciarOpiniones();
  pintarOpiniones(id);
  pintarRelacionados(p);
  pintarCombos(p);
  const avisoComp = document.getElementById('compartir-aviso');
  if (avisoComp) avisoComp.textContent = '';   // no arrastrar el «copiado» del producto anterior

  elementoAnteriorFoco = document.activeElement;
  const modal = document.getElementById('modal-detalle');
  modal.hidden = false;
  document.getElementById('modal-cerrar').focus();
  document.addEventListener('keydown', capturarTecladoModal);
}

function cerrarDetalle() { pedirCierreCapa('ficha'); }

// Oculta la ficha. NO toca el historial: la llama sincronizarCapas.
function ocultarDetalle() {
  document.getElementById('modal-detalle').hidden = true;
  productoModal = null;
  reiniciarOpiniones();
  const secOp = document.getElementById('modal-opiniones');
  if (secOp) { secOp.hidden = true; secOp.innerHTML = ''; }
  const secRel = document.getElementById('modal-rel');
  if (secRel) { secRel.hidden = true; document.getElementById('rel-tira').innerHTML = ''; }
  const secCombos = document.getElementById('modal-combos');
  if (secCombos) { secCombos.hidden = true; document.getElementById('combos-tira').innerHTML = ''; }
  const btnCombos = document.getElementById('combos-add');
  if (btnCombos) { btnCombos.hidden = true; btnCombos.textContent = ''; btnCombos.removeAttribute('data-combo-add'); }
  seleccionVar = [];
  galeriaFotos = [];
  galeriaIndice = 0;
  const tira = document.getElementById('modal-miniaturas');
  if (tira) { tira.hidden = true; tira.innerHTML = ''; }
  const img = document.getElementById('modal-img');
  // Un src="" hace que el navegador re-pida la página entera como si fuera la imagen.
  // Sin el atributo, no hay petición: la foto vuelve a ponerse solo al abrir el detalle.
  if (img) img.removeAttribute('src');
  document.removeEventListener('keydown', capturarTecladoModal);
  if (elementoAnteriorFoco && elementoAnteriorFoco.isConnected) elementoAnteriorFoco.focus();
}

// Entrada por un enlace compartido: /p/<codigo>. El codigo es el corto del catalogo,
// no el id largo: es el que se comparte y el que entiende api/producto.js.
// Dos segmentos a proposito: codigoDeLaUrl() toma un solo segmento como codigo de
// gestor (/MARIA), asi que /p/XXXX no puede confundirse con un vendedor.
// 🔴 Se lee ANTES de prepararHistorial(), que deja la URL en la raiz.
function codigoDeFichaDeLaUrl() {
  const m = location.pathname.match(/^\/p\/([A-Za-z0-9]{1,8})\/?$/);
  return m ? m[1].toUpperCase() : '';
}

function abrirFichaPorCodigo(cod) {
  const p = (CAT.items || []).find((x) => String(x.codigo).toUpperCase() === cod);
  if (p) { abrirDetalle(p.id); return; }
  // Agotado: se busca en la lista COMPLETA, sin filtrar por negocio. Un enlace /p/XXXX de un
  // producto de un socio puede abrirse en la cáscara de la casa, y el aviso va al mismo
  // número (el de la casa) en los dos casos. (Negocio.aplicar conserva CAT.agotados tal cual.)
  const a = agotadosTodos().find((x) => String(x.codigo).toUpperCase() === cod);
  if (a) { abrirAgotado(a); return; }
  mostrarAvisoTexto('Ese producto ya no está disponible. Mira el resto del catálogo.');
}

// ── «Se nos agotó — avísame cuando vuelva» ──
// La lista `agotados` la publica Stock+ en la raíz del catálogo: {codigo, name, foto, cat, negocio?}
// SIN stock ni precio. Ausente ≡ vacía: sin ella la tienda se comporta como siempre.
function agotadosTodos() {
  return (CAT && Array.isArray(CAT.agotados)) ? CAT.agotados.filter((a) => a && a.codigo && a.name) : [];
}

// Los agotados de ESTA página (casa = sin campo `negocio`; socio = el suyo), sin los que ya
// están a la venta con ese código: un producto no puede salir a la vez disponible y agotado.
function agotadosDeLaPagina() {
  const visibles = new Set((CAT.items || []).map((x) => String(x.codigo).toUpperCase()));
  return agotadosTodos().filter((a) => {
    const neg = window.Negocio ? window.Negocio.deItem(a) : (a.negocio || '3b');
    return neg === NEGOCIO && !visibles.has(String(a.codigo).toUpperCase());
  });
}

function abrirAgotado(a) {
  document.getElementById('agotado-titulo').textContent = a.name;
  const foto = document.getElementById('agotado-foto');
  foto.innerHTML = '';
  if (a.foto) {
    const f = fotoCard(a.foto);
    const img = document.createElement('img');
    img.src = f.src;
    if (f.srcset) img.srcset = f.srcset;
    img.alt = a.name;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => { img.hidden = true; });
    foto.appendChild(img);
  }
  const boton = document.getElementById('agotado-aviso');
  const avM = avisoConBuzon(a, null);
  if (avM) {
    boton.href = avM.url;
    boton.setAttribute('data-buzon', 'aviso');
    boton.setAttribute('data-buzon-id', avM.id);
    boton.textContent = window.Aviso.TEXTO_BOTON;
    boton.hidden = false;
  } else {
    boton.hidden = true;   // sin número no se enseña un botón que no lleva a ningún sitio
  }
  elementoAnteriorFoco = document.activeElement;
  document.getElementById('agotado').hidden = false;
  document.getElementById('agotado-cerrar').focus();
  document.addEventListener('keydown', capturarTecladoAgotado);
}

function cerrarAgotado() {
  document.getElementById('agotado').hidden = true;
  document.removeEventListener('keydown', capturarTecladoAgotado);
  if (elementoAnteriorFoco && elementoAnteriorFoco.isConnected) elementoAnteriorFoco.focus();
}

function capturarTecladoAgotado(e) {
  const modal = document.getElementById('agotado');
  if (modal.hidden) return;
  if (e.key === 'Escape') { cerrarAgotado(); return; }
  if (e.key === 'Tab') atraparFoco(e, modal);
}

// Qué agotados se pintan bajo la parrilla (la lista ya es de esta página):
//  · búsqueda de texto  -> hasta 3 por nombre (manda sobre la categoría);
//  · categoría elegida, sin búsqueda -> hasta 12 de esa categoría;
//  · «Todo», ofertas, favoritos, filtro de precio o chip de envío gratis -> ninguno
//    (los agotados no tienen precio ni oferta, y en favoritos no tienen sentido).
// Devuelve {lista, mas}: `mas` = cuántos quedan ocultos tras «Ver más» (solo en categoría).
// «Ver más» despliega TODOS los de la categoría; el estado vive en agotadosVerTodos (nombre de la
// categoría desplegada) y se pierde al cambiar de categoría (setCat/setOferta y la guarda de aquí).
let agotadosVerTodos = '';
const AGOTADOS_CATEGORIA_MAX = 12;
function agotadosAPintar() {
  if (agotadosVerTodos && agotadosVerTodos !== filtroCat) agotadosVerTodos = '';
  if (soloFavoritos || rangoPrecio !== '') return { lista: [], mas: 0 };
  if (busqueda.trim()) return { lista: window.Buscar.sugerencias(agotadosDeLaPagina(), busqueda, 3), mas: 0 };
  if (filtroOferta || soloEnvioGratis || !filtroCat) return { lista: [], mas: 0 };
  const todos = window.Aviso.porCategoria(agotadosDeLaPagina(), filtroCat, Infinity);
  if (agotadosVerTodos === filtroCat) return { lista: todos, mas: 0 };
  return { lista: todos.slice(0, AGOTADOS_CATEGORIA_MAX), mas: Math.max(0, todos.length - AGOTADOS_CATEGORIA_MAX) };
}

// Van bajo la parrilla o, si no hay resultados, dentro del aviso de «vacío» (que con una
// categoría o una búsqueda activa siempre se muestra cuando la parrilla queda vacía).
function pintarAgotadosBusqueda(sinResultados) {
  const abajo = document.getElementById('agotados-grid');
  const vacio = document.getElementById('agotados-vacio');
  if (!abajo || !vacio) return;
  const { lista, mas } = agotadosAPintar();
  abajo.hidden = true; abajo.innerHTML = '';
  vacio.hidden = true; vacio.innerHTML = '';
  if (!lista.length) return;
  const filas = lista.map((a) => {
    const avF = avisoConBuzon(a, null);
    if (!avF) return '';
    const url = avF.url;
    const f = a.foto ? fotoCard(a.foto) : null;
    return '<div class="agotado-fila">' +
      (f ? '<img class="agotado-fila-foto" src="' + escapeHtml(f.src) + '" alt="" loading="lazy" decoding="async">' : '') +
      '<span class="agotado-fila-nom">' + escapeHtml(a.name) + '</span>' +
      '<a class="btn agotado-fila-btn" href="' + escapeHtml(url) + '"' + avF.attrs + ' target="_blank" rel="noopener">🔔 Avísame</a>' +
      '</div>';
  }).join('');
  if (!filas) return;
  const destino = sinResultados ? vacio : abajo;
  destino.innerHTML = '<h2 class="mv-titulo agotados-tit">' + (busqueda.trim() ? 'Se nos agotaron' : 'Se agotaron') + ' — te avisamos cuando vuelvan</h2>' +
    '<p class="agotados-sub">Toca 🔔 y te escribimos por WhatsApp cuando vuelvan.</p>' + filas +
    (mas > 0 ? '<button type="button" class="btn btn-suave btn-secundario agotados-mas" data-agotados-mas="1">Ver más (' + mas + ')</button>' : '');
  destino.hidden = false;
}

// ── Compartir un producto ──
// OJO, duplicacion consciente: api/_og.js tiene su propio precioTexto() para la
// tarjeta de Facebook. Son dos entornos (navegador aqui, Node alli) y no hay forma
// de compartir codigo sin montar un empaquetador. Si cambias el formato aqui,
// cambialo alli tambien.
function precioTexto(p) {
  const usd = '$' + p.precioUSD + ' USD';
  const cup = fmt(p.precioCUP) + ' CUP';
  const esUsd = p.moneda === 'usd';
  const base = (esUsd ? usd : cup) + ' · ' + (esUsd ? cup : usd);
  if (!p.enOferta) return base;
  const antes = esUsd ? '$' + p.precioNormalUSD : fmt(p.precioNormalCUP) + ' CUP';
  return 'Oferta ' + base + ' (antes ' + antes + ')';
}

// location.origin y no el dominio fijo: asi funciona igual en los despliegues de
// prueba de Vercel. El ?ref= viaja solo si el gestor es uno de verdad del catalogo.
function urlProducto(p) {
  const v = resolverVendedor();
  return location.origin + '/p/' + String(p.codigo).toUpperCase() +
         (v ? '?ref=' + encodeURIComponent(v.code) : '');
}

function textoCompartir(p, url) {
  const lineas = ['*' + p.name + '*', precioTexto(p)];
  if (p.envio && p.envio.corto) lineas.push(p.envio.corto);
  const desc = String(p.notes || '').trim();
  if (desc) lineas.push('', desc);
  // El enlace del PRODUCTO va antes que el del grupo a proposito: WhatsApp pinta la
  // vista previa del PRIMER enlace del mensaje, y la que queremos es la del producto.
  lineas.push('', '👉 Míralo aquí: ' + url);
  const grupo = String((CAT.tienda || {}).grupoWA || '').trim();
  if (grupo) lineas.push('', '👥 Únete a nuestro grupo de ofertas: ' + grupo);
  return lineas.join('\n');
}

let temporizadorAvisoCompartir = null;
function avisoCompartir(texto) {
  const el = document.getElementById('compartir-aviso');
  if (!el) return;
  el.textContent = texto;
  clearTimeout(temporizadorAvisoCompartir);
  temporizadorAvisoCompartir = setTimeout(() => { el.textContent = ''; }, 3000);
}

function copiarAlPortapapeles(texto) {
  try {
    if (!navigator.clipboard) return Promise.resolve(false);
    return navigator.clipboard.writeText(texto).then(() => true, () => false);
  } catch (e) { return Promise.resolve(false); }
}

function compartirWhatsApp() {
  const p = productoDe(productoModal);
  if (!p) return;
  const url = urlProducto(p);
  metrica('compartir_whatsapp', { codigo: p.codigo });
  // wa.me SIN numero: WhatsApp pregunta a quien, y el gestor elige chat, grupo o estado.
  window.open('https://wa.me/?text=' + encodeURIComponent(textoCompartir(p, url)), '_blank', 'noopener');
}

function compartirFacebook() {
  const p = productoDe(productoModal);
  if (!p) return;
  const url = urlProducto(p);
  metrica('compartir_facebook', { codigo: p.codigo });
  // El orden importa y no es casual:
  // 1) la copia se LANZA ya, mientras el documento sigue enfocado (si se hiciera
  //    despues de abrir la ventana, el portapapeles falla por falta de foco);
  // 2) la ventana se abre SIN await delante — un await aqui la convierte en
  //    emergente bloqueada (mismo motivo que el comentario de revalidarCierre);
  // 3) el aviso se pinta cuando la promesa termine.
  // Facebook no deja rellenar el texto de la publicacion desde fuera (quito el
  // parametro quote), por eso se copia para que el gestor solo pegue.
  const copia = copiarAlPortapapeles(textoCompartir(p, url));
  window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url), '_blank', 'noopener');
  copia.then((ok) => avisoCompartir(ok
    ? 'Texto copiado — pégalo en tu publicación'
    : 'No se pudo copiar: escribe tu texto en Facebook'));
}

function compartirEnlace() {
  const p = productoDe(productoModal);
  if (!p) return;
  metrica('compartir_enlace', { codigo: p.codigo });
  copiarAlPortapapeles(urlProducto(p))
    .then((ok) => avisoCompartir(ok ? 'Enlace copiado' : 'No se pudo copiar el enlace'));
}

// Foto para el estado de WhatsApp o una historia de Instagram. Instagram no deja
// publicar desde una web: lo que si hay es la hoja de compartir del sistema con la
// imagen dentro. El orden importa (mismo motivo que compartirFacebook): la copia del
// texto se lanza ANTES de cualquier await, o el portapapeles falla por falta de foco.
async function compartirFoto() {
  const p = productoDe(productoModal);
  if (!p) return;
  metrica('compartir_foto', { codigo: p.codigo });
  const boton = document.getElementById('compartir-foto');
  // Solo se LANZA aqui; su resultado (true/false) se espera al final para no mentir en el aviso.
  const copia = copiarAlPortapapeles(textoCompartir(p, urlProducto(p)));
  if (boton) boton.disabled = true;
  avisoCompartir('Preparando la foto…');
  try {
    // El enlace del pie lleva el codigo del gestor: en el estado y en las historias no se
    // pincha, asi que lo que se lee en la foto es lo que le apunta la venta.
    const v = resolverVendedor();
    const tarjeta = await Tarjeta.dibujar(p, { codigoGestor: v ? v.code : '' });
    const archivo = new File([tarjeta.blob], tarjeta.nombreArchivo, { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
      try {
        await navigator.share({ files: [archivo] });
        avisoCompartir(await copia
          ? 'Foto lista — el texto ya está copiado, pégalo en el pie'
          : 'Foto lista — no se pudo copiar el texto; escríbelo tú');
      } catch (e) {
        // AbortError = el gestor cerro la hoja de compartir: no es un fallo.
        if (!e || e.name !== 'AbortError') throw e;
      }
    } else {
      // Escritorio y navegadores viejos: se descarga. data: esta en la CSP; blob: no.
      const a = document.createElement('a');
      a.href = tarjeta.dataUrl || URL.createObjectURL(tarjeta.blob);
      a.download = tarjeta.nombreArchivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      avisoCompartir(await copia
        ? 'Foto guardada — súbela a tu estado y pega el texto'
        : 'Foto guardada — súbela a tu estado; no se pudo copiar el texto');
    }
  } catch (e) {
    avisoCompartir('No se pudo preparar la foto; comparte el enlace');
  } finally {
    if (boton) boton.disabled = false;
  }
}

function capturarTecladoModal(e) {
  const modal = document.getElementById('modal-detalle');
  if (modal.hidden) return;
  if (e.key === 'Escape') { cerrarDetalle(); return; }
  if (e.key === 'Tab') atraparFoco(e, modal);
}

// Recuadro del gestor. Mismo patrón que abrirDetalle/cerrarDetalle:
// guarda el foco anterior, lo devuelve al cerrar y atrapa el Tab dentro.
function abrirComisionista() {
  const wa = document.getElementById('comi-wa');
  if (CAT.whatsapp) {
    wa.href = `https://api.whatsapp.com/send?phone=${CAT.whatsapp}&text=${encodeURIComponent('QUIERO SER GESTOR')}`;
    wa.hidden = false;
  } else {
    // Sin número configurado el enlace iría a wa.me/ vacío: mejor no enseñarlo.
    wa.hidden = true;
  }
  elementoAnteriorFoco = document.activeElement;
  const modal = document.getElementById('modal-comi');
  modal.hidden = false;
  document.getElementById('comi-cerrar').focus();
  document.addEventListener('keydown', capturarTecladoComi);
}

function cerrarComisionista() {
  document.getElementById('modal-comi').hidden = true;
  document.removeEventListener('keydown', capturarTecladoComi);
  if (elementoAnteriorFoco && elementoAnteriorFoco.isConnected) elementoAnteriorFoco.focus();
}

function capturarTecladoComi(e) {
  const modal = document.getElementById('modal-comi');
  if (modal.hidden) return;
  if (e.key === 'Escape') { cerrarComisionista(); return; }
  if (e.key === 'Tab') atraparFoco(e, modal);
}

function atraparFoco(e, contenedor) {
  const enfocables = contenedor.querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
  if (!enfocables.length) return;
  const primero = enfocables[0];
  const ultimo = enfocables[enfocables.length - 1];
  if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
  else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
}

// ── Carrito ──
// { id: cantidad }. Vive en localStorage para que un refresco no borre el pedido.
let carrito = JSON.parse(localStorage.getItem(CLAVE_CARRITO) || '{}');
// «⚡ Pedir solo este» (2026-11-07): { claveCarrito: qty } del pedido rapido, o null. NUNCA se guarda
// en localStorage: el carrito de siempre queda intacto mientras el panel enseña solo este producto.
let soloEste = null;

// Unidades totales del pedido. Es lo que enseña el contador 🛒 de la cabecera y lo que
// repite el botón «Listo» de la ficha: tienen que decir lo MISMO o se contradicen.
function unidadesEnCarrito() {
  return Object.values(carrito).reduce((s, q) => s + q, 0);
}

let unidadesAntes = unidadesEnCarrito();
function guardarCarrito() {
  localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
  const n = unidadesEnCarrito();
  document.getElementById('carrito-count').textContent = n;
  // El carrito salta solo cuando ENTRA algo (no al quitar ni al cargar la página).
  if (n > unidadesAntes) {
    const btn = document.getElementById('btn-carrito');
    if (btn) { btn.classList.remove('salta'); void btn.offsetWidth; btn.classList.add('salta'); }
  }
  unidadesAntes = n;
  actualizarBarraMovil();
}

// Reciben la CLAVE del carrito (`id` o `id|TALLA`), no el id: quien pulsa el botón ya
// sabe de qué talla habla, y así no hay que adivinarlo aquí.
function addCarrito(clave) {
  if (cerrada()) return;             // guarda defensiva: cubre parrilla, modal y teclado
  const id = idDeClave(clave);
  const tope = topeDe(id, String(clave).split('|')[1] || null);
  const base = soloEste || carrito;
  if (tope !== null && (base[clave] || 0) >= tope) { refrescarAcciones(id); return; }   // el + ya sale apagado: esto es la red
  base[clave] = (base[clave] || 0) + 1;
  if (!soloEste) guardarCarrito();   // en modo solo NO se toca el carrito guardado
  const prod = productoDe(id);
  metrica('agregar_carrito', { codigo: prod ? prod.codigo : '', cat: prod ? prod.cat : '', clave });
  refrescarAcciones(idDeClave(clave)); renderCarrito();
  if (productoModal && window.Combos) {
    const md = document.getElementById('modal-detalle');
    if (md && !md.hidden) pintarCombos(productoDe(productoModal));
  }
}

// Quita la línea ENTERA, no una unidad: es lo que espera quien pulsa la ✕. Antes la única
// forma de sacar un producto era salir del carrito, encontrarlo en la parrilla y bajarle
// la cantidad, o vaciar el pedido entero.
function quitarLineaCarrito(clave) {
  if (soloEste) {
    delete soloEste[clave];
    if (!Object.keys(soloEste).length) { cerrarCarrito(); return; }
    refrescarAcciones(idDeClave(clave)); renderCarrito();
    return;
  }
  delete carrito[clave];
  guardarCarrito(); refrescarAcciones(idDeClave(clave)); renderCarrito();
}

function quitarCarrito(clave) {
  if (soloEste) {
    soloEste[clave] = (soloEste[clave] || 0) - 1;
    if (soloEste[clave] <= 0) delete soloEste[clave];
    if (!Object.keys(soloEste).length) { cerrarCarrito(); return; }
    refrescarAcciones(idDeClave(clave)); renderCarrito();
    return;
  }
  carrito[clave] = (carrito[clave] || 0) - 1;
  if (carrito[clave] <= 0) delete carrito[clave];
  guardarCarrito(); refrescarAcciones(idDeClave(clave)); renderCarrito();
}

// El carrito guardado en localStorage puede traer cantidades de antes (5 en el carrito y
// ahora quedan 2). Al cargar el catálogo se recorta cada línea a su tope SIN vaciar el
// carrito, y se avisa una vez: el carrito recortado ya queda guardado, así que al
// recargar no hay nada más que avisar.
function ajustarCarritoATopes() {
  const recortes = [];
  for (const k of Object.keys(carrito)) {
    const comb = String(k).split('|')[1] || null;
    const p = productoDe(idDeClave(k));
    const tope = topeDe(idDeClave(k), comb);
    if (!p || tope === null || !(carrito[k] > tope)) continue;
    carrito[k] = tope;
    recortes.push({ nombre: p.name, comb, tope });
  }
  if (recortes.length) mostrarAvisoAjuste(recortes);
}

// La franja descartable de arriba. La usan dos cosas: el carrito recortado y un
// enlace a un producto que ya no esta.
function mostrarAvisoTexto(texto) {
  const caja = document.getElementById('aviso-ajuste');
  if (!caja) return;
  document.getElementById('aviso-ajuste-texto').textContent = texto;
  caja.hidden = false;
  medirHeader();   // vive dentro de .barra-fija: el alto de la cabecera cambia
}

function mostrarAvisoAjuste(recortes) {
  const partes = recortes.map((r) => `«${r.nombre}${r.comb ? ' · ' + r.comb : ''}» (${r.tope === 1 ? 'queda 1' : 'quedan ' + r.tope})`);
  mostrarAvisoTexto('Ajustamos tu pedido a lo que queda: ' + partes.join(', ') + '.');
}

function itemsCarrito() {
  return Object.entries(soloEste || carrito)
    .map(([k, qty]) => {
      const partes = String(k).split('|');
      return { p: productoDe(partes[0]), qty, clave: partes[1] || null };
    })
    // Un producto agotado desaparece del catálogo y se cae del carrito solo. Y una
    // línea guardada de antes, sin combinación, de un producto que AHORA se vende por
    // variantes también se cae: no hay forma de adivinar qué combinación quería el cliente.
    .filter((x) => x.p && !(variantesDe(x.p) && !x.clave));
}

// 🔴 TODA la aritmética del carrito en las dos monedas vive en dinero.js (una sola fuente). Se
// suma el precioUSD de cada línea (la moneda de los precios) y el CUP se DERIVA del total por la
// tasa. Aquí no se suma precioCUP a mano en ningún sitio.
function totalesCarrito() {
  return window.Dinero.totales(itemsCarrito(), CAT && CAT.tasa);
}

// ¿Hay una tasa con la que convertir? Sin ella la tienda enseña SOLO dólares (y la
// mensajería, que es una regla en CUP): jamás un «NaN CUP» delante de una clienta.
function hayTasa() {
  return window.Dinero.aCUP(1, CAT && CAT.tasa) !== null;
}

// Total de los PRODUCTOS en CUP, derivado del USD. null sin tasa válida.
function totalCarrito() {
  return totalesCarrito().cup;
}

// Un artículo con transporte aparte no empuja al cliente hacia la mensajería gratis:
// su precio no cuenta para el umbral, porque su envío nunca va a ser gratis.
function esAparte(p) { return !!(p && p.envioAparte); }

// En CUP porque el umbral de la mensajería gratis es una regla del negocio en CUP (no se
// convierte a dólares). Sin tasa válida el umbral no se puede evaluar: 0, o sea que nunca se
// promete mensajería gratis a ciegas.
function totalCarritoElegible() {
  const cup = window.Dinero.aCUP(window.Dinero.elegibleUSD(itemsCarrito()), CAT && CAT.tasa);
  return cup === null ? 0 : cup;
}

function itemsAparte() {
  return itemsCarrito().filter(({ p }) => esAparte(p));
}

// El USD de los productos: la cifra grande del carrito (los precios están en dólares).
function totalCarritoUSD() {
  return totalesCarrito().usd;
}

function usdTxt(n) { return '$' + Number(n).toFixed(2); }

// ── Cupones (2026-11-13) ──────────────────────────────────────────────────────────────────────
// El dato viene de catalogo.json -> cupones ({visibles, huellas}); AUSENTE = todo invisible y el
// mensaje de WhatsApp sale byte a byte como antes. La regla de calculo es cupon.js (gemelo de
// lib/cupones.js de Stock+). Solo UN cupon. Aqui es una vista previa: Stock+ decide al recibir
// el pedido (linea `Cupón: CODIGO`) y un cupon que no vale NUNCA bloquea el pedido.
// 🔴 La busqueda es async (huella sha256) y se hace UNA vez al aplicar: la regla resuelta queda en
// cuponSel y todo lo demas es sincronico, para que enviarPorWhatsApp siga sin ningun await.
let cuponSel = null;   // { codigo, regla } ya resuelto
let cuponMsg = '';     // por que no se pudo aplicar el ultimo intento
const CLAVE_CUPON = 'cupon:' + NEGOCIO;

function cuponesBloque() { return (CAT && CAT.cupones) || null; }

function guardarCupon() {
  try {
    if (cuponSel) localStorage.setItem(CLAVE_CUPON, cuponSel.codigo);
    else localStorage.removeItem(CLAVE_CUPON);
  } catch (e) { /* sin memoria: no se recuerda */ }
}

// null si no hay cupon aplicado (o no se puede calcular). Si hay: { codigo, regla, motivo, texto, desc }.
function cuponVista() {
  if (!cuponesBloque() || !cuponSel || !window.Cupon || !hayTasa()) return null;
  const tasa = window.Dinero.aCUP(1, CAT && CAT.tasa);
  const items = itemsCarrito().map(({ p, qty }) => ({
    price: Number(p.precioCUP) || 0, qty: qty, enOferta: !!p.enOferta, cat: p.cat,
  }));
  const regla = cuponSel.regla;
  const motivo = window.Cupon.motivoLocal(regla, { vendedor: !!resolverVendedor(), items });
  const desc = motivo ? 0 : window.Cupon.calcular(items, regla, tasa).descuentoCUP;
  return { codigo: cuponSel.codigo, regla, motivo, texto: motivo ? window.Cupon.texto(motivo, regla) : '', desc };
}

async function aplicarCupon(crudo) {
  if (!window.Cupon) return;
  const cod = window.Cupon.normaliza(crudo);
  if (!cod) { cuponMsg = 'Escribe tu código de cupón.'; renderCarrito(); return; }
  const regla = await window.Cupon.buscar(cuponesBloque(), cod);
  if (!regla) {
    cuponSel = null;
    cuponMsg = window.Cupon.texto('no-existe');
  } else {
    cuponSel = { codigo: cod, regla };
    cuponMsg = '';
  }
  guardarCupon();
  renderCarrito();
}

function quitarCupon() {
  cuponSel = null;
  cuponMsg = '';
  guardarCupon();
  renderCarrito();
}

// Al cargar el catalogo: vuelve a poner el cupon recordado (si sigue existiendo).
async function restaurarCupon() {
  if (!cuponesBloque() || !window.Cupon) return;
  let cod = '';
  try { cod = localStorage.getItem(CLAVE_CUPON) || ''; } catch (e) { cod = ''; }
  if (!cod) return;
  const regla = await window.Cupon.buscar(cuponesBloque(), cod);
  if (!regla) { guardarCupon(); return; }
  cuponSel = { codigo: window.Cupon.normaliza(cod), regla };
  renderCarrito();
}

// Pinta la caja del panel (casilla, chips y estado). La casilla NO se toca al repintar: si la
// clienta esta escribiendo, no se le borra lo escrito.
function pintarCupon() {
  const caja = document.getElementById('panel-cupon');
  if (!caja) return;
  const bloque = cuponesBloque();
  const hay = !!bloque && !!window.Cupon && hayTasa() && itemsCarrito().length > 0 && !cerrada();
  caja.hidden = !hay;
  if (!hay) return;
  const chips = document.getElementById('cupon-chips');
  const ahora = Date.now();
  const vis = (bloque.visibles || []).filter((x) => !(x.hasta > 0 && ahora > x.hasta));
  chips.innerHTML = vis.map((x) => {
    const on = cuponSel && cuponSel.codigo === window.Cupon.normaliza(x.codigo);
    return `<button type="button" class="cupon-chip${on ? ' on' : ''}" data-codigo="${escapeHtml(x.codigo)}">🎟️ ${escapeHtml(x.etiqueta || x.codigo)}</button>`;
  }).join('');
  chips.hidden = !vis.length;
  document.getElementById('cupon-quitar').hidden = !cuponSel;
  const est = document.getElementById('cupon-estado');
  const v = cuponVista();
  est.classList.remove('ok', 'mal');
  if (v && !v.motivo) {
    const confirma = (v.regla.personal || v.regla.primera) ? ' · se confirma con tu número al recibir el pedido' : '';
    est.textContent = `✅ ${v.codigo}: −${fmt(v.desc)} CUP${confirma}`;
    est.classList.add('ok');
  } else if (v) {
    est.textContent = `⚠️ ${v.texto}`;
    est.classList.add('mal');
  } else if (cuponMsg) {
    est.textContent = `⚠️ ${cuponMsg}`;
    est.classList.add('mal');
  } else {
    est.textContent = '';
  }
}

function enganchaCupon() {
  const caja = document.getElementById('panel-cupon');
  if (!caja) return;
  const input = document.getElementById('cupon-input');
  document.getElementById('cupon-aplicar').addEventListener('click', () => {
    aplicarCupon(input.value).then(() => { if (cuponSel) input.value = cuponSel.codigo; });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('cupon-aplicar').click(); }
  });
  document.getElementById('cupon-quitar').addEventListener('click', () => { input.value = ''; quitarCupon(); });
  document.getElementById('cupon-chips').addEventListener('click', (e) => {
    const b = e.target.closest('.cupon-chip');
    if (!b) return;
    input.value = b.dataset.codigo;
    aplicarCupon(b.dataset.codigo);
  });
}

// Filas del cupon para el bloque de total (vacio sin cupon que valga).
function cuponTotalHtml() {
  const v = cuponVista();
  if (!v || v.motivo || v.desc <= 0) return '';
  const tot = totalGeneralCUP();
  return `<div class="desglose-linea desglose-descuento"><span>Cupón ${escapeHtml(v.codigo)}</span><span>−${fmt(v.desc)} CUP</span></div>` +
    (tot !== null ? `<span class="total-cupon">Total con cupón: ${fmt(tot - v.desc)} CUP</span>` : '');
}

// Bloque de total, compartido por panel modal y aside (una sola fuente de verdad).
//
// Ruth vende en dólares y el cliente paga EN UNA MONEDA O EN LA OTRA, no en las dos: por eso el
// total da las dos formas con un «o» en medio.
//     Pagas: $7.40 USD + 150 CUP de mensajería
//     o:     6,440 CUP
// 🔴 La mensajería es una regla en CUP (tarifa fija, gratis desde un umbral en CUP) y va SIEMPRE
// aparte y SIEMPRE en CUP: nunca dentro del total en dólares ni convertida. Los 150 CUP se SUMAN
// TAL CUAL a la rama del «o»; no se convierten de ida y vuelta.
// 🔴 Sin tasa válida se enseña SOLO el USD (y la mensajería en CUP): jamás un «NaN CUP».
// 🔴 Sin nada rebajado en el carrito no se pinta ni una fila de rebaja. Hay test.
function totalBloqueHtml(claseTotal, claseO) {
  const m = mensajeria();
  const d = totalesCarrito();
  const cupTxt = (n) => (hayTasa() ? `${fmt(n)} CUP` : '');
  // Cada fila: el USD y, pequeño al lado, su equivalente en CUP (solo si hay tasa).
  const fila = (etiqueta, usd, cup, extra) =>
    `<div class="desglose-linea${extra ? ' ' + extra : ''}"><span>${etiqueta}</span><span>${usd}` +
    (cup ? ` <small class="desglose-cup">${cup}</small>` : '') + '</span></div>';
  const rebaja = d.usdAhorro > 0
    ? fila('Precio normal', usdTxt(d.usdNormal), cupTxt(d.cupNormal)) +
      fila('Descuento', '−' + usdTxt(d.usdAhorro), hayTasa() ? `−${fmt(d.cupAhorro)} CUP` : '', 'desglose-descuento')
    : '';
  const mas = m.monto > 0 ? `<span class="total-mas"> + ${fmt(m.monto)} CUP de mensajería</span>` : '';
  const cupTotal = totalGeneralCUP();
  const pagar =
    `<span class="${claseTotal}">Pagas: ${usdTxt(d.usd)} USD${mas}</span>` +
    (cupTotal !== null ? `<span class="${claseO}">o: ${fmt(cupTotal)} CUP</span>` : '');
  // La tasa en su propia línea, no pegada al total: en 375px «o: 6,440 CUP · 850 CUP por USD»
  // se parte feo justo donde la clienta está mirando el dinero.
  const nota = (window.TasaVista && TasaVista.carrito(CAT && CAT.tasa)) || '';
  const tasa = nota ? `<span class="total-tasa">${nota}</span>` : '';
  if (!m.activa) {
    return rebaja + notaAparteHtml() + pagar + cuponTotalHtml() + tasa;
  }
  return (
    rebaja +
    fila('Productos', usdTxt(d.usd), cupTxt(d.cup)) +
    `<div class="desglose-linea"><span>Mensajería</span><span>${m.coordinar ? 'a coordinar' : (m.gratis ? 'GRATIS' : fmt(m.monto) + ' CUP')}</span></div>` +
    // 🔴 La nota solo cuando hay algo que cobrar. Antes salía SIEMPRE, así que un pedido con
    // envío gratis leía «Mensajería GRATIS» e inmediatamente debajo «el costo depende de la
    // zona»: se le sembraba la duda justo donde se le acababa de dar una buena noticia.
    (m.gratis || m.coordinar ? '' : `<p class="desglose-nota">El costo de mensajería depende de la zona; se confirma por WhatsApp.</p>`) +
    notaAparteHtml() +
    `<div class="total-pagas">${pagar}</div>` +
    cuponTotalHtml() +
    tasa
  );
}

// Nombres reales de itemsAparte(), escapados como todo lo que viene del catálogo
// público. "debajo" de la fila Mensajería, según el plan: avisa cuál producto
// paga transporte aparte y por qué el monto de arriba es "a coordinar".
function notaAparteHtml() {
  const aparte = itemsAparte();
  if (!aparte.length) return '';
  const nombres = aparte.map(({ p }) => escapeHtml(p.name)).join(', ');
  const verbo = aparte.length > 1 ? 'pagan' : 'paga';
  return `<p class="desglose-nota">⚠️ ${nombres} ${verbo} transporte aparte: se coordina por WhatsApp.</p>`;
}

// Mensajería gratis a partir de un umbral en CUP, configurable desde el panel
// de Stock+ (CAT.tienda.envioGratisCUP / envioGratisTexto). Ausente o 0 ⇒
// activo=false y nada de esto se pinta en ningún sitio (tienda idéntica a hoy).
// «desde», no «más de»: un pedido de exactamente el umbral SÍ cuenta.
function envioGratis() {
  const t = (CAT && CAT.tienda) || {};
  const umbral = Math.max(0, Number(t.envioGratisCUP) || 0);
  const activo = umbral > 0;
  const total = totalCarritoElegible();
  const alcanzado = activo && total >= umbral;
  const falta = activo && !alcanzado ? umbral - total : 0;
  return { activo, umbral, falta, alcanzado, textoFino: (t.envioGratisTexto || '').trim() };
}

// 💵 El mínimo de la mensajería gratis puede venir FIJADO EN USD (Stock+ publica
// tienda.envioGratisUSD desde el 2026-11-11). La COMPARACIÓN sigue siendo en CUP contra
// envioGratisCUP, que es lo que calcula el servidor con la tasa del día: aquí solo cambia
// cómo se ESCRIBE la cifra. Sin envioGratisUSD (o sin tasa) todo sale en CUP, como antes.
function umbralUSDPublicado() {
  const u = Number(((CAT && CAT.tienda) || {}).envioGratisUSD);
  return u > 0 ? u : 0;
}
function usdDe2(n) { return '$' + n.toFixed(2) + ' USD'; }
// La cifra del umbral, ya escrita.
function umbralEnvioTexto(eg) {
  const u = umbralUSDPublicado();
  return u ? usdDe2(u) : `${fmt(eg.umbral)} CUP`;
}
// Una cantidad que FALTA (en CUP), escrita en la moneda del umbral. En USD se redondea
// hacia ARRIBA al centavo: decir «te faltan $0.39» cuando faltan $0.391 haría que la
// clienta añadiera justo eso y siguiera sin llegar.
function faltaEnvioTexto(cup) {
  const u = umbralUSDPublicado();
  const tasa = Number(CAT && CAT.tasa);
  if (u && tasa > 0) return usdDe2(Math.ceil(cup / tasa * 100 - 1e-9) / 100);
  return `${fmt(cup)} CUP`;
}

// Misma frase en aside, panel modal y barra móvil: una sola fuente de verdad.
function lineaEnvioTexto(eg) {
  if (!eg.activo) return '';
  // Con solo productos "aparte" en el carrito el elegible es 0: por mucho que sume
  // el pedido, ese producto nunca lleva mensajería gratis. No mentir con "te faltan".
  if (totalCarritoElegible() === 0) return '';
  return eg.alcanzado
    ? '🎉 Tu pedido lleva mensajería gratis'
    : `Te faltan ${faltaEnvioTexto(eg.falta)} para la mensajería gratis`;
}

// Mensajería contabilizada (2026-08-16). tienda.mensajeriaCUP = costo fijo en
// CUP; 0/ausente ⇒ inactiva y nada de esto se cobra ni se pinta (la tienda
// queda igual que antes de esta tarea). Si está activa, se cobra salvo que el
// pedido alcance el umbral que YA existe (envioGratis) — ahí es gratis.
function mensajeria() {
  const t = (CAT && CAT.tienda) || {};
  const costo = Math.max(0, Number(t.mensajeriaCUP) || 0);
  const activa = costo > 0;
  const eg = envioGratis();
  const gratis = activa && eg.activo && eg.alcanzado;
  // Con transporte aparte en el carrito no se cobra el fijo a ciegas: se coordina
  // por WhatsApp, así que no hay monto fijo que anunciar de antemano.
  if (itemsAparte().length > 0) return { activa, costo, gratis: false, monto: 0, coordinar: true };
  return { activa, costo, gratis, monto: activa && !gratis ? costo : 0, coordinar: false };
}

// Lo que se paga si se paga TODO en pesos: productos (derivados del USD) + mensajería TAL CUAL
// (0 si es gratis o inactiva; nunca convertida de ida y vuelta). null sin tasa válida.
function totalGeneralCUP() {
  const c = totalCarrito();
  return c === null ? null : c + mensajeria().monto;
}

// La garantía en positivo (tienda.garantia). Vacía o ausente ⇒ no se pinta nada, ni en la
// portada ni en la ficha: más vale un hueco que una promesa a medias.
function garantiaTexto() {
  const t = (CAT && CAT.tienda) || {};
  return (t.garantia || '').toString().trim();
}

// Preguntas frecuentes (2026-11-06). Cada respuesta sale de un dato que publica Stock+ en
// catalogo.json → tienda (garantía, política, zonas, tarifas por zona). Sin dato, la pregunta
// no se pinta: aquí no se escribe ninguna promesa que la tienda no haya puesto en el panel.
// Solo existe en la página de 3B (#faq): en las otras cáscaras no hace nada.
function renderFaq() {
  const sec = document.getElementById('faq');
  const lista = document.getElementById('faq-lista');
  if (!sec || !lista) return;
  const t = (CAT && CAT.tienda) || {};
  const limpio = (v) => (v || '').toString().trim();
  const items = [];
  items.push(['¿Cómo hago mi pedido?',
    'Añade lo que te guste a tu pedido y pulsa «Pedir por WhatsApp». Se abre WhatsApp con el mensaje ya escrito: solo tienes que enviarlo y te confirmamos.']);
  if (limpio(t.garantia)) items.push(['¿Cuándo pago?', limpio(t.garantia)]);
  const zonas = Array.isArray(t.zonasMensajeria) ? t.zonasMensajeria : [];
  const tarifas = zonas.filter((z) => z && z.nombre && Number(z.tarifaCUP) > 0).map((z) => {
    const umbral = Number(z.umbralGratisCUP) || 0;
    const umbralUSD = Number(z.umbralGratisUSD) || 0;
    const desde = umbralUSD > 0 ? usdDe2(umbralUSD) : `${fmt(umbral)} CUP`;
    return `${z.nombre}: ${fmt(z.tarifaCUP)} CUP` + (umbral > 0 ? `, gratis en pedidos desde ${desde}` : '') + '.';
  });
  if (tarifas.length) items.push(['¿Cuánto cuesta la mensajería?', tarifas.join('\n') + (limpio(t.envioGratisTexto) ? '\n' + limpio(t.envioGratisTexto) : '')]);
  if (limpio(t.zonas)) items.push(['¿A qué zonas llegan?', limpio(t.zonas)]);
  if (limpio(t.politica)) items.push(['¿Puedo devolver un producto?', limpio(t.politica)]);
  lista.textContent = '';
  for (const [q, a] of items) {
    const d = document.createElement('details');
    d.className = 'faq-item';
    const s = document.createElement('summary');
    s.textContent = q;
    const p = document.createElement('p');
    p.textContent = a;
    d.append(s, p);
    lista.appendChild(d);
  }
  sec.hidden = items.length < 2;
  const enlace = document.getElementById('faq-enlace');
  if (enlace) enlace.hidden = sec.hidden;
}

function pintarGarantia() {
  const txt = garantiaTexto();
  for (const id of ['garantia', 'garantia-ficha']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.hidden = !txt;
    el.textContent = txt;
  }
}

// El boton de preguntar de un negocio asociado: su WhatsApp, no el de la casa.
// Se esconde si el catalogo no trae su numero. api.whatsapp.com/send, nunca wa.me.
function pintarPreguntarSocio() {
  const a = document.getElementById('preguntar-socio');
  if (!a) return;
  const tel = (CAT && CAT.tienda && CAT.tienda.whatsappSocio) || '';
  a.hidden = !tel;
  if (tel) a.href = 'https://api.whatsapp.com/send?phone=' + encodeURIComponent(tel);
}

// La pagina de un gestor con recargo se identifica como SUYA: el precio que se ve es el
// que el puso y es el quien responde por el. Solo el nombre, sin apellidos (decision de
// Ruth, 2026-10-15). Si no hay gestor con recargo, la banda no existe para el visitante.
function pintarBandaGestor() {
  const el = document.getElementById('banda-gestor');
  if (!el) return;
  // 🔴 En la tienda del socio la banda no se enseña: insinua que los precios son de esa
  // persona, y alli no lo son (no cae recargo y la tabla de gestores no lleva sus productos).
  const corto = (esCasaWeb() && gestorRecargo) ? window.PreciosGestor.nombreCorto(gestorRecargo.nombre) : '';
  if (!corto) { el.hidden = true; el.innerHTML = ''; }
  else {
    el.hidden = false;
    // 🔴 Texto NEUTRO: entre los gestores hay hombres y mujeres (Diego, Boris, Elaine...).
    // «le llega a ella» le pondria el genero equivocado a una persona real en su propia pagina.
    el.innerHTML = `🤝 Estás en la página de <b>${escapeHtml(corto)}</b> — sus precios y su atención. `
      + `Tu pedido le llega directamente.`;
  }
  const ficha = document.getElementById('banda-gestor-ficha');
  if (ficha) { ficha.hidden = el.hidden; ficha.innerHTML = el.innerHTML; }
}

// Cláusulas de entrega (tienda.politica). Vacío/ausente ⇒ no se pinta nada.
function politicaTexto() {
  const t = (CAT && CAT.tienda) || {};
  return (t.politica || '').toString().trim();
}

// El catálogo solo decide si el bloque de pago se ENCIENDE o no (tienda.pagoUrl
// vacío/ausente ⇒ apagado, sin warning: es el estado normal, no un incidente).
// El destino real SIEMPRE es PAGO_URL_FIJA, nunca lo que traiga el catálogo:
// comparamos por ORIGEN (protocolo + hostname) con new URL(...), nunca con
// includes/startsWith sobre la cadena cruda — "https://j3b.qvpay.me.evil.com"
// empieza igual que el dominio válido y debe rechazarse igual que cualquier
// dominio ajeno (ej. https://otrousuario.qvpay.me, un dominio LEGÍTIMO de
// QvaPay pero de otro usuario). Cualquier cosa que no matchee exacto (o una
// URL malformada) se rechaza y deja un console.warn con rastro.
function pagoDestinoAutorizado(candidato) {
  const c = (candidato || '').toString().trim();
  if (!c) return false;   // apagado a propósito: no es un incidente, sin warning
  try {
    const u = new URL(c);
    const fija = new URL(PAGO_URL_FIJA);
    if (u.protocol.toLowerCase() === fija.protocol.toLowerCase() &&
        u.hostname.toLowerCase() === fija.hostname.toLowerCase()) {
      return true;
    }
  } catch (e) {
    // URL malformada: cae al warning de abajo, mismo trato que un dominio no autorizado.
  }
  console.warn('Enlace de pago ignorado: destino no autorizado', c);
  return false;
}

// Pago por adelantado con QvaPay (2026-08-16). tienda.pagoUrl vacío/ausente ⇒
// apagado, comportamiento por defecto (no se pinta nada). Opción SECUNDARIA:
// el camino normal sigue siendo "Pedir por WhatsApp", que es donde se
// confirma existencia y precio final (ver .pago-link en estilos.css, nunca
// más prominente que .btn-enviar/#btn-lateral-pedir).
// 🔴 EL IMPORTE DEL ADELANTO ES EL DE LOS PRODUCTOS EN DÓLARES (totalCarritoUSD()) Y NADA MÁS
// (decisión de Ruth, 2026-10-28). La mensajería son 150 CUP que la clienta le paga a la mensajera
// al recibir, siempre en pesos y aparte: convertirla a dólares y meterla en este importe la
// cobraría por adelantado y en la moneda equivocada. Antes había aquí un totalGeneralUSD() que
// sumaba m.monto / CAT.tasa; se eliminó a propósito y test/negocio.test.js lo vigila.
// 🔴 El importe SIEMPRE sale de dólares (totalCarritoUSD()), NUNCA del CUP:
// pasar el total en CUP convertiría un pedido de 34.200 CUP en una petición
// de pago de $34.200 — es el punto más importante de esta función.
// El href SIEMPRE se arma sobre PAGO_URL_FIJA (nunca sobre el texto que venga
// del catálogo, aunque haya pasado la validación) — así ningún query/path
// extra colado en tienda.pagoUrl llega a afectar el enlace real. El cliente
// tiene derecho a ver el destino antes de pulsar: el dominio se muestra en
// letra pequeña junto al texto del enlace. Misma plantilla en panel modal y
// aside — una sola fuente de verdad, como el resto del carrito.
function pagoWrapHtml() {
  const t = (CAT && CAT.tienda) || {};
  if (!pagoDestinoAutorizado(t.pagoUrl)) return '';
  const sep = PAGO_URL_FIJA.indexOf('?') !== -1 ? '&' : '?';
  const href = `${PAGO_URL_FIJA}${sep}amount=${totalCarritoUSD().toFixed(2)}`;
  return `<a class="pago-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">Pagar por adelantado (opcional) ` +
    `<span class="pago-dominio">· ${escapeHtml(PAGO_DOMINIO_FIJO)}</span></a>` +
    `<p class="pago-nota">Se cobra en dólares (USD) y no reserva el producto hasta confirmar tu pedido por WhatsApp.</p>`;
}

// Banda bajo la cabecera, sobre la portada. El texto principal lo compone la
// tienda a partir del número (nunca un texto libre que pueda contradecirlo);
// lo único editable desde el panel es la letra pequeña.
function renderPromoEnvio() {
  const el = document.getElementById('promo-envio');
  if (!el) return;
  const eg = envioGratis();
  el.hidden = !eg.activo;
  if (!eg.activo) return;
  document.getElementById('promo-envio-texto').textContent =
    `Pedidos desde ${umbralEnvioTexto(eg)}: mensajería gratis 🚚`;
  const fina = document.getElementById('promo-envio-fina');
  fina.hidden = !eg.textoFino;
  fina.textContent = eg.textoFino;
}

// Banda de campaña. El texto llega ya compuesto desde Stock+
// (CAT.tienda.campana); la tienda no calcula reglas de negocio. Ausente o null ⇒
// la banda no se pinta y la portada queda idéntica a como estaba.
function pintarCampana() {
  const el = document.getElementById('promo-campana');
  if (!el) return;
  const c = (CAT && CAT.tienda && CAT.tienda.campana) || null;
  const texto = c ? String(c.texto || '').trim() : '';
  el.hidden = !texto;
  if (!texto) return;
  const pct = Number(c.pct) || 0;
  document.getElementById('promo-campana-texto').textContent =
    pct > 0 ? `${texto} · ${pct}% de descuento 🎉` : `${texto} 🎉`;
}

// ── Tienda cerrada (2026-09-19) ──
// El estado lo decide Stock+ (CAT.tienda.cierre); la tienda solo pinta, como con la
// campaña. Cerrada: el catálogo se SIGUE viendo (escaparate) y desaparece todo lo que
// sirve para pedir. El carrito guardado no se toca: cuando abran, el cliente lo
// encuentra igual. Esto NO afecta a los encargos ni al taxi.
function cerrada() {
  return !!(CAT && CAT.tienda && CAT.tienda.cierre && CAT.tienda.cierre.activo);
}

function pintarCierre() {
  const c = (CAT && CAT.tienda && CAT.tienda.cierre) || {};
  const off = !!c.activo;
  const titulo = String(c.titulo || '').trim();
  const texto = String(c.texto || '').trim();

  const franja = document.getElementById('aviso-cierre');
  if (franja) {
    document.getElementById('aviso-cierre-titulo').textContent = titulo;
    document.getElementById('aviso-cierre-texto').textContent = texto;
    franja.hidden = !off;
  }
  const cartel = document.getElementById('hero-cierre');
  if (cartel) {
    document.getElementById('hero-cierre-titulo').textContent = titulo;
    document.getElementById('hero-cierre-texto').textContent = texto;
    cartel.hidden = !off;
  }
  const acciones = document.querySelector('.hero-acciones');
  if (acciones) acciones.hidden = off;

  document.getElementById('btn-carrito').hidden = off;
  if (off) {
    document.getElementById('barra-movil').hidden = true;
    const lateral = document.getElementById('carrito-lateral');
    if (lateral) lateral.hidden = true;
    cerrarCarrito();          // por si el cliente lo tenía abierto al llegar el cierre
  }
  medirHeader();              // la franja cambia el alto de la barra pegada
}

function lineaCarritoHtml(p, qty, clave) {
  const foto = fotoCard(p.photo);
  // `k` es la clave del CARRITO (id|combinación), que es lo que entienden addCarrito y
  // quitarCarrito. `data-minus` y `data-plus` ya los escucha la delegación global, así que
  // estos dos botones no necesitan lógica nueva: salen gratis, y con el tope de existencias
  // ya respetado por addCarrito.
  const k = claveCarrito(p.id, clave);
  const tope = topeDe(p.id, clave);
  const alTope = tope !== null && qty >= tope;
  // La línea enseña SOLO USD (decisión de Ruth, 2026-10-29): las dos monedas aparecen solo en el
  // total. El «antes» tachado también va en USD y sale de la misma fuente que el desglose del
  // total, para que la resta de la pantalla cuadre.
  const ahorro = window.Dinero.ahorroUSD(p);
  const lin = window.Dinero.totales([{ p, qty }], CAT && CAT.tasa);
  // `alt` lleva el nombre para que imgFallback saque la inicial del producto y no un «?».
  return `<div class="linea">
      <img src="${foto.src}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="imgFallback(this)">
      <div class="linea-info">
        <div class="linea-nom">${escapeHtml(p.name)}${clave ? ` <span class="linea-talla">· ${escapeHtml(clave)}</span>` : ''}</div>
        <div class="qty qty-linea">
          <button type="button" data-minus="${escapeHtml(k)}" aria-label="Quitar una unidad de ${escapeHtml(p.name)}">−</button>
          <strong aria-hidden="true">${qty}</strong><span class="sr-only">${qty} en el pedido</span>
          <button type="button" data-plus="${escapeHtml(k)}" aria-label="Añadir una unidad de ${escapeHtml(p.name)}"${alTope ? ' disabled' : ''}>+</button>
        </div>
      </div>
      <div class="linea-derecha">
        <div class="linea-precios">
          ${ahorro > 0 ? `<span class="tachado linea-antes">${usdTxt(lin.usdNormal)}</span>` : ''}
          <div class="linea-sub">${usdTxt(lin.usd)}</div>
        </div>
        <button type="button" class="linea-quitar" data-quitar-linea="${escapeHtml(k)}" aria-label="Quitar ${escapeHtml(p.name)} del pedido">✕</button>
      </div>
    </div>`;
}

function actualizarBarraMovil() {
  const items = itemsCarrito();
  const n = items.reduce((s, { qty }) => s + qty, 0);
  const barra = document.getElementById('barra-movil');
  if (n === 0 || cerrada()) {        // cerrada: la barra solo sirve para ir a pedir
    barra.hidden = true;
    reservarEspacioBarraMovil();
    return;
  }
  barra.hidden = false;
  const eg = envioGratis();
  const aviso = eg.activo && eg.alcanzado ? ' · 🎉 Mensajería gratis' : '';
  document.getElementById('barra-movil-info').textContent =
    `${n} producto${n === 1 ? '' : 's'} · ${usdTxt(totalCarritoUSD())} USD${aviso}`;
  reservarEspacioBarraMovil();
}

// La barra es "position:fixed": tapa lo que tenga debajo si el body no le
// reserva su alto real. Se mide de verdad (no un número fijo a ciegas) porque
// el texto "N productos · TOTAL" cambia de largo. En escritorio la barra se
// oculta por CSS (display:none) y su alto medido da 0: ahí no se reserva nada.
function reservarEspacioBarraMovil() {
  const barra = document.getElementById('barra-movil');
  const h = barra.getBoundingClientRect().height;
  if (h === 0) {
    document.body.classList.remove('con-barra-movil');
    return;
  }
  document.documentElement.style.setProperty('--barra-movil-h', (h + 16) + 'px');
  document.body.classList.add('con-barra-movil');
}

// El aside lateral (≥1024px) es "position:sticky; top:var(--header-h)": se
// mide el alto real de la cabecera (mismo patrón que reservarEspacioBarraMovil,
// nada de números mágicos a ciegas) al cargar y en cada resize.
function medirHeader() {
  // La franja del aviso viaja pegada a la cabecera dentro de .barra-fija: lo que
  // hay que medir es la pieza entera, no solo el <header>.
  const barra = document.querySelector('.barra-fija') || document.getElementById('header');
  if (!barra) return;
  const h = barra.getBoundingClientRect().height;
  document.documentElement.style.setProperty('--header-h', h + 'px');
}

// ── La libreta de direcciones del cliente ──
// 🔴 Vive SOLO en su telefono (localStorage). La tienda no tiene servidor y estos datos
// no salen de ahi mas que en el mensaje de WhatsApp que el propio cliente envia.
// 🔴 localStorage LANZA en modo incognito y con los datos del sitio bloqueados: todo
// acceso va en try/catch y la tienda tiene que funcionar igual sin el.
const DIRS_CLAVE = 'direcciones';

function leerDirecciones() {
  try { return window.Direcciones.cargar(localStorage.getItem(DIRS_CLAVE)); } catch (e) { return []; }
}

function escribirDirecciones(lista) {
  try { localStorage.setItem(DIRS_CLAVE, JSON.stringify(lista)); } catch (e) { /* sin sitio donde guardar: se sigue igual */ }
}

function pintarDirecciones() {
  const caja = document.getElementById('dir-guardadas');
  const tira = document.getElementById('dir-guardadas-tira');
  if (!caja || !tira) return;
  const lista = leerDirecciones();
  caja.hidden = lista.length === 0;
  tira.innerHTML = lista.map((d) =>
    `<button type="button" class="dir-chip" data-dir="${escapeHtml(d.dir)}">${escapeHtml(d.etiqueta)}</button>`
  ).join('');
}

// Rellena el formulario con una ficha guardada. El horario puede ser uno de los del
// desplegable o uno escrito a mano: si no esta en la lista, se usa "Otro horario…".
function usarDireccion(dir) {
  const d = leerDirecciones().find((x) => window.Direcciones.mismaDireccion(x, { dir: dir }));
  if (!d) return;
  document.getElementById('c-nombre').value = d.nombre;
  document.getElementById('c-tel').value = d.tel;
  // La libreta guarda la línea compuesta: se separa lo mejor posible y se avisa para que
  // la clienta complete número / entre calles si el dato viejo venía incompleto.
  const partesDir = window.Direcciones.partir(d.dir) || { calle: d.dir, numero: '', entre: '', sinEntre: true, referencia: '' };
  document.getElementById('c-dir-calle').value = partesDir.calle;
  document.getElementById('c-dir-num').value = partesDir.numero;
  document.getElementById('c-dir-entre').value = partesDir.entre;
  document.getElementById('c-dir-sin-entre').checked = !!partesDir.sinEntre;
  document.getElementById('c-dir-ref').value = partesDir.referencia || '';
  sincronizarSinEntre();
  const avisoDir = document.getElementById('dir-aviso');
  if (avisoDir) {
    const completa = !!(partesDir.numero && (partesDir.entre || partesDir.referencia));
    avisoDir.hidden = completa;
    avisoDir.textContent = completa ? '' : 'Dirección guardada: revisa que tenga número y entre calles (o una referencia).';
  }
  const sel = document.getElementById('c-horario');
  const libre = document.getElementById('c-horario-libre');
  const opciones = [...sel.options].map((o) => o.value);
  if (d.horario && opciones.indexOf(d.horario) !== -1) {
    sel.value = d.horario;
    libre.hidden = true;
    libre.value = '';
  } else if (d.horario && window.Entregas && window.Entregas.esTextoTurno(d.horario)) {
    // Un turno generado que ya caduco: NO va a «Otro horario»; se deja en «Elige…».
    sel.value = '';
    libre.hidden = true;
    libre.value = '';
  } else if (d.horario && opciones.indexOf('__libre') !== -1) {
    // Un horario viejo que ya no es una opcion (p. ej. un turno de otro dia) va a «Otro horario».
    sel.value = '__libre';
    libre.hidden = false;
    libre.value = d.horario;
  }
  // Los avisos de campo vacio que hubiera se quedarian mintiendo.
  marcarError('c-nombre', 'err-nombre', false);
  marcarError('c-tel', 'err-tel', false);
  ['c-dir-calle', 'c-dir-num', 'c-dir-entre', 'c-dir-ref'].forEach((id) => {
    const err = document.getElementById('err-' + id.slice(2));
    if (err) err.hidden = true;
    const el = document.getElementById(id);
    if (el) el.classList.remove('invalido');
  });
  marcarError('c-horario', 'err-horario', false);
}

function olvidarDirecciones() {
  if (!confirm('¿Olvidar tus datos guardados en este teléfono? Tendrás que escribirlos la próxima vez.')) return;
  try { localStorage.removeItem(DIRS_CLAVE); } catch (e) { /* nada que borrar */ }
  pintarDirecciones();
}

// Saludar a quien vuelve horas despues con el carrito puesto.
//
// 🔴 La marca se escribe SIEMPRE al cargar, se salude o no: es «la ultima vez que estuvo
// aqui». Si solo se escribiera al saludar, la segunda visita del mismo dia volveria a
// saludar.
//
// 🔴 Con la tienda cerrada no se saluda: el pedido no se puede mandar, asi que empujar
// hacia el carrito solo serviria para frustrar.
function saludarSiVuelve() {
  let marca = null;
  try { marca = localStorage.getItem(CLAVE_VISITA); } catch (e) { marca = null; }
  try { localStorage.setItem(CLAVE_VISITA, String(Date.now())); } catch (e) { /* incognito: no se saluda */ }
  const caja = document.getElementById('aviso-regreso');
  if (!caja || cerrada()) return;
  const unidades = unidadesEnCarrito();
  if (!window.Regreso.debeSaludar(marca, Date.now(), unidades)) return;
  document.getElementById('aviso-regreso-texto').textContent = window.Regreso.texto(unidades);
  caja.hidden = false;
  medirHeader();   // vive dentro de .barra-fija: el alto de la cabecera cambia
}

// El cliente volvio a la tienda despues de irse a WhatsApp. Como la tienda NO puede saber
// si llego a enviar el mensaje, se le pregunta en vez de decidir por el.
function preguntarSiEnvio() {
  const caja = document.getElementById('aviso-enviado');
  if (!caja || !caja.hidden) return;   // ya esta puesto: no se repite
  let marca = null;
  try { marca = localStorage.getItem(CLAVE_ENVIADO); } catch (e) { return; }
  if (!window.TrasPedido.debePreguntar(marca, Date.now(), Object.keys(carrito).length > 0)) {
    olvidarMarcaPedido();
    return;
  }
  caja.hidden = false;
}

function olvidarMarcaPedido() {
  try { localStorage.removeItem(CLAVE_ENVIADO); } catch (e) { /* nada */ }
}

function cerrarAvisoEnviado(vaciar) {
  const caja = document.getElementById('aviso-enviado');
  if (caja) caja.hidden = true;
  olvidarMarcaPedido();
  if (vaciar) {
    limpiarCarrito();
    cerrarCarrito();
    abrirGracias();
  }
}

// ── «¡Gracias por tu pedido!» ──
function abrirGracias() {
  const logo = document.getElementById('gracias-logo');
  logo.src = window.Grupo.logoDe(NEGOCIO);
  logo.hidden = false;
  const url = enlaceGrupo();
  const bloque = document.getElementById('gracias-grupo');
  if (url) { document.getElementById('gracias-grupo-btn').href = url; bloque.hidden = false; }
  else bloque.hidden = true;
  elementoAnteriorFoco = document.activeElement;
  document.getElementById('gracias').hidden = false;
  document.getElementById('gracias-seguir').focus();
  document.addEventListener('keydown', capturarTecladoGracias);
}

function cerrarGracias() {
  document.getElementById('gracias').hidden = true;
  document.removeEventListener('keydown', capturarTecladoGracias);
  if (elementoAnteriorFoco && elementoAnteriorFoco.isConnected) elementoAnteriorFoco.focus();
}

function capturarTecladoGracias(e) {
  const modal = document.getElementById('gracias');
  if (modal.hidden) return;
  if (e.key === 'Escape') { cerrarGracias(); return; }
  if (e.key === 'Tab') atraparFoco(e, modal);
}

// Pinta el panel modal (móvil y respaldo en escritorio) Y el aside lateral
// (solo visible ≥1024px) con las MISMAS líneas (lineaCarritoHtml) y el mismo
// total CUP — una sola fuente de verdad, nada de lógica duplicada.
// ── Comprados juntos ──
// Combos curados (combos.js) que se pintan en la ficha y en el carrito. Sustituyen a la
// vieja tira de «añade uno de estos y la mensajería te sale gratis»: ahora se ofrecen
// productos que completan la compra, no los más baratos que cruzan un umbral de envío.
// La mensajería gratis sigue avisándose en el total (lineaEnvioTexto / ficha-umbral).
function textoBotonCombo(n, incluyeActual) {
  if (incluyeActual) return 'Añadir el combo (' + n + ')';
  return n === 1 ? 'Añadir 1 producto' : 'Añadir los ' + n + ' que faltan';
}

function combosCarritoHtml() {
  if (soloEste || !window.Combos) return '';
  const codigos = itemsCarrito().map(({ p }) => p && p.codigo).filter(Boolean);
  const bloques = window.Combos.paraCarrito(codigos, CAT.items || [], 2);
  if (!bloques.length) return '';
  return '<p class="combos-tit">Comprados juntos</p>' + bloques.map(({ combo, faltan }) => {
    const n = faltan.length;
    return '<div class="combo-bloque">' +
      '<p class="combo-tit">' + escapeHtml(combo.titulo) + '</p>' +
      '<div class="completar-tira">' +
      faltan.map((x) =>
        '<button type="button" class="rel-card completar-card" data-add="' + escapeHtml(x.id) + '">' +
        '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
        '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
        '<span class="rel-precio">' + fmt(x.precioCUP) + ' CUP</span>' +
        '</button>').join('') +
      '</div>' +
      '<button type="button" class="btn btn-suave combos-add" data-combo-add="' + escapeHtml(combo.id) + '">' +
      textoBotonCombo(n, false) + '</button>' +
      '</div>';
  }).join('');
}

function pintarCombosCarrito(idCaja, html) {
  const caja = document.getElementById(idCaja);
  if (!caja) return;
  caja.hidden = !html;
  caja.innerHTML = html;
}

// En la ficha: el combo que contiene el producto abierto, con los OTROS productos que
// faltan. Si el cliente ya tiene el producto y los demás en el carrito, no se enseña.
function pintarCombos(p) {
  const sec = document.getElementById('modal-combos');
  if (!sec) return;
  const tira = document.getElementById('combos-tira');
  const btn = document.getElementById('combos-add');
  const sub = document.getElementById('combos-sub');
  const ocultar = () => {
    sec.hidden = true; if (tira) tira.innerHTML = '';
    if (btn) { btn.hidden = true; btn.textContent = ''; btn.removeAttribute('data-combo-add'); }
  };
  const r = (p && p.codigo && window.Combos) ? window.Combos.paraProducto(p.codigo, CAT.items || [], 1)[0] : null;
  if (!r) { ocultar(); return; }
  const enCarrito = new Set(itemsCarrito().map(({ p: x }) => x && x.codigo).filter(Boolean));
  const otros = r.faltan.filter((x) => !enCarrito.has(x.codigo));
  if (!otros.length) { ocultar(); return; }
  const actualEnCarrito = enCarrito.has(p.codigo);
  const n = otros.length + (actualEnCarrito ? 0 : 1);
  sec.hidden = false;
  if (sub) sub.textContent = r.combo.titulo + (actualEnCarrito ? '' : ' · incluye este producto');
  tira.innerHTML = otros.map((x) =>
    '<button type="button" class="rel-card" data-rel="' + escapeHtml(x.id) + '">' +
    '<span class="rel-foto"><img src="' + fotoMosaico(x.photo) + '" alt="" loading="lazy"></span>' +
    '<span class="rel-nom">' + escapeHtml(x.name) + '</span>' +
    '<span class="rel-precio">' + fmt(x.precioCUP) + ' CUP</span>' +
    '</button>').join('');
  btn.hidden = false;
  btn.dataset.comboAdd = r.combo.id;
  btn.textContent = textoBotonCombo(n, !actualEnCarrito);
}

function addComboAlCarrito(comboId) {
  if (soloEste || !window.Combos) return;
  const c = window.Combos.disponibles(CAT.items || []).find((x) => x.id === String(comboId));
  if (!c) return;
  const enCarrito = new Set(itemsCarrito().map(({ p }) => p && p.codigo).filter(Boolean));
  const faltan = c.productos.filter((x) => !enCarrito.has(x.codigo));
  if (!faltan.length) return;
  for (const x of faltan) addCarrito(x.id);
  metrica('combo_agregar', { combo: c.id, productos: faltan.length });
  if (productoModal) {
    const md = document.getElementById('modal-detalle');
    if (md && !md.hidden) pintarCombos(productoDe(productoModal));
  }
}

function renderCarrito() {
  pintarCupon();
  const items = itemsCarrito();
  const hayItems = items.length > 0;
  const html = items.map(({ p, qty, clave }) => lineaCarritoHtml(p, qty, clave)).join('');
  const eg = envioGratis();
  const envioTexto = lineaEnvioTexto(eg);
  const politica = politicaTexto();
  // Con carrito vacío no tiene sentido construir el href (total sería 0):
  // se calcula solo cuando hay items, igual que el resto de bloques del total.
  const pagoHtml = hayItems && !cerrada() ? pagoWrapHtml() : '';
  const combosHtml = hayItems && !cerrada() ? combosCarritoHtml() : '';

  // Panel modal (sin cambios de fondo: sigue siendo el que lleva el formulario).
  document.getElementById('carrito-items').innerHTML = html;
  document.getElementById('carrito-vacio').hidden = hayItems;
  document.getElementById('btn-vaciar-panel').hidden = !hayItems || !!soloEste;   // en modo solo vaciaria el carrito guardado
  const franjaSolo = document.getElementById('panel-solo');
  if (franjaSolo) {
    franjaSolo.hidden = !soloEste;
    franjaSolo.textContent = soloEste ? window.PedidoSolo.texto(unidadesEnCarrito()) : '';
  }
  document.getElementById('carrito-total').hidden = !hayItems;
  document.getElementById('form-pedido').hidden = !hayItems || cerrada();
  document.getElementById('carrito-total').innerHTML = hayItems
    ? (envioTexto ? `<span class="envio-linea">${escapeHtml(envioTexto)}</span>` : '') +
      totalBloqueHtml('total-linea', 'total-o')
    : '';
  const panelPolitica = document.getElementById('panel-politica');
  panelPolitica.hidden = !hayItems || !politica;
  panelPolitica.innerHTML = politica ? escapeHtml(politica) : '';
  pintarCombosCarrito('combos-envio', combosHtml);
  document.getElementById('panel-terminos').hidden = !hayItems;
  const panelPago = document.getElementById('panel-pago-wrap');
  panelPago.hidden = !pagoHtml;
  panelPago.innerHTML = pagoHtml;

  // Aside lateral — mismas líneas, mismo total CUP, más el ≈ $X USD.
  // El aside NO lleva formulario: su botón abre el panel modal de siempre.
  // El `hidden` del HTML es solo para evitar el parpadeo antes de que cargue
  // el catálogo; a partir de aquí la visibilidad real la decide el @media de
  // estilos.css (display:none <1024px, display:block ≥1024px) — [hidden]
  // tiene !important y taparía esa regla si no se quita aquí.
  const lateral = document.getElementById('carrito-lateral');
  if (!lateral) return;
  lateral.hidden = cerrada();
  if (cerrada()) return;             // cerrada: nada del pedido lateral se pinta
  document.getElementById('lateral-items').innerHTML = hayItems
    ? html
    : '<p class="estado-lateral">Tu pedido está vacío.</p>';
  document.getElementById('btn-vaciar-lateral').hidden = !hayItems || !!soloEste;
  const envioEl = document.getElementById('lateral-envio');
  envioEl.hidden = !hayItems || !envioTexto;
  envioEl.textContent = envioTexto;
  const totalEl = document.getElementById('lateral-total');
  totalEl.hidden = !hayItems;
  totalEl.innerHTML = hayItems ? totalBloqueHtml('lateral-total-cup', 'lateral-total-o') : '';
  const lateralPolitica = document.getElementById('lateral-politica');
  lateralPolitica.hidden = !hayItems || !politica;
  lateralPolitica.innerHTML = politica ? escapeHtml(politica) : '';
  pintarCombosCarrito('lateral-combos', combosHtml);
  document.getElementById('lateral-terminos').hidden = !hayItems;
  document.getElementById('btn-lateral-pedir').hidden = !hayItems;
  const lateralPago = document.getElementById('lateral-pago-wrap');
  lateralPago.hidden = !pagoHtml;
  lateralPago.innerHTML = pagoHtml;
}

// Vaciar pedido (2026-08-16): pide confirmación porque no hay deshacer.
// Limpia el estado (carrito + localStorage) y repinta TODO lo que depende de
// él — parrilla (para que las tarjetas vuelvan a "Añadir"), carrito (panel +
// aside) y barra móvil (vía guardarCarrito). Si el modal de detalle está
// abierto sobre un producto que estaba en el pedido, también se refresca.
// Vacia de verdad. NO pregunta: quien llama ya se encargo de eso.
function limpiarCarrito() {
  carrito = {};
  guardarCarrito();
  localStorage.removeItem(CLAVE_CARRITO);
  renderGrid();
  renderCarrito();
  if (productoModal) refrescarAcciones(productoModal);
}

function vaciarPedido() {
  if (soloEste) return;   // el modo solo no vacia el carrito guardado
  if (!Object.keys(carrito).length) return;   // guarda defensiva: el botón está oculto si ya está vacío
  const ok = confirm('¿Vaciar tu pedido? Perderás lo que agregaste y no se puede deshacer.');
  if (!ok) return;
  limpiarCarrito();
}

function abrirCarrito() { metrica('abrir_carrito'); abrirCapa({ tipo: 'carrito' }); }
function cerrarCarrito() { pedirCierreCapa('carrito'); }

// Pinta el carrito. NO toca el historial: la llama sincronizarCapas.
function mostrarCarrito() {
  renderCarrito();
  pintarDirecciones();
  arrancarRelojTurnos();
  elementoAnteriorFoco = document.activeElement;
  const panel = document.getElementById('panel');
  panel.hidden = false;
  document.getElementById('btn-cerrar-carrito').focus();
  document.addEventListener('keydown', capturarTecladoCarrito);
}

// Oculta el carrito. NO toca el historial: la llama sincronizarCapas.
function ocultarCarrito() {
  const eraSolo = !!soloEste;
  soloEste = null;   // el modo solo se apaga siempre al cerrar el panel, por la via que sea
  pararRelojTurnos();
  document.getElementById('panel').hidden = true;
  if (eraSolo) {
    renderCarrito();               // franja fuera y carrito normal (panel y aside)
    actualizarBarraMovil();
    if (productoModal) refrescarAcciones(productoModal);
  }
  document.removeEventListener('keydown', capturarTecladoCarrito);
  if (elementoAnteriorFoco && elementoAnteriorFoco.isConnected) elementoAnteriorFoco.focus();
}

function capturarTecladoCarrito(e) {
  const panel = document.getElementById('panel');
  if (panel.hidden) return;
  if (e.key === 'Escape') { cerrarCarrito(); return; }
  if (e.key === 'Tab') atraparFoco(e, panel);
}

// Validación con errores bajo el campo (nada de alert()).
function marcarError(idCampo, idError, mostrar) {
  document.getElementById(idCampo).classList.toggle('invalido', mostrar);
  document.getElementById(idError).hidden = !mostrar;
}

// Horario en que el cliente puede recibir (2026-10-06). El vocabulario es el MISMO que
// el del panel de Stock+ (carrito-horario), para que Envíos y la mensajera lean siempre
// las mismas cuatro frases. "Otro horario…" abre un campo libre.
function horarioElegido() {
  const sel = document.getElementById('c-horario');
  if (!sel) return '';
  if (sel.value === '__libre') return document.getElementById('c-horario-libre').value.trim().slice(0, 80);
  return sel.value;
}

// Turnos de entrega (2026-11-09). Si el catalogo trae `tienda.entregas`, el desplegable se
// rellena con los turnos que quedan HOY y los del proximo dia de entrega (regla en entregas.js,
// gemelo de lib/turnosEntrega.js de Stock+). Sin ese dato (servidor viejo) el desplegable queda
// con las cuatro frases de siempre. El valor de cada opcion es el texto legible; la clave
// `2026-11-10|t2` va en data-turno y viaja en la linea `Turno:` del mensaje.
const MSG_HORARIO_DEF = 'Dinos cuándo puedes recibirlo.';
const MSG_TURNO_CAIDO = 'Ese turno ya no está disponible, elige otro.';
let relojTurnos = null;

function entregasCfg() {
  return (CAT && CAT.tienda && CAT.tienda.entregas && window.Entregas) ? CAT.tienda.entregas : null;
}

function pintarTurnos() {
  const cfg = entregasCfg();
  const sel = document.getElementById('c-horario');
  if (!cfg || !sel) return;
  const antes = sel.options[sel.selectedIndex];
  const claveAntes = antes ? (antes.dataset.turno || '') : '';
  const eraLibre = sel.value === '__libre';
  const o = window.Entregas.opciones(cfg, ahoraCorregido(), cfg.llenos);
  const opcion = (valor, texto, clave) =>
    '<option value="' + escapeHtml(valor) + '"' + (clave ? ' data-turno="' + escapeHtml(clave) + '"' : '') + '>' + escapeHtml(texto) + '</option>';
  let html = '<option value="">Elige…</option>';
  if (o.hoy.length) {
    html += '<optgroup label="' + escapeHtml(o.hoy[0].texto.split(' · ')[0]) + '">' + o.hoy.map((x) => opcion(x.texto, x.etiqueta, x.clave)).join('') + '</optgroup>';
  }
  if (o.proximo && o.proximo.turnos.length) {
    html += '<optgroup label="' + escapeHtml(o.proximo.turnos[0].texto.split(' · ')[0]) + '">' +
      o.proximo.turnos.map((x) => opcion(x.texto, x.etiqueta, x.clave)).join('') + '</optgroup>';
  }
  if (cfg.otroHorario !== false) html += '<option value="__libre">Otro horario (sujeto a confirmación)…</option>';
  // Sin cambios (el reloj repinta cada 60 s) no se toca el DOM: no se pierde el foco ni la eleccion.
  const firma = html + '|' + (o.aviso || '') + '|' + (Array.isArray(cfg.llenos) ? cfg.llenos.join(',') : '');
  if (sel.dataset.firma === firma) return;
  sel.dataset.firma = firma;
  sel.innerHTML = html;
  const aviso = document.getElementById('c-horario-aviso');
  if (aviso) { aviso.textContent = o.aviso || ''; aviso.hidden = !o.aviso; }
  // Restaurar la eleccion. Un turno que ya paso (o se cerro) se suelta y se avisa.
  const libre = document.getElementById('c-horario-libre');
  if (eraLibre && sel.querySelector('option[value="__libre"]')) {
    sel.value = '__libre';
  } else if (claveAntes) {
    const igual = [...sel.options].find((x) => x.dataset.turno === claveAntes);
    if (igual) sel.value = igual.value;
    else {
      sel.value = '';
      const err = document.getElementById('err-horario');
      if (err) err.textContent = MSG_TURNO_CAIDO;
      marcarError('c-horario', 'err-horario', true);
    }
  }
  if (libre) libre.hidden = sel.value !== '__libre';
}

// Se recalcula mientras el panel del pedido esta abierto: un turno de hoy caduca con la hora.
function arrancarRelojTurnos() {
  pararRelojTurnos();
  if (!entregasCfg()) return;
  pintarTurnos();
  relojTurnos = setInterval(pintarTurnos, 60000);
}
function pararRelojTurnos() {
  if (relojTurnos) { clearInterval(relojTurnos); relojTurnos = null; }
}

// Clave del turno elegido para la linea `Turno:` ('' si el select es el de siempre).
function turnoElegido() {
  const sel = document.getElementById('c-horario');
  if (!sel || !entregasCfg()) return '';
  if (sel.value === '__libre') return 'otro';
  const op = sel.options[sel.selectedIndex];
  return (op && op.dataset.turno) || '';
}

function engancharHorario() {
  const sel = document.getElementById('c-horario');
  const libre = document.getElementById('c-horario-libre');
  if (!sel || !libre) return;
  sel.addEventListener('change', () => {
    libre.hidden = sel.value !== '__libre';
    if (!libre.hidden) libre.focus();
    // Si se habia mostrado "ese turno ya no esta", al elegir otro el mensaje vuelve al normal.
    const err = document.getElementById('err-horario');
    if (err) err.textContent = MSG_HORARIO_DEF;
    marcarError('c-horario', 'err-horario', false);
  });
}

// ¿Hay que llevar cambio? (2026-11-17; 2026-12-02 sin opción por defecto).
// null = no eligió -> no se envía. Con «Sí» salen cantidad y moneda (USD).
function cambioSi() {
  const r = document.querySelector('input[name="c-cambio"]:checked');
  return r ? r.value === 'si' : null;
}
function sincronizarSinEntre() {
  const chk = document.getElementById('c-dir-sin-entre');
  const entre = document.getElementById('c-dir-entre');
  if (!chk || !entre) return;
  entre.disabled = chk.checked;
  if (chk.checked) entre.value = '';
  const err = document.getElementById('err-dir-entre');
  if (err) err.hidden = true;
  entre.classList.remove('invalido');
  const aviso = document.getElementById('dir-aviso');
  if (aviso) aviso.hidden = true;
}
function engancharDireccion() {
  const chk = document.getElementById('c-dir-sin-entre');
  if (chk) chk.addEventListener('change', sincronizarSinEntre);
  const aviso = document.getElementById('dir-aviso');
  ['c-dir-calle', 'c-dir-num', 'c-dir-entre', 'c-dir-ref'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      const err = document.getElementById('err-' + id.slice(2));
      if (err) err.hidden = true;
      el.classList.remove('invalido');
      if (aviso) aviso.hidden = true;
    });
  });
}
function engancharCambio() {
  const datos = document.getElementById('c-cambio-datos');
  if (!datos) return;
  document.querySelectorAll('input[name="c-cambio"]').forEach((r) => {
    r.addEventListener('change', () => {
      datos.hidden = !cambioSi();
      if (!datos.hidden) document.getElementById('c-cambio-monto').focus();
      marcarError('c-cambio-monto', 'err-cambio', false);
      const errOpcion = document.getElementById('err-cambio-opcion');
      if (errOpcion) errOpcion.hidden = true;
    });
  });
}

// Primer nombre del gestor (sin asteriscos de negrita), para el mensaje del pedido.
function primerNombre(s) { return String(s || '').replace(/\*/g, ' ').trim().split(/\s+/)[0] || ''; }

function enviarPorWhatsApp(ev) {
  if (ev) ev.preventDefault();
  // Pestaña abierta desde antes de que Ruth cerrara: aquí se corta. La comprobación es
  // SINCRÓNICA a propósito — un await antes del window.open de abajo hace que el
  // bloqueador de ventanas emergentes se coma el enlace de WhatsApp (iOS sobre todo).
  if (cerrada()) {
    cerrarCarrito();
    window.scrollTo({ top: 0, behavior: 'smooth' });   // que vea la franja
    return;
  }
  const items = itemsCarrito();
  if (!items.length) return;   // el formulario está oculto sin items; guarda defensiva

  const nombre = document.getElementById('c-nombre').value.trim();
  const tel = document.getElementById('c-tel').value.trim();
  const nota = document.getElementById('c-nota').value.trim();
  const horario = horarioElegido();
  // Dirección estructurada (2026-12-02): se valida por campos y se compone la línea que
  // espera Stock+ (`Dirección: ...`). Antes un campo libre dejaba fuera número y entrecalles.
  const rd = window.Direcciones.validar({
    calle: document.getElementById('c-dir-calle').value,
    numero: document.getElementById('c-dir-num').value,
    entre: document.getElementById('c-dir-entre').value,
    sinEntre: document.getElementById('c-dir-sin-entre').checked,
    referencia: document.getElementById('c-dir-ref').value,
  });
  const dir = rd.direccion;
  const avisoLargo = document.getElementById('dir-aviso');
  if (avisoLargo) {
    avisoLargo.hidden = !rd.errores.largo;
    avisoLargo.textContent = rd.errores.largo || '';
  }

  marcarError('c-nombre', 'err-nombre', !nombre);
  marcarError('c-tel', 'err-tel', !tel);
  const ponerErrorDir = (id, mensaje) => { const e = document.getElementById(id); if (e) e.textContent = mensaje; };
  marcarError('c-dir-calle', 'err-dir-calle', !!rd.errores.calle);
  if (rd.errores.calle) ponerErrorDir('err-dir-calle', rd.errores.calle);
  marcarError('c-dir-num', 'err-dir-num', !!rd.errores.numero);
  if (rd.errores.numero) ponerErrorDir('err-dir-num', rd.errores.numero);
  marcarError('c-dir-entre', 'err-dir-entre', !!rd.errores.entre);
  if (rd.errores.entre) ponerErrorDir('err-dir-entre', rd.errores.entre);
  marcarError('c-dir-ref', 'err-dir-ref', !!rd.errores.referencia);
  if (rd.errores.referencia) ponerErrorDir('err-dir-ref', rd.errores.referencia);
  { const err = document.getElementById('err-horario'); if (err && !horario) err.textContent = MSG_HORARIO_DEF; }
  marcarError('c-horario', 'err-horario', !horario);
  const faltan = [
    !nombre && 'c-nombre',
    !tel && 'c-tel',
    rd.errores.calle && 'c-dir-calle',
    rd.errores.numero && 'c-dir-num',
    rd.errores.entre && 'c-dir-entre',
    rd.errores.referencia && 'c-dir-ref',
    rd.errores.largo && 'c-dir-calle',
    !horario && 'c-horario',
  ].filter(Boolean);
  if (faltan.length) {
    document.getElementById(faltan[0]).focus();
    return;
  }
  // ¿Hay que llevar cambio? (2026-12-02) Ya no hay «No» por defecto: si no eligió, no se envía.
  let lineaCambio = '';
  if (document.getElementById('c-cambio-datos') && window.Cambio) {
    const opcionCambio = cambioSi();
    const errOpcion = document.getElementById('err-cambio-opcion');
    if (errOpcion) errOpcion.hidden = opcionCambio !== null;
    if (opcionCambio === null) {
      const grupo = document.getElementById('campo-cambio');
      if (grupo) grupo.scrollIntoView({ block: 'center' });
      const primero = document.querySelector('input[name="c-cambio"]');
      if (primero) primero.focus();
      return;
    }
    const rc = window.Cambio.linea(opcionCambio, document.getElementById('c-cambio-monto').value,
      document.getElementById('c-cambio-moneda').value);
    marcarError('c-cambio-monto', 'err-cambio', !rc.ok);
    if (!rc.ok) { document.getElementById('c-cambio-monto').focus(); return; }
    lineaCambio = rc.linea;
  }

  const v = resolverVendedor();
  const eg = envioGratis();
  const m = mensajeria();
  const lineas = ['🛒 *Pedido desde la web*'];
  if (v) { const pn = primerNombre(v.nombre); lineas.push(`👤 Vendedor: ${v.code}${pn ? ' (' + pn + ')' : ''}`); }
  lineas.push('');
  const etiqueta = (p, clave) => {
    const v = variantesDe(p);
    if (!v || !clave) return '';
    const vals = clave.split(SEP_VAR);
    return ' (' + v.ejes.map((e, i) => `${e} ${vals[i]}`).join(', ') + ')';
  };
  // 🔴 El USD va PRIMERO y el CUP entre paréntesis (decisión de Ruth, 2026-10-28). Sin tasa válida
  // el mensaje va solo en USD: ni paréntesis en CUP ni línea del «o», jamás un «NaN CUP».
  const dWA = totalesCarrito();
  const cupTotalWA = totalGeneralCUP();
  const parWA = (usd, cup) => `${usdTxt(usd)} USD` + (cup === null ? '' : ` (${fmt(cup)} CUP)`);
  items.forEach(({ p, qty, clave }) => {
    const l = window.Dinero.totales([{ p, qty }], CAT && CAT.tasa);
    lineas.push(`• ${p.name}${etiqueta(p, clave)} x${qty} — ${usdTxt(l.usd)} USD` + (hayTasa() ? ` (${fmt(p.precioCUP * qty)} CUP)` : ''));
  });
  lineas.push('');
  if (m.activa) {
    // Mismo desglose que el carrito: Productos / Mensajería / Total. La mensajería va SIEMPRE
    // aparte y SIEMPRE en CUP: nunca dentro del total en dólares.
    lineas.push(`Productos: ${parWA(dWA.usd, dWA.cup)}`);
    lineas.push(m.coordinar
      ? 'Mensajería: a coordinar (transporte aparte)'
      : (m.gratis
        ? `Mensajería: GRATIS (pedido desde ${umbralEnvioTexto(eg)})`
        : `Mensajería: ${fmt(m.monto)} CUP (se confirma según la zona)`));
    lineas.push(`*Total: ${usdTxt(dWA.usd)} USD${m.monto > 0 ? ` + ${fmt(m.monto)} CUP de mensajería` : ''}*`);
    if (cupTotalWA !== null) lineas.push(`o ${fmt(cupTotalWA)} CUP`);
  } else {
    lineas.push(`*Total: ${usdTxt(dWA.usd)} USD*`);
    if (cupTotalWA !== null) lineas.push(`o ${fmt(cupTotalWA)} CUP`);
    if (eg.activo && eg.alcanzado) lineas.push(`Mensajería: GRATIS (pedido desde ${umbralEnvioTexto(eg)})`);
  }
  // El cambio con el que estan hechas estas cuentas, pegado al total: asi el cliente
  // puede comprobar la conversion y Ruth sabe con que tasa se cerro ESTE pedido, aunque
  // la cambie despues. Sin tasa valida no se escribe nada.
  const notaTasa = (window.TasaVista && TasaVista.pedido(CAT.tasa)) || '';
  if (notaTasa) lineas.push(notaTasa);
  // Lo que se ahorro con las ofertas de ESTE pedido. Va despues de la tasa y no entre el total
  // y la tasa: esa pareja no se separa (decision del 2026-10-27, el cambio va pegado al total).
  // Solo si hay algo que presumir, para no escribirle a Ruth un «Ahorraste 0 CUP».
  if (dWA.usdAhorro > 0) lineas.push(`Ahorraste ${parWA(dWA.usdAhorro, dWA.cupAhorro)}`);
  // Cupón: líneas humanas (no son contrato; el contrato es `Cupón: CODIGO`, más abajo). Sin cupón que
  // valga no se escribe nada y el mensaje sale como siempre.
  const cvWA = cuponVista();
  const cuponOk = !!(cvWA && !cvWA.motivo && cvWA.desc > 0);
  if (cuponOk) {
    lineas.push(`🎟️ Descuento del cupón (${cvWA.codigo}): −${fmt(cvWA.desc)} CUP`);
    if (cupTotalWA !== null) lineas.push(`*Total con cupón: ${fmt(cupTotalWA - cvWA.desc)} CUP*`);
  }
  lineas.push('');
  const aparteWA = itemsAparte();
  if (aparteWA.length) {
    lineas.push(`⚠️ Transporte aparte: ${aparteWA.map(({ p }) => p.name).join(', ')} — se coordina por WhatsApp`);
    lineas.push('');
  }
  lineas.push(`Nombre: ${nombre}`, `Tel: ${tel}`, `Dirección: ${dir}`, `Horario: ${horario}`);
  // 🔴 CONTRATO con lib/pedidoWeb.js de Stock+ (`Turno: 2026-11-10|t2` o `Turno: otro`): solo cuando
  // el desplegable vino de `tienda.entregas`. Va justo debajo de `Horario:`.
  const turno = turnoElegido();
  if (turno) lineas.push(`Turno: ${turno}`);
  // 🔴 CONTRATO con lib/pedidoWeb.js de Stock+ (`Cambio: 20 USD`, 2026-11-17): solo si marcó «Sí».
  if (lineaCambio) lineas.push(lineaCambio);
  // 🔴 CONTRATO con lib/pedidoWeb.js de Stock+: `Cupón: CODIGO`, justo debajo de `Turno:` (o de `Horario:`).
  // Solo uno. Stock+ lo vuelve a validar; si no vale, el pedido entra igual.
  if (cuponOk) lineas.push(`Cupón: ${cvWA.codigo}`);
  if (nota) lineas.push(`Nota: ${nota}`);
  const politica = politicaTexto();
  if (politica) lineas.push('', politica);

  // Línea técnica para que Stock+ anote el pedido solo, emparejando POR CÓDIGO
  // (nunca por nombre). Si el catálogo publicado todavía no trae `codigo` —o si algún
  // item no lo tiene— no se escribe: el servidor cae al emparejado por nombre y avisa.
  const refs = items.filter(({ p }) => p.codigo).map(({ p, qty, clave }) => `${p.codigo}${clave ? '/' + clave.split(SEP_VAR).join('+') : ''} x${qty}`);
  // 🔴 CONTRATO con lib/pedidoWeb.js de Stock+ (igual que `Horario:`): si se cambia
  // esta etiqueta en un lado y no en el otro, el pedido entra sin negocio y nadie se
  // entera. La casa NO la escribe, para que su mensaje siga siendo el de siempre.
  if (NEGOCIO !== (window.Negocio ? window.Negocio.CASA : '3b')) {
    lineas.push(`Negocio: ${(CAT.tienda && CAT.tienda.nombre) || NEGOCIO}`);
  }
  if (refs.length && refs.length === items.length) lineas.push('', `Ref: ${refs.join(', ')}`);

  // Quien pone el precio, atiende: si el cliente entro por la pagina de un gestor con
  // recargo, el pedido va a SU WhatsApp y el lo reenvia al numero de la casa (el mensaje
  // lleva `Vendedor: CODIGO`, asi que Stock+ lo anota igual al reenviarlo). Sin gestor con
  // recargo, el numero de la casa, como siempre.
  // 🔴 NADA de `await` antes de este window.open: el bloqueador de emergentes se come el
  // enlace de WhatsApp (iOS sobre todo).
  // 🔴 "Quien pone precio, atiende" vale para la mercancia de la CASA. En la tienda
  // de un negocio asociado no cae recargo ninguno (lo apaga lib/catalogoWeb.js) y
  // precios-gestores.json no lleva sus productos: el gestor no pone ese precio, asi
  // que el pedido va al numero de la casa, donde el bot lo anota y lo reenvia al socio.
  // (El ?ref= y la linea `Vendedor:` NO se tocan: el gestor sigue cobrando su comision.)
  const destino = destinoWhatsApp();
  // Buzón: una copia del pedido queda guardada aunque Mía esté caída. El `Código:` va antes de la
  // última `Ref:` y es la llave de deduplicación con WhatsApp. SINCRÓNICO (sendBeacon): sin await.
  const idBuzon = window.Buzon.nuevoId();
  const textoPedido = window.Buzon.conCodigo(lineas.join('\n'), idBuzon);
  window.Buzon.enviar('pedido', idBuzon, textoPedido);
  window.open(`https://api.whatsapp.com/send?phone=${destino}&text=${encodeURIComponent(textoPedido)}`, '_blank');
  metrica('pedido_whatsapp', {
    unidades: unidadesEnCarrito(),
    lineas: items.length,
    vendedor: v ? v.code : '',
  });

  // Ya se fue a WhatsApp. Ahora si: guardar sus datos si lo pidio, y dejar la marca para
  // preguntarle al volver si llego a enviarlo.
  const chk = document.getElementById('c-guardar');
  if (chk && chk.checked) {
    const etiquetaDir = document.getElementById('c-etiqueta').value.trim();
    escribirDirecciones(window.Direcciones.guardar(leerDirecciones(), {
      etiqueta: etiquetaDir, nombre: nombre, tel: tel, dir: dir, horario: horario,
    }));
    pintarDirecciones();
  }
  // Pedido rapido «solo este»: NO se deja la marca (el «¿lo enviaste? -> vaciar» borraria el carrito
  // guardado, que este pedido no incluia) y se cierra el panel, que apaga el modo solo.
  if (soloEste) { cerrarCarrito(); return; }
  try { localStorage.setItem(CLAVE_ENVIADO, String(Date.now())); } catch (e) { /* sin marca: no se preguntara */ }
}

// ── Portada: mosaico de fotos reales + dato de productos ──

function renderHero() {
  const items = (CAT.items || []).filter((p) => esCloudinary(p.photo));
  const porCategoria = new Map();
  items.forEach((p) => { for (const c of catsDe(p)) if (!porCategoria.has(c)) porCategoria.set(c, p); });
  let elegidos = Array.from(porCategoria.values());
  if (elegidos.length < 12) {
    for (const p of items) {
      if (elegidos.length >= 12) break;
      if (!elegidos.includes(p)) elegidos.push(p);
    }
  }
  elegidos = elegidos.slice(0, 12);
  document.getElementById('hero-mosaico').innerHTML =
    elegidos.map((p) => `<img src="${fotoMosaico(p.photo)}" alt="" loading="lazy">`).join('');
  document.getElementById('hero-dato-productos').textContent = `${(CAT.items || []).length} productos disponibles`;
  // El cambio, en una linea fina encima de la banda del umbral (y no en el centro de la
  // portada, donde se veia demasiado grande). Sin tasa valida queda oculto: la pagina se
  // ve entonces exactamente como antes.
  const tasaBanda = document.getElementById('banda-tasa');
  if (tasaBanda) {
    const txt = TasaVista.portada(CAT.tasa);
    tasaBanda.textContent = txt;
    tasaBanda.hidden = !txt;
  }
}

// ── Marca: nombre de la tienda (CAT.tienda.nombre, con '3B Store' de reserva) ──

function renderMarca() {
  const t = (CAT && CAT.tienda) || {};
  const nombre = (t.nombre && t.nombre.trim()) || '3B Store';
  // El <title> vive en index.html (lleva las palabras con las que la gente busca en Google: nombre de la tienda + San Antonio de los Baños, Cuba). No reasignar el titulo del documento desde aqui.
  document.querySelectorAll('.logo').forEach((el) => el.setAttribute('aria-label', nombre + ' — inicio'));
  const footerNombre = document.getElementById('footer-nombre');
  if (footerNombre) footerNombre.textContent = nombre;
}

// ── Pie: Quiénes somos / Zonas de reparto / Contáctanos ──
// Todo viene de CAT.tienda (puede no existir todavía, o traer campos vacíos).
// Programación defensiva: si un campo falta, esa parte del pie simplemente no se pinta.
// Nunca innerHTML con texto del catálogo sin escapar: quienSomos/zonas van por textContent.

function renderFooterExtra() {
  const t = (CAT && CAT.tienda) || {};

  const quienesSec = document.getElementById('footer-quienes');
  const quienesTexto = document.getElementById('footer-quienes-texto');
  const tieneQuienes = !!(t.quienSomos && t.quienSomos.trim());
  quienesSec.hidden = !tieneQuienes;
  quienesTexto.textContent = tieneQuienes ? t.quienSomos : '';

  const zonasSec = document.getElementById('footer-zonas');
  const zonasTexto = document.getElementById('footer-zonas-texto');
  const tieneZonas = !!(t.zonas && t.zonas.trim());
  zonasSec.hidden = !tieneZonas;
  zonasTexto.textContent = tieneZonas ? t.zonas : '';

  // grupoWA/contactos: contrato nuevo de catalogo.json→tienda (2026-08-15,
  // otro ejecutor los añade en Stock+ en paralelo). Ausentes/vacíos ⇒ esa
  // pieza no se pinta, igual que facebook/email de abajo. Todo lo que viene
  // del catálogo (público) se escapa con escapeHtml antes de insertarse.
  const contactoSec = document.getElementById('footer-contacto');
  const links = document.getElementById('footer-contacto-links');
  const piezas = [];
  if (CAT.whatsapp) {
    piezas.push(`<a class="footer-link footer-link-wa" href="https://wa.me/${escapeHtml(CAT.whatsapp)}" target="_blank" rel="noopener">💬 WhatsApp</a>`);
  }
  // Alta de gestor: abre el recuadro de los tres pasos (no WhatsApp
  // directo), para que todo el mundo lea antes de escribir.
  if (CAT.whatsapp) {
    piezas.push(`<button type="button" class="footer-link" id="pie-comi">🤝 Quiero ser gestor</button>`);
  }
  if (t.grupoWA && t.grupoWA.trim()) {
    piezas.push(`<a class="footer-link" href="${escapeHtml(t.grupoWA.trim())}" target="_blank" rel="noopener">👥 Únete a nuestro grupo</a>`);
  }
  (Array.isArray(t.contactos) ? t.contactos : []).forEach((c) => {
    const tel = c && c.tel ? String(c.tel).trim() : '';
    if (!tel) return;
    const nombre = (c.nombre || '').trim();
    // "a" + "el" se contrae en "al" (p.ej. "el admin secundario" → "al admin secundario").
    // Solo cuando "el" es palabra suelta (seguida de espacio), para no comerse
    // nombres como "Elena"/"Eloy" que solo empiezan con esas letras.
    const contraccion = /^el\s+(.*)$/i.exec(nombre);
    const etiqueta = contraccion
      ? `Escríbele al ${contraccion[1]}`
      : (nombre ? `Escríbele a ${nombre}` : 'Escríbele por WhatsApp');
    piezas.push(`<a class="footer-link footer-link-wa" href="https://wa.me/${escapeHtml(tel)}" target="_blank" rel="noopener">💬 ${escapeHtml(etiqueta)}</a>`);
  });
  if (t.facebook && t.facebook.trim()) {
    piezas.push(`<a class="footer-link" href="${escapeHtml(t.facebook)}" target="_blank" rel="noopener">📘 Facebook</a>`);
  }
  if (t.email && t.email.trim()) {
    piezas.push(`<a class="footer-link" href="mailto:${escapeHtml(t.email)}">✉️ ${escapeHtml(t.email)}</a>`);
  }
  // Instalar la tienda (2026-12-13). El botón se esconde solo si ya está instalada o el
  // navegador no ofrece instalación; nunca ocupa espacio en balde.
  piezas.push('<button type="button" class="footer-link" id="pie-instalar" hidden>📲 Instalar tienda</button>');
  links.innerHTML = piezas.join('');
  contactoSec.hidden = piezas.length === 0;
  pintarBotonInstalar();

  document.getElementById('footer-grid').hidden = !tieneQuienes && !tieneZonas && piezas.length === 0;
}

// ── Cabecera compacta al hacer scroll ──

function actualizarHeaderScroll() {
  document.getElementById('header').classList.toggle('compacta', window.scrollY > 8);
}

// ── Carga del catálogo, con estado de error y reintento ──

// ── Conmutador de mundos ──
// La pastilla del taxi solo aparece si Ruth lo ha encendido en Stock+
// (catalogo.json -> tienda.taxiActivo). Asi el taxi puede estar publicado y
// probandose sin que ningun cliente lo descubra antes de tiempo.
function renderMundos() {
  const pastilla = document.getElementById('mundo-taxi');
  if (pastilla) pastilla.hidden = !(CAT && CAT.tienda && CAT.tienda.taxiActivo);
  // Tercera pastilla: el negocio asociado, con su propio interruptor en el catalogo.
  const pastillaEp = document.getElementById('mundo-electripower');
  if (pastillaEp) pastillaEp.hidden = !(CAT && CAT.tienda && CAT.tienda.electripowerActivo);
  // Cuarta pastilla: Del Mar. Se ve solo si el catalogo trae su bloque (Stock+ lo publica
  // unicamente con el negocio encendido). Negocio.aplicar conserva tienda.negocios en todas las paginas.
  const pastillaDm = document.getElementById('mundo-delmar');
  if (pastillaDm) pastillaDm.hidden = !(CAT && CAT.tienda && CAT.tienda.negocios && CAT.tienda.negocios.delmar);
  if (window.Mundos) window.Mundos.refrescar();   // el aviso depende de cuantos negocios se ven
  medirHeader();                                   // la franja cambia el alto de la barra fija
}

// ── Otros servicios de 3B (hoy solo el taxi) ──
// Misma regla que renderMundos: una tarjeta solo se ve si Ruth encendio ESE servicio
// (catalogo.json -> tienda.taxiActivo). La seccion entera se esconde si no hay ninguno.
// El texto, el banner y el enlace viven en index.html: del catalogo publico solo viaja
// el interruptor.
function renderServicios() {
  const t = (CAT && CAT.tienda) || {};
  const taxi = document.getElementById('serv-taxi');
  if (taxi) taxi.hidden = !t.taxiActivo;
  const seccion = document.getElementById('servicios');
  if (seccion) seccion.hidden = !t.taxiActivo;
}

async function cargarCatalogo() {
  document.getElementById('error-carga').hidden = true;
  document.getElementById('vacio').hidden = true;
  document.getElementById('grid').hidden = true;
  document.getElementById('skeleton').hidden = false;
  try {
    const r = await fetch('catalogo.json?v=' + Date.now());   // sin caché: el precio tiene que ser el de ahora
    if (!r.ok) throw new Error('HTTP ' + r.status);
    if (window.OfertaDia) DESFASE_RELOJ = window.OfertaDia.desfase(r.headers.get('Date'), Date.now());
    CAT = await r.json();
    // 🔴 EL UNICO FILTRO POR NEGOCIO DE TODA LA TIENDA. Aqui el catalogo pasa a ser
    // el de ESTA pagina: sus items, su marca, su WhatsApp. Todo lo que viene
    // despues (parrilla, buscador, ficha, relacionados, orden, carrito, tarjeta,
    // mensaje de WhatsApp) acierta sin saber que existen dos tiendas.
    if (window.Negocio) CAT = window.Negocio.aplicar(CAT, NEGOCIO);
    try {
      const rv = await fetch('vitrinas.json?v=' + Date.now());
      if (rv.ok) VITRINAS = await rv.json();
    } catch (e) { /* sin vitrinas.json: la tienda sigue funcionando sin páginas /c/ y /v/ */ }
    aplicarRutaVitrina();
  } catch (err) {
    document.getElementById('skeleton').hidden = true;
    document.getElementById('error-carga').hidden = false;
    return;
  }

  const v = resolverVendedor();
  document.getElementById('vendedor').textContent = v ? `Te atiende: ${v.nombre}` : '';
  // La pagina de un gestor con recargo: sus precios los publica Stock+ en otro archivo
  // y la tienda SOLO los sustituye (ver preciosGestor.js). Se baja unicamente si hay
  // gestor; si falla, o el gestor no esta en la tabla, se queda el precio de la casa.
  gestorRecargo = null;
  if (v) {
    try {
      const rp = await fetch('precios-gestores.json?v=' + Date.now());
      if (rp.ok) {
        const tabla = await rp.json();
        const suya = tabla && tabla[String(v.code).toUpperCase()];
        if (suya && Object.keys(suya).length) {
          CAT.items = window.PreciosGestor.aplicar(CAT.items || [], suya);
          gestorRecargo = v;
        }
      }
    } catch (err) { /* sin red o archivo ausente: precios de la casa */ }
  }
  document.getElementById('actualizado').textContent =
    'Catálogo actualizado el ' + new Date(CAT.generado).toLocaleString('es-MX');
  // La fecha de arriba y esta linea se leen juntas: «actualizado el 27/10 … calculados
  // a 845 CUP». Por eso el aviso no repite la fecha.
  const avisoTasa = document.getElementById('aviso-tasa');
  if (avisoTasa) avisoTasa.textContent = TasaVista.aviso(CAT.tasa);

  renderMarca();
  renderHero();
  ajustarCarritoATopes();
  guardarCarrito();
  restaurarCupon();   // async: repinta el carrito cuando resuelve
  renderCarrito();   // el aside lateral (≥1024px) no espera a que se abra el panel modal
  renderFiltroPill();
  renderCategorias3D();
  renderVitrina();
  pintarGarantia();
  renderFaq();
  pintarPreguntarSocio();
  pintarBandaGestor();
  renderControles();   // antes de renderGrid: valida ordenSel/soloEnvioGratis contra ESTE catálogo
  renderGrid();
  renderFooterExtra();
  renderServicios();
  renderPromoEnvio();
  pintarCampana();
  pintarCierre();
  saludarSiVuelve();   // despues de ajustarCarritoATopes: las unidades ya son las reales
  if (window.Encargos) window.Encargos.iniciar(CAT);   // encargos.js (Fase C): tarjeta + #encargos
  document.getElementById('skeleton').hidden = true;
  document.getElementById('grid').hidden = false;
}

// Pestañas abiertas desde antes de que Ruth cerrara (o abriera) la tienda: al volver la
// pestaña al frente se comprueba el estado. NO se comprueba en el clic de «Pedir por
// WhatsApp»: un await justo antes del window.open lo convierte en emergente bloqueada.
// Si el estado cambió se recarga el catálogo ENTERO (cargarCatalogo), en vez de adoptar
// el JSON nuevo a medias: así no queda una parrilla vieja con datos nuevos detrás.
let ultimaRevalidacion = 0;
async function revalidarCierre() {
  if (!CAT) return;                                        // todavía no cargó por primera vez
  if (Date.now() - ultimaRevalidacion < 60000) return;     // freno: una vez por minuto como mucho
  ultimaRevalidacion = Date.now();
  let fresco;
  try {
    const r = await fetch('catalogo.json?v=' + Date.now());
    if (!r.ok) return;
    if (window.OfertaDia) DESFASE_RELOJ = window.OfertaDia.desfase(r.headers.get('Date'), Date.now());
    fresco = await r.json();
    // Mismo filtro que en cargarCatalogo: en la pagina del socio `cierre` queda a null,
    // y comparar contra el cierre de 3B sin filtrar recargaria el catalogo cada minuto.
    if (window.Negocio) fresco = window.Negocio.aplicar(fresco, NEGOCIO);
  } catch (err) { return; }                                // sin red: se queda como estaba
  const ahora = !!(fresco && fresco.tienda && fresco.tienda.cierre && fresco.tienda.cierre.activo);
  // La oferta del dia cambio (termino la de ayer, entro la de hoy): tambien se recarga.
  const ofertaCambio = JSON.stringify((fresco && fresco.ofertaDia) || null) !== JSON.stringify((CAT && CAT.ofertaDia) || null);
  if (ahora === cerrada() && !ofertaCambio) return;
  await cargarCatalogo();
}

// ── Instalar la tienda como app (2026-12-13) ──
// La PWA ya existe (manifest + service worker). Esto solo FACILITA instalarla desde el pie.
let pwaPromptEvent = null;
let pwaInstalada = false;

function pwaEnModoApp() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch (e) { return false; }
}

function pwaEsIOS() {
  const ua = String(navigator.userAgent || '');
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function pintarBotonInstalar() {
  const b = document.getElementById('pie-instalar');
  if (!b) return;
  const mostrar = !pwaInstalada && !pwaEnModoApp() && (!!pwaPromptEvent || pwaEsIOS());
  b.hidden = !mostrar;
  if (mostrar) b.textContent = '📲 Instalar tienda';
}

function initInstaladorPWA() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pwaPromptEvent = e;
    metrica('instalar_pwa_disponible');
    pintarBotonInstalar();
  });
  window.addEventListener('appinstalled', () => {
    pwaInstalada = true;
    pwaPromptEvent = null;
    metrica('instalar_pwa_instalado');
    pintarBotonInstalar();
  });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('#pie-instalar');
    if (!b) return;
    metrica('instalar_pwa_click');
    if (pwaPromptEvent) {
      const prompt = pwaPromptEvent;
      pwaPromptEvent = null;
      try {
        prompt.prompt();
        const eleccion = await prompt.userChoice;
        if (eleccion && eleccion.outcome === 'accepted') metrica('instalar_pwa_aceptado');
      } catch (_) { /* el navegador decidió no abrir el diálogo */ }
      pintarBotonInstalar();
      return;
    }
    if (pwaEsIOS()) {
      mostrarAvisoTexto('En iPhone: toca Compartir (□↑) y elige «Añadir a pantalla de inicio».');
      metrica('instalar_pwa_instrucciones', { plataforma: 'ios' });
      return;
    }
    mostrarAvisoTexto('Abre el menú del navegador y elige «Instalar aplicación» o «Añadir a pantalla de inicio».');
    metrica('instalar_pwa_instrucciones', { plataforma: 'otra' });
  });
  pintarBotonInstalar();
}

async function iniciar() {
  initInstaladorPWA();
  // Buscador: accesible (label real ya en el HTML) y con debounce de 150ms.
  let temporizadorBusqueda = null;
  document.getElementById('buscador').addEventListener('input', (e) => {
    clearTimeout(temporizadorBusqueda);
    const valor = e.target.value;
    if (valor.trim() === '') ocultarSugerencias();
    temporizadorBusqueda = setTimeout(() => {
      busqueda = valor; renderGrid();
      if (valor.trim() !== '') pintarSugerencias(valor);
    }, 150);
  });
  const inputBuscador = document.getElementById('buscador');
  const cajaSug = document.getElementById('sugerencias');
  // pointerdown + preventDefault: evita que el blur del input cierre la lista antes del clic.
  if (cajaSug) {
    cajaSug.addEventListener('pointerdown', (e) => e.preventDefault());
    cajaSug.addEventListener('click', (e) => {
      const todos = e.target.closest('[data-sug-todos]');
      const una = e.target.closest('[data-sug]');
      if (!todos && !una) return;
      ocultarSugerencias();
      inputBuscador.blur();
      if (una) abrirDetalle(una.dataset.sug);
      else {
        busqueda = inputBuscador.value; renderGrid();
        const cat = document.getElementById('catalogo');
        if (cat) cat.scrollIntoView({ behavior: 'smooth' });
      }
    });
  }
  inputBuscador.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { ocultarSugerencias(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); moverSugerencia(1); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); moverSugerencia(-1); return; }
    if (e.key === 'Enter' && sugActiva >= 0) {
      const act = document.querySelector('#sugerencias .sug.activa');
      if (act) { e.preventDefault(); act.click(); }
    }
  });
  inputBuscador.addEventListener('blur', () => setTimeout(ocultarSugerencias, 150));

  document.getElementById('btn-carrito').addEventListener('click', abrirCarrito);
  document.getElementById('btn-ver-pedido').addEventListener('click', abrirCarrito);
  // El aside NO lleva formulario propio: su botón abre el panel modal de
  // siempre (mismos campos c-nombre/c-tel/c-dir-calle/c-dir-num, sin duplicar id).
  document.getElementById('btn-lateral-pedir').addEventListener('click', abrirCarrito);
  document.getElementById('btn-vaciar-panel').addEventListener('click', vaciarPedido);
  document.getElementById('btn-vaciar-lateral').addEventListener('click', vaciarPedido);
  document.getElementById('btn-cerrar-carrito').addEventListener('click', cerrarCarrito);
  document.getElementById('btn-cerrar-carrito-2').addEventListener('click', cerrarCarrito);
  document.getElementById('panel-fondo').addEventListener('click', cerrarCarrito);
  document.getElementById('form-pedido').addEventListener('submit', enviarPorWhatsApp);
  enganchaCupon();
  engancharHorario();
  engancharCambio();
  engancharDireccion();
  engancharBuzonAvisos();
  engancharBuzonBaja();
  const tiraDirs = document.getElementById('dir-guardadas-tira');
  if (tiraDirs) tiraDirs.addEventListener('click', (e) => {
    const chip = e.target.closest('.dir-chip');
    if (chip) usarDireccion(chip.dataset.dir);
  });
  const btnOlvidar = document.getElementById('dir-olvidar');
  if (btnOlvidar) btnOlvidar.addEventListener('click', olvidarDirecciones);
  const chkGuardar = document.getElementById('c-guardar');
  if (chkGuardar) chkGuardar.addEventListener('change', () => {
    const campo = document.getElementById('campo-etiqueta');
    campo.hidden = !chkGuardar.checked;
    if (chkGuardar.checked) document.getElementById('c-etiqueta').focus();
  });

  document.getElementById('modal-cerrar').addEventListener('click', cerrarDetalle);
  const cajaOp = document.getElementById('modal-opiniones');
  if (cajaOp) cajaOp.addEventListener('input', (e) => {
    if (e.target.id !== 'op-texto') return;
    const c = document.getElementById('op-contador');
    if (c) c.textContent = e.target.value.length + '/' + window.Opinion.MAX_TEXTO;
  });
  document.getElementById('modal-fondo').addEventListener('click', cerrarDetalle);
  window.addEventListener('popstate', alCambiarHistorial);
  // Enlaces internos a una vitrina (tiras de colecciones, etc.): navegación sin recarga.
  // Con una capa abierta (ficha/carrito) se deja la recarga normal: el historial de capas
  // tiene sus propias entradas y no se mezcla con la ruta.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    let u; try { u = new URL(a.href, location.origin); } catch (_) { return; }
    if (u.origin !== location.origin || u.hash) return;
    const m = u.pathname.match(/^\/([cv])\/([^/]+)\/?$/);
    if (!m || capasAbiertas.length) return;
    e.preventDefault();
    navegarRuta(u.pathname + u.search, m[1], decodeURIComponent(m[2]).toLowerCase());
  });
  document.getElementById('compartir-foto').addEventListener('click', compartirFoto);
  document.getElementById('compartir-wa').addEventListener('click', compartirWhatsApp);
  document.getElementById('compartir-fb').addEventListener('click', compartirFacebook);
  document.getElementById('compartir-link').addEventListener('click', compartirEnlace);

  document.getElementById('comi-cerrar').addEventListener('click', cerrarComisionista);
  document.getElementById('comi-fondo').addEventListener('click', cerrarComisionista);

  document.getElementById('agotado-cerrar').addEventListener('click', cerrarAgotado);
  document.getElementById('agotado-fondo').addEventListener('click', cerrarAgotado);
  document.getElementById('agotado-ver').addEventListener('click', cerrarAgotado);
  document.getElementById('gracias-cerrar').addEventListener('click', cerrarGracias);
  document.getElementById('gracias-fondo').addEventListener('click', cerrarGracias);
  document.getElementById('gracias-seguir').addEventListener('click', cerrarGracias);
  ['agotados-grid', 'agotados-vacio'].forEach((id) => {
    const caja = document.getElementById(id);
    if (caja) caja.addEventListener('click', (e) => {
      if (!e.target.closest('[data-agotados-mas]')) return;
      agotadosVerTodos = filtroCat;
      renderGrid();
    });
  });

  document.getElementById('categorias-3d').addEventListener('click', (e) => {
    const btn = e.target.closest('.cat3d');
    if (!btn) return;
    if (btn.dataset.oferta) irAVitrina('ofertas'); else irACategoria(btn.dataset.cat);
    document.getElementById('catalogo').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Delegado porque renderFooterExtra() repinta el pie.
  document.getElementById('footer-contacto-links').addEventListener('click', (e) => {
    if (e.target.closest('#pie-comi')) abrirComisionista();
  });

  document.getElementById('filtro-pill').addEventListener('click', () => { if (vitrinaActual) location.href = '/' + queryRef(); else setCat(''); });
  document.getElementById('btn-cats-ver-todas').addEventListener('click', toggleCatsExpandidas);

  document.getElementById('btn-ver-todo').addEventListener('click', () => {
    if (vitrinaActual) { location.href = '/' + queryRef(); return; }
    // El chip también se quita: el botón dice «Ver todo el catálogo» y con el filtro
    // puesto no enseñaría todo. El ORDEN elegido sí se conserva: es una preferencia del
    // cliente, no un filtro.
    busqueda = ''; filtroCat = ''; filtroOferta = false; soloEnvioGratis = false;
    soloFavoritos = false; rangoPrecio = '';
    document.getElementById('buscador').value = '';
    const selPrecio = document.getElementById('precio-sel');
    if (selPrecio) selPrecio.value = '';
    const chipFav = document.getElementById('btn-favoritos');
    if (chipFav) chipFav.setAttribute('aria-pressed', 'false');
    const chipEnvio = document.getElementById('btn-envio-gratis');
    if (chipEnvio) chipEnvio.setAttribute('aria-pressed', 'false');
    renderFiltroPill(); renderCategorias3D(); renderGrid();
  });
  document.getElementById('btn-reintentar').addEventListener('click', cargarCatalogo);

  // Delegación: tarjetas abren el detalle; los controles de cantidad no (viven dentro de .card-accion).
  // Extraída a una constante con nombre para atarla también a la tira de más
  // vendidos: el mismo gesto (tocar la tarjeta abre el detalle, tocar +/−/Añadir
  // no) tiene que funcionar igual en el carrusel que en la rejilla.
  const alPulsarEnTarjetas = (e) => {
    if (e.target.closest('.card-accion') || e.target.closest('.card-fav')) return;
    const card = e.target.closest('.card');
    if (card) abrirDetalle(card.dataset.id);
  };
  document.getElementById('grid').addEventListener('click', alPulsarEnTarjetas);
  document.getElementById('mv-tira').addEventListener('click', alPulsarEnTarjetas);
  const alPulsarFav = (e) => {
    const b = e.target.closest('.card-fav');
    if (b) { e.stopPropagation(); alternarFav(b.dataset.fav); }
  };
  document.getElementById('grid').addEventListener('click', alPulsarFav);
  document.getElementById('mv-tira').addEventListener('click', alPulsarFav);
  const tiraRec = document.getElementById('recientes-tira');
  if (tiraRec) tiraRec.addEventListener('click', (e) => {
    const b = e.target.closest('[data-reciente]');
    if (b) abrirDetalle(b.dataset.reciente);
  });
  const odVer = document.getElementById('od-ver');
  if (odVer) odVer.addEventListener('click', () => { if (odVer.dataset.id) abrirDetalle(odVer.dataset.id); });
  const odFoto = document.getElementById('od-foto');
  if (odFoto) odFoto.addEventListener('click', () => { if (ofertaDiaActual) abrirDetalle(ofertaDiaActual.item.id); });
  // El reloj de 1 s se para con la pestaña oculta y se reanuda (ya corregido) al volver.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pararRelojOfertaDia(); return; }
    if (ofertaDiaActual) { tickOfertaDia(); if (ofertaDiaActual && !relojOfertaDia) relojOfertaDia = setInterval(tickOfertaDia, 1000); }
  });
  const tiraNuevos = document.getElementById('nuevos-tira');
  if (tiraNuevos) tiraNuevos.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nuevo]');
    if (b) abrirDetalle(b.dataset.nuevo);
  });
  const tiraRegresos = document.getElementById('regresos-tira');
  if (tiraRegresos) tiraRegresos.addEventListener('click', (e) => {
    const b = e.target.closest('[data-regreso]');
    if (b) abrirDetalle(b.dataset.regreso);
  });
  const tiraAgotadosDemanda = document.getElementById('agotados-demanda-tira');
  if (tiraAgotadosDemanda) tiraAgotadosDemanda.addEventListener('click', (e) => {
    const b = e.target.closest('[data-agotado-demanda]');
    if (!b) return;
    const a = agotadosDeLaPagina().find((x) => String(x.codigo).toUpperCase() === String(b.dataset.agotadoDemanda).toUpperCase());
    if (!a) return;
    metrica('aviso_agotado_click', { codigo: a.codigo, esperando: Number(a.esperando) || 0 });
    abrirAgotado(a);
  });
  ['regalar', 'apagones'].forEach((id) => {
    const t = document.getElementById('col-' + id + '-tira');
    if (t) t.addEventListener('click', (e) => {
      const b = e.target.closest('[data-col]');
      if (b) abrirDetalle(b.dataset.col);
    });
  });
  const verNuevos = document.getElementById('nuevos-ver-todo');
  if (verNuevos) verNuevos.addEventListener('click', () => {
    ordenSel = 'nuevo';
    const sel = document.getElementById('orden-sel');
    if (sel) sel.value = 'nuevo';
    renderGrid();
    const cab = document.querySelector('.grid-head');
    if (cab) cab.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  const fichaFav = document.getElementById('ficha-fav');
  if (fichaFav) fichaFav.addEventListener('click', () => { if (productoModal) alternarFav(productoModal); });
  document.getElementById('grid').addEventListener('click', (e) => {
    if (e.target.closest('#cta-comi')) abrirComisionista();
  });
  document.getElementById('grid').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.classList && e.target.classList.contains('card')) {
      e.preventDefault();
      abrirDetalle(e.target.dataset.id);
    }
  });

  // Delegación global: botones de +/−/Añadir, tanto en la parrilla como en el modal de detalle.
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    const comboAdd = e.target.closest('[data-combo-add]');
    const minus = e.target.closest('[data-minus]');
    const plus = e.target.closest('[data-plus]');
    // `data-quitar-linea` y no `data-quitar`: encargos.js ya usa `data-quitar` (índice de artículo)
    // y este manejador vive en `document`, así que atraparía también sus botones.
    const quitar = e.target.closest('[data-quitar-linea]');
    const rel = e.target.closest('[data-rel]');
    const verPedido = e.target.closest('[data-ver-pedido]');
    const solo = e.target.closest('[data-solo]');
    if (alPulsarOpinion(e)) { e.stopPropagation(); return; }
    if (rel) {
      abrirDetalle(rel.dataset.rel);
      document.querySelector('#modal-detalle .modal-caja').scrollTop = 0;
      return;
    }
    const mini = e.target.closest('[data-foto]');
    if (mini) { pintarGaleria(Number(mini.dataset.foto) || 0); return; }
    const chip = e.target.closest('[data-val]');
    const irDetalle = e.target.closest('[data-detalle]');
    if (chip) {
      e.stopPropagation();
      const i = Number(chip.dataset.eje) || 0;
      // Volver a pulsar el valor ya elegido lo deselecciona.
      seleccionVar[i] = (seleccionVar[i] === chip.dataset.val) ? '' : chip.dataset.val;
      // Si lo elegido en otro eje ya no es compatible, se suelta en vez de dejar una
      // combinación imposible seleccionada.
      const v = variantesDe(productoDe(productoModal));
      if (v) v.ejes.forEach((_, j) => { if (j !== i && seleccionVar[j] && !valorPosible(v, j, seleccionVar[j], seleccionVar)) seleccionVar[j] = ''; });
      refrescarAcciones(productoModal);
    }
    else if (irDetalle) { e.stopPropagation(); abrirDetalle(irDetalle.dataset.detalle); }
    else if (verPedido) { e.stopPropagation(); abrirCarrito(); }
    else if (solo) {
      e.stopPropagation();
      const k = solo.dataset.solo;
      if (cerrada()) return;
      const q = window.PedidoSolo.cantidadInicial(carrito[k] || 0, topeDe(idDeClave(k), String(k).split('|')[1] || null));
      soloEste = { [k]: q };
      abrirCarrito();
    }
    else if (comboAdd) { e.stopPropagation(); addComboAlCarrito(comboAdd.dataset.comboAdd); }
    else if (add) { e.stopPropagation(); addCarrito(add.dataset.add); }
    else if (minus) { e.stopPropagation(); quitarCarrito(minus.dataset.minus); }
    else if (plus) { e.stopPropagation(); addCarrito(plus.dataset.plus); }
    else if (quitar) { e.stopPropagation(); quitarLineaCarrito(quitar.dataset.quitarLinea); }
  });

  document.getElementById('aviso-ajuste-cerrar').addEventListener('click', () => {
    document.getElementById('aviso-ajuste').hidden = true;
    medirHeader();
  });
  document.getElementById('aviso-regreso-cerrar').addEventListener('click', () => {
    document.getElementById('aviso-regreso').hidden = true;
    medirHeader();
  });
  // 🔴 abrirCarrito(), NO mostrarCarrito(): el carrito es una capa del historial y
  // enseñarlo a mano dejaria una entrada sin nada que cerrar (ver historial.js).
  document.getElementById('aviso-regreso-ver').addEventListener('click', () => {
    document.getElementById('aviso-regreso').hidden = true;
    medirHeader();
    abrirCarrito();
  });

  window.addEventListener('scroll', actualizarHeaderScroll, { passive: true });
  // Si la ventana cruza el punto de corte de escritorio/móvil (o gira el
  // teléfono) mientras la barra está o no está, se vuelve a medir.
  window.addEventListener('resize', reservarEspacioBarraMovil, { passive: true });
  window.addEventListener('resize', medirHeader, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { revalidarCierre(); preguntarSiEnvio(); }
  });
  window.addEventListener('focus', revalidarCierre);
  document.getElementById('aviso-enviado-si').addEventListener('click', () => cerrarAvisoEnviado(true));
  document.getElementById('aviso-enviado-no').addEventListener('click', () => cerrarAvisoEnviado(false));

  engancharGestoGaleria();
  const selOrden = document.getElementById('orden-sel');
  if (selOrden) selOrden.addEventListener('change', (e) => { ordenSel = e.target.value; renderGrid(); });
  const selPrecioEv = document.getElementById('precio-sel');
  if (selPrecioEv) selPrecioEv.addEventListener('change', (e) => { rangoPrecio = e.target.value; renderGrid(); });
  const chipFavEv = document.getElementById('btn-favoritos');
  if (chipFavEv) chipFavEv.addEventListener('click', () => { soloFavoritos = !soloFavoritos; renderGrid(); });
  const chipEnvio = document.getElementById('btn-envio-gratis');
  if (chipEnvio) chipEnvio.addEventListener('click', () => {
    soloEnvioGratis = !soloEnvioGratis;
    chipEnvio.setAttribute('aria-pressed', String(soloEnvioGratis));
    // Las cifras de las categorías y de la píldora dependen del filtro: si no se
    // repintan aquí, siguen anunciando el total del catálogo.
    renderFiltroPill(); renderCategorias3D(); renderGrid();
  });
  medirHeader();
  const codFicha = codigoDeFichaDeLaUrl();   // ANTES de tocar la URL
  await cargarCatalogo();
  renderMundos();
  prepararHistorial();
  const vRef = resolverVendedor();
  if (vRef) metrica('vendedor_ref', { code: vRef.code });
  if (codFicha) abrirFichaPorCodigo(codFicha);   // despues de cargarCatalogo: necesita CAT.items
}

iniciar();

// Service worker: va aqui y no en un <script> del HTML porque la CSP de produccion
// lleva script-src con hashes y un <script> nuevo exigiria recalcularlos. Si falla,
// falla callando: la tienda funciona igual sin el.
if ('serviceWorker' in navigator) {
  // ¿Había ya un service worker mandando cuando se cargó esta página? Se mira AQUÍ, antes
  // de registrar nada: si no lo había, esta es la primera visita y el código que se está
  // ejecutando ya viene de la red, así que recargar no aportaría nada.
  const habiaControlador = !!navigator.serviceWorker.controller;
  let recargando = false;

  // ¿El cliente ya empezó a escribir su pedido? Entonces NO se recarga: perdería su
  // nombre, su teléfono y su dirección. Se queda con la versión vieja esta visita, que es
  // mucho menos malo. El carrito en sí no se pierde nunca: vive en localStorage.
  function escribiendoPedido() {
    const f = document.getElementById('form-pedido');
    if (!f || f.hidden) return false;
    // 🔴 Un checkbox vale "on" aunque no este marcado: se mira `checked`, no `value`.
    // Si esto se hace mal, escribiendoPedido() devuelve siempre true y el service worker
    // no vuelve a recargar la tienda en ningun telefono.
    return [...f.querySelectorAll('input, textarea, select')]
      .some((c) => (c.type === 'checkbox' ? c.checked : String(c.value || '').trim() !== ''));
  }

  // El service worker nuevo acaba de tomar el mando: la caché ya tiene el código nuevo,
  // pero esta página sigue ejecutando el viejo. Una recarga y queda al día.
  // 🔴 Sin esto, el cliente ve la versión nueva solo en su SEGUNDA visita, y casi nadie
  // recarga dos veces (medido en producción varias veces el 2026-10-14 y el 15).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador || recargando || escribiendoPedido()) return;
    recargando = true;
    location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
