// analytics.js — eventos de la tienda (2026-12-13). Sin cookies, sin datos personales.
//
// Usa Vercel Web Analytics cuando está encendido en el proyecto: el script oficial se
// inyecta solo en producción y aquí se encola lo que pase antes de que cargue. Si la
// analítica no está activa, los eventos se quedan en memoria y no rompen nada.
(function () {
  'use strict';
  var COLA = [];
  var MAX = 100;
  var cargado = false;

  function limpiar(v) {
    if (v === true || v === false || v === null) return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v === 'string') return v.slice(0, 120);
    return String(v).slice(0, 120);
  }

  function datosSeguros(datos) {
    var out = {};
    if (!datos || typeof datos !== 'object') return out;
    Object.keys(datos).forEach(function (k) {
      if (!/^[a-zA-Z0-9_]{1,24}$/.test(k)) return;
      var v = datos[k];
      if (v === undefined) return;
      if (Array.isArray(v)) out[k] = v.slice(0, 20).map(limpiar);
      else if (v && typeof v === 'object') return;
      else out[k] = limpiar(v);
    });
    return out;
  }

  function enviar(nombre, datos) {
    if (!nombre) return;
    var evento = { name: String(nombre).slice(0, 60), data: datosSeguros(datos) };
    try {
      if (typeof window.va === 'function') {
        window.va('event', evento);
      } else {
        COLA.push(evento);
        if (COLA.length > MAX) COLA.shift();
      }
    } catch (_) { /* la tienda nunca se rompe por una métrica */ }
  }

  function vaciar() {
    if (typeof window.va !== 'function') return;
    while (COLA.length) {
      var evento = COLA.shift();
      try { window.va('event', evento); } catch (_) { /* idem */ }
    }
  }

  function cargarVercel() {
    if (cargado) return;
    var host = String(location.hostname || '');
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return;
    if (document.querySelector('script[data-tienda-va]')) { cargado = true; return; }
    var s = document.createElement('script');
    s.defer = true;
    s.src = '/_vercel/insights/script.js';
    s.setAttribute('data-tienda-va', '1');
    s.onload = vaciar;
    document.head.appendChild(s);
    cargado = true;
  }

  window.addEventListener('load', function () {
    cargarVercel();
    setTimeout(vaciar, 1500);
  });
  setInterval(vaciar, 2000);

  window.TiendaAnalytics = {
    evento: enviar,
    vaciar: vaciar,
    cola: COLA,
    _datosSeguros: datosSeguros,
  };
})();
