// combos.js — «Comprados juntos»: combos curados para completar la compra.
// Módulo de navegador (IIFE con window.Combos), igual que relacionados.js: la lógica
// vive aquí para poder probarla con node --test sin navegador.
//
// 🔴 Solo entran productos que existen en el catálogo actual, sin variantes y sin
// «espera»/envío aparte. Si un producto se agota o desaparece del catálogo, su combo
// deja de ofrecerse solo (no se inventa stock ni se enseña una tarjeta rota).
// 🔴 No hay descuento en esta primera versión: son productos a su precio normal. No se
// promete «ahorro» donde no lo hay.
(function () {
  'use strict';

  // Orden deliberado: primero los combos de productos más vendidos / más buscados.
  // Cada combo son 2 o 3 códigos del catálogo; si se cambia un código, actualizar también
  // test/combos.test.js (comprueba que todos existen y son añadibles de un toque).
  const COMBOS = [
    { id: 'basicos-invisibles', titulo: 'Básicos invisibles', codigos: ['Z9ND', '4A9Y', 'YL97'] },
    { id: 'moto-lista', titulo: 'Listo para la moto', codigos: ['ETBN', '4NF9', 'SFQC'] },
    { id: 'seguridad-casa', titulo: 'Protege tu casa', codigos: ['KLNL', '29UZ', '3JV3'] },
    { id: 'barberia-completa', titulo: 'Barbería completa', codigos: ['6G97', 'WL4Q', 'F6BK'] },
    { id: 'cabello-rutina', titulo: 'Rutina para el cabello', codigos: ['7VDV', 'CWNH', 'N8ZU'] },
    { id: 'belleza-cejas', titulo: 'Maquillaje y cejas', codigos: ['2Q88', 'PLDE', 'K84G'] },
    { id: 'cocina-limpieza', titulo: 'Limpieza de cocina', codigos: ['TDTS', 'JHP9', 'CNQV'] },
    { id: 'carga-audio', titulo: 'Carga y audio', codigos: ['H48V', 'NFBE', 'FWZY'] },
    { id: 'vuelta-clases', titulo: 'Vuelta a clases', codigos: ['NPGR', 'R4NL', 'RXYA'] },
    { id: 'fiesta-lista', titulo: 'Decora tu fiesta', codigos: ['PC7Y', 'NU4W', 'B3BN'] },
    { id: 'cuarto-ordenado', titulo: 'Ordena tu cuarto', codigos: ['CLFT', 'KMUW', 'PYWJ'] },
    { id: 'mascotas-paseo', titulo: 'Paseo completo', codigos: ['D3NR', '7J6N', '6YDU'] },
    { id: 'entrenamiento-casa', titulo: 'Entrena en casa', codigos: ['DNHA', 'GQNJ', '4ZYB'] },
    { id: 'accesorios-regalo', titulo: 'Accesorios para regalar', codigos: ['RWM4', 'X357', '7QBW'] },
  ];

  function normalizar(v) {
    return String(v == null ? '' : v).trim().toUpperCase();
  }

  // Un producto se puede añadir de un toque solo si está en el catálogo, tiene precio,
  // no se vende por variantes y no está en espera ni con envío aparte.
  function sumable(p) {
    if (!p || typeof p !== 'object') return false;
    if (p.variantes) return false;
    if (p.espera === true || p.envioAparte) return false;
    return Number(p.precioCUP) > 0;
  }

  function mapaDe(items) {
    const m = new Map();
    for (const p of (Array.isArray(items) ? items : [])) {
      const c = normalizar(p && p.codigo);
      if (c) m.set(c, p);
    }
    return m;
  }

  // Combos que se pueden ofrecer AHORA: todos sus códigos existen y son sumables.
  function disponibles(items) {
    const mapa = mapaDe(items);
    const out = [];
    for (const c of COMBOS) {
      const productos = c.codigos.map((cod) => mapa.get(normalizar(cod)));
      if (productos.length !== c.codigos.length) continue;
      if (!productos.every(sumable)) continue;
      out.push({ id: c.id, titulo: c.titulo, codigos: c.codigos.slice(), productos });
    }
    return out;
  }

  function porId(id) {
    const buscado = String(id == null ? '' : id);
    const c = COMBOS.find((x) => x.id === buscado);
    return c ? { id: c.id, titulo: c.titulo, codigos: c.codigos.slice() } : null;
  }

  // En la ficha del producto: el combo que lo contiene y los OTROS productos que faltan
  // por añadir. El producto abierto no se repite en `faltan`.
  function paraProducto(codigo, items, tope) {
    const cod = normalizar(codigo);
    if (!cod) return [];
    const max = Number.isFinite(Number(tope)) && Number(tope) > 0 ? Math.min(Number(tope), 2) : 1;
    const out = [];
    for (const c of disponibles(items)) {
      const actual = c.productos.find((p) => normalizar(p.codigo) === cod);
      if (!actual) continue;
      out.push({ combo: c, actual, faltan: c.productos.filter((p) => normalizar(p.codigo) !== cod) });
      if (out.length >= max) break;
    }
    return out;
  }

  // En el carrito: combos que tienen al menos un producto ya en el carrito y al menos
  // uno que falta. Los que ya están completos no se enseñan (no hay nada que añadir).
  function paraCarrito(codigosEnCarrito, items, tope) {
    const enCarrito = new Set((Array.isArray(codigosEnCarrito) ? codigosEnCarrito : []).map(normalizar).filter(Boolean));
    if (!enCarrito.size) return [];
    const max = Number.isFinite(Number(tope)) && Number(tope) > 0 ? Math.min(Number(tope), 3) : 2;
    const out = [];
    for (const c of disponibles(items)) {
      const tiene = c.productos.some((p) => enCarrito.has(normalizar(p.codigo)));
      if (!tiene) continue;
      const faltan = c.productos.filter((p) => !enCarrito.has(normalizar(p.codigo)));
      if (!faltan.length) continue;
      out.push({ combo: c, faltan });
      if (out.length >= max) break;
    }
    return out;
  }

  window.Combos = { COMBOS, disponibles, porId, paraProducto, paraCarrito };
})();
