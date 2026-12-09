(() => {
  'use strict';
  const enlace = document.querySelector('.banda-particulares');
  if (!enlace) return;
  try {
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[A-Za-z0-9]{2,12}$/.test(ref)) {
      enlace.href = '/particulares?ref=' + encodeURIComponent(ref.toUpperCase());
    }
  } catch (_) { /* sin query string válido se queda en la vitrina normal */ }
})();
