// sw.js â€” para que la tienda abra con mala seÃ±al. Lee docs/superpowers/plans/
// 2026-10-12-tienda-instalable-pwa.md antes de tocar esto.
//
// ðŸ”´ TRES REGLAS QUE NO SE NEGOCIAN:
// 1. catalogo.json va por RED PRIMERO. Son precios: servir precios viejos es peor que
//    no tener cachÃ©. La cachÃ© solo entra si la red falla.
// 2. CACHE lleva version. Si cambias CUALQUIER archivo de ARMAZON, SUBE el numero o los
//    clientes seguiran viendo el CSS y el JS viejos.
// 3. Solo se guarda lo del propio dominio. Las fotos de Cloudinary NO: son muchas,
//    pesan, y la CSP de la pagina ya decide quien puede servirlas.
const CACHE = 'tienda-3b-v99';

// Los <script src> de index.html tienen que estar TODOS aqui (y los archivos nuevos que
// cargue la pagina): lo que falte en esta lista no esta disponible sin conexion.
const ARMAZON = [
  '/',
  '/index.html',
  '/electripower',
  '/electripower.html',
  '/delmar',
  '/delmar.html',
  '/estilos.css',
  '/vitrinas.css',
  '/vitrinas.json',
  '/app.js',
  '/analytics.js',
  '/mundos.js',
  '/negocio.js',
  '/orden.js',
  '/novedades.js',
  '/colecciones.js',
  '/ofertadia.js',
  '/buscar.js',
  '/favoritos.js',
  '/preciosGestor.js',
  '/relacionados.js',
  '/galeria.js',
  '/historial.js',
  '/faltante.js',
  '/direcciones.js',
  '/traspedido.js',
  '/tarjeta.js',
  '/tasa.js',
  '/umbral.js',
  '/regreso.js',
  '/descuento.js',
  '/dinero.js',
  '/espera.js',
  '/entregas.js',
  '/cupon.js',
  '/cambio.js',
  '/preguntar.js',
  '/aviso.js',
  '/baja.js',
  '/pedido-solo.js',
  '/buzon.js',
  '/opinion.js',
  '/grupo.js',
  '/completar.js',
  '/listo.js',
  '/encargos.js',
  '/particulares.js',
  '/particulares.css',
  '/particulares-vitrina.js',
  '/particulares-vitrina.css',
  '/mercadito.html',
  '/mercadito',
  '/mercadito/mis-anuncios',
  '/mis-anuncios.html',
  '/mis-anuncios.css',
  '/mis-anuncios.js',
  '/vende.html',
  '/vende',
  '/logo-mercadito.png',
  '/fuentes/outfit-latin-v15.woff2',
  '/logo-3b.png',
  '/marca-3b.png',
  '/marca-electripower.png',
  '/marca-delmar.png',
  '/logo-delmar.png',
  '/delmar-emblema.png',
  '/logo-electripower.png',
  '/electripower-emblema.png',
  '/favicon-3b.png',
];

// app.js pide 'catalogo.json?v=' + Date.now(): cada carga es una URL distinta. Si la copia
// se guardara con esa URL, la cache crecerÃ­a una entrada por visita y sin red nunca
// acertaria. Por eso la copia vive SIEMPRE bajo esta clave fija, sin query.
const CATALOGO = '/catalogo.json';
const VITRINA = '/particulares.json';
// Negocios asociados con pagina propia. Al aÃ±adir uno: tambien en ARMAZON ('/x' y '/x.html').
const SOCIOS = ['electripower', 'delmar'];
// Los precios por gestor son precios: misma regla que el catalogo (red primero, clave
// fija porque app.js los pide con ?v=<fecha>).
const PRECIOS_GESTOR = '/precios-gestores.json';

self.addEventListener('install', (e) => {
  // addAll falla entero si UN archivo falla; por eso se mete uno a uno y se perdona el
  // que no este (asi un renombrado no deja la instalacion muerta).
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(
    ARMAZON.map((u) => c.add(u).catch(() => null))
  )).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ns) => Promise.all(ns.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // Cloudinary y compaÃ±ia: a la red, sin tocar

  // El catalogo: red primero. Si responde, se guarda copia y se sirve. Si no hay red,
  // se sirve la ultima copia buena (y el cliente ve precios de ayer, no una pagina rota).
  if (url.pathname === CATALOGO || url.pathname === PRECIOS_GESTOR || url.pathname === VITRINA) {
    const clave = url.pathname;   // sin query: ver el comentario de CATALOGO
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) {
        const copia = r.clone();
        caches.open(CACHE).then((c) => c.put(clave, copia));
      }
      return r;
    }).catch(() => caches.match(clave)));
    return;
  }

  // Las paginas (/, /p/XXXX, /MARIA): red primero tambien, porque /p/<codigo> lo arma el
  // servidor con las etiquetas og: de ESE producto. Sin red, el index guardado.
  if (req.mode === 'navigate') {
    // Se prueba '/' ANTES que '/index.html': hay hosts (Cloudflare Pages, 'serve') que
    // redirigen /index.html a /, y una respuesta guardada con redirected=true la rechaza
    // el navegador al responder una navegacion (ERR_FAILED: la tienda no abriria sin red).
    // ðŸ”´ Cada tienda cae en SU portada. Con un solo respaldo, un cliente sin red que
    // abriera /electripower veria la tienda de 3B. Misma regla en las dos: se prueba
    // la ruta limpia ('/electripower', '/') ANTES que el '*.html', porque el '*.html'
    // puede cachearse como respuesta redirigida y Chrome la rechaza en una navegacion.
    // '/electripower' esta en ARMAZON: las navegaciones no se guardan solas.
    // (Una ficha /p/<codigo> sin red cae en la portada de 3B: la URL no dice de que
    // negocio es el producto y el service worker no lee el catalogo para saberlo.)
    // Cada socio (electripower, delmar) cae en SU portada; el resto, en la de 3B.
    const socio = SOCIOS.find((s) => url.pathname === '/' + s || url.pathname === '/' + s + '/');
    const candidatos = socio ? ['/' + socio, '/' + socio + '.html'] : ['/', '/index.html'];
    e.respondWith(fetch(req).catch(() => candidatos.reduce(
      (previo, c) => previo.then((r) => r || caches.match(c)),
      Promise.resolve(null)
    )));
    return;
  }

  // El resto (CSS, JS, fuente, logos): cache primero, que es lo que hace que abra rapido.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
    if (r && r.status === 200) {
      const copia = r.clone();
      caches.open(CACHE).then((c) => c.put(req, copia));
    }
    return r;
  })));
});
