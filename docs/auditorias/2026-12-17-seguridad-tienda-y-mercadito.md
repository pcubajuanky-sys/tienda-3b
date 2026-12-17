# Seguridad tienda y Mercadito — 2026-12-17

Alcance: `www.3bqba.com`, APIs de Vercel, `api/vende`, pedidos de Mercadito y sesión de vendedores.

El detalle completo de la auditoría de todo el sistema (incluido Stock+) está en:

`C:\inventario\inventario-stockmas\docs\auditorias\AUDITORIA_SEGURIDAD_2026-12-17.md`

## Cambios en este repositorio

- **CSP más estricta** en `vercel.json` y `_headers`:
  - `script-src 'self'` (sin hashes inline ni Cloudflare Turnstile).
  - `frame-src 'none'`, `object-src 'none'`.
  - Se conserva `style-src 'unsafe-inline'` porque la tienda usa estilos en línea.
  - Se intentó no romper la tienda: no hay manejadores inline ni scripts ejecutables inline; los JSON-LD son datos, no scripts ejecutables.
- **Service worker v89** para que los clientes PWA descarguen la nueva CSP.
- **Sesión de vendedores** (`api/_mercaditoAuth.js`):
  - En producción deja de usar el secreto fijo `mercadito-local` si faltan variables.
  - Las cookies malformadas ya no rompen la lectura.
- **Límites**:
  - Login de vendedores: 5 intentos por IP+teléfono y límite adicional por IP cada 10 minutos.
  - Acciones de “Mis anuncios”: 30 por IP por hora.
- **Datos públicos**: `particulares.json` no expone teléfono ni dirección; verificado en vivo.
- **Secretos**: no hay tokens ni claves privadas en el código fuente escaneado.

## Verificación

- Pruebas de seguridad/panel y Mercadito: 33/33.
- Cabeceras en vivo verificadas con `curl -I https://www.3bqba.com/`.
- `sw.js` en vivo: `tienda-3b-v89`.
- Commit de seguridad: CSP + sesión de vendedores, límites de API y service worker.

## Pendiente

- La suite completa de pruebas de la tienda tiene fallos antiguos de codificación en `test/opinion.test.js`; no se tocaron para no mezclar con seguridad.
- `MERCADITO_SESSION_SECRET` no se definió en este cambio. Si se define, debe quedar igual en Vercel y Stock+ para no invalidar los hashes de cuentas ya existentes.
- Turnstile está retirado. Los límites de `/vende` son en memoria y no se comparten entre instancias serverless; para abuso sostenido conviene WAF o un desafío invisible.
