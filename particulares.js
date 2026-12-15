(() => {
  'use strict';

  const MAX_FOTOS_DEFECTO = 4;
  const MAX_FOTO_BYTES = 2 * 1024 * 1024;
  const TIPOS = ['image/png', 'image/jpeg', 'image/webp'];
  const $ = (id) => document.getElementById(id);
  const NUM = new Intl.NumberFormat('es-MX');
  const USD = new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const estado = {
    config: { categorias: [], turnstileSiteKey: '', maxFotos: MAX_FOTOS_DEFECTO },
    fotos: [],
    tasa: 0,
  };

  function limpiarMensajes() {
    $('errores').textContent = '';
    $('resultado').textContent = '';
  }

  function mostrarError(texto) {
    $('errores').textContent = texto;
  }

  function contarDescripcion() {
    $('cuenta-descripcion').textContent = String($('descripcion').value.length);
  }

  function leerArchivo(archivo) {
    return new Promise((resolve, reject) => {
      const lector = new FileReader();
      lector.onload = () => resolve(lector.result);
      lector.onerror = () => reject(new Error('No pude leer la foto.'));
      lector.readAsDataURL(archivo);
    });
  }

  function cargarImagen(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('La foto no se pudo abrir.'));
      img.src = dataUrl;
    });
  }

  // Achica y comprime en el navegador. El API recibe data URLs pequeñas; nunca
  // se sube el original de 5 MB a la función (Vercel tiene tope de cuerpo).
  async function prepararFoto(archivo) {
    if (!TIPOS.includes(archivo.type)) throw new Error('Solo se aceptan PNG, JPG o WEBP.');
    if (archivo.size > 8 * 1024 * 1024) throw new Error('La foto original es demasiado grande (máximo 8 MB).');

    const original = await leerArchivo(archivo);
    try {
      const img = await cargarImagen(original);
      let ancho = img.naturalWidth || img.width;
      let alto = img.naturalHeight || img.height;
      const lado = 1600;
      if (ancho > lado || alto > lado) {
        const escala = lado / Math.max(ancho, alto);
        ancho = Math.max(1, Math.round(ancho * escala));
        alto = Math.max(1, Math.round(alto * escala));
      }
      const canvas = document.createElement('canvas');
      canvas.width = ancho;
      canvas.height = alto;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('sin canvas');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, ancho, alto);
      ctx.drawImage(img, 0, 0, ancho, alto);

      let calidad = 0.82;
      let salida = canvas.toDataURL('image/jpeg', calidad);
      let intentos = 0;
      while (salida.length * 0.75 > 1.8 * 1024 * 1024 && intentos < 4) {
        calidad = Math.max(0.45, calidad - 0.12);
        salida = canvas.toDataURL('image/jpeg', calidad);
        intentos += 1;
      }
      if (salida.length * 0.75 > MAX_FOTO_BYTES) throw new Error('La foto sigue pesando demasiado.');
      return salida;
    } catch (e) {
      // Si el navegador no puede con el canvas, solo se acepta el original si
      // ya cabe en el límite.
      if (archivo.size <= MAX_FOTO_BYTES) return original;
      throw new Error('No pude preparar la foto. Prueba con otra.');
    }
  }

  function pintarFotos() {
    const caja = $('vista-fotos');
    caja.textContent = '';
    estado.fotos.forEach((foto, indice) => {
      const figura = document.createElement('figure');
      figura.className = 'foto-item';

      const img = document.createElement('img');
      img.src = foto;
      img.alt = `Foto ${indice + 1}`;

      const quitar = document.createElement('button');
      quitar.type = 'button';
      quitar.className = 'foto-quitar';
      quitar.textContent = '×';
      quitar.setAttribute('aria-label', `Quitar foto ${indice + 1}`);
      quitar.addEventListener('click', () => {
        estado.fotos.splice(indice, 1);
        pintarFotos();
      });

      figura.append(img, quitar);
      caja.append(figura);
    });
  }

  function telefonoValido(valor) {
    const s = String(valor || '').trim();
    if (!s || !/^[+()\d\s-]+$/.test(s)) return false;
    const digitos = s.replace(/\D/g, '');
    // Acepta 8 dígitos locales (cualquier prefijo cubano, también 6) o el
    // número con 53. Stock+ añade el 53 por dentro si falta.
    return digitos.length >= 7 && digitos.length <= 15;
  }

  function validarCliente(datos) {
    if (datos.nombre.length < 3) return 'El nombre del artículo es demasiado corto.';
    if (!Number.isFinite(datos.precio) || datos.precio < 1) return 'Pon un precio válido.';
    if (!Number.isInteger(datos.cantidad) || datos.cantidad < 1 || datos.cantidad > 99) return 'La cantidad debe ser un número entre 1 y 99.';
    if (!datos.cat) return 'Elige una categoría.';
    if (!datos.estado) return 'Elige si es nuevo o usado.';
    if (datos.zona.length < 2) return 'Escribe la zona.';
    if (datos.direccion.length < 5) return 'Escribe la dirección de recogida.';
    if (!telefonoValido(datos.telefono)) return 'El teléfono no es válido. Usa tu móvil cubano: 8 dígitos y empieza por 5.';
    if (datos.fotos.length < 1) return 'Pon al menos una foto.';
    if (datos.fotos.length > maxFotos()) return `Máximo ${maxFotos()} fotos.`;
    if (!datos.aceptaDeclaracion) return 'Tienes que marcar la declaración.';
    if (datos.clave && !/^\d{4}$/.test(datos.clave)) return 'La clave de “Mis anuncios” debe tener 4 dígitos.';
    if (datos.clave !== datos.clave2) return 'Las dos claves no coinciden.';
    return '';
  }

  function maxFotos() {
    const n = Number(estado.config.maxFotos);
    return Number.isFinite(n) && n >= 1 && n <= 8 ? Math.floor(n) : MAX_FOTOS_DEFECTO;
  }

  function pintarCategorias() {
    const sel = $('cat');
    sel.textContent = '';
    const vacia = document.createElement('option');
    vacia.value = '';
    vacia.textContent = 'Elige…';
    sel.appendChild(vacia);
    for (const cat of estado.config.categorias || []) {
      if (!cat || !cat.id || !cat.nombre) continue;
      const opcion = document.createElement('option');
      opcion.value = cat.id;
      opcion.textContent = `${cat.emoji || ''} ${cat.nombre}`.trim();
      sel.appendChild(opcion);
    }
    if (!estado.config.categorias || !estado.config.categorias.length) {
      const sin = document.createElement('option');
      sin.value = '';
      sin.textContent = 'Sin categorías configuradas';
      sel.appendChild(sin);
      mostrarError('No hay categorías configuradas. Avisa a 3B.');
    }
  }

  function calcularRecibes() {
    const precio = Number($('precio').value);
    const moneda = $('moneda').value === 'USD' ? 'USD' : 'CUP';
    const cfg = estado.config || {};
    const servicio = Number(cfg.comisionPct);
    const gestor = Number(cfg.gestorPct);
    const comisionPct = (Number.isFinite(servicio) ? servicio : 0)
      + (Number.isFinite(gestor) ? gestor : 0);
    const recogida = Number.isFinite(Number(cfg.recogidaCUP)) ? Number(cfg.recogidaCUP) : 150;
    const tasa = Number(estado.tasa) || 0;
    const poner = (id, texto) => { const el = $(id); if (el) el.textContent = texto; };
    const nota = $('calc-nota');

    if (!Number.isFinite(precio) || precio <= 0) {
      poner('calc-precio', '—');
      poner('calc-comision', '—');
      poner('calc-recogida', '—');
      poner('calc-recibe', '—');
      if (nota) nota.textContent = 'Escribe el precio para calcularlo. El comprador paga además la mensajería.';
      return;
    }

    const precioCUP = moneda === 'USD' ? precio * tasa : precio;
    if (moneda === 'USD' && !(tasa > 0)) {
      poner('calc-precio', `$${USD.format(precio)} USD`);
      poner('calc-comision', '—');
      poner('calc-recogida', '—');
      poner('calc-recibe', '—');
      if (nota) nota.textContent = 'No pude leer la tasa del día. La calculadora en CUP se muestra al recargar.';
      return;
    }

    const precioTxt = moneda === 'USD'
      ? `$${USD.format(precio)} USD ≈ ${NUM.format(Math.round(precioCUP))} CUP`
      : `${NUM.format(Math.round(precioCUP))} CUP`;
    const comision = Math.round(precioCUP * comisionPct / 100);
    const neto = Math.max(0, Math.round(precioCUP - comision - recogida));
    poner('calc-precio', precioTxt);
    poner('calc-comision', `− ${NUM.format(comision)} CUP (${comisionPct}%)`);
    poner('calc-recogida', recogida > 0 ? `− ${NUM.format(recogida)} CUP` : '0 CUP');
    poner('calc-recibe', `${NUM.format(neto)} CUP`);
    if (nota) nota.textContent = 'El comprador paga el precio + mensajería. La comisión y la recogida se descuentan de tu precio.';
  }

  function cargarConfig() {
    Promise.all([
      fetch('/vende-config.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/catalogo.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([cfg, catalogo]) => {
      if (cfg && typeof cfg === 'object') estado.config = { ...estado.config, ...cfg };
      estado.tasa = Number(catalogo && catalogo.tasa) || 0;
      pintarCategorias();
      calcularRecibes();
      if (estado.config.activo === false) {
        if ($('enviar')) $('enviar').disabled = true;
        mostrarError('El marketplace está apagado. Vuelve pronto.');
      }
    }).catch(() => {
      pintarCategorias();
      calcularRecibes();
      mostrarError('No pude cargar las categorías. Recarga la página.');
    });
  }

  $('fotos').addEventListener('change', async (evento) => {
    limpiarMensajes();
    const elegidos = Array.from(evento.target.files || []);
    evento.target.value = '';
    if (!elegidos.length) return;

    if (estado.fotos.length + elegidos.length > maxFotos()) {
      mostrarError(`Máximo ${maxFotos()} fotos.`);
      return;
    }

    for (const archivo of elegidos) {
      try {
        const preparada = await prepararFoto(archivo);
        if (estado.fotos.length >= maxFotos()) {
          mostrarError(`Máximo ${maxFotos()} fotos.`);
          break;
        }
        estado.fotos.push(preparada);
        const total = estado.fotos.reduce((suma, foto) => suma + foto.length, 0);
        if (total > 3.2 * 1024 * 1024) {
          estado.fotos.pop();
          mostrarError('Las fotos suman demasiado. Quita una o usa fotos más pequeñas.');
          break;
        }
      } catch (e) {
        mostrarError(e.message || 'No pude preparar la foto.');
        break;
      }
    }
    pintarFotos();
  });

  $('descripcion').addEventListener('input', contarDescripcion);

  $('formulario').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    limpiarMensajes();

    const estadoSel = document.querySelector('input[name="estado"]:checked');
    const datos = {
      nombre: $('nombre').value.trim(),
      precio: Number($('precio').value),
      cantidad: Number($('cantidad').value),
      moneda: $('moneda').value,
      cat: $('cat').value,
      estado: estadoSel ? estadoSel.value : '',
      zona: $('zona').value.trim(),
      direccion: $('direccion').value.trim(),
      telefono: $('telefono').value.trim(),
      descripcion: $('descripcion').value.trim(),
      fotos: estado.fotos.slice(),
      aceptaDeclaracion: $('declaracion').checked,
      clave: String($('clave').value || '').trim(),
      clave2: String($('clave2').value || '').trim(),
      website: $('website').value,
    };

    const fallo = validarCliente(datos);
    if (fallo) return mostrarError(fallo);

    const boton = $('enviar');
    boton.disabled = true;
    boton.textContent = 'Enviando…';

    try {
      const respuesta = await fetch('/api/vende', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: datos.nombre,
          precio: datos.precio,
          cantidad: datos.cantidad,
          moneda: datos.moneda,
          cat: datos.cat,
          estado: datos.estado,
          zona: datos.zona,
          direccion: datos.direccion,
          telefono: datos.telefono,
          descripcion: datos.descripcion,
          fotos: datos.fotos,
          aceptaDeclaracion: datos.aceptaDeclaracion,
          clave: datos.clave,
          website: datos.website,
        }),
      });

      let cuerpo = {};
      try { cuerpo = await respuesta.json(); } catch (_) { cuerpo = {}; }

      if (!respuesta.ok) {
        const lista = Array.isArray(cuerpo.errores) ? cuerpo.errores : [cuerpo.error || 'No se pudo enviar.'];
        mostrarError(lista.join(' '));
        return;
      }

      $('resultado').textContent = `${cuerpo.mensaje} Te avisaremos. Seguimiento: ${String(cuerpo.id).slice(0, 8)}`;
      $('formulario').reset();
      estado.fotos.length = 0;
      pintarFotos();
      contarDescripcion();
    } catch (e) {
      mostrarError('No pude conectar con 3B. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      boton.disabled = false;
      boton.textContent = 'Publicar anuncio';
    }
  });

  $('precio').addEventListener('input', calcularRecibes);
  $('moneda').addEventListener('change', calcularRecibes);

  contarDescripcion();
  cargarConfig();
})();
