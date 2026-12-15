# API Endpoints - Referencia REST

## 🌐 Información General

- **Base URL (dev)**: `http://localhost:3000/api/v1`
- **Base URL (prod)**: `https://api.delivery.com/v1`
- **Formato**: JSON
- **Autenticación**: `Authorization: Bearer <tokenAcceso>`
- **Versionado**: prefijo `/v1`
- **Rate Limiting**: 100 req/min por IP, 300 req/min por usuario autenticado.

## 📋 Convenciones

- Todos los identificadores (rutas, claves JSON) en **español, sin tildes** — coherente con el glosario maestro de `README.md`.
- Todos los timestamps en **ISO 8601 UTC**.
- IDs en formato **UUID v4**.
- Paginación: query params `?pagina=1&limite=20`.
- Filtros: query params explícitos (`?estado=ENTREGADO&desde=2025-01-01`).
- Respuestas de error con formato estándar:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "mensaje": "Descripción humana",
  "codigo": "PEDIDO_ZONA_INVALIDA",
  "timestamp": "2025-04-22T10:00:00Z",
  "ruta": "/api/v1/pedidos"
}
```

## 🔐 Autenticación

### `POST /autenticacion/registrar`
Registra un nuevo vendedor. `rol` solo admite `VENDEDOR` (cualquier otro valor responde `400`); los repartidores y admins los crea un administrador. El rol `CLIENTE` existe en el modelo, pero no se puede registrar: no tiene ninguna función en las apps.

**Request**:
```json
{
  "email": "vendedor@shop.com",
  "telefono": "+50255551234",
  "contrasena": "SecurePass123!",
  "nombreCompleto": "Juan Pérez",
  "rol": "VENDEDOR",
  "nombreNegocio": "Tienda Juan",
  "direccion": "Av. Siempre Viva 123",
  "latitud": 14.634915,
  "longitud": -90.506882
}
```

**Response** `201`:
```json
{
  "usuario": {
    "id": "uuid",
    "email": "vendedor@shop.com",
    "rol": "VENDEDOR",
    "estado": "PENDIENTE_VERIFICACION"
  },
  "tokenAcceso": "eyJhbG...",
  "tokenRefresco": "eyJhbG..."
}
```

### `POST /autenticacion/iniciar-sesion`
**Request**:
```json
{ "email": "vendedor@shop.com", "contrasena": "SecurePass123!" }
```

**Response** `200`:
```json
{
  "tokenAcceso": "eyJhbG...",
  "tokenRefresco": "eyJhbG...",
  "usuario": { "id": "uuid", "rol": "VENDEDOR", "nombreCompleto": "Juan Pérez" }
}
```

### `POST /autenticacion/refrescar`
```json
{ "tokenRefresco": "eyJhbG..." }
```

### `POST /autenticacion/cerrar-sesion`
Revoca el `tokenRefresco` actual.

### `POST /autenticacion/olvide-contrasena`
### `POST /autenticacion/restablecer-contrasena`

---

## 👥 Usuarios

### `GET /usuarios/yo` 🔒
Retorna el perfil del usuario autenticado.

### `PATCH /usuarios/yo` 🔒
Actualiza datos propios.

### `GET /usuarios` 🔒 `ADMIN`
Lista paginada con filtros: `?rol=REPARTIDOR&estado=ACTIVO&busqueda=juan`.

### `POST /usuarios` 🔒 `ADMIN`
Crea un usuario (típicamente repartidores o admins).

**Request (Repartidor)**:
```json
{
  "email": "repartidor1@delivery.com",
  "telefono": "+50255559999",
  "contrasena": "Rider123!",
  "nombreCompleto": "Carlos López",
  "rol": "REPARTIDOR",
  "tipoVehiculo": "MOTO",
  "placa": "P-123ABC",
  "documentoIdentidad": "1234567890101",
  "zonaIds": ["uuid-zona-a", "uuid-zona-b"]
}
```

### `GET /usuarios/:id` 🔒 `ADMIN`
### `PATCH /usuarios/:id` 🔒 `ADMIN`
### `DELETE /usuarios/:id` 🔒 `ADMIN` (borrado lógico → estado `INACTIVO`)
### `PATCH /usuarios/:id/estado` 🔒 `ADMIN`
```json
{ "estado": "SUSPENDIDO", "motivo": "Incumplimiento" }
```

> `GET /usuarios/:id` de un vendedor incluye `perfilVendedor.locales` (locales activos, el principal primero): `[{ id, nombre, direccion, latitud, longitud, esPrincipal }]`.

---

## 🏬 Locales del vendedor

Un vendedor puede tener varios **locales** (sucursales): los puntos donde el repartidor recoge sus paquetes. Siempre existe exactamente un local **principal**; `PerfilVendedor.direccion/latitud/longitud` es una copia del principal y se mantiene sincronizada en ambos sentidos (editar el local principal actualiza el perfil y `PATCH /usuarios/yo/perfil-vendedor` actualiza el local principal). Máximo 20 locales activos por vendedor. El borrado es lógico (`activo = false`).

Todos los endpoints exigen rol `VENDEDOR` (`403 SOLO_VENDEDORES` en otro caso).

### `GET /usuarios/yo/locales` 🔒 `VENDEDOR`
Locales activos, el principal primero. `zona` es la zona de cobertura que contiene el punto, o `null` si quedó fuera (por ejemplo, tras redibujar una zona).

```json
[
  {
    "id": "uuid",
    "nombre": "Local principal",
    "direccion": "Calle Ejemplo 123",
    "latitud": 13.6929,
    "longitud": -89.2182,
    "esPrincipal": true,
    "zona": { "id": "uuid", "codigo": "A", "nombre": "Zona A" },
    "creadoEn": "2026-12-08T10:00:00Z",
    "actualizadoEn": "2026-12-08T10:00:00Z"
  }
]
```

### `POST /usuarios/yo/locales` 🔒 `VENDEDOR`
```json
{ "nombre": "Sucursal Norte", "direccion": "Avenida Ejemplo 45", "latitud": 13.71, "longitud": -89.20, "esPrincipal": false }
```
`nombre` 2–60 caracteres, `direccion` 5–240. La ubicación **debe estar dentro de una zona de cobertura activa** (misma validación que el origen de un pedido). Con `esPrincipal: true` el local nuevo pasa a ser el principal. Responde `201` con el local.

### `PATCH /usuarios/yo/locales/:id` 🔒 `VENDEDOR`
Mismos campos, todos opcionales. `latitud` y `longitud` se envían juntas. `esPrincipal: true` lo convierte en principal; `esPrincipal: false` sobre el principal se rechaza (se marca otro en su lugar). Los pedidos ya creados **no cambian**: guardan una copia de la dirección del local al momento de crearse.

### `DELETE /usuarios/yo/locales/:id` 🔒 `VENDEDOR`
Responde `204`. No se puede eliminar el único local, el principal ni uno con pedidos en curso.

**Errores**:
- `400 LOCAL_FUERA_DE_COBERTURA` — el punto no cae en ninguna zona activa.
- `400 COORDENADAS_INCOMPLETAS` — llegó solo `latitud` o solo `longitud`.
- `400 LIMITE_LOCALES_ALCANZADO` — ya hay 20 locales activos.
- `400 DEBE_HABER_PRINCIPAL` — se intentó desmarcar el principal.
- `400 ULTIMO_LOCAL` — se intentó eliminar el único local.
- `400 REASIGNAR_PRINCIPAL_PRIMERO` — se intentó eliminar el principal.
- `404 LOCAL_NO_ENCONTRADO` — no existe, está inactivo o es de otro vendedor.
- `409 LOCAL_NOMBRE_DUPLICADO` — ya hay un local activo con ese nombre.
- `409 LOCAL_CON_PEDIDOS_ACTIVOS` — tiene pedidos entre `PENDIENTE_ASIGNACION` y `FALLIDO`.

---

## 🗺️ Zonas

### `GET /zonas` 🔒
Lista todas las zonas activas.

**Response**:
```json
[
  {
    "id": "uuid",
    "codigo": "A",
    "nombre": "Zona Norte",
    "poligono": [
      {"lat": 14.65, "lng": -90.51},
      {"lat": 14.67, "lng": -90.51},
      {"lat": 14.67, "lng": -90.49},
      {"lat": 14.65, "lng": -90.49}
    ],
    "latitudCentro": 14.66,
    "longitudCentro": -90.50,
    "puntoIntercambio": { "id": "uuid", "nombre": "Central Norte" },
    "cantidadRepartidores": 5
  }
]
```

### `POST /zonas` 🔒 `ADMIN`
```json
{
  "codigo": "D",
  "nombre": "Zona Sur",
  "poligono": [{"lat": 14.6, "lng": -90.5}, "..."],
  "puntoIntercambioId": "uuid"
}
```

### `GET /zonas/:id` 🔒
### `PATCH /zonas/:id` 🔒 `ADMIN`
### `DELETE /zonas/:id` 🔒 `ADMIN`

### `POST /zonas/:id/repartidores` 🔒 `ADMIN`
Define los repartidores de una zona. `repartidorIds` es la **lista completa**: los repartidores que estaban en la zona y no vienen se quitan de ella.
```json
{
  "repartidorIds": ["uuid1", "uuid2"],
  "repartidorPrimarioId": "uuid1",
  "repartidorInactivoIds": ["uuid2"]
}
```
- `repartidorInactivoIds` (opcional): repartidores de `repartidorIds` que quedan **deshabilitados** en la zona; siguen vinculados pero la asignación automática no los toma en cuenta. Si se omite, cada uno conserva su estado. El primario no puede estar deshabilitado.

**Response** `200`: `{ "asignados": 2, "quitados": 0, "inactivos": 1 }`. Errores: `400` (id inexistente, inactivo fuera de la lista, primario deshabilitado), `404` (zona).

`GET /zonas/:id/repartidores` y `GET /repartidores` incluyen `activo` por zona.

### `GET /zonas/resolver?lat=14.63&lng=-90.51` 🔒
Dado un punto, retorna la zona que lo contiene (vía `ST_Contains` PostGIS).

### `GET /zonas/:id/cobertura-vendedores` 🔒 `ADMIN`
Alimenta el mapa «Cobertura» del admin. Devuelve la zona, su punto de intercambio y **una fila por cada local activo** de cada vendedor (quien tiene una sucursal aparece dos veces), con el cálculo hecho para ese local:

```json
{
  "zona": { "id": "uuid", "codigo": "A", "nombre": "Zona A", "activa": true, "poligono": [{ "lat": 13.69, "lng": -89.21 }] },
  "puntoIntercambio": { "id": "uuid", "nombre": "Punto central", "latitud": 13.70, "longitud": -89.20 },
  "vendedores": [
    {
      "usuarioId": "uuid",
      "perfilVendedorId": "uuid",
      "localId": "uuid",
      "nombreLocal": "Sucursal Norte",
      "esPrincipal": false,
      "nombreCompleto": "Nombre de Ejemplo",
      "email": "vendedor@example.com",
      "telefono": null,
      "estado": "ACTIVO",
      "nombreNegocio": "Tienda de Ejemplo",
      "direccion": "Avenida Ejemplo 45",
      "latitud": 13.71,
      "longitud": -89.20,
      "dentroDeZona": true,
      "distanciaAlCentroMetros": 812.4
    }
  ]
}
```
`direccion`, `latitud` y `longitud` son los del local. `dentroDeZona` es `ST_Contains` contra el polígono y `distanciaAlCentroMetros` se mide al centro de la zona; el orden es primero los de dentro y, entre ellos, los más cercanos. `localId` y `nombreLocal` solo son `null` si el vendedor no tiene ningún local activo (se usa la ubicación de su perfil). Si la zona no tiene polígono, `vendedores` viene vacío. Errores: `400` (id que no es UUID), `404` (zona).

---

## 📦 Pedidos

### `POST /pedidos` 🔒 `VENDEDOR`
Crear un pedido.

**Request**:
```json
{
  "nombreCliente": "María Gómez",
  "telefonoCliente": "+50277778888",
  "emailCliente": "maria@mail.com",
  "localId": "uuid-del-local",
  "direccionDestino": "Calle 5, Zona 14",
  "latitudDestino": 14.5923,
  "longitudDestino": -90.5044,
  "notasDestino": "Casa color azul, timbre",
  "descripcionPaquete": "Ropa de mujer talla M",
  "pesoPaqueteKg": 1.5,
  "valorDeclarado": 50.00,
  "metodoPago": "CONTRA_ENTREGA",
  "montoContraEntrega": 150.00,
  "programadoPara": "2025-04-23T09:00:00Z"
}
```

> **Origen del pedido (`localId`).** El origen **siempre se toma de un local del vendedor**, nunca de lo que envíe el cliente. Si el vendedor tiene un solo local, `localId` es opcional y se usa ese. Si tiene varios, `localId` es **obligatorio** (`400 PEDIDO_LOCAL_REQUERIDO`); un id inexistente, inactivo o de otro vendedor da `400 PEDIDO_LOCAL_INVALIDO`. El pedido guarda `localId` y una copia de la dirección y coordenadas del local (`direccionOrigen`, `latitudOrigen`, `longitudOrigen`). Los campos `direccionOrigen`/`latitudOrigen`/`longitudOrigen` del cuerpo están **obsoletos**: se aceptan por compatibilidad con versiones anteriores de la app y se ignoran.
>
> `GET /pedidos/contexto-vendedor` devuelve además `locales` (misma forma que `GET /usuarios/yo/locales`) para que la app muestre el selector, y `GET /pedidos/:id` incluye `localId` y `local: { id, nombre }` (`null` en pedidos anteriores a los locales).

> **Monto a cobrar: `valorPaquete` o `montoContraEntrega` (15 dic 2026).** Con `metodoPago = CONTRA_ENTREGA` hace falta uno de los dos, **nunca ambos** (`400 PEDIDO_MONTO_DUPLICADO`):
>
> - `valorPaquete` (lo que envía la app del vendedor): el valor del producto. El backend guarda `montoContraEntrega = valorPaquete + envío que el vendedor paga al recoger` (el `costoEnvio` si se factura `POR_ENVIO`; 0 con paquete recargado), con la facturación resuelta en la misma transacción. Ejemplo: `valorPaquete: 7` y envío $3 → `montoContraEntrega: "10.00"`. El cliente paga $10, el vendedor paga $3 al recoger y se le depositan $10.
> - `montoContraEntrega` (admin, apps anteriores): el total que paga el destinatario, tal cual.
>
> `valorPaquete` con otro método de pago → `400 PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA`; cero, negativo o no numérico → `400`. No se guarda aparte: la respuesta trae `montoContraEntrega` y `costoEnvio`.

> **`programadoPara` y zona horaria.** Si el valor trae zona (`Z` o `±hh:mm`) se respeta. Si **no** la trae (`2025-04-23T00:00:00.000` o solo `2025-04-23`) se interpreta como hora de El Salvador (UTC-6), no como hora del servidor. Las apps envían el día elegido como medianoche de El Salvador (`2025-04-23T00:00:00-06:00`). Lo mismo aplica a `PATCH /pedidos/:id`.

**Response** `201`:
```json
{
  "id": "uuid",
  "codigoSeguimiento": "DEL-2025-00342",
  "estado": "PENDIENTE_ASIGNACION",
  "modoFacturacion": "PAQUETE",
  "costoEnvio": 0,
  "zonaOrigen": { "codigo": "A" },
  "zonaDestino": { "codigo": "C" },
  "creadoEn": "2025-04-22T10:12:00Z"
}
```

### `POST /pedidos/escanear-vineta` 🔒 `VENDEDOR`
«Escanear viñeta»: lee con IA (Claude, de Anthropic) la foto de una viñeta de envío y devuelve los datos del pedido para **autollenar el formulario**. **No crea ni guarda nada**: la foto se procesa en memoria y el pedido se sigue creando con `POST /pedidos`, tras revisarlo la persona.

**Body** `multipart/form-data`: campo `foto` con una imagen JPEG, PNG o WebP de hasta 8 MB. El tipo se comprueba por el contenido del archivo, no por su nombre.

**Response** `200`:
```json
{
  "campos": {
    "nombreCliente":      { "valor": "María López", "confianza": "ALTA", "estado": "OK" },
    "telefonoCliente":    { "valor": null, "confianza": null, "estado": "VACIO", "leido": "7000-123" },
    "direccionDestino":   { "valor": "Col. Escalón, casa 4", "confianza": "MEDIA", "estado": "REVISAR" },
    "urlMapasDestino":    { "valor": null, "confianza": null, "estado": "VACIO" },
    "montoContraEntrega": { "valor": "25.50", "confianza": "ALTA", "estado": "OK" },
    "notasDestino":       { "valor": null, "confianza": null, "estado": "VACIO" }
  },
  "restantesHoy": 97
}
```
- Los campos llevan los mismos nombres que `POST /pedidos`.
- `estado`: `OK` (se leyó con claridad), `REVISAR` (hay valor, pero la lectura es dudosa o el texto se recortó) o `VACIO` (no venía en la viñeta o no cumplía el formato). La app resalta los dos últimos.
- `confianza` (`ALTA` | `MEDIA` | `BAJA`) es la que declara el modelo para ese dato.
- **La normalización se hace en el servidor, no en la IA**, con las reglas de `CrearPedidoDto`: teléfono en 8 dígitos que empiezan por 2, 6 o 7 (se quita el `+503` y los separadores); enlace solo `https://maps.app.goo.gl/…`; monto mayor que 0 con dos decimales; textos sin saltos de línea y con su largo máximo. Lo que no cumple queda en `valor: null`, con lo que se leyó en `leido`.

