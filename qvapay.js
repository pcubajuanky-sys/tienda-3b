(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const fmt = (n) => `$${(Number(n) || 0).toFixed(2)}`;
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    items: [],
    config: null,
    carts: [],
    provincia: '',
    municipio: '',
    aceptaRevision: false,
    cat: 'Todas',
    q: '',
    cartOpen: false,
    pagando: false,
    qv: false,
    qvConectado: false,
    qvMain: false,
    pagoExitoso: false,
    whatsapp: '',
    categorias: [],
    catsAbiertas: false,
    info: { grupoUrl: '', contactoUrl: '' },
  };

  function aviso(texto) {
    const el = $('aviso');
    if (el) el.textContent = texto || '';
  }

  function errorPago(texto) {
    const el = $('checkout-error');
    if (el) el.textContent = texto || '';
  }

  function precioItem(p) {
    return Math.max(0, Number(p && p.precioUSD) || 0);
  }

  function variantesDe(p) {
    if (!p || !p.variantes) return [];
    if (p.maxOpciones && typeof p.maxOpciones === 'object') {
      return Object.keys(p.maxOpciones).filter((k) => Number(p.maxOpciones[k]) > 0);
    }
    const ops = Array.isArray(p.variantes.opciones) ? p.variantes.opciones : [];
    return ops.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
  }

  function maxDe(p, variante) {
    if (p && p.variantes) {
      const cap = p.maxOpciones && Number(p.maxOpciones[variante]);
      return Number.isFinite(cap) && cap > 0 ? Math.min(10, Math.floor(cap)) : 0;
    }
    const cap = p && Number(p.max);
    return Number.isFinite(cap) && cap > 0 ? Math.min(10, Math.floor(cap)) : 10;
  }

  function esNuevo(p) {
    const creado = Number(p && p.creado);
    const edad = Date.now() - creado;
    return creado > 0 && edad >= 0 && edad <= 7 * 86400000;
  }

  function productosVisibles() {
    const q = state.q.trim().toLowerCase();
    return state.items.filter((p) => {
      if (state.cat === 'Recién llegado') {
        if (!esNuevo(p)) return false;
      } else if (state.cat === 'Ofertas') {
        if (!p.enOferta) return false;
      } else if (state.cat !== 'Todas' && p.cat !== state.cat) {
        return false;
      }
      if (!q) return true;
      return [p.name, p.cat, p.subcat].join(' ').toLowerCase().includes(q);
    });
  }

  function cupon() { return 0; }

  function subtotal() {
    return state.carts.reduce((s, it) => s + it.precio * it.cantidad, 0);
  }

  function zonaActual() {
    const c = state.config;
    if (!c || !c.envio) return null;
    return (c.envio.zonas || []).find((z) => z.provincia === state.provincia && z.municipio === state.municipio) || null;
  }

  function total() {
    const z = zonaActual();
    return Math.round((subtotal() + (z ? Number(z.precioUSD) : 0)) * 100) / 100;
  }

  function renderCategorias() {
    const cont = $('categorias');
    if (!cont) return;
    const tarjetas = [];
    const ofertas = state.items.filter((p) => p.enOferta);
    if (ofertas.length) tarjetas.push({ nombre: 'Ofertas', items: ofertas, inicial: 'O' });

    const lista = (state.categorias || []).filter((c) => c && c.n);
    const vistos = new Set();
    for (const c of lista) {
      if (vistos.has(c.n)) continue;
      vistos.add(c.n);
      const items = state.items.filter((p) => p.cat === c.n);
      if (items.length) tarjetas.push({ nombre: c.n, items, inicial: String(c.n).charAt(0).toUpperCase() });
    }
    for (const p of state.items) {
      if (!p.cat || vistos.has(p.cat)) continue;
      vistos.add(p.cat);
      const items = state.items.filter((x) => x.cat === p.cat);
      tarjetas.push({ nombre: p.cat, items, inicial: String(p.cat).charAt(0).toUpperCase() });
    }

    if (state.cat !== 'Todas' && state.cat !== 'Recién llegado' && !tarjetas.some((t) => t.nombre === state.cat)) {
      state.cat = 'Todas';
    }
    const wrap = cont.closest('.categorias-wrap');
    if (wrap) wrap.hidden = !tarjetas.length;
    cont.classList.toggle('abierta', state.catsAbiertas);
    cont.innerHTML = tarjetas.map((t) => {
      const activo = state.cat === t.nombre;
      const conFoto = t.items.find((p) => p.photo);
      const foto = conFoto
        ? `<img src="${esc(conFoto.photo)}" alt="" loading="lazy" decoding="async">`
        : `<span class="cat3d-inicial" aria-hidden="true">${esc(t.inicial)}</span>`;
      return `<button class="cat3d${activo ? ' on' : ''}" type="button" data-cat="${esc(t.nombre)}" aria-pressed="${activo}">
        <span class="cat3d-inner"><span class="cat3d-foto">${foto}</span></span>
        <span class="cat3d-info">
          <span class="cat3d-nombre">${esc(t.nombre)}</span>
          <span class="cat3d-n">${t.items.length} producto${t.items.length === 1 ? '' : 's'}</span>
        </span>
      </button>`;
    }).join('');
    const btn = $('cats-ver-todas');
    if (btn) {
      btn.hidden = tarjetas.length <= 8;
      btn.textContent = state.catsAbiertas ? 'Ver menos' : `Ver todas (${tarjetas.length})`;
      btn.setAttribute('aria-expanded', String(state.catsAbiertas));
    }
  }

  function renderFiltro() {
    const activo = state.cat !== 'Todas';
    if ($('filtro-activo')) $('filtro-activo').hidden = !activo;
    if ($('filtro-texto')) $('filtro-texto').textContent = activo ? state.cat : '';
  }

  function setCategoria(nombre, bajar) {
    state.cat = nombre;
    renderCategorias();
    renderFiltro();
    renderProductos();
    if (bajar) {
      const seccion = document.querySelector('.catalogo');
      if (seccion && seccion.scrollIntoView) seccion.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function tarjeta(p) {
    const ops = variantesDe(p);
    const esVar = !!p.variantes;
    const precio = precioItem(p);
    const viejo = p.enOferta && Number(p.precioNormalUSD) > precio ? Number(p.precioNormalUSD) : 0;
    const img = p.photo ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}" loading="lazy" decoding="async">` : '';
    return `<article class="producto" data-producto="${esc(p.codigo)}">
      <div class="producto__foto">${img}${p.enOferta ? '<span class="producto__sello">OFERTA</span>' : ''}</div>
      <div class="producto__cuerpo">
        <span class="producto__cat">${esc(p.cat || '3B Store')}</span>
        <h3>${esc(p.name)}</h3>
        <div class="producto__precio"><strong>${fmt(precio)}</strong>${viejo ? `<del>${fmt(viejo)}</del>` : ''}</div>
        ${esVar ? `<select data-variante="${esc(p.codigo)}" aria-label="Variante de ${esc(p.name)}"><option value="">Elige variante</option>${ops.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>` : ''}
        <button type="button" class="btn-add" data-add="${esc(p.codigo)}">Añadir</button>
      </div>
    </article>`;
  }

  function renderProductos() {
    const lista = productosVisibles();
    if ($('hero-count')) $('hero-count').textContent = `${state.items.length} productos disponibles`;
    if ($('catalogo-count')) $('catalogo-count').textContent = `${lista.length} producto${lista.length === 1 ? '' : 's'}`;
    const caja = $('productos');
    if (!lista.length) {
      caja.innerHTML = '<div class="sin-resultados">No hay productos con ese filtro. Prueba quitar el filtro o cambiar la búsqueda.</div>';
      return;
    }
    caja.innerHTML = lista.map(tarjeta).join('');
  }

  function renderNovedades() {
    const caja = $('novedades');
    if (!caja) return;
    const nuevos = [...state.items]
      .filter(esNuevo)
      .sort((a, b) => Number(b.creado) - Number(a.creado))
      .slice(0, 12);
    caja.hidden = !nuevos.length;
    if (nuevos.length) $('novedades-tira').innerHTML = nuevos.map(tarjeta).join('');
  }

  function urlSegura(valor, hosts) {
    try {
      const u = new URL(String(valor || '').trim());
      if (u.protocol !== 'https:') return '';
      if (hosts && !hosts.some((h) => u.hostname === h)) return '';
      return u.href;
    } catch (_) {
      return '';
    }
  }

  function whatsappUrl(texto) {
    let digits = String(state.whatsapp || '').replace(/\D/g, '');
    if (digits.length === 8) digits = `53${digits}`;
    if (digits.length < 8) return '';
    const query = texto ? `?text=${encodeURIComponent(texto)}` : '';
    return urlSegura(`https://wa.me/${digits}${query}`, ['wa.me']);
  }

  function renderCobertura() {
    const banner = $('cobertura-banner');
    if (!banner) return;
    const zonas = (state.config && state.config.envio && state.config.envio.zonas) || [];
    const partes = zonas.map((z) => `${z.municipio}, ${z.provincia}`);
    if ($('cobertura-aviso')) {
      $('cobertura-aviso').textContent = partes.length
        ? `Entregas habilitadas: ${partes.join(' · ')}.`
        : 'No hay localidades de entrega habilitadas en este momento.';
    }
    const link = whatsappUrl('Hola, quiero coordinar una entrega en una localidad donde todavía no tienen entrega habilitada.');
    for (const id of ['cobertura-wa', 'cobertura-wa-checkout']) {
      const a = $(id);
      if (!a) continue;
      a.href = link || '#';
      a.hidden = !link;
    }
    banner.hidden = false;
  }

  function renderProvincias() {
    const sel = $('provincia');
    if (!sel) return;
    const zonas = (state.config && state.config.envio && state.config.envio.zonas) || [];
    const provincias = [...new Set(zonas.map((z) => z.provincia).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'es'));
    sel.innerHTML = '<option value="">Selecciona provincia</option>'
      + provincias.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
    sel.disabled = !provincias.length;
    state.provincia = provincias.length === 1 ? provincias[0] : '';
    state.municipio = '';
    sel.value = state.provincia;
    renderMunicipios();
  }

  function renderMunicipios() {
    const sel = $('municipio');
    if (!sel) return;
    const zonas = (state.config && state.config.envio && state.config.envio.zonas) || [];
    const municipios = zonas.filter((z) => z.provincia === state.provincia);
    sel.innerHTML = '<option value="">Selecciona municipio</option>'
      + municipios.map((z) => `<option value="${esc(z.municipio)}">${esc(z.municipio)}</option>`).join('');
    sel.disabled = !municipios.length;
    if (!municipios.some((z) => z.municipio === state.municipio)) state.municipio = '';
    sel.value = state.municipio || '';
  }

  function aplicarInfo(tienda) {
    const t = tienda && typeof tienda === 'object' ? tienda : {};
    const quien = String(t.quienSomos || '').trim();
    const garantia = String([t.garantia, t.politica].filter(Boolean).join(' ') || '').trim();
    if ($('quienes-texto')) {
      $('quienes-texto').textContent = quien || '3B Store vende productos para la casa, el cuidado personal y el día a día, con atención directa por WhatsApp.';
    }
    if ($('garantia-texto')) {
      $('garantia-texto').textContent = garantia;
      $('garantia-texto').hidden = !garantia;
    }

    const grupo = urlSegura(t.grupoWA, ['chat.whatsapp.com']);
    state.info.grupoUrl = grupo;
    if ($('grupo-card')) $('grupo-card').hidden = !grupo;
    for (const id of ['grupo-link', 'footer-grupo', 'pago-grupo-link']) {
      const a = $(id);
      if (a) a.href = grupo || '#';
    }
    if ($('footer-grupo')) $('footer-grupo').hidden = !grupo;
    if ($('pago-grupo')) $('pago-grupo').hidden = true;

    let digits = String(state.whatsapp || '').replace(/\D/g, '');
    if (digits.length === 8) digits = `53${digits}`;
    const contacto = digits.length >= 8 ? urlSegura(`https://wa.me/${digits}`, ['wa.me']) : '';
    state.info.contactoUrl = contacto;
    if ($('contacto-wa')) {
      $('contacto-wa').href = contacto || '#';
      $('contacto-wa').hidden = !contacto;
    }
  }

  function renderCartItems() {
    const caja = $('carrito-items');
    if (!caja) return;
    caja.innerHTML = state.carts.map((it) => `<div class="carrito-item" data-linea="${esc(it.key)}">
      ${it.photo ? `<img src="${esc(it.photo)}" alt="${esc(it.nombre)}">` : ''}
      <div>
        <h4>${esc(it.nombre)}</h4>
        ${it.variante ? `<small>${esc(it.variante)}</small>` : ''}
        <div class="carrito-item__acciones">
          <button type="button" data-qty="-1" aria-label="Quitar una unidad">−</button>
          <span>${it.cantidad}</span>
          <button type="button" data-qty="1" aria-label="Añadir una unidad">+</button>
        </div>
      </div>
      <div>
        <div class="carrito-item__precio">${fmt(it.precio * it.cantidad)}</div>
        <button type="button" class="carrito-item__quitar" data-quitar>Quitar</button>
      </div>
    </div>`).join('');
    const vacio = !state.carts.length;
    $('carrito-vacio').hidden = !vacio;
    $('checkout-bloque').hidden = vacio;
  }

  function actualizarTotales() {
    const sub = subtotal();
    const z = zonaActual();
    const env = z ? Number(z.precioUSD) : 0;
    const tot = total();
    if ($('cart-count')) $('cart-count').textContent = String(state.carts.reduce((s, i) => s + i.cantidad, 0));
    if ($('cart-total')) $('cart-total').textContent = fmt(tot);
    if ($('res-subtotal')) $('res-subtotal').textContent = fmt(sub);
    if ($('res-envio')) $('res-envio').textContent = z ? fmt(env) : '—';
    if ($('res-zona')) $('res-zona').textContent = z ? `· ${z.municipio}, ${z.provincia}` : '';
    if ($('res-total')) $('res-total').textContent = fmt(tot);
    if ($('pagar-total')) $('pagar-total').textContent = fmt(tot);
    if ($('pagar')) $('pagar').disabled = state.pagando || !state.carts.length || !z || !state.aceptaRevision;
    if ($('mini-cartbar')) $('mini-cartbar').hidden = !state.carts.length || (state.qv && state.qvMain);

    if (state.qvMain && window.QvaPay && window.QvaPay.ui && window.QvaPay.ui.mainButton) {
      try {
        if (!state.carts.length) {
          window.QvaPay.ui.mainButton.set({ visible: false });
        } else if (state.cartOpen) {
          let textoMain = `Pagar ${fmt(tot)}`;
          if (!state.aceptaRevision) textoMain = 'Acepta la revisión';
          else if (!z) textoMain = 'Elige localidad';
          window.QvaPay.ui.mainButton.set({
            text: textoMain,
            visible: true,
            enabled: !state.pagando && !!z && state.aceptaRevision,
            loading: state.pagando,
          });
        } else {
          window.QvaPay.ui.mainButton.set({ text: `Carrito · ${fmt(tot)}`, visible: true, enabled: true, loading: false });
        }
      } catch (_) { /* versión vieja del SDK */ }
    }
  }

  function abrirCarrito() {
    if (!state.config) return;
    state.pagoExitoso = false;
    $('pago-ok').hidden = true;
    $('checkout-bloque').hidden = !state.carts.length;
    $('carrito').hidden = false;
    state.cartOpen = true;
    document.body.style.overflow = 'hidden';
    renderCartItems();
    actualizarTotales();
    if (!state.carts.length) $('carrito-vacio').hidden = false;
  }

  function cerrarCarrito() {
    $('carrito').hidden = true;
    state.cartOpen = false;
    document.body.style.overflow = '';
    actualizarTotales();
  }

  function agregar(codigo, varianteElegida) {
    const p = state.items.find((x) => String(x.codigo) === String(codigo));
    if (!p) return;
    let variante = varianteElegida != null ? String(varianteElegida).trim() : '';
    if (p.variantes && !variante) { aviso('Elige una variante antes de añadir.'); return; }
    if (!p.variantes) variante = '';
    const max = maxDe(p, variante);
    if (!max) { aviso('Esa variante está agotada.'); return; }
    const key = `${codigo}|${variante}`;
    const ya = state.carts.find((x) => x.key === key);
    if (ya) {
      if (ya.cantidad >= max) { aviso(`Solo quedan ${max} de ese producto.`); return; }
      ya.cantidad += 1;
    } else {
      state.carts.push({ key, codigo: String(codigo), variante, cantidad: 1, max, nombre: p.name, precio: precioItem(p), photo: p.photo || '' });
    }
    aviso('');
    renderCartItems();
    actualizarTotales();
    if (state.pagoExitoso) { state.pagoExitoso = false; $('pago-ok').hidden = true; $('checkout-bloque').hidden = false; }
    if (window.QvaPay && window.QvaPay.ui && window.QvaPay.ui.toast) {
      try { window.QvaPay.ui.toast('Añadido al carrito', { type: 'success' }); } catch (_) {}
    }
  }

  function cambiarCantidad(key, delta) {
    const it = state.carts.find((x) => x.key === key);
    if (!it) return;
    const n = it.cantidad + delta;
    if (n < 1) { quitarLinea(key); return; }
    if (n > it.max) { aviso(`Solo quedan ${it.max} de ese producto.`); return; }
    it.cantidad = n;
    aviso('');
    renderCartItems();
    actualizarTotales();
  }

  function quitarLinea(key) {
    state.carts = state.carts.filter((x) => x.key !== key);
    renderCartItems();
    actualizarTotales();
  }

  function validarFormulario() {
    const nombre = $('nombre').value.trim();
    const telefono = $('telefono').value.trim();
    const direccion = $('direccion').value.trim();
    if (!state.carts.length) return 'Tu carrito está vacío.';
    if (!state.provincia || !state.municipio) return 'Elige la provincia y el municipio de entrega.';
    if (!zonaActual()) return 'No tenemos entrega habilitada en esa localidad.';
    if (!state.aceptaRevision) return 'Confirma que revisarás la mercancía delante del mensajero y que no hay garantía.';
    if (nombre.length < 2) return 'Escribe tu nombre.';
    if (telefono.replace(/\D/g, '').length < 7) return 'Escribe un teléfono válido.';
    if (direccion.length < 5) return 'Escribe la dirección de entrega.';
    return '';
  }

  async function pagar() {
    if (state.pagando) return;
    const err = validarFormulario();
    if (err) { errorPago(err); return; }
    const Q = window.QvaPay;
    if (!Q || !Q.payments || !Q.payments.payInvoice) {
      errorPago('Abre esta mini-app desde la app de QvaPay para pagar.');
      return;
    }
    errorPago('');
    state.pagando = true;
    actualizarTotales();
    const boton = $('pagar');
    if (boton) boton.textContent = 'Procesando…';
    let invoice;
    try {
      const r = await fetch('/api/qvapay/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          items: state.carts.map((it) => ({ codigo: it.codigo, variante: it.variante, cantidad: it.cantidad })),
          provincia: state.provincia,
          municipio: state.municipio,
          nombre: $('nombre').value.trim(),
          telefono: $('telefono').value.trim(),
          direccion: $('direccion').value.trim(),
          horario: $('horario').value.trim(),
          nota: $('nota').value.trim(),
          aceptaRevision: state.aceptaRevision === true,
          website: '',
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'No pude preparar el pago.');
      invoice = j;
    } catch (e) {
      state.pagando = false;
      if (boton) boton.textContent = 'Pagar con QvaPay';
      actualizarTotales();
      errorPago(e.message || 'No pude preparar el pago.');
      return;
    }

    try {
      let pagado = false;
      try {
        const pago = await Q.payments.payInvoice(invoice.transaction_uuid);
        pagado = !pago || !pago.status || pago.status === 'paid';
      } catch (e) {
        // En Modo prueba la factura puede nacer ya pagada. Se confirma contra
        // QvaPay en el servidor antes de dar el pago por bueno.
        try {
          const r = await fetch('/api/qvapay/estado?uuid=' + encodeURIComponent(invoice.transaction_uuid), { cache: 'no-store' });
          const j = await r.json();
          if (r.ok && j && j.paid) pagado = true;
        } catch (_) { /* se conserva el error original */ }
        if (!pagado) throw e;
      }
      if (!pagado) throw new Error('El pago no se completó.');
      state.pagando = false;
      state.pagoExitoso = true;
      state.carts = [];
      state.aceptaRevision = false;
      if ($('acepta-revision')) $('acepta-revision').checked = false;
      $('carrito-items').innerHTML = '';
      $('checkout-bloque').hidden = true;
      $('carrito-vacio').hidden = true;
      $('pago-ok').hidden = false;
      mostrarPagoGrupo(true);
      $('pago-ref').textContent = `Pedido ${invoice.orderId || ''}`;
      guardarPagoConfirmado(invoice.orderId || '');
      actualizarTotales();
      if (boton) boton.textContent = 'Pagar con QvaPay';
      try { Q.ui.toast('Pago recibido', { type: 'success' }); } catch (_) {}
    } catch (e) {
      state.pagando = false;
      if (boton) boton.textContent = 'Pagar con QvaPay';
      actualizarTotales();
      const code = e && e.code ? `${e.code}: ` : '';
      errorPago(`${code}${(e && e.message) || 'El pago no se completó. Puedes intentarlo de nuevo.'}`);
    }
  }

  function mostrarPagoGrupo(visible) {
    if (!state.info.grupoUrl) return;
    if ($('pago-grupo')) $('pago-grupo').hidden = !visible;
  }

  function guardarPagoConfirmado(orderId) {
    try {
      const prev = JSON.parse(localStorage.getItem('qvapay-pedidos') || '[]');
      const lista = Array.isArray(prev) ? prev.slice(-20) : [];
      lista.push({ orderId, ts: Date.now() });
      localStorage.setItem('qvapay-pedidos', JSON.stringify(lista));
    } catch (_) { /* sin almacenamiento */ }
  }

  async function aplicarTemaQvaPay(Q) {
    try {
      if (!Q || typeof Q.getTheme !== 'function') return;
      const tema = await Q.getTheme();
      const modo = typeof tema === 'string' ? tema : (tema && (tema.mode || tema.theme || tema.colorScheme));
      if (!modo || !['light', 'dark'].includes(String(modo).toLowerCase())) return;
      const oscuro = String(modo).toLowerCase() === 'dark';
      document.documentElement.dataset.theme = oscuro ? 'dark' : 'light';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', oscuro ? '#18181B' : '#F6F6F5');
      if (Q.ui && Q.ui.colors) {
        Q.ui.colors.set({
          header: oscuro ? '#18181B' : '#FFFFFF',
          background: oscuro ? '#0E0E10' : '#F6F6F5',
        });
      }
    } catch (_) { /* el tema del sistema sigue mandando */ }
  }

  function configurarQvaPay() {
    if (state.qvConectado) return;
    const Q = window.QvaPay;
    if (!Q) return;
    state.qvConectado = true;
    state.qv = true;
    document.documentElement.classList.add('en-qvapay');
    try { if (typeof Q.ready === 'function') Q.ready(); } catch (_) {}
    try { if (Q.ui && Q.ui.header) Q.ui.header.set({ subtitle: '3B Store' }); } catch (_) {}
    aplicarTemaQvaPay(Q);
    state.qvMain = !!(Q.ui && Q.ui.mainButton && typeof Q.on === 'function');
    document.documentElement.classList.toggle('con-main', state.qvMain);
    if (Q.ui && Q.ui.backButton) { try { Q.ui.backButton.set({ visible: true }); } catch (_) {} }
    if (typeof Q.on === 'function') {
      try {
        Q.on('backButton', () => {
          if (state.cartOpen) cerrarCarrito();
          else { try { if (typeof Q.close === 'function') Q.close(); } catch (_) {} }
        });
      } catch (_) { /* versión vieja del SDK */ }
    }
    if (state.qvMain) {
      try {
        Q.on('mainButton', () => {
          if (state.pagando) return;
          if (state.cartOpen) pagar();
          else abrirCarrito();
        });
      } catch (_) { state.qvMain = false; }
    }
    actualizarTotales();
  }

  async function cargar() {
    try {
      const [rc, rk] = await Promise.all([
        fetch('/api/qvapay/config', { cache: 'no-store' }),
        fetch('/catalogo.json', { cache: 'no-store' }),
      ]);
      if (!rc.ok) throw new Error('No pude cargar la configuración de envíos.');
      const cfg = await rc.json();
      const cat = await rk.json();
      state.config = cfg;
      state.whatsapp = String(cat.whatsapp || '').trim();
      state.categorias = Array.isArray(cat.categorias) ? cat.categorias : [];
      aplicarInfo(cat.tienda);
      renderCobertura();
      renderProvincias();
      if (!cfg.activo) {
        aviso('La tienda no está recibiendo pedidos en este momento.');
        $('productos').innerHTML = '';
        return;
      }
      const items = Array.isArray(cat.items) ? cat.items : [];
      state.items = items.filter((p) => {
        if (!p || !p.codigo || !p.name) return false;
        const neg = String(p.negocio || '3b').toLowerCase();
        if (neg !== '3b' && neg !== '') return false;
        if (p.espera || p.envioAparte) return false;
        if (!(precioItem(p) > 0)) return false;
        if (p.variantes) {
          const ops = variantesDe(p);
          if (!ops.length) return false;
          return ops.some((o) => Number(p.maxOpciones && p.maxOpciones[o]) > 0);
        }
        return !(Number.isFinite(Number(p.max)) && Number(p.max) <= 0);
      });
      const zonas = (cfg.envio && cfg.envio.zonas) || [];
      if (!zonas.length) aviso('No hay localidades de entrega habilitadas en este momento.');
      renderCategorias();
      renderFiltro();
      renderNovedades();
      renderProductos();
      actualizarTotales();
      configurarQvaPay();
      const params = new URLSearchParams(location.search);
      if (params.get('pago') === 'cancelado') aviso('El pago fue cancelado. Puedes intentarlo de nuevo.');
      if (params.get('pago') === 'exito') aviso('Pago procesado. 3B Store confirmará tu pedido.');
    } catch (e) {
      aviso(e.message || 'No pude cargar la tienda.');
      $('productos').innerHTML = '<div class="sin-resultados">No pude cargar los productos.</div>';
    }
  }

  function iniciarEventos() {
    $('buscar').addEventListener('input', (e) => { state.q = e.target.value; renderProductos(); });
    $('categorias').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cat]');
      if (!b) return;
      setCategoria(b.dataset.cat, true);
    });
    $('filtro-quitar').addEventListener('click', () => setCategoria('Todas', false));
    $('cats-ver-todas').addEventListener('click', () => {
      state.catsAbiertas = !state.catsAbiertas;
      renderCategorias();
    });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-add]');
      if (!b) return;
      const card = b.closest('[data-producto]');
      const sel = card && card.querySelector('select[data-variante]');
      agregar(b.dataset.add, sel ? sel.value : '');
    });
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-external]');
      if (!a) return;
      const Q = window.QvaPay;
      if (Q && typeof Q.openLink === 'function') {
        e.preventDefault();
        try { Q.openLink(a.href); } catch (_) { window.open(a.href, '_blank', 'noopener'); }
      }
    });
    $('provincia').addEventListener('change', (e) => {
      state.provincia = e.target.value;
      state.municipio = '';
      renderMunicipios();
      errorPago('');
      actualizarTotales();
    });
    $('municipio').addEventListener('change', (e) => {
      state.municipio = e.target.value;
      errorPago('');
      actualizarTotales();
    });
    $('acepta-revision').addEventListener('change', (e) => {
      state.aceptaRevision = e.target.checked;
      errorPago('');
      actualizarTotales();
    });
    $('ver-nuevo').addEventListener('click', () => {
      state.q = '';
      if ($('buscar')) $('buscar').value = '';
      setCategoria('Recién llegado', true);
    });
    $('carrito').addEventListener('click', (e) => {
      if (e.target.closest('[data-cerrar-carrito]')) { cerrarCarrito(); return; }
      const q = e.target.closest('[data-qty]');
      if (q) {
        const linea = q.closest('[data-linea]');
        if (linea) cambiarCantidad(linea.dataset.linea, Number(q.dataset.qty));
        return;
      }
      const quitar = e.target.closest('[data-quitar]');
      if (quitar) {
        const linea = quitar.closest('[data-linea]');
        if (linea) quitarLinea(linea.dataset.linea);
      }
    });
    $('pagar').addEventListener('click', pagar);
    $('checkout').addEventListener('submit', (e) => { e.preventDefault(); });
    $('abrir-carrito').addEventListener('click', abrirCarrito);
    $('volver-comprar').addEventListener('click', () => {
      state.pagoExitoso = false;
      $('pago-ok').hidden = true;
      cerrarCarrito();
    });
    const Q = window.QvaPay;
    if (Q) configurarQvaPay();
    else window.addEventListener('qvapay:ready', configurarQvaPay, { once: true });
    window.addEventListener('load', () => { if (window.QvaPay) configurarQvaPay(); });
  }

  iniciarEventos();
  cargar();
})();
