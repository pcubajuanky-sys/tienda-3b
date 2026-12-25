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

  function accionesDe(a) {
    const botones = [];
    if (a.status === 'caducado') {
      botones.push('<button type="button" data-accion="renovar" data-codigo="' + esc(a.codigo) + '">Renovar</button>');
    }
    if (['publicado', 'reservado'].includes(a.status)) {
      botones.push('<button type="button" data-accion="vendido" data-codigo="' + esc(a.codigo) + '">Marcar vendido</button>');
    }
    if (['publicado', 'reservado', 'pausado'].includes(a.status)) {
      botones.push('<button type="button" data-accion="retirar" data-codigo="' + esc(a.codigo) + '">Retirar</button>');
    }
    return botones.length ? `<div class="mis-acciones">${botones.join('')}</div>` : '';
  }

  function editorStock(a) {
    if (!['publicado', 'reservado', 'pausado'].includes(a.status)) return '';
    // El backend guarda `cantidad` como el TOTAL de unidades (stockCantidad) y
    // calcula las disponibles restando lo reservado. Antes aquí se precargaba
    // stockDisponible con la etiqueta "Unidades disponibles": si el vendedor
    // tenía 1 unidad y escribía 10, parecía que solo podía editar las libres.
    // Ahora se muestra y edita el total, y se aclara cuántas están libres.
    const total = Math.max(1, Math.min(99, Math.floor(Number(a.stockCantidad != null ? a.stockCantidad : (a.stockDisponible != null ? a.stockDisponible : 1)) || 1)));
    const disp = Math.max(0, Math.min(total, Math.floor(Number(a.stockDisponible != null ? a.stockDisponible : total) || 0)));
    return `<div class="mis-stock">
      <label for="stock-${esc(a.codigo)}">Unidades totales</label>
      <div class="mis-stock-fila">
        <input id="stock-${esc(a.codigo)}" type="number" min="1" max="99" step="1" value="${total}" data-stock-input="${esc(a.codigo)}">
        <button type="button" data-stock-guardar="${esc(a.codigo)}">Guardar</button>
      </div>
      <p class="mis-meta">Disponibles ahora: ${disp}. Si tienes más unidades, sube el total; las reservadas se respetan.</p>
    </div>`;
  }

  function comentariosDe(a) {
    const cs = Array.isArray(a.comentarios) ? a.comentarios : [];
    if (!cs.length) return '';
    const filas = cs.slice().reverse().map((c) => {
      const resp = c.respuesta && c.respuesta.texto
        ? `<p class="mis-respuesta"><strong>Tu respuesta:</strong> ${esc(c.respuesta.texto)}</p>`
        : `<div class="mis-stock-fila">
            <input type="text" maxlength="300" placeholder="Responder…" data-comentario-input="${esc(c.id)}">
            <button type="button" data-comentario-guardar="${esc(c.id)}" data-codigo="${esc(a.codigo)}">Responder</button>
          </div>`;
      return `<div class="mis-comentario"><p><strong>${esc(c.nombre)}</strong>: ${esc(c.texto)}</p>${resp}</div>`;
    }).join('');
    return `<div class="mis-comentarios">
      <p class="mis-comentarios-titulo">Preguntas y comentarios (${cs.length})</p>
      ${filas}
    </div>`;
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
        <p class="mis-meta">Disponibles: ${esc(String(a.stockDisponible != null ? a.stockDisponible : 1))}${a.stockCantidad ? ` de ${esc(String(a.stockCantidad))}` : ''}</p>
        <span class="mis-estado ${esc(a.status)}">${esc(estado(a))}</span>
        <div class="mis-pie">
          <a href="${esc(url)}" target="_blank" rel="noopener">Ver ficha</a>
          <button type="button" data-copiar="${esc(url)}">Copiar enlace</button>
        </div>
        ${accionesDe(a)}
        ${editorStock(a)}
        ${comentariosDe(a)}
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
    const responder = evento.target.closest('[data-comentario-guardar]');
    if (responder) {
      const codigo = responder.dataset.codigo;
      const comentarioId = responder.dataset.comentarioGuardar;
      const caja = responder.closest('.mis-comentario');
      const input = caja && caja.querySelector('[data-comentario-input]');
      const texto = input ? input.value.trim() : '';
      if (texto.length < 2) {
        $('mis-aviso').textContent = 'Escribe una respuesta.';
        return;
      }
      responder.disabled = true;
      responder.textContent = 'Enviando…';
      try {
        const r = await fetch('/api/mis-anuncios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codigo, accion: 'responder', comentarioId, texto }),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || 'No pude enviar la respuesta.');
        $('mis-aviso').textContent = j.mensaje || 'Respuesta enviada. Se publicará en el próximo minuto.';
        setTimeout(cargar, 5000);
      } catch (e) {
        $('mis-aviso').textContent = e.message || 'No pude enviar la respuesta.';
        responder.disabled = false;
        responder.textContent = 'Responder';
      }
      return;
    }
    const guardar = evento.target.closest('[data-stock-guardar]');
    if (guardar) {
      const codigo = guardar.dataset.stockGuardar;
      const input = document.querySelector(`[data-stock-input="${codigo}"]`);
      const cantidad = Math.floor(Number(input && input.value));
      if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
        $('mis-aviso').textContent = 'La cantidad debe ser entre 1 y 99.';
        return;
      }
      guardar.disabled = true;
      guardar.textContent = 'Guardando…';
      try {
        const r = await fetch('/api/mis-anuncios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codigo, accion: 'stock', cantidad }),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || 'No pude guardar la cantidad.');
        $('mis-aviso').textContent = j.mensaje || 'Cantidad enviada. Se aplicará en el próximo minuto.';
        setTimeout(cargar, 5000);
      } catch (e) {
        $('mis-aviso').textContent = e.message || 'No pude guardar la cantidad.';
        guardar.disabled = false;
        guardar.textContent = 'Guardar';
      }
      return;
    }
    const accion = evento.target.closest('[data-accion]');
    if (accion) {
      const codigo = accion.dataset.codigo;
      const tipo = accion.dataset.accion;
      const pregunta = tipo === 'vendido'
        ? `¿Marcar ${codigo} como vendido? Ya no volverá a la vitrina.`
        : tipo === 'retirar'
          ? `¿Retirar ${codigo} de la vitrina?`
          : '';
      if (pregunta && !window.confirm(pregunta)) return;
      const original = accion.textContent;
      accion.disabled = true;
      accion.textContent = 'Enviando…';
      $('mis-aviso').textContent = '';
      try {
        const r = await fetch('/api/mis-anuncios', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ codigo, accion: tipo }),
        });
        const j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || 'No pude enviar la acción.');
        $('mis-aviso').textContent = j.mensaje || 'Acción enviada. Se aplicará en el próximo minuto.';
        setTimeout(cargar, 5000);
      } catch (e) {
        $('mis-aviso').textContent = e.message || 'No pude enviar la acción.';
        accion.disabled = false;
        accion.textContent = original;
      }
      return;
    }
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