**Errores** (todos con `codigo` y un `mensaje` listo para mostrar):
- `400 VINETA_FOTO_REQUERIDA` — falta el campo `foto`.
- `413` — la foto pesa más de 8 MB.
- `415 VINETA_FORMATO_NO_ADMITIDO` — no es JPEG, PNG ni WebP.
- `422 VINETA_ILEGIBLE` — la foto no es una viñeta, no se pudo leer o no salió ningún dato. `422 VINETA_NO_PROCESABLE` — el proveedor rechazó la imagen.
- `429 ESCANEO_VINETA_LIMITE` — más de **10 escaneos por minuto** (`motivo: "MINUTO"`) o de **100 por día** (`motivo: "DIA"`, día de El Salvador) por vendedor; incluye `reintentarEn` (ISO).
- `503 ESCANEO_VINETA_NO_DISPONIBLE` — sin `ANTHROPIC_API_KEY`, proveedor caído o sin conexión. `504 ESCANEO_VINETA_TIEMPO_AGOTADO` — el proveedor no respondió en 20 s. Estos dos no gastan el cupo diario.

Configuración: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODELO_VINETAS` (por defecto `claude-sonnet-5-5`) y `ESCANEO_VINETA_TIEMPO_MAXIMO_MS` (por defecto 20 000). El log solo registra duración y tokens de cada lectura, nunca su contenido.

### `GET /pedidos` 🔒
Lista con filtros: `?estado=ENTREGADO&zonaId=...&zonaDestinoId=...&desde=...&hasta=...&busqueda=...&vendedorId=...&repartidorId=...`

**Alcance por rol** (se aplica siempre, con cualquier combinación de filtros): `ADMIN` ve todos; `VENDEDOR`, solo los suyos; `REPARTIDOR`, solo los que tiene asignados para recoger o entregar; cualquier otro rol (p. ej. `CLIENTE`) recibe una lista vacía. `GET /pedidos/:id` y `GET /pedidos/:id/eventos` siguen la misma regla y responden `403 PEDIDO_NO_AUTORIZADO`.

Los filtros **se suman** (deben cumplirse todos). `zonaId` coincide con la zona de origen o la de destino; `busqueda`, con el código de seguimiento, el nombre o el teléfono del destinatario. `vendedorId` y `repartidorId` solo los puede usar el admin; en los demás roles se ignoran.

**Respuesta paginada**:
```json
{
  "datos": [ { "...": "Pedido" } ],
  "meta": { "pagina": 1, "limite": 20, "total": 342, "totalPaginas": 18 }
}
```

### `GET /pedidos/:id` 🔒
Retorna detalle con `eventos` (timeline) y `comprobantes`.

Incluye además los **totales que debe cobrar el repartidor**, calculados con la misma regla con la que el backend registra la caja (`src/modulos/pedidos/cobros-pedido.ts`). Las apps muestran estos campos y no calculan por su cuenta:

| Campo | Regla | A quién se cobra |
|---|---|---|
| `totalACobrarRecogida` | `costoEnvio` si `modoFacturacion = POR_ENVIO`; si no, `"0.00"` | Al vendedor, al recoger (movimiento `COBRO_RECOGIDA`) |
| `totalACobrarEntrega` | `montoContraEntrega` si `metodoPago = CONTRA_ENTREGA`; si no, `"0.00"` | Al destinatario, al entregar (movimiento `COBRO_ENTREGA`) |

Ambos son texto con dos decimales (`"19.00"`). En la entrega no se suma nada aparte: si el pedido se creó con `valorPaquete`, el envío ya va dentro de `montoContraEntrega` (por eso el vendedor lo recupera en el depósito). `valorDeclarado` no entra en ningún cobro.

### `GET /pedidos/seguimiento/:codigoSeguimiento`
**Público** (sin auth) — para que el cliente final consulte su pedido.

### `PATCH /pedidos/:id` 🔒 `VENDEDOR` o `ADMIN` (antes de asignación)

Acepta `valorPaquete` igual que `POST /pedidos`: el backend guarda `montoContraEntrega = valorPaquete + envío al recoger`, con el `modoFacturacion` y el `costoEnvio` ya guardados en el pedido. Mismas validaciones (no junto con `montoContraEntrega`; solo si el método de pago, el nuevo o el actual, es `CONTRA_ENTREGA`). El historial lo registra como cambio de «monto contra entrega».

### `POST /pedidos/:id/cancelar` 🔒
```json
{ "motivo": "Cliente canceló por teléfono" }
```

### `POST /pedidos/:id/asignar` 🔒 `ADMIN`
Asignación manual de repartidor.
```json
{ "repartidorRecogidaId": "uuid", "repartidorEntregaId": "uuid" }
```

### `POST /pedidos/asignar-automatico` 🔒 `ADMIN`
Asignación automática masiva según zonas.

### Transiciones de estado (por Repartidor) 🔒 `REPARTIDOR`

#### `POST /pedidos/:id/recoger`
```json
{
  "latitud": 14.6089,
  "longitud": -90.5132,
  "notas": "Paquete recibido en tienda"
}
```
Cambia estado a `RECOGIDO`.

#### `POST /pedidos/:id/en-transito`
```json
{
  "latitud": 14.6100,
  "longitud": -90.5150
}
```
Cambia a `EN_TRANSITO`. Solo válido desde `RECOGIDO`. Dispara la notificación `PEDIDO_EN_TRANSITO` al cliente.

#### `POST /pedidos/:id/llegar-intercambio`
```json
{
  "latitud": 14.6200,
  "longitud": -90.5200
}
```
Cambia a `EN_PUNTO_INTERCAMBIO`. Solo válido desde `EN_TRANSITO`.

#### `POST /pedidos/:id/tomar-entrega`
Un repartidor destino toma el paquete. Cambia a `EN_REPARTO`.

#### `POST /pedidos/:id/entregar`
**Multipart**: acepta foto + firma.
```
form-data:
  foto: (file)
  firma: (file, opcional)
  recibidoPor: "María Gómez"
  latitud: 14.5923
  longitud: -90.5044
  notas: "Entregado en mano"
