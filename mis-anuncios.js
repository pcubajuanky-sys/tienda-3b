(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const NUM = new Intl.NumberFormat('es-MX');
  const USD = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  let anuncios = [];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function precio(a) {
    const n = Number(a.precio) || 0;
    return a.moneda === 'USD' ? `$${USD.format(n)} USD` : `${NUM.format(n)} CUP`;
  }

  function estado(a) {
    const mapa = {
      en_revision: 'En revisión',
      publicado: 'Publicado',
      reservado: 'Reservado',
      vendido: 'Vendido',
      caducado: 'Caducado',
      retirado: 'Retirado',
      pausado: 'Pausado',
      rechazado: 'Rechazado',
    };
    return mapa[a.status] || a.status || '—';
  }

  function fecha(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    try { return new Date(n).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }); }
    catch (_) { return ''; }
  }

  function tarjeta(a) {
    const foto = Array.isArray(a.fotos) && a.fotos[0] ? a.fotos[0] : '';
    const url = new URL(`/mercadito?codigo=${encodeURIComponent(a.codigo || '')}`, location.origin).href;
    return `<article class="mis-card">
      <div class="mis-foto">${foto ? `<img src="${esc(foto)}" alt="${esc(a.nombre)}" loading="lazy" decoding="async">` : ''}</div>
      <div class="mis-cuerpo">
        <h2>${esc(a.nombre)}</h2>
        <p class="mis-codigo">${esc(a.codigo)} · ${esc(fecha(a.creado))}</p>
        <p class="mis-precio">${esc(precio(a))}</p>
        <p class="mis-meta">${esc(a.cat)} · ${esc(a.zona)}</p>
        <span class="mis-estado ${esc(a.status)}">${esc(estado(a))}</span>
        <div class="mis-pie">
          <a href="${esc(url)}" target="_blank" rel="noopener">Ver ficha</a>
          <button type="button" data-copiar="${esc(url)}">Copiar enlace</button>
        </div>
      </div>
    </article>`;
  }

  function pintar(datos) {
    anuncios = Array.isArray(datos.anuncios) ? datos.anuncios : [];
    $('login').hidden = true;
    $('panel').hidden = false;
    $('mis-telefono').textContent = datos.telefono ? `Teléfono: ${datos.telefono}` : '';
    $('mis-cuenta').textContent = anuncios.length === 1 ? '1 anuncio' : `${anuncios.length} anuncios`;
    $('mis-lista').innerHTML = anuncios.map(tarjeta).join('');
    $('mis-vacio').hidden = anuncios.length > 0;
  }

  async function cargar() {
    $('mis-error').textContent = '';
    try {
      const r = await fetch('/api/mis-anuncios', { cache: 'no-store' });
      if (r.status === 401) {
        $('login').hidden = false;
        $('panel').hidden = true;
        return;
      }
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || 'No pude cargar tus anuncios.');
      pintar(j);
    } catch (e) {
      $('login').hidden = false;
      $('panel').hidden = true;
      $('login-error').textContent = e.message || 'No pude cargar tus anuncios.';
    }
  }

  $('login-form').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const boton = $('entrar');
    $('login-error').textContent = '';
    const telefono = $('telefono').value.trim();
    const clave = $('clave').value.trim();
    if (!telefono || !/^\d{4}$/.test(clave)) {
      $('login-error').textContent = 'Escribe tu teléfono y la clave de 4 dígitos.';
      return;
    }
    boton.disabled = true;
    boton.textContent = 'Entrando…';
    try {
      const r = await fetch('/api/cuenta-mercadito', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'login', telefono, clave }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || 'Teléfono o clave incorrectos.');
      await cargar();
    } catch (e) {
      $('login-error').textContent = e.message || 'Teléfono o clave incorrectos.';
    } finally {
      boton.disabled = false;
      boton.textContent = 'Entrar';
    }
  });

  $('salir').addEventListener('click', async () => {
    try {
      await fetch('/api/cuenta-mercadito', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'logout' }),
      });
    } catch (_) { /* la cookie se borra en el servidor */ }
    $('panel').hidden = true;
    $('login').hidden = false;
    $('clave').value = '';
  });

  $('mis-lista').addEventListener('click', async (evento) => {
    const boton = evento.target.closest('[data-copiar]');
    if (!boton) return;
    try {
      await navigator.clipboard.writeText(boton.dataset.copiar);
      boton.textContent = 'Copiado';
      setTimeout(() => { boton.textContent = 'Copiar enlace'; }, 2000);
    } catch (_) {
      window.prompt('Copia el enlace:', boton.dataset.copiar);
    }
  });

  cargar();
})();
