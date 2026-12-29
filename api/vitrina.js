// api/vitrina.js — sirve /c/<categoria> y /v/<vitrina>.
//
// Mismo patron que api/producto.js: devuelve el index.html de siempre con el bloque
// og: cambiado por el de la vitrina, para que WhatsApp/Facebook muestren una tarjeta
// propia y Google vea titulo, descripcion y canonical. El filtro real lo aplica app.js
// al arrancar, leyendo la ruta. Solo lectura: no escribe, no guarda estado.
const fs = require('fs');
const path = require('path');

const INICIO = '<!-- og:inicio -->';
const FIN = '<!-- og:fin -->';
const RAIZ = 'https://www.3bqba.com';
const IMG_FALLBACK = RAIZ + '/og-3b.jpg';
const MARCADOR = '/image/upload/';
const IMG_TRANSFORM = 'f_jpg,q_auto,w_1200,h_630,c_pad,b_white';

let cache = {};
function leer(nombre) {
  return fs.readFileSync(path.join(process.cwd(), nombre), 'utf8');
}
function pagina(nombre) {
  const n = nombre || 'index.html';
  if (!(n in cache)) cache[n] = leer(n);
  return cache[n];
}
function catalogo() {
  if (!('catalogo' in cache)) cache.catalogo = JSON.parse(leer('catalogo.json'));
  return cache.catalogo;
}
function vitrinas() {
  if (!('vitrinas' in cache)) cache.vitrinas = JSON.parse(leer('vitrinas.json'));
  return cache.vitrinas;
}

function escapar(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function slugDeCategoria(nombre) {
  return String(nombre || '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function imagenDe(items) {
  for (const p of (items || [])) {
    const url = String((p && p.photo) || '');
    if (!url) continue;
    const i = url.indexOf(MARCADOR);
    if (i === -1) return url;
    const corte = i + MARCADOR.length;
    return url.slice(0, corte) + IMG_TRANSFORM + '/' + url.slice(corte);
  }
  return IMG_FALLBACK;
}
function consulta(req) {
  if (req && req.query) return req.query;
  try {
    const u = new URL(req.url, 'http://local');
    const o = {};
    u.searchParams.forEach((v, k) => { o[k] = v; });
    return o;
  } catch (e) { return {}; }
}

module.exports = function handler(req, res) {
  let html;
  try { html = pagina(); } catch (e) {
    res.statusCode = 302; res.setHeader('Location', '/'); return res.end('');
  }
  let salida = html;
  try {
    const q = consulta(req);
    const tipo = String(q.tipo || '').toLowerCase() === 'v' ? 'v' : 'c';
    const slug = String(q.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const ref = /^[A-Za-z0-9]{1,10}$/.test(String(q.ref || '')) ? String(q.ref).toUpperCase() : '';
    const cat = catalogo();
    const cfg = vitrinas();
    let def = null;
    let items = [];
    if (tipo === 'c') {
      def = cfg.categorias && cfg.categorias[slug];
      const nombre = def && def.nombre;
      if (def && nombre) items = (cat.items || []).filter((p) => {
        const cats = Array.isArray(p.cats) && p.cats.length ? p.cats : [p.cat];
        return cats.includes(nombre);
      });
    } else {
      def = cfg.vitrinas && cfg.vitrinas[slug];
      if (def) {
        if (def.tipo === 'coleccion') items = (cat.items || []).filter((p) => Array.isArray(p.colecciones) && p.colecciones.includes(def.id));
        else if (def.tipo === 'oferta') items = (cat.items || []).filter((p) => p.enOferta);
      }
    }
    if (!def || !items.length) {
      res.statusCode = 302;
      res.setHeader('Location', '/');
      return res.end('');
    }
    const ruta = tipo === 'c' ? '/c/' : '/v/';
    const url = RAIZ + ruta + slug + (ref ? '?ref=' + ref : '');
    const img = imagenDe(items);
    const titulo = def.titulo || (def.nombre + ' — 3B Store');
    const desc = def.descripcion || '';
    const lista = items.slice(0, 20).map((p) => ({
      '@type': 'ListItem',
      position: items.indexOf(p) + 1,
      name: p.name,
      url: RAIZ + '/p/' + String(p.codigo || '').toUpperCase(),
    }));
    const jsonld = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: def.h1 || def.nombre,
      description: desc,
      url: url,
      isPartOf: { '@type': 'WebSite', name: '3B Store', url: RAIZ + '/' },
      mainEntity: { '@type': 'ItemList', numberOfItems: items.length, itemListElement: lista },
    };
    const i = salida.indexOf(INICIO);
    const j = salida.indexOf(FIN);
    if (i !== -1 && j > i) {
      const bloque = [
        '<title>' + escapar(titulo) + '</title>',
        '<meta name="description" content="' + escapar(desc) + '">',
        '<link rel="canonical" href="' + escapar(url) + '">',
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="3B Store">',
        '<meta property="og:title" content="' + escapar(titulo) + '">',
        '<meta property="og:description" content="' + escapar(desc) + '">',
        '<meta property="og:url" content="' + escapar(url) + '">',
        '<meta property="og:image" content="' + escapar(img) + '">',
        ...(img.indexOf('w_1200,h_630') !== -1 ? ['<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">'] : []),
        '<meta property="og:locale" content="es_CU">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="' + escapar(titulo) + '">',
        '<meta name="twitter:description" content="' + escapar(desc) + '">',
        '<meta name="twitter:image" content="' + escapar(img) + '">',
        '<script type="application/ld+json">' + JSON.stringify(jsonld) + '</script>',
      ].join('\n');
      salida = salida.slice(0, i + INICIO.length) + '\n' + bloque + '\n' + salida.slice(j);
    }
  } catch (e) {
    salida = html;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
  res.end(salida);
};
