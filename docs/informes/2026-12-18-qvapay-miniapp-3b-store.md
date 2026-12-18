# QvaPay mini-app — 3B Store (2026-12-18)

Alcance: solo **3B Store**. No incluye Mercadito, Electripower, Del Mar, taxi ni encargos.

## Piezas

- Página de entrada: `https://www.3bqba.com/qvapay` (`qvapay.html`, `qvapay.css`, `qvapay.js`).
- Config de envíos: `qvapay-config.json`.
- APIs:
  - `GET /api/qvapay/config`
  - `POST /api/qvapay/invoice`
  - `GET /api/qvapay/estado?uuid=...`
  - `POST /api/qvapay/webhook`
- Stock+: `lib/qvapayPedidos.js` (cola de pagos QvaPay).

## Configuración actual

```text
App: 3B Store
Mini-app: 3b-store
URL de entrada: https://www.3bqba.com/qvapay
Callback: https://www.3bqba.com/api/qvapay/webhook
Éxito: https://www.3bqba.com/qvapay/pago/exito
Cancelado: https://www.3bqba.com/qvapay/pago/cancelado
Moneda: USD
Envío San Antonio: 0.20 USD por pedido
```

Variables en Vercel:
- `QVAPAY_APP_ID`
- `QVAPAY_APP_SECRET`
- La cola usa `PARTICULARES_REPO` / `PARTICULARES_TOKEN` (o `BUZON_*` como respaldo).

## Flujo

1. El cliente arma el carrito en `/qvapay`; el navegador solo manda códigos, variante y cantidad.
2. `/api/qvapay/invoice` valida contra `catalogo.json`, calcula precios USD y envío, y escribe un borrador en `qvapay-pedidos/`.
3. El servidor crea la factura en QvaPay con `remote_id` = id del borrador.
4. El cliente paga con `QvaPay.payments.payInvoice(transaction_uuid)`.
5. QvaPay llama a `/api/qvapay/webhook`. El webhook verifica la transacción consultando `POST /v2/transactions/:uuid` con las credenciales de la App (no confía en el cuerpo del webhook) y escribe el pago en `qvapay-pagos/`.
6. Stock+ recoge `qvapay-pagos/`, encuentra el borrador, crea la orden con la misma lógica de pedidos web y deja `order.qvapay` con el pago. La orden queda **pendiente de confirmar** en Envíos.

## Contenido y formato de tienda

La mini-app usa la misma paleta y tipografía de la tienda (claro/oscuro, botones negros, acento rojo y verde WhatsApp):

- **Portada**: imagen de portada sin texto superpuesto; debajo muestra, centrado, la cantidad de productos disponibles, precios en USD y entrega coordinada por 3B.
- **Cobertura dinámica**: la provincia y el municipio salen de las zonas activas de `qvapay-config.json`; solo se pueden seleccionar localidades habilitadas. El aviso superior y el enlace de WhatsApp se generan con esas zonas, sin decir “solo San Antonio” fijo.
- **Categorías**: tarjetas circulares de tamaño fijo con foto, nombre y cantidad de productos, igual que la tienda; incluye Ofertas y botón **Ver todas**.
- **Recién llegado**: tira horizontal con los últimos 12 productos con `creado` dentro de los últimos 7 días, igual que la tienda.
- **Quiénes somos**: texto real de `catalogo.json → tienda.quienSomos`.
- **Garantía y política**: `tienda.garantia` y `tienda.politica`.
- **Carrito**: aviso y casilla obligatoria de revisión delante del mensajero; no hay devoluciones ni garantía después de retirarse.
- **Contacto**: botón de WhatsApp con `catalogo.json → whatsapp`.
- **Grupo**: enlace real de `tienda.grupoWA`, visible en la sección Comunidad, el pie y después de pagar.
- **Términos y condiciones**: enlace a `/terminos.html` en el checkout y el pie. En QvaPay se abre con `QvaPay.openLink`.
- **Tema**: sigue el tema de QvaPay (claro/oscuro) y, fuera de QvaPay, el del sistema.

Los enlaces externos solo se aceptan si son HTTPS y del dominio esperado (`chat.whatsapp.com` para el grupo, `wa.me` para el contacto).

## Agregar localidades

Editar `qvapay-config.json`:

```json
{
  "envio": {
    "porDefecto": "san-antonio",
    "zonas": [
      { "id": "san-antonio", "nombre": "San Antonio de los Baños", "provincia": "Artemisa", "municipio": "San Antonio de los Baños", "precioUSD": 0.2, "activo": true },
      { "id": "otra", "nombre": "Otra localidad", "provincia": "Otra provincia", "municipio": "Otra localidad", "precioUSD": 0.5, "activo": true }
    ]
  }
}
```

El backend valida la provincia y el municipio contra las zonas activas y recalcula el envío; el frontend solo muestra las localidades habilitadas. Una zona con `"activo": false` no se ofrece.

El pago exige `aceptaRevision: true`; el borrador y la orden de Stock+ guardan provincia, municipio y esa aceptación.

## Probar sin dinero

El cobro **no se puede probar en la vista previa del móvil** si la mini-app está en Borrador/Revisión: QvaPay rechaza los pagos en preview. Usar:

1. App de QvaPay en **Modo prueba**.
2. Sección **Mini-app → Simulador**.
3. Entrar a la mini-app, agregar producto, iniciar sesión de prueba y pagar la factura de prueba.
4. Esperar hasta 60 s y revisar **Stock+ → Envíos**: debe aparecer el pedido pendiente con la marca `💳 QvaPay` y el teléfono/dirección del cliente.
5. Confirmar el pedido en Stock+ para descontar existencias, igual que un pedido web.

## Seguridad

- `app-secret` solo está en variables de servidor (Vercel y Stock+ para cola); nunca en la página.
- La página no calcula precios definitivos: los recalcula `/api/qvapay/invoice` desde el catálogo.
- El webhook consulta la transacción en QvaPay con las credenciales de la App; un webhook falso no confirma un pago.
- La orden se crea solo cuando el pago está verificado; si no hay stock suficiente, se envía un aviso y no se crea la orden.
- La CSP abre `script-src`, `connect-src` y `frame-src` solo a `https://www.qvapay.com`, y `frame-ancestors` a `'self' https://www.qvapay.com` para el simulador. Por eso se retiró `X-Frame-Options` de la tienda; el resto de orígenes sigue bloqueado.
- El enlace de pago viejo `https://j3b.qvpay.me` sigue existiendo como opción de la tienda web; la mini-app usa facturas propias.

## Limitaciones de la primera versión

- Sin login de QvaPay: el cliente llena nombre, teléfono y dirección; el pago identifica su cuenta QvaPay automáticamente.
- No aplica cupones de la tienda.
- La orden queda pendiente de confirmación manual en Stock+.
- El envío QvaPay se guarda en `order.qvapay.shippingUSD`; no modifica el total CUP del pedido web.
- Mercadito y negocios asociados no están incluidos.