```
Cambia a `ENTREGADO`.

#### `POST /pedidos/:id/fallar`
```json
{ "motivo": "Cliente ausente", "siguienteAccion": "REPROGRAMAR" }
```

### `GET /pedidos/:id/eventos` 🔒
Cada evento trae `tipo`: `null` en los cambios de estado, `AVISO_EN_CAMINO` / `AVISO_LLEGADA` en los avisos del repartidor al vendedor (ver `POST /repartidores/yo/aviso-recogida`) y `ENTREGA_REPROGRAMADA` cuando se cambia el día de entrega (ver «Coordinación de entrega»); en esos casos, `estado` es el que tenía el pedido en ese momento. El seguimiento público (`GET /pedidos/seguimiento/:codigo`) **no** incluye los avisos.

Timeline completo del pedido.

---

## 🚴 Repartidores

### `GET /repartidores/yo/pedidos` 🔒 `REPARTIDOR`
Pedidos asignados (filtros: `?estado=RECOGIDO`).

### `GET /repartidores/yo/recogidas-pendientes` 🔒 `REPARTIDOR`
Pedidos `ASIGNADO` que el repartidor debe recoger: los programados para hoy o antes y, además, los programados hasta `DIAS_ANTICIPACION_RECOGIDA` días después (hoy vale `1`: lo programado para mañana ya aparece hoy). Los días se cuentan en hora de El Salvador.

Cada pedido incluye `localId` y `local: { id, nombre }`, y la lista viene ordenada por vendedor y local. La app del repartidor agrupa por **tienda + local**: dos locales del mismo vendedor son dos paradas distintas de la ruta.

### `GET /repartidores/yo/entregas-pendientes` 🔒 `REPARTIDOR`
Paquetes en punto de intercambio que el repartidor debe llevar a destino.

Todas las listas de `/repartidores/yo/*` (pedidos, recogidas pendientes, entregas pendientes, activos en curso) incluyen en cada pedido `totalACobrarRecogida` y `totalACobrarEntrega` (ver `GET /pedidos/:id`).

### `POST /repartidores/yo/ubicacion` 🔒 `REPARTIDOR`
Actualiza ubicación (se llama cada N segundos).
```json
{ "latitud": 14.62, "longitud": -90.51 }
```

### `POST /repartidores/yo/aviso-recogida` 🔒 `REPARTIDOR`
Aviso del repartidor al vendedor antes de recoger en un local. **No cambia el estado de ningún pedido.**

| `tipo` | Botón en la app | Qué recibe el vendedor |
|---|---|---|
| `EN_CAMINO` | «Voy en camino» | Push normal: **Tu repartidor va en camino** — `{repartidor} va en camino a tu local por 3 paquetes.` |
| `LLEGUE` | «Ya llegué» | Push de **alarma**: **Tu repartidor ya llegó** — `{repartidor} ya llegó a tu local y te espera afuera por 3 paquetes.` |

- Vale para toda la **parada**: los pedidos `ASIGNADO` de ese repartidor en el mismo vendedor y local que `pedidoId` (lo que la app agrupa en la lista de recogidas). Se envía **una sola notificación** y queda **un evento por paquete** en su historial (`EventoPedido.tipo` = `AVISO_EN_CAMINO` | `AVISO_LLEGADA`, con hora, repartidor y ubicación).
- Si el vendedor tiene varios locales activos, el texto dice cuál: `… a tu local «Sucursal Norte» …`. Los datos del push incluyen `tipo` (`RIDER_EN_CAMINO` | `RIDER_EN_TIENDA`), `cantidadPaquetes`, `localId` y `nombreLocal`.
- El aviso `LLEGUE` lleva además `canalAndroid: "rapix_llegada_repartidor"` y `sonido: "llegada_repartidor"`: el push sale por un canal de Android con sonido largo propio y volumen de alarma, y la app del vendedor lo muestra a pantalla completa si está abierta. Una versión anterior de la app lo recibe como notificación normal.
- **Límite contra repeticiones** (en servidor, por repartidor y parada): `EN_CAMINO` una vez cada 30 min; `LLEGUE` mínimo 3 min entre avisos y máximo 3 por día (hora de El Salvador). Estos avisos **no cuentan** para la cuota general de 20 notificaciones por hora del destinatario.
- Throttle de la ruta: 30 req/min.

```json
{
  "pedidoId": "f4b7e3a1-2c4d-4e6f-8a9b-1c2d3e4f5a6b",
  "tipo": "LLEGUE",
  "latitud": 13.6929,
  "longitud": -89.2182,
  "notas": "Estoy en la entrada"
}
```
`latitud`, `longitud` y `notas` son opcionales.

**Errores**:
- `400` — `tipo` ausente o distinto de `EN_CAMINO` / `LLEGUE`; `pedidoId` no es UUID.
- `404 PEDIDO_NO_ENCONTRADO` — pedidoId inexistente.
- `403 PEDIDO_NO_ASIGNADO_A_ESTE_RIDER` — el pedido está asignado a otro rider.
- `409 PEDIDO_ESTADO_INVALIDO` — el pedido no está en `ASIGNADO`.
- `429 AVISO_RECOGIDA_LIMITE` — límite contra repeticiones. Incluye `mensaje` (para mostrar al repartidor), `motivo` (`ESPERA` | `MAXIMO_DIARIO`) y `reintentarEn` (ISO; `null` si ya no quedan avisos hoy).
- `429` (sin `codigo`) — throttle de la ruta excedido.

**Response** `200`:
```json
{
  "tipo": "LLEGUE",
  "pedidoId": "f4b7e3a1-2c4d-4e6f-8a9b-1c2d3e4f5a6b",
  "vendedorId": "uuid",
  "pedidos": 3,
  "notificacionId": "uuid",
  "estadoNotificacion": "ENVIADO",
  "proximoPermitidoEn": "2026-12-09T16:03:00.000Z",
  "restantesHoy": 2
}
```
`pedidos` son los paquetes de la parada. `proximoPermitidoEn` es `null` si ya no quedan avisos hoy; `restantesHoy` es `null` si ese tipo no tiene tope diario (`EN_CAMINO`).

#### `POST /repartidores/yo/aviso-llegada-tienda` (obsoleto)
Alias de `aviso-recogida` con `tipo: "LLEGUE"` (mismo cuerpo sin `tipo`, mismos límites y respuesta). Se conserva para versiones anteriores de la app del repartidor.

### `PATCH /repartidores/yo/disponibilidad` 🔒 `REPARTIDOR`
```json
{ "disponible": false }
```

### `GET /repartidores` 🔒 `ADMIN`
### `GET /repartidores/:id/ubicacion` 🔒 `ADMIN`
### `GET /repartidores/:id/desempeno` 🔒 `ADMIN`

---

## 💳 Paquetes Recargados

### `GET /paquetes-recargados/disponibles` 🔒
Lista de paquetes disponibles para comprar (tarifas).

### `POST /paquetes-recargados/comprar` 🔒 `VENDEDOR`
```json
{ "reglaTarifaId": "uuid", "metodoPago": "TRANSFERENCIA" }
```

### `GET /paquetes-recargados/yo` 🔒 `VENDEDOR`
Paquetes del vendedor.

### `GET /paquetes-recargados/yo/saldo` 🔒 `VENDEDOR`
```json
{ "saldoRecargado": 87, "paquetesActivos": 1 }
```

### `GET /paquetes-recargados` 🔒 `ADMIN`
### `PATCH /paquetes-recargados/:id` 🔒 `ADMIN`

---

## 💰 Cierre Financiero

### `GET /cierres-financieros/yo/hoy` 🔒 `REPARTIDOR`
Resumen del día en curso (monto esperado y pedidos contra entrega).

**Response**:
```json
{
  "fechaCierre": "2025-04-22",
  "montoEsperado": 1250.00,
  "cantidadPedidosEntregados": 12,
  "pedidosContraEntrega": [ { "id": "uuid", "codigoSeguimiento": "...", "montoContraEntrega": 150.00 } ]
}
```

### `POST /cierres-financieros` 🔒 `REPARTIDOR`
**Multipart** (subir foto del comprobante).
```
form-data:
  montoReportado: 1250.00
  comprobanteFoto: (file)
  notas: "Depósito en banco X, ref 998877"
```

### `GET /cierres-financieros` 🔒 `ADMIN`
Filtros: `?estado=PENDIENTE_REVISION&desde=...&hasta=...&repartidorId=...`

### `GET /cierres-financieros/:id` 🔒 `ADMIN` / `REPARTIDOR` (si es suyo)

### `POST /cierres-financieros/:id/aprobar` 🔒 `ADMIN`
### `POST /cierres-financieros/:id/rechazar` 🔒 `ADMIN`
```json
{ "motivo": "Monto no coincide con comprobante" }
```

---

## 📊 Reportes

### `GET /reportes/resumen-pedidos` 🔒 `ADMIN`
`?desde=2025-04-01&hasta=2025-04-30&agruparPor=zona|vendedor|repartidor|dia`

### `GET /reportes/desempeno-repartidores` 🔒 `ADMIN`
### `GET /reportes/financiero` 🔒 `ADMIN`
### `GET /reportes/exportar` 🔒 `ADMIN`
`?tipo=pedidos&formato=csv|xlsx`

---

## 💬 Coordinación de entrega (WhatsApp Cloud API)

Conversación con el destinatario para confirmar el lugar y el día de entrega. Solo actúa si `COORDINACION_ENTREGA_CANAL=cloud-api`. Detalle del módulo: `backend/src/modulos/coordinacion-entrega/README.md`.

### `GET /whatsapp-cloud/webhook` (público)
Verificación de Meta. Con `hub.mode=subscribe` y `hub.verify_token` igual a `WHATSAPP_WEBHOOK_VERIFY_TOKEN` responde `200` con el texto de `hub.challenge`; si no, `403 WEBHOOK_VERIFICACION_INVALIDA`.

### `POST /whatsapp-cloud/webhook` (público)
Mensajes entrantes y estados de envío. Exige la cabecera `X-Hub-Signature-256` (`sha256=` + HMAC-SHA256 del cuerpo crudo con `WHATSAPP_APP_SECRET`); sin firma válida, `403 WEBHOOK_FIRMA_INVALIDA`. Responde `200 { "recibido": true }` y procesa después. Un mensaje repetido (mismo id de WhatsApp) no se procesa dos veces.

### `GET /coordinacion-entrega` 🔒 `ADMIN`
`?estado=ESCALADA&pagina=1&limite=20`. Primero las conversaciones que esperan a un agente (`ESCALADA`), luego las abiertas y al final las cerradas.

```json
{
  "datos": [
    {
      "id": "uuid",
      "telefono": "50320000100",
      "nombreDestinatario": "…",
      "estado": "ESCALADA",
      "motivoEscalada": "PIDE_PERSONA",
      "ventanaHasta": "2026-12-11T15:00:00.000Z",
      "ventanaAbierta": true,
      "cerradoEn": null,
      "creadoEn": "…",
      "actualizadoEn": "…",
      "pedidos": [{ "id": "uuid", "codigoSeguimiento": "DEL-2026-00001" }],
      "ultimoMensaje": { "direccion": "ENTRANTE", "texto": "…", "creadoEn": "…" }
    }
  ],
  "meta": { "total": 1, "pagina": 1, "limite": 20, "totalPaginas": 1 },
  "totalesPorEstado": { "ESCALADA": 1, "CONFIRMADA": 12 }
}
```

Estados: `SALUDO_ENVIADO`, `ESPERANDO_UBICACION`, `ESPERANDO_DISPONIBILIDAD`, `ESPERANDO_NUEVA_FECHA`, `CONFIRMANDO_FECHA` (abiertos); `CONFIRMADA`, `REPROGRAMADA`, `SIN_RESPUESTA`, `NO_CONTACTABLE`, `BAJA` (cerrados); `ESCALADA` (abierto hasta que un agente lo resuelve).

### `GET /coordinacion-entrega/:hiloId` 🔒 `ADMIN`
La conversación completa: los datos del listado más `destinatarioDeBaja`, `pedidos` (con `estado`, `direccionDestino`, `entregaConfirmada`, `notaRider`, `entregaReprogramadaPara`, `franjaEntrega`, `notasCambioEntrega`, `vendedor.nombreNegocio`) y `mensajes` (`direccion`, `autor`: `BOT` | `DESTINATARIO` | `AGENTE`, `tipo`, `texto`, `estadoEnvio`: `SIMULADO` | `ENVIADO` | `ENTREGADO` | `LEIDO` | `FALLIDO`, `errorEnvio`, `intencion`).

### `GET /coordinacion-entrega/pedidos/:pedidoId` 🔒 `ADMIN`
La conversación de un pedido, con la misma forma. `404` si el pedido no tiene.

### `POST /coordinacion-entrega/pedidos/:pedidoId/iniciar` 🔒 `ADMIN`
Inicia a mano la coordinación de un pedido que aún no la tiene. Responde `200 { "resultado": … }` con `INICIADA`, `AGREGADO_A_HILO`, `YA_INICIADA`, `CANAL_APAGADO`, `PEDIDO_NO_EXISTE`, `SIN_CONSENTIMIENTO`, `TELEFONO_INVALIDO` o `DESTINATARIO_DE_BAJA`. Respeta los interruptores del panel: `409 COORDINACION_PAUSADA` si WhatsApp general está apagado y `409 VENDEDOR_PAUSADO` si está apagado para el vendedor del pedido, con `mensaje` para mostrar.

### `POST /coordinacion-entrega/:hiloId/mensajes` 🔒 `ADMIN`
```json
{ "texto": "Hola, le escribe una persona de Rapix…" }
```
El agente escribe al destinatario (máximo 1000 caracteres). La conversación pasa a `ESCALADA` (motivo `TOMADA_POR_AGENTE`) y el bot deja de responder. `409 VENTANA_CERRADA` si pasaron más de 24 h desde el último mensaje del destinatario; `409 DESTINATARIO_DE_BAJA` si pidió la baja.

### `POST /coordinacion-entrega/:hiloId/resolver` 🔒 `ADMIN`
```json
{ "resultado": "REPROGRAMADA", "dia": "2026-12-11", "franja": "TARDE", "notas": "Trabaja hasta tarde" }
```
Cierra una conversación abierta. `resultado`: `CONFIRMADA` (recibe hoy), `REPROGRAMADA` (requiere `dia` y `franja`) o `SIN_RESPUESTA`. Aplica a los pedidos el mismo efecto que si lo hubiera acordado el bot. `409 HILO_YA_CERRADO`, `409 HILO_OCUPADO` (se está procesando un mensaje; reintentar), `400 FECHA_NO_VALIDA`.

### `PUT /coordinacion-entrega/pedidos/:pedidoId/reprogramacion` 🔒 `ADMIN`
```json
{ "dia": "2026-12-11", "franja": "MANANA", "notas": "Pidió por teléfono" }
```
Reprograma a mano la entrega, con o sin conversación. El día debe ser posterior a hoy (hora de El Salvador) y no domingo: `400 FECHA_NO_VALIDA` con `motivo`. `409 PEDIDO_SIN_ENTREGA_PENDIENTE` si el pedido ya está entregado, cancelado, fallido o devuelto. Deja un evento `ENTREGA_REPROGRAMADA` en el historial y avisa al repartidor de entrega si ya está asignado. No se le escribe al destinatario.

### `DELETE /coordinacion-entrega/pedidos/:pedidoId/reprogramacion` 🔒 `ADMIN`
Quita la reprogramación; el paquete vuelve a la ruta normal. `409 PEDIDO_SIN_REPROGRAMACION`.

### `GET /coordinacion-entrega/bajas` 🔒 `ADMIN`
Teléfonos que respondieron BAJA: `[{ "id", "telefono", "registradaEn" }]`.

### `DELETE /coordinacion-entrega/bajas/:bajaId` 🔒 `ADMIN`
Revierte una baja (solo a petición expresa de esa persona). `404 BAJA_NO_ENCONTRADA`.

### `POST /coordinacion-entrega/vencimientos/procesar` 🔒 `ADMIN`
Envía ahora los recordatorios y cierres que tocan (lo mismo que la tarea programada de cada minuto). Responde `{ "recordatorios": 0, "cerrados": 0, "retomados": 0 }`. Con WhatsApp general apagado, los recordatorios se marcan como hechos sin enviarse y no cuentan.

### Interruptores y aviso por Telegram (W2)

Cada cambio queda en el registro de auditoría (`COORDINACION_WHATSAPP_GENERAL`, `COORDINACION_TELEGRAM_GENERAL`, `COORDINACION_WHATSAPP_VENDEDOR`) solo si el valor cambió. `ultimoCambio` es el último registro de esa acción, o `null`.

### `GET /coordinacion-entrega/ajustes` 🔒 `ADMIN`
```json
{
  "whatsappActivo": true,
  "telegramActivo": true,
  "canalServidor": "cloud-api",
  "telegramConfigurado": false,
  "ultimoCambio": {
    "whatsappActivo": { "usuario": "Admin de Prueba", "fecha": "2026-12-12T04:43:37.350Z" },
    "telegramActivo": null
  }
}
```
`canalServidor` es el valor de `COORDINACION_ENTREGA_CANAL`; `telegramConfigurado`, si el servidor tiene `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`.

### `PATCH /coordinacion-entrega/ajustes` 🔒 `ADMIN`
```json
{ "whatsappActivo": false }
```
`whatsappActivo` y `telegramActivo` son opcionales, pero hace falta al menos uno: si no, `400 SIN_CAMBIOS`. Un valor que no sea booleano, `400` de validación. Responde lo mismo que el `GET`.

### `POST /coordinacion-entrega/ajustes/telegram/prueba` 🔒 `ADMIN`
Envía al grupo del equipo «✅ Prueba de avisos de Rapix: el bot y el grupo están bien configurados.», aunque los avisos estén apagados. Responde `200` con `{ "enviado": true }` o `{ "enviado": false, "motivo": "SIMULADO" | "SIN_CONFIGURAR" | "ERROR" }` (`SIMULADO` con `MODO_SALIENTE=dry-run`).

### `GET /coordinacion-entrega/vendedores/:usuarioId` 🔒 `ADMIN`
Con el id del **usuario** vendedor (el que maneja «Usuarios»):
```json
{
  "activa": true,
  "consentimiento": { "autorizado": true, "autorizadoEn": "2026-12-09T20:00:00.000Z" },
  "ultimoCambio": { "usuario": "Admin de Prueba", "fecha": "2026-12-12T04:43:44.620Z" }
}
```
`consentimiento` es la declaración del vendedor (`PUT /vendedores/yo/consentimiento-whatsapp`) y no la cambia este interruptor. `404 PERFIL_VENDEDOR_NO_ENCONTRADO` si el usuario no es vendedor; `400` si el id no es un UUID.

### `PATCH /coordinacion-entrega/vendedores/:usuarioId` 🔒 `ADMIN`
```json
{ "activa": false }
```
Apaga o enciende la coordinación por WhatsApp de ese vendedor (solo afecta a sus paquetes nuevos). Responde lo mismo que el `GET`.

### `GET /vendedores/yo/consentimiento-whatsapp` 🔒 `VENDEDOR`
```json
{ "autorizado": true, "autorizadoEn": "2026-12-09T20:00:00.000Z" }
```

### `PUT /vendedores/yo/consentimiento-whatsapp` 🔒 `VENDEDOR`
```json
{ "autorizado": true }
```
El vendedor declara que sus clientes aceptan que Rapix les escriba por WhatsApp para coordinar la entrega (`false` retira la declaración). Sin ella no se abre ninguna conversación para sus pedidos.

### Campos nuevos en las respuestas de pedidos
`GET /pedidos`, `GET /pedidos/:id` y los listados del repartidor (`/repartidores/yo/…`) incluyen `entregaReprogramadaPara` (día), `franjaEntrega` (`MANANA` | `TARDE`), `notasCambioEntrega` y `noEntregarHoy` (`true` si la entrega se pasó a un día posterior a hoy; lo calcula el servidor).

---

## 🔔 Notificaciones

### `GET /notificaciones/yo` 🔒
### `PATCH /notificaciones/:id/leida` 🔒
### `POST /tokens-dispositivo` 🔒
Registra token FCM del dispositivo.
```json
{ "token": "fcm_token", "plataforma": "android" }
```
### `DELETE /tokens-dispositivo/:token` 🔒

---

## 🗺️ Mapbox (proxy)

### `GET /mapas/geocodificar?q=direccion` 🔒
Proxy a Mapbox Geocoding (evita exponer la API key).

### `POST /mapas/optimizar-ruta` 🔒 `REPARTIDOR` / `ADMIN`
Ordena las paradas de un repartidor y devuelve el trazado por calles. El primer punto es el **punto de partida** (la ubicación del repartidor); el resto son paradas en cualquier orden. El final de la ruta es libre. Entre 2 y 50 puntos.

```json
{
  "puntos": [
    {"latitud": 13.7262, "longitud": -89.2010},
    {"latitud": 13.7030, "longitud": -89.2360},
    {"latitud": 13.7100, "longitud": -89.1900}
  ]
}
```
**Response** `200`:
```json
{
  "geometriaPolyline": "encoded-polyline (precisión 5)",
  "distanciaMetros": 8420,
  "duracionSegundos": 1320,
  "ordenWaypoints": [0, 2, 1],
  "tramos": [
    {"distanciaMetros": 3100, "duracionSegundos": 480},
    {"distanciaMetros": 5320, "duracionSegundos": 840}
  ],
  "aproximada": false,
  "metodoOrden": "MAPBOX"
}
```
- `ordenWaypoints`: orden de visita como índices de `puntos`; siempre empieza en `0`.
- `tramos[i]`: tramo entre `ordenWaypoints[i]` y `ordenWaypoints[i+1]`.
- `metodoOrden`: `MAPBOX` (hasta 12 puntos: Mapbox Optimization, con tiempos reales de conducción) o `CERCANIA` (más de 12 puntos: «más cercano primero» mejorado con 2-opt; el trazado se pide a Mapbox Directions por bloques de 25 puntos).
- `aproximada: true`: no se pudo obtener el trazado por calles (Mapbox no disponible, `MAPBOX_TOKEN` sin configurar o límite diario del usuario alcanzado). El orden es por cercanía, la geometría une las paradas en línea recta y las cifras son estimadas. **Nunca responde error por un fallo de Mapbox.**
- Caché en Redis de 10 min por conjunto de puntos (el punto de partida se redondea a ~11 m).
- Límite: `MAPAS_LIMITE_DIARIO_POR_USUARIO` (300 por defecto) cálculos con Mapbox por usuario y día; además, 60 peticiones por minuto.
- Uso real: contadores diarios en Redis `mapas:llamadas:<AAAA-MM-DD>:optimizacion` y `mapas:llamadas:<AAAA-MM-DD>:direcciones`.
- Errores: `400` (menos de 2 o más de 50 puntos, coordenadas inválidas), `401`, `403`.

---

## 🩺 Health & Meta

### `GET /salud`
```json
{ "estado": "ok", "tiempoActividad": 12345, "bd": "ok", "redis": "ok" }
```

### `GET /version`
```json
{ "version": "1.4.0", "commit": "abc123" }
```

---

## ⚙️ Configuración

### `GET /configuracion/version-app/:aplicacion`
Público. Versión mínima requerida de una app móvil (`aplicacion`: `CLIENTES` | `REPARTIDORES`). Si nunca se ha configurado responde `0.0.0` (no bloquea). Las apps lo consultan en el splash: si la versión instalada es menor, muestran pantalla bloqueante con enlace a Play Store.
```json
{ "aplicacion": "CLIENTES", "versionMinima": "1.0.2" }
```

### `PATCH /configuracion/version-app/:aplicacion` 🔒 `ADMIN`
Actualiza (upsert) la versión mínima. Subirla solo cuando la nueva versión ya esté disponible al 100% en Play Store.
```json
{ "versionMinima": "1.0.2" }
```

---

## 📑 Resumen de Endpoints por Rol

| Rol | Endpoints principales |
|-----|----------------------|
| **Público** | `/autenticacion/*`, `/pedidos/seguimiento/:codigo`, `/salud`, `/configuracion/version-app/:aplicacion` (GET), `/whatsapp-cloud/webhook` (firmado por Meta) |
| **VENDEDOR** | Crear/consultar pedidos, paquetes recargados, reportes propios |
| **REPARTIDOR** | Flujo de recolección/entrega, cierre financiero, ubicación |
| **ADMIN** | Gestión total |

## 🔧 Códigos de Error Comunes

| Código | Significado |
|--------|-------------|
| `AUTH_CREDENCIALES_INVALIDAS` | Email/clave incorrectos |
| `AUTH_TOKEN_EXPIRADO` | Token de acceso expiró |
| `USUARIO_NO_ENCONTRADO` | Usuario inexistente |
| `PEDIDO_NO_ENCONTRADO` | Pedido inexistente |
| `PEDIDO_TRANSICION_INVALIDA` | Cambio de estado no permitido |
| `PEDIDO_ZONA_INVALIDA` | Coordenadas fuera de zonas |
| `PAQUETE_SIN_SALDO` | Sin envíos recargados disponibles |
| `CIERRE_YA_EXISTE` | Ya existe cierre para esta fecha |
| `REPARTIDOR_NO_DISPONIBLE` | Repartidor no disponible |

---

> Ver [`MODELOS_DE_DATOS.md`](./MODELOS_DE_DATOS.md) para los DTOs completos.
