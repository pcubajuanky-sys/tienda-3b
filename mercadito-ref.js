(() => {
  'use strict';
  // El enlace del gestor llega como ?ref=CODIGO. El icono de 3B Mercadito
  // debe conservarlo para que la comisión caiga en su libro.
  const enlace = document.getElementById('mundo-mercadito');
  if (!enlace) return;
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[A-Za-z0-9]{2,12}$/.test(ref)) {
      enlace.href = '/mercadito?ref=' + encodeURIComponent(ref.toUpperCase());
    }
  } catch (_) { /* sin query válido se queda en la vitrina normal */ }
})();
