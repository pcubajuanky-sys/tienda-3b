// direcciones.js — la libreta de direcciones del cliente y el formato del formulario.
//
// Modulo PURO: ni DOM ni localStorage. Recibe texto y listas, devuelve listas nuevas.
// Quien lee y escribe el localStorage es app.js. Se prueba con node:vm desde
// test/direcciones.test.js.
//
// 🔴 Esto vive SOLO en el telefono del cliente. La tienda es estatica: no hay servidor
// donde guardar nada, y los datos no salen de ahi mas que en el mensaje de WhatsApp que
// el propio cliente envia.
//
// 2026-12-02: el formulario pide calle / numero / entre calles / referencia por separado
// (la clienta se saltaba el numero y las entrecalles) y aqui se compone UNA linea:
// «Calle 76 #5517 entre 55 y 57 (frente al parque)». El mensaje sigue llevando
// `Direccion: ...` como siempre: Stock+ no cambia.
(function () {
  'use strict';

  const MAX = 4;              // mas de 4 botones no caben en un movil
  const LARGO = { etiqueta: 20, nombre: 60, tel: 25, dir: 120, horario: 80 };
  // Topes de cada trozo del formulario. La línea compuesta se revisa aparte: si pasa de
  // LARGO.dir se avisa (no se corta en silencio, que se comería la referencia).
  const PARTES = { calle: 60, numero: 10, entre: 60, referencia: 60 };

  function texto(v, max) {
    const s = (v === undefined || v === null) ? '' : String(v);
    return s.replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function normalizar(d) {
    const o = d || {};
    return {
      etiqueta: texto(o.etiqueta, LARGO.etiqueta),
      nombre: texto(o.nombre, LARGO.nombre),
      tel: texto(o.tel, LARGO.tel),
      dir: texto(o.dir, LARGO.dir),
      horario: texto(o.horario, LARGO.horario),
    };
  }

  // La direccion es la identidad de la ficha: dos fichas con la misma direccion son la
  // misma, aunque el cliente le cambie la etiqueta o corrija su telefono.
  function llave(dir) {
    return texto(dir, LARGO.dir).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function mismaDireccion(a, b) {
    const x = llave((a || {}).dir);
    const y = llave((b || {}).dir);
    return x !== '' && x === y;
  }

  // Texto crudo del localStorage -> lista limpia. Nunca lanza: lo que no sirve se tira.
  function cargar(texto0) {
    let bruto = null;
    try { bruto = JSON.parse(texto0 || '[]'); } catch (e) { return []; }
    if (!Array.isArray(bruto)) return [];
    return bruto
      .filter((d) => d && typeof d === 'object')
      .map(normalizar)
      .filter((d) => d.dir !== '')
      .slice(0, MAX);
  }

  // Devuelve una lista NUEVA con `nueva` delante. Si ya habia una ficha con esa misma
  // direccion, se sustituye (no se duplica). Sin direccion no se guarda nada.
  function guardar(lista, nueva) {
    const d = normalizar(nueva);
    if (d.dir === '') return (lista || []).slice(0, MAX);
    if (d.etiqueta === '') d.etiqueta = texto(d.dir, LARGO.etiqueta);   // el boton tiene que decir algo
    const resto = (lista || []).filter((x) => !mismaDireccion(x, d));
    return [d].concat(resto).slice(0, MAX);
  }

  // ── Formulario de entrega (2026-12-02) ─────────────────────────────────────────────
  // «S/N» y «sin numero» se tratan igual: hay casas que no tienen numero.
  // Se acepta con punto/coma final («S/N.») porque el móvil lo pega al dictar.
  function esSinNumero(v) {
    const s = texto(v, 20).replace(/[.,;:\s]+$/, '');
    return /^s\s*\/?\s*n$|^sin\s+n[uú]mero$/i.test(s);
  }

  // partes -> «Calle 76 #5517 entre 55 y 57 (frente al parque)»
  // `max` permite a validar() medir la línea completa antes de recortarla.
  function componer(p, max) {
    const o = p || {};
    const calle = texto(o.calle, PARTES.calle);
    const numero = esSinNumero(o.numero) ? 'S/N' : texto(o.numero, PARTES.numero).replace(/^#\s*/, '');
    const entre = o.sinEntre ? '' : texto(o.entre, PARTES.entre);
    const ref = texto(o.referencia, PARTES.referencia);
    let dir = calle;
    if (numero) dir += ' ' + (numero === 'S/N' ? 'S/N' : '#' + numero);
    if (entre) dir += ' entre ' + entre;
    if (ref) dir += ' (' + ref + ')';
    return texto(dir, max === undefined ? LARGO.dir : max);
  }

  // Mejor esfuerzo para una direccion guardada como texto libre (formato viejo).
  // Solo se atreve con el numero si viene con «#» o «No.»: «Calle 76» NO es numero 76.
  function partir(dir0) {
    let resto = texto(dir0, LARGO.dir);
    if (!resto) return null;
    const limpiar = (s) => s.replace(/\s+/g, ' ').replace(/^[\s,;:]+|[\s,;:]+$/g, '').trim();
    let referencia = '';
    const mRef = resto.match(/\(([^)]{1,60})\)\s*$/);
    if (mRef) { referencia = texto(mRef[1], PARTES.referencia); resto = limpiar(resto.slice(0, mRef.index)); }
    let entre = '';
    const mEntre = resto.match(/\bentre\s+(.{1,60}?)\s+y\s+(.{1,60})$/i);
    if (mEntre) { entre = texto(mEntre[1] + ' y ' + mEntre[2], PARTES.entre); resto = limpiar(resto.slice(0, mEntre.index)); }
    let numero = '';
    const mNum = resto.match(/#\s*([0-9]+[a-z]?)/i) || resto.match(/\b(?:n[uú]m(?:ero)?\.?|n[oO]\.)\s*([0-9]+[a-z]?)/i);
    if (mNum) {
      numero = mNum[1];
      resto = limpiar(resto.slice(0, mNum.index) + ' ' + resto.slice(mNum.index + mNum[0].length));
    } else {
      const mSN = resto.match(/\bs\s*\/?\s*n\b/i);
      if (mSN) { numero = 'S/N'; resto = limpiar(resto.slice(0, mSN.index) + ' ' + resto.slice(mSN.index + mSN[0].length)); }
    }
    return { calle: resto, numero, entre, sinEntre: !entre, referencia };
  }

  // partes -> { ok, errores:{calle,numero,entre,referencia}, partes, direccion }
  function validar(p) {
    const o = p || {};
    const partes = {
      calle: texto(o.calle, PARTES.calle),
      numero: texto(o.numero, PARTES.numero),
      entre: texto(o.entre, PARTES.entre),
      sinEntre: !!o.sinEntre,
      referencia: texto(o.referencia, PARTES.referencia),
    };
    const errores = {};
    if (partes.calle.length < 2) errores.calle = 'Falta el nombre de la calle.';
    const sinNum = esSinNumero(partes.numero);
    if (!partes.numero) errores.numero = 'Falta el número de la casa (o escribe S/N).';
    else if (!sinNum && !/\d/.test(partes.numero)) errores.numero = 'El número de la casa tiene que incluir un número (o escribe S/N).';
    if (!partes.sinEntre && partes.entre.length < 3) errores.entre = 'Dinos entre qué calles está (o marca «No las sé»).';
    if (partes.sinEntre && partes.referencia.length < 3) errores.referencia = 'Escribe una referencia para que la mensajera la encuentre (frente a…, al lado de…).';
    // La libreta solo guarda 120 caracteres: si la línea no cabe, se avisa ANTES de recortar
    // para que no se pierda la referencia (revisión 2026-12-02).
    if (componer(partes, 100000).length > LARGO.dir) {
      errores.largo = 'La dirección es muy larga: acorta la calle, las entrecalles o la referencia.';
    }
    const direccion = componer({ ...partes, numero: sinNum ? 'S/N' : partes.numero });
    return { ok: Object.keys(errores).length === 0, errores, partes, direccion };
  }

  window.Direcciones = {
    MAX, PARTES, normalizar, mismaDireccion, cargar, guardar,
    esSinNumero, componer, partir, validar,
  };
})();
