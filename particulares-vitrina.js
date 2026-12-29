(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const NUM = new Intl.NumberFormat('es-MX');
  const USD = new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const RE_FOTO = /^(\/fotos\/[A-Za-z0-9-]+\.(png|jpg|jpeg|webp|svg)|https:\/\/res\.cloudinary\.com\/[^\s]+)$/i;
  const MAPA_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const CLAVE_FAVORITOS = 'mercadito-favoritos';

  function cargarFavoritos() {
    try {
      const lista = JSON.parse(localStorage.getItem(CLAVE_FAVORITOS) || '[]');
      return new Set(Array.isArray(lista) ? lista.filter((x) => typeof x === 'string' && x) : []);
    } catch (_) {
      return new Set();
    }
  }

  function guardarFavoritos() {
    try {
      localStorage.setItem(CLAVE_FAVORITOS, JSON.stringify([...estado.favoritos]));
    } catch (_) { /* sin almacenamiento: los favoritos duran esta visita */ }
  }

  const estado = {
    items: [],
    categorias: [],
    cat: 'Todas',
    q: '',
    zona: '',
    condicion: '',
    precioMin: '',
    precioMax: '',
    orden: 'reciente',
    favoritos: new Set(),
    soloFavoritos: false,
    actual: null,
    tasa: 0,
    zonas: [],
    entregas: null,
    grupoLink: '',
    mensajeriaCUP: 150,
    ref: '',
    activo: false,
    fotos: [],
    fotoIdx: 0,
    modalHistorial: false,
  };
  estado.favoritos = cargarFavoritos();

  function esc(valor) {
    return String(valor == null ? '' : valor).replace(/[&<>"']/g, (c) => MAPA_ESC[c]);
  }

  function capital(texto) {
    const s = String(texto == null ? '' : texto);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function estadoSello(estado) {
    const e = String(estado || '').trim().toLowerCase();
    if (e !== 'nuevo' && e !== 'usado') return '';
    return `<span class="estado-sello ${e}">${capital(e)}</span>`;
  }

  function fotoDe(item) {
    const fotos = fotosDe(item);
    return fotos[0] || '';
  }

  function fotosDe(item) {
    const lista = Array.isArray(item && item.fotos) ? item.fotos : [];
    return lista.filter((f) => typeof f === 'string' && RE_FOTO.test(f));
  }

  function mostrarFoto(indice) {
    const total = estado.fotos.length;
    const img = $('modal-img');
    const prev = $('foto-prev');
    const next = $('foto-next');
    const contador = $('foto-contador');
    const miniaturas = $('foto-miniaturas');
    if (!img) return;
    if (!total) {
      img.removeAttribute('src');
      img.alt = '';
      img.hidden = true;
      if (prev) prev.hidden = true;
      if (next) next.hidden = true;
      if (contador) contador.textContent = '';
      if (miniaturas) miniaturas.innerHTML = '';
      return;
    }
    const i = ((Number(indice) || 0) % total + total) % total;
    estado.fotoIdx = i;
    img.hidden = false;
    img.src = estado.fotos[i];
    img.alt = `${(estado.actual && estado.actual.nombre) || 'Artículo'} — foto ${i + 1} de ${total}`;
    if (prev) prev.hidden = total < 2;
    if (next) next.hidden = total < 2;
    if (contador) contador.textContent = total > 1 ? `${i + 1} / ${total}` : '';
    if (miniaturas) {
      miniaturas.innerHTML = total > 1 ? estado.fotos.map((f, n) => (
        `<button type="button" class="foto-mini${n === i ? ' activa' : ''}" data-foto-idx="${n}" aria-label="Ver foto ${n + 1}"${n === i ? ' aria-current="true"' : ''}><img src="${esc(f)}" alt="" loading="lazy"></button>`
      )).join('') : '';
    }
  }

  function precioHtml(item) {
    const precio = Number(item.precio) || 0;
    const tasa = Number(estado.tasa) > 0 ? Number(estado.tasa) : 0;
    if (item.moneda === 'USD') {
      return `<strong>$${USD.format(precio)} USD</strong>${tasa > 0 ? `<span>≈ ${NUM.format(Math.round(precio * tasa))} CUP</span>` : ''}`;
    }
    return `<strong>${NUM.format(precio)} CUP</strong>${tasa > 0 ? `<span>≈ $${USD.format(precio / tasa)} USD</span>` : ''}`;
  }

  function precioTexto(item) {
    const precio = Number(item.precio) || 0;
    const tasa = Number(estado.tasa) > 0 ? Number(estado.tasa) : 0;
    if (item.moneda === 'USD') {
      return `$${USD.format(precio)} USD${tasa > 0 ? ` (≈ ${NUM.format(Math.round(precio * tasa))} CUP)` : ''}`;
    }
    return `${NUM.format(precio)} CUP${tasa > 0 ? ` (≈ $${USD.format(precio / tasa)} USD)` : ''}`;
  }

  function precioCUP(item) {
    const precio = Number(item && item.precio) || 0;
    if (item && item.moneda === 'USD') {
      return Number(estado.tasa) > 0 ? precio * Number(estado.tasa) : precio;
    }
    return precio;
  }

  function esFavorito(codigo) {
    return estado.favoritos.has(String(codigo || ''));
  }

  function cardFavorito(item) {
    const codigo = String(item.codigo || '');
    const fav = esFavorito(codigo);
    return `<button type="button" class="card-fav${fav ? ' activo' : ''}" data-fav="${esc(codigo)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de favoritos' : 'Guardar en favoritos'}">${fav ? '♥' : '♡'}</button>`;
  }

  function pintarFavModal() {
    const boton = $('modal-fav');
    if (!boton) return;
    const fav = !!estado.actual && esFavorito(estado.actual.codigo);
    boton.textContent = fav ? '♥ Guardado' : '♡ Guardar';
    boton.classList.toggle('activo', fav);
    boton.setAttribute('aria-pressed', String(fav));
  }

  function actualizarFavoritosUI() {
    const boton = $('btn-favoritos');
    const n = estado.items.filter((item) => esFavorito(item.codigo)).length;
    if ($('fav-n')) $('fav-n').textContent = String(n);
    if (boton) {
      boton.classList.toggle('activo', estado.soloFavoritos);
      boton.setAttribute('aria-pressed', String(estado.soloFavoritos));
    }
    pintarFavModal();
  }

  function alternarFavorito(codigo) {
    const c = String(codigo || '');
    if (!c) return;
    if (estado.favoritos.has(c)) estado.favoritos.delete(c);
    else estado.favoritos.add(c);
    guardarFavoritos();
    actualizarFavoritosUI();
    render();
  }

  function pintarFiltros() {
    const sel = $('f-zona');
    if (sel) {
      const zonas = [...new Set(estado.items.map((item) => String(item.zona || '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'es'));
      if (estado.zona && !zonas.includes(estado.zona)) estado.zona = '';
      sel.innerHTML = '<option value="">Todas</option>'
        + zonas.map((z) => `<option value="${esc(z)}">${esc(z)}</option>`).join('');
      sel.value = estado.zona;
    }
    if ($('f-estado')) $('f-estado').value = estado.condicion;
    if ($('f-orden')) $('f-orden').value = estado.orden;
    if ($('f-min')) $('f-min').value = estado.precioMin;
    if ($('f-max')) $('f-max').value = estado.precioMax;
  }

  function limpiarFiltros() {
    estado.cat = 'Todas';
    estado.q = '';
    estado.zona = '';
    estado.condicion = '';
    estado.precioMin = '';
    estado.precioMax = '';
    estado.orden = 'reciente';
    estado.soloFavoritos = false;
    if ($('buscar')) $('buscar').value = '';
    pintarFiltros();
    actualizarFavoritosUI();
    renderChips();
    render();
  }

  function urlFicha(item) {
    return new URL(`/mercadito?codigo=${encodeURIComponent(item.codigo || '')}`, location.origin).href;
  }

  function textoCompartir(item, url) {
    const lineas = [
      '🛍️ *3B Mercadito*',
      `📦 *${item.nombre || ''}*`,
      `💵 ${precioTexto(item)}`,
      `🏷️ ${item.cat || 'Otros'} · ${item.estado || 'usado'}`,
      `📍 ${item.zona || 'San Antonio'}`,
    ];
    if (item.descripcion) lineas.push('', String(item.descripcion).trim());
    lineas.push('', `🛵 Mensajería: ${NUM.format(Number(estado.mensajeriaCUP) || 150)} CUP`);
    lineas.push('', `👉 Mira la ficha: ${url}`);
    if (estado.grupoLink) {
      lineas.push('', '💬 *¿Quieres ver lo que sube cada día?*');
      lineas.push(`Únete al grupo de 3B Mercadito: ${estado.grupoLink}`);
    }
    return lineas.join('\n');
  }

  let temporizadorCompartir = null;
  function avisoCompartir(texto) {
    const el = $('compartir-aviso');
    if (!el) return;
    el.textContent = texto;
    clearTimeout(temporizadorCompartir);
    temporizadorCompartir = setTimeout(() => { el.textContent = ''; }, 3500);
  }

  function copiarAlPortapapeles(texto) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(texto).then(() => true).catch(() => false);
      }
    } catch (_) { /* sigue el respaldo */ }
    return new Promise((resolve) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = texto;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        resolve(!!ok);
      } catch (_) { resolve(false); }
    });
  }

  function descargarBlob(blob, nombre) {
    return new Promise((resolve) => {
      const lector = new FileReader();
      lector.onload = () => {
        try {
          const a = document.createElement('a');
          a.href = String(lector.result);
          a.download = nombre;
          document.body.appendChild(a);
          a.click();
          a.remove();
          resolve(true);
        } catch (_) { resolve(false); }
      };
      lector.onerror = () => resolve(false);
      lector.readAsDataURL(blob);
    });
  }

  async function compartirFoto() {
    const item = estado.actual;
    if (!item) return;
    const url = urlFicha(item);
    const texto = textoCompartir(item, url);
    const copia = copiarAlPortapapeles(texto);
    const foto = fotoDe(item);
    if (!foto) {
      await copia;
      avisoCompartir('Este anuncio no tiene foto; comparte el enlace.');
      return;
    }
    avisoCompartir('Preparando la foto…');
    try {
      const r = await fetch(foto, { mode: 'cors' });
      if (!r.ok) throw new Error('foto');
      const blob = await r.blob();
      const tipo = blob.type || 'image/jpeg';
      const nombre = `3b-mercadito-${item.codigo || 'anuncio'}.jpg`;
      if (navigator.share && navigator.canShare) {
        const archivo = new File([blob], nombre, { type: tipo });
        if (navigator.canShare({ files: [archivo] })) {
          await navigator.share({ files: [archivo], text: texto });
          avisoCompartir(await copia
            ? 'Foto lista. El texto ya está copiado para el pie.'
            : 'Foto lista. Escribe el texto en el estado.');
          return;
        }
      }
      const guardada = await descargarBlob(blob, nombre);
      await copia;
      avisoCompartir(guardada
        ? 'Foto guardada. Súbela a tu estado y pega el texto.'
        : 'No pude guardar la foto; comparte el enlace.');
    } catch (e) {
      await copia;
      if (e && e.name === 'AbortError') return;
      avisoCompartir('No pude preparar la foto; comparte el enlace.');
    }
  }

  function compartirWhatsApp() {
    const item = estado.actual;
    if (!item) return;
    const texto = textoCompartir(item, urlFicha(item));
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
  }

  function compartirFacebook() {
    const item = estado.actual;
    if (!item) return;
    const url = urlFicha(item);
    const copia = copiarAlPortapapeles(textoCompartir(item, url));
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, '_blank', 'noopener');
    copia.then((ok) => avisoCompartir(ok
      ? 'Texto copiado. Pégalo en tu publicación de Facebook.'
      : 'No se pudo copiar el texto; escríbelo en Facebook.'));
  }

  function compartirEnlace() {
    const item = estado.actual;
    if (!item) return;
    copiarAlPortapapeles(urlFicha(item))
      .then((ok) => avisoCompartir(ok ? 'Enlace copiado.' : 'No se pudo copiar el enlace.'));
  }

  function hace(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return 'Recién publicado';
    const min = Math.max(1, Math.floor((Date.now() - n) / 60000));
    if (min < 60) return `Hace ${min} min`;
    const horas = Math.floor(min / 60);
    if (horas < 24) return `Hace ${horas} h`;
    const dias = Math.floor(horas / 24);
    return dias === 1 ? 'Ayer' : `Hace ${dias} días`;
  }

  function tarjeta(item) {
    const foto = fotoDe(item);
    const totalFotos = fotosDe(item).length;
    const imagen = foto
      ? `<img src="${esc(foto)}" alt="${esc(item.nombre)}" loading="lazy" decoding="async">`
      : '<div class="sin-foto">Sin foto</div>';
    return `<article class="anuncio" data-codigo="${esc(item.codigo)}" tabindex="0" role="button" aria-label="Ver ${esc(item.nombre)}">
      <div class="anuncio-foto">
        ${imagen}
        <div class="foto-sellos">
          <span class="sello-particular">3B Mercadito</span>
          ${estadoSello(item.estado)}
        </div>
        ${totalFotos > 1 ? `<span class="foto-cuenta">${totalFotos} fotos</span>` : ''}
        ${cardFavorito(item)}
      </div>
      <div class="anuncio-cuerpo">
        <h3>${esc(item.nombre)}</h3>
        <p class="anuncio-precio">${precioHtml(item)}</p>
        <p class="anuncio-meta">${esc(item.zona)}</p>
        <p class="anuncio-desc">${esc(item.descripcion || '')}</p>
        <p class="anuncio-hace">${esc(hace(item.creado || item.publicado))}</p>
      </div>
    </article>`;
  }

  function filtrados() {
    const q = estado.q.trim().toLowerCase();
    const min = estado.precioMin === '' ? null : Number(estado.precioMin);
    const max = estado.precioMax === '' ? null : Number(estado.precioMax);
    const condicion = String(estado.condicion || '').toLowerCase();
    const lista = estado.items.filter((item) => {
      if (estado.cat !== 'Todas' && item.cat !== estado.cat) return false;
      if (estado.soloFavoritos && !esFavorito(item.codigo)) return false;
      if (estado.zona && String(item.zona || '').trim() !== estado.zona) return false;
      if (condicion && String(item.estado || '').toLowerCase() !== condicion) return false;
      const precio = precioCUP(item);
      if (Number.isFinite(min) && precio < min) return false;
      if (Number.isFinite(max) && precio > max) return false;
      if (!q) return true;
      return [item.nombre, item.descripcion, item.zona, item.cat, item.estado]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    if (estado.orden === 'precio-asc') return lista.sort((a, b) => precioCUP(a) - precioCUP(b));
    if (estado.orden === 'precio-desc') return lista.sort((a, b) => precioCUP(b) - precioCUP(a));
    return lista.sort((a, b) => (Number(b.creado || b.publicado) || 0) - (Number(a.creado || a.publicado) || 0));
  }

  function render() {
    if (!estado.activo) {
      $('cuenta').textContent = 'Marketplace apagado';
      $('grid').innerHTML = '';
      $('grid').hidden = true;
      $('vacio').hidden = false;
      $('vacio').textContent = 'Vuelve pronto: 3B está preparando «3B Mercadito».';
      return;
    }
    const lista = filtrados();
    $('cuenta').textContent = lista.length === 1 ? '1 anuncio' : `${lista.length} anuncios`;
    $('vacio').textContent = estado.soloFavoritos && !estado.favoritos.size
      ? 'Todavía no tienes anuncios favoritos. Toca ♥ en uno para guardarlo.'
      : 'No hay anuncios con esos filtros.';
    $('grid').innerHTML = lista.map(tarjeta).join('');
    $('grid').hidden = lista.length === 0;
    $('vacio').hidden = lista.length > 0;
    actualizarFavoritosUI();
    if (lista.length === 0 && estado.items.length === 0) {
      $('vacio').innerHTML = `<div class="vacio-caja">
        <span class="vacio-marca">3B</span>
        <h3>Sé el primero en publicar</h3>
        <p>Todavía no hay anuncios. Publica lo que ya no uses y 3B lo recoge en tu casa.</p>
        <a class="btn-principal" href="/vende">Publicar un artículo</a>
      </div>`;
    }
  }

  function renderChips() {
    if (!estado.activo) {
      $('chips').innerHTML = '';
      return;
    }
    const cuenta = new Map();
    for (const item of estado.items) {
      cuenta.set(item.cat, (cuenta.get(item.cat) || 0) + 1);
    }
    const nombres = [];
    for (const nombre of [...estado.categorias, ...Array.from(cuenta.keys())]) {
      if (nombre && !nombres.includes(nombre)) nombres.push(nombre);
    }
    nombres.sort((a, b) => a.localeCompare(b, 'es'));
    const categorias = ['Todas', ...nombres];
    if (!categorias.includes(estado.cat)) estado.cat = 'Todas';
    $('chips').innerHTML = categorias.map((cat) => {
      const n = cat === 'Todas' ? estado.items.length : (cuenta.get(cat) || 0);
      const letra = cat === 'Todas' ? 'T' : cat.trim().charAt(0).toUpperCase();
      return `<button type="button" class="chip${cat === estado.cat ? ' activo' : ''}" data-cat="${esc(cat)}" aria-pressed="${cat === estado.cat ? 'true' : 'false'}">
        <span class="chip-letra">${esc(letra)}</span>
        <span class="chip-nombre">${esc(cat)}</span>
        <span class="chip-cuenta">${n}</span>
      </button>`;
    }).join('');
  }

  function pintarZonas() {
    const sel = $('p-zona');
    if (!sel) return;
    sel.textContent = '';
    const vacia = document.createElement('option');
    vacia.value = '';
    vacia.textContent = estado.zonas.length ? 'Elige…' : 'Zona a confirmar';
    sel.appendChild(vacia);
    for (const z of estado.zonas) {
      if (!z || !z.nombre) continue;
      const tarifa = Number(z.tarifaCUP != null ? z.tarifaCUP : z.precioCUP) || 0;
      const o = document.createElement('option');
      o.value = String(z.nombre);
      o.textContent = tarifa > 0
        ? `${z.nombre} — envío ${NUM.format(tarifa)} CUP`
        : `${z.nombre} — envío a confirmar`;
      o.dataset.tarifa = String(tarifa);
      sel.appendChild(o);
    }
  }

  function pintarTurnos() {
    const sel = $('p-turno');
    if (!sel) return;
    sel.textContent = '';
    const vacia = document.createElement('option');
    vacia.value = '';
    vacia.textContent = 'Elige…';
    sel.appendChild(vacia);

    const e = estado.entregas;
    let opciones = [];
    if (window.Entregas && e) {
      try {
        const o = window.Entregas.opciones(e, Date.now(), e.llenos);
        opciones = (o.hoy || []).concat(o.proximo && o.proximo.turnos ? o.proximo.turnos : []);
        if ($('p-turno-aviso')) $('p-turno-aviso').textContent = o.aviso || '';
      } catch (_) { opciones = []; }
    }
    for (const t of opciones) {
      const o = document.createElement('option');
      o.value = t.clave;
      o.textContent = t.texto;
      sel.appendChild(o);
    }
    if (!opciones.length || (e && e.otroHorario !== false)) {
      const otro = document.createElement('option');
      otro.value = 'otro';
      otro.textContent = 'Otro horario (a convenir)';
      sel.appendChild(otro);
    }
  }

  function porCodigo(codigo) {
    return estado.items.find((item) => item && item.codigo === codigo) || null;
  }

  function actualizarScroll() {
    document.body.classList.toggle('sin-scroll', !$('modal').hidden || !$('pedido').hidden || !$('consulta').hidden);
  }

  function enfocarTarjeta(codigo) {
    for (const tarjetaEl of document.querySelectorAll('.anuncio')) {
      if (tarjetaEl.dataset.codigo === codigo) {
        tarjetaEl.focus();
        return;
      }
    }
  }

  function abrirDetalle(codigo) {
    const item = porCodigo(codigo);
    if (!item) return;
    estado.actual = item;
    pintarFavModal();

    const foto = fotoDe(item);
    const img = $('modal-img');
    estado.fotos = fotosDe(item);
    estado.fotoIdx = 0;
    mostrarFoto(0);
    if (foto) {
      img.alt = item.nombre;
    }

    $('modal-nombre').textContent = item.nombre;
    $('modal-precio').innerHTML = precioHtml(item);
    $('modal-meta').innerHTML = `${estadoSello(item.estado)}${estadoSello(item.estado) ? ' · ' : ''}${esc(item.zona)} · ${esc(item.cat)}`;
    $('modal-desc').textContent = item.descripcion || 'Sin descripción.';
    const aviso = $('compartir-aviso');
    if (aviso) aviso.textContent = '';
    if ($('comentario-form')) {
      $('comentario-form').reset();
      $('co-error').textContent = '';
      $('co-aviso').textContent = '';
      pintarComentarios(item);
    }
    $('modal').hidden = false;
    if (!estado.modalHistorial) {
      try {
        history.pushState({ mercaditoDetalle: false }, '', location.href);
        estado.modalHistorial = true;
      } catch (_) { estado.modalHistorial = false; }
    }
    actualizarScroll();
    $('modal').querySelector('.modal-cerrar').focus();
  }

  function cerrarDetalle(desdeHistorial = false) {
    if (!desdeHistorial && estado.modalHistorial) {
      history.back();
      return;
    }
    estado.modalHistorial = false;
    $('modal').hidden = true;
    actualizarScroll();
    if (estado.actual) enfocarTarjeta(estado.actual.codigo);
  }

  function abrirPedido(codigo) {
    const item = porCodigo(codigo);
    if (!item) return;
    estado.actual = item;
    const stock = Math.max(1, Math.min(99, Math.floor(Number(item.stockDisponible != null ? item.stockDisponible : item.stockCantidad) || 1)));
    $('p-cantidad').max = String(stock);
    $('p-cantidad').value = '1';
    $('p-stock').textContent = stock === 1 ? 'Queda 1 unidad' : `Quedan ${stock} unidades`;
    actualizarTotalPedido();
    $('pedido-form').hidden = false;
    $('pedido-ok').hidden = true;
    $('p-error').textContent = '';
    $('pedido').hidden = false;
    actualizarScroll();
    $('p-nombre').focus();
  }

  function actualizarTotalPedido() {
    const item = estado.actual;
    if (!item) return;
    const cantidad = Math.max(1, Math.floor(Number($('p-cantidad').value) || 1));
    const max = Number($('p-cantidad').max) || 1;
    const n = Math.min(max, cantidad);
    const precio = Number(item.precio) || 0;
    const moneda = item.moneda === 'USD' ? 'USD' : 'CUP';
    const total = precio * n;
    const fmt = moneda === 'USD'
      ? `$${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`
      : `${total.toLocaleString('es-MX')} CUP`;
    $('pedido-resumen').textContent = `Vas a pedir «${item.nombre}» × ${n}.`;
    if ($('p-total')) $('p-total').textContent = `Artículo: ${fmt} + mensajería`;
  }

  function cerrarPedido() {
    $('pedido').hidden = true;
    $('pedido-form').reset();
    $('pedido-form').hidden = false;
    $('pedido-ok').hidden = true;
    $('p-error').textContent = '';
    actualizarScroll();
  }

  function abrirConsulta() {
    const item = estado.actual;
    if (!item) return;
    $('consulta-resumen').textContent = `¿«${item.nombre}» (${item.codigo}) sigue disponible?`;
    $('consulta-form').reset();
    $('consulta-form').hidden = false;
    $('consulta-ok').hidden = true;
    $('c-error').textContent = '';
    $('consulta').hidden = false;
    actualizarScroll();
    $('c-nombre').focus();
  }

  function cerrarConsulta() {
    $('consulta').hidden = true;
    $('consulta-form').reset();
    $('consulta-form').hidden = false;
    $('consulta-ok').hidden = true;
    $('c-error').textContent = '';
    actualizarScroll();
    if (estado.actual && $('modal').hidden) enfocarTarjeta(estado.actual.codigo);
  }

  function fechaCorta(ts) {
    try { return new Date(Number(ts)).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }); }
    catch (_) { return ''; }
  }

  function pintarComentarios(item) {
    const cont = $('comentarios-lista');
    if (!cont) return;
    const lista = Array.isArray(item && item.comentarios) ? item.comentarios : [];
    if (!lista.length) {
      cont.innerHTML = '<p class="sin-comentarios">Todavía no hay preguntas. Deja la primera.</p>';
      return;
    }
    cont.innerHTML = lista.slice().reverse().map((c) => {
      const resp = c.respuesta && c.respuesta.texto
        ? `<div class="comentario-respuesta"><strong>Vendedor</strong><p>${esc(c.respuesta.texto)}</p></div>`
        : '';
      return `<article class="comentario">
        <p class="comentario-cabeza"><strong>${esc(c.nombre)}</strong><span>${esc(fechaCorta(c.ts))}</span></p>
        <p class="comentario-texto">${esc(c.texto)}</p>
        ${resp}
      </article>`;
    }).join('');
  }

  async function refrescarComentarios(codigo) {
    try {
      const r = await fetch('/particulares.json?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return null;
      const datos = await r.json();
      const items = datos && Array.isArray(datos.items) ? datos.items : [];
      estado.items = items;
      const nuevo = items.find((x) => x && x.codigo === codigo) || null;
      if (nuevo && estado.actual && estado.actual.codigo === codigo) {
        estado.actual = nuevo;
        pintarComentarios(nuevo);
      }
      return nuevo;
    } catch (_) { return null; }
  }

  function esperarComentario(codigo, antes) {
    let intentos = 0;
    const reloj = setInterval(async () => {
      intentos += 1;
      const item = await refrescarComentarios(codigo);
      const ahora = item && Array.isArray(item.comentarios) ? item.comentarios.length : 0;
      if (ahora > antes) {
        clearInterval(reloj);
        $('co-aviso').textContent = 'Tu comentario ya está publicado.';
      } else if (intentos >= 8) {
        clearInterval(reloj);
        $('co-aviso').textContent = 'Tu comentario se publicará en un momento; recarga la ficha si no aparece.';
      }
    }, 7000);
  }

  function telefonoValido(valor) {
    const s = String(valor || '').trim();
    if (!s || !/^[+()\d\s-]+$/.test(s)) return false;
    const digitos = s.replace(/\D/g, '');
    return digitos.length >= 7 && digitos.length <= 15;
  }

  function configurarComunidad(datos, catalogo) {
    const botonGestor = $('btn-gestor');
    const botonGrupo = $('btn-grupo');
    const botonAtencion = $('btn-atencion');
    const tel = String(catalogo && catalogo.whatsapp || '').replace(/\D/g, '');

    const enlaceWa = (texto) => (tel
      ? `https://api.whatsapp.com/send?phone=${encodeURIComponent(tel)}&text=${encodeURIComponent(texto)}`
      : '');

    if (botonGestor) {
      const url = enlaceWa('Hola, quiero ser gestor de 3B Mercadito.');
      if (url) botonGestor.href = url;
      else botonGestor.hidden = true;
    }
    if (botonAtencion) {
      const url = enlaceWa('Hola, necesito atención al cliente de 3B Mercadito.');
      if (url) botonAtencion.href = url;
      else botonAtencion.hidden = true;
    }

    const grupo = String(datos && datos.grupoWhatsApp || '').trim();
    if (botonGrupo) {
      botonGrupo.addEventListener('click', (evento) => {
        if (botonGrupo.classList.contains('deshabilitado')) evento.preventDefault();
      });
      if (/^https:\/\/(chat\.whatsapp\.com|wa\.me)\//i.test(grupo)) {
        botonGrupo.href = grupo;
        botonGrupo.classList.remove('deshabilitado');
        botonGrupo.removeAttribute('aria-disabled');
        botonGrupo.querySelector('.btn-texto').textContent = 'Unirme al grupo de WhatsApp';
      } else {
        botonGrupo.removeAttribute('href');
        botonGrupo.classList.add('deshabilitado');
        botonGrupo.setAttribute('aria-disabled', 'true');
        botonGrupo.querySelector('.btn-texto').textContent = 'Grupo de WhatsApp: próximamente';
        botonGrupo.title = 'El grupo se está creando; el enlace se activa desde el panel.';
      }
    }

    const servicio = Number(datos && datos.comisionPct);
    const gestor = Number(datos && datos.gestorPct);
    if (Number.isFinite(servicio) && Number.isFinite(gestor)) {
      const total = $('comision-total');
      const detalle = $('comision-detalle');
      if (total) total.textContent = `${servicio + gestor}%`;
      if (detalle) detalle.textContent = `(${servicio}% de servicio 3B + ${gestor}% del gestor)`;
    }
  }

  function cargar() {
    Promise.all([
      fetch('/particulares.json?v=' + Date.now(), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/catalogo.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([datos, catalogo]) => {
        if (!datos) {
          $('cuenta').textContent = 'No pude cargar los anuncios.';
          $('grid').hidden = true;
          $('vacio').hidden = false;
          $('vacio').textContent = 'Recarga la página en unos segundos.';
          return;
        }
        estado.tasa = Number(catalogo && catalogo.tasa) || 0;
        estado.zonas = Array.isArray(catalogo && catalogo.tienda && catalogo.tienda.zonasMensajeria)
          ? catalogo.tienda.zonasMensajeria
          : [];
        estado.entregas = catalogo && catalogo.tienda ? catalogo.tienda.entregas : null;
        estado.activo = datos.activo === true;
        estado.items = estado.activo && Array.isArray(datos.items) ? datos.items : [];
        estado.grupoLink = String(datos.grupoWhatsApp || '').trim();
        estado.mensajeriaCUP = Number(datos.recogidaCUP) || 150;
        estado.categorias = estado.activo && Array.isArray(datos.categorias)
          ? datos.categorias.map((c) => c && c.nombre).filter(Boolean)
          : [];
        configurarComunidad(datos, catalogo);
        renderChips();
        pintarFiltros();
        render();
        pintarZonas();
        pintarTurnos();

        const params = new URLSearchParams(location.search);
        let ref = String(params.get('ref') || '').trim();
        if (!ref) {
          try { ref = String(localStorage.getItem('ref') || '').trim(); } catch (_) { ref = ''; }
        }
        ref = ref.toUpperCase();
        estado.ref = /^[A-Z0-9]{2,12}$/.test(ref) ? ref : '';
        if (estado.ref) {
          try { localStorage.setItem('ref', estado.ref); } catch (_) { /* sin almacenamiento */ }
        }
        const codigo = String(params.get('codigo') || '').trim().toUpperCase();
        if (estado.activo && codigo && porCodigo(codigo)) {
          abrirDetalle(codigo);
        } else if (estado.activo && params.get('pedir') === '1' && estado.items[0]) {
          abrirPedido(estado.items[0].codigo);
        } else if (estado.activo && params.get('abrir') === '1' && estado.items[0]) {
          abrirDetalle(estado.items[0].codigo);
        }
      })
      .catch(() => {
        $('cuenta').textContent = 'No pude cargar los anuncios.';
      });
  }

  $('buscar').addEventListener('input', (evento) => {
    estado.q = evento.target.value;
    render();
  });

  $('chips').addEventListener('click', (evento) => {
    const boton = evento.target.closest('.chip');
    if (!boton) return;
    estado.cat = boton.dataset.cat;
    renderChips();
    render();
  });

  $('f-zona').addEventListener('change', (evento) => {
    estado.zona = evento.target.value;
    render();
  });
  $('f-estado').addEventListener('change', (evento) => {
    estado.condicion = evento.target.value;
    render();
  });
  $('f-orden').addEventListener('change', (evento) => {
    estado.orden = evento.target.value || 'reciente';
    render();
  });
  for (const id of ['f-min', 'f-max']) {
    $(id).addEventListener('input', (evento) => {
      if (id === 'f-min') estado.precioMin = evento.target.value;
      else estado.precioMax = evento.target.value;
      render();
    });
  }
  $('btn-favoritos').addEventListener('click', () => {
    estado.soloFavoritos = !estado.soloFavoritos;
    actualizarFavoritosUI();
    render();
  });
  $('btn-limpiar').addEventListener('click', limpiarFiltros);

  $('grid').addEventListener('click', (evento) => {
    const fav = evento.target.closest('[data-fav]');
    if (fav) {
      evento.stopPropagation();
      alternarFavorito(fav.dataset.fav);
      return;
    }
    const card = evento.target.closest('.anuncio');
    if (card) abrirDetalle(card.dataset.codigo);
  });

  $('grid').addEventListener('keydown', (evento) => {
    if (evento.key !== 'Enter' && evento.key !== ' ') return;
    if (evento.target.closest('button, a, input, select, textarea')) return;
    const card = evento.target.closest('.anuncio');
    if (!card) return;
    evento.preventDefault();
    abrirDetalle(card.dataset.codigo);
  });

  for (const el of document.querySelectorAll('[data-cerrar]')) {
    el.addEventListener('click', () => cerrarDetalle());
  }
  window.addEventListener('popstate', () => {
    if (!$('modal').hidden) cerrarDetalle(true);
  });
  for (const el of document.querySelectorAll('[data-cerrar-pedido]')) {
    el.addEventListener('click', cerrarPedido);
  }

  $('modal-pedir').addEventListener('click', () => {
    if (estado.actual) abrirPedido(estado.actual.codigo);
  });
  $('modal-consultar').addEventListener('click', abrirConsulta);
  for (const el of document.querySelectorAll('[data-cerrar-consulta]')) {
    el.addEventListener('click', cerrarConsulta);
  }

  $('compartir-foto').addEventListener('click', compartirFoto);
  $('compartir-wa').addEventListener('click', compartirWhatsApp);
  $('compartir-fb').addEventListener('click', compartirFacebook);
  $('compartir-link').addEventListener('click', compartirEnlace);
  $('modal-fav').addEventListener('click', () => {
    if (estado.actual) alternarFavorito(estado.actual.codigo);
  });
  $('p-cantidad').addEventListener('input', actualizarTotalPedido);

  $('foto-prev').addEventListener('click', () => mostrarFoto(estado.fotoIdx - 1));
  $('foto-next').addEventListener('click', () => mostrarFoto(estado.fotoIdx + 1));
  $('foto-miniaturas').addEventListener('click', (evento) => {
    const boton = evento.target.closest('[data-foto-idx]');
    if (boton) mostrarFoto(Number(boton.dataset.fotoIdx));
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') {
      if (!$('consulta').hidden) cerrarConsulta();
      else if (!$('pedido').hidden) cerrarPedido();
      else if (!$('modal').hidden) cerrarDetalle();
      return;
    }
    if (!$('modal').hidden && estado.fotos.length > 1) {
      if (evento.key === 'ArrowLeft') mostrarFoto(estado.fotoIdx - 1);
      if (evento.key === 'ArrowRight') mostrarFoto(estado.fotoIdx + 1);
    }
  });

  $('comentario-form').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const item = estado.actual;
    const nombre = $('co-nombre').value.trim();
    const texto = $('co-texto').value.trim();
    const error = $('co-error');
    $('co-aviso').textContent = '';
    error.textContent = '';
    if (!item) { error.textContent = 'No hay un artículo seleccionado.'; return; }
    if (nombre.length < 2) { error.textContent = 'Escribe tu nombre.'; $('co-nombre').focus(); return; }
    if (texto.length < 2) { error.textContent = 'Escribe tu pregunta o comentario.'; $('co-texto').focus(); return; }
    const boton = $('co-enviar');
    const textoBoton = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Enviando…';
    const antes = Array.isArray(item.comentarios) ? item.comentarios.length : 0;
    try {
      const r = await fetch('/api/comentario-particular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: item.codigo, nombre, texto, website: '' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        error.textContent = (j.errores && j.errores[0]) || j.error || 'No pude publicar el comentario. Inténtalo de nuevo.';
        return;
      }
      $('comentario-form').reset();
      $('co-aviso').textContent = 'Comentario enviado. Aparecerá en un momento.';
      esperarComentario(item.codigo, antes);
    } catch (_) {
      error.textContent = 'No pude conectar con la tienda. Revisa tu conexión.';
    } finally {
      boton.disabled = false;
      boton.textContent = textoBoton;
    }
  });

  $('consulta-form').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const item = estado.actual;    const nombre = $('c-nombre').value.trim();
    const telefono = $('c-tel').value.trim();
    const nota = $('c-nota').value.trim();
    const error = $('c-error');
    error.textContent = '';
    if (!item) { error.textContent = 'No hay un artículo seleccionado.'; return; }
    if (nombre.length < 2) { error.textContent = 'Escribe tu nombre.'; $('c-nombre').focus(); return; }
    if (!telefonoValido(telefono)) { error.textContent = 'El teléfono no es válido.'; $('c-tel').focus(); return; }
    const boton = $('c-enviar');
    const textoBoton = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Enviando…';
    try {
      const r = await fetch('/api/consulta-particular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: item.codigo, nombre, telefono, nota, website: '' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        error.textContent = (j.errores && j.errores[0]) || j.error || 'No pude enviar la consulta. Inténtalo de nuevo.';
        return;
      }
      $('consulta-form').hidden = true;
      $('consulta-ok').hidden = false;
      actualizarScroll();
    } catch (_) {
      error.textContent = 'No pude conectar con la tienda. Revisa tu conexión.';
    } finally {
      boton.disabled = false;
      boton.textContent = textoBoton;
    }
  });

  $('pedido-form').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const nombre = $('p-nombre').value.trim();
    const telefono = $('p-tel').value.trim();
    const direccion = $('p-dir').value.trim();
    const zona = $('p-zona') ? $('p-zona').value.trim() : '';
    const turnoClave = $('p-turno') ? $('p-turno').value : '';
    const horario = $('p-turno') && $('p-turno').selectedOptions[0]
      ? $('p-turno').selectedOptions[0].textContent.trim()
      : '';
    const cantidad = Math.floor(Number($('p-cantidad').value) || 1);
    const maxCantidad = Number($('p-cantidad').max) || 1;
    const error = $('p-error');
    error.textContent = '';

    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > maxCantidad) {
      error.textContent = maxCantidad === 1 ? 'Solo hay 1 unidad disponible.' : `Elige entre 1 y ${maxCantidad} unidades.`;
      $('p-cantidad').focus();
      return;
    }
    if (nombre.length < 2) {
      error.textContent = 'Escribe tu nombre.';
      $('p-nombre').focus();
      return;
    }
    if (!telefonoValido(telefono)) {
      error.textContent = 'El teléfono no es válido.';
      $('p-tel').focus();
      return;
    }
    if (direccion.length < 5) {
      error.textContent = 'Escribe la dirección de entrega.';
      $('p-dir').focus();
      return;
    }
    if (!zona) {
      error.textContent = 'Elige la zona de entrega.';
      $('p-zona').focus();
      return;
    }
    if (!turnoClave) {
      error.textContent = 'Elige un turno para recibir.';
      $('p-turno').focus();
      return;
    }
    if (!estado.actual) {
      error.textContent = 'No hay un artículo seleccionado.';
      return;
    }

    const item = estado.actual;
    const boton = $('p-enviar');
    const textoBoton = boton.textContent;
    boton.disabled = true;
    boton.textContent = 'Enviando…';
    try {
      const r = await fetch('/api/pedido-particular', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigo: item.codigo,
          nombre,
          telefono,
          direccion,
          zona,
          turnoClave,
          horario,
          cantidad,
          nota: '',
          ref: estado.ref,
          website: '',
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        error.textContent = (j.errores && j.errores[0]) || j.error || 'No pude registrar el pedido. Inténtalo de nuevo.';
        return;
      }
      $('ok-codigo').textContent = `Pedido de «${item.nombre}» recibido`;
      $('pedido-form').hidden = true;
      $('pedido-ok').hidden = false;
      actualizarScroll();
    } catch (_) {
      error.textContent = 'No pude conectar con la tienda. Revisa tu conexión.';
    } finally {
      boton.disabled = false;
      boton.textContent = textoBoton;
    }
  });

  cargar();
})();
