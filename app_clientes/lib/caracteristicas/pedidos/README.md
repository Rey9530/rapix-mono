# Característica `pedidos` (app del vendedor)

Pantallas y orquestación cliente de Flutter para que un VENDEDOR pueda crear,
listar, ver detalle y seguir el ciclo de vida de sus pedidos. Consume el
módulo backend [`pedidos`](../../../../backend/src/modulos/pedidos/README.md)
del repositorio.

> Stack: Flutter, `flutter_riverpod` (state management), `go_router`
> (navegación), `dio` (HTTP), `image_picker` (foto del paquete), `intl`
> (formato de fechas y moneda en `es`).

---

## Archivos

```
app_clientes/lib/caracteristicas/pedidos/
├── README.md                       ← este archivo
├── crear_pedido_pantalla.dart      ← formulario de creación
├── pedido_detalle_pantalla.dart    ← detalle + timeline
├── pedidos_listado_pantalla.dart   ← listado paginado del vendedor
├── pedidos_listado_controlador.dart← provider de listado
├── mapa_pedido_pantalla.dart       ← mapa estático del pedido
└── mapa_seguimiento_vivo.dart      ← seguimiento en vivo del rider
```

Repositorio y modelos:

```
app_clientes/lib/datos/repositorios/pedidos_repositorio.dart
app_clientes/lib/datos/modelos/pedido.dart
```

---

## Flujo de creación de pedido (mayo 2026)

### Diagrama de secuencia

```
Usuario          CrearPedidoPantalla     Riverpod                Backend
  │                     │                   │                       │
  │  abre pantalla      │                   │                       │
  │ ──────────────────► │                   │                       │
  │                     │ initState()       │                       │
  │                     │ _fechaEntrega =   │                       │
  │                     │   DateTime.now()  │                       │
  │                     │                   │                       │
  │                     │ build()           │                       │
  │                     │ ref.watch(        │                       │
  │                     │  contextoVendedor)│                       │
  │                     │ ─────────────────►│ GET /pedidos/         │
  │                     │                   │     contexto-vendedor │
  │                     │ ref.watch(        │ GET /pedidos/         │
  │                     │  previewCostoEnvio│     preview-costo-    │
  │                     │ ) ───────────────►│         envio         │
  │                     │                   │                       │
  │                     │ ◄────────────── 200 con costoEnvio/fuente │
  │                     │                                           │
  │ rellena formulario  │                                           │
  │ y pulsa             │                                           │
  │ "Crear pedido"      │                                           │
  │ ──────────────────► │                                           │
  │                     │ _enviar()                                 │
  │                     │  ├─ validate() form                       │
  │                     │  ├─ _resolverContextoVendedor()           │
  │                     │  │  (espera el provider si está loading)  │
  │                     │  ├─ leer preview en cache                 │
  │                     │  └─ _mostrarConfirmacion(...) → AlertDialog
  │                     │                                           │
  │ cancela / confirma  │                                           │
  │ ──────────────────► │                                           │
  │                     │ si cancela → return                       │
  │                     │ si confirma:                              │
  │                     │ ─────────────────────► POST /pedidos      │
  │                     │                       (multipart con foto)│
  │                     │ ◄──────────────────── 201 con id          │
  │                     │ context.go('/pedidos/$id')                │
```

### Componentes

#### `crear_pedido_pantalla.dart`

Pantalla `ConsumerStatefulWidget`. Su estado interno (`_CrearPedidoPantallaEstado`)
es la única fuente de verdad para los datos del formulario; el costo de envío
y el contexto del vendedor viven en Riverpod (`FutureProvider.autoDispose`).

**Estado relevante:**
- `_formulario`: `GlobalKey<FormState>` para validar.
- Controllers para nombre, teléfono, dirección destino, URL Maps, descripción,
  monto contra entrega, notas destino.
- `_metodoPago: String` (`'CONTRA_ENTREGA'` por defecto).
- `_foto: XFile?` (opcional, vía `image_picker`).
- **`_fechaEntrega: DateTime`** (no nullable). Inicializada con
  `DateTime.now()` en `initState`. La elección posterior se hace con
  `showDatePicker(firstDate: hoy, lastDate: hoy + 365 días, locale: 'es')`.
- `_latDestino`, `_lngDestino`: opcionales, se llenan al elegir desde el
  buscador de direcciones (`_BuscadorDireccion` interno usa
  `geocodingRepositorioProvider`).
- `_direccionElegidaDelBuscador`: marca para invalidar coordenadas si el
  usuario edita la dirección a mano.

**Sub-widgets internos:**
- `_SeccionNumerada` — agrupa los campos en 3 bloques (CLIENTE / DESTINO / PAQUETE).
- `_CampoFormulario` — campo de texto con etiqueta superior, icono y validador.
- `_BuscadorDireccion` — `ConsumerStatefulWidget` con debounce 400ms que
  consulta `geocodingRepositorioProvider` y devuelve dirección + lat/lng.
- `_FilaFechaEntrega` — fila tappable con la fecha formateada
  (`DateFormat('EEEE d MMM y', 'es')`). **No tiene botón de limpiar**: la
  fecha siempre tiene un valor.
- `_BarraInferiorCrear` (`ConsumerWidget`) — la barra inferior con costo
  dinámico y botón "Crear pedido".
- `ResumenCobro` (`desglose_cobro.dart`) — dentro de la barra y en el diálogo
  de confirmación. Muestra «Paquete $7.00», «Envío + $3.00» y, tras una línea,
  **«Total a cobrar a tu cliente $10.00»**. Con paquete recargado
  (`debeMostrarse == false`) el envío dice «Incluido en tu paquete» y el total
  es el valor del paquete. Mientras carga, el envío dice «Calculando…»; si
  falla, «No disponible» y el total «Se calcula al crear». Usa
  `preview.valueOrNull` (en Riverpod 2, `AsyncError.value` relanza el error).
  Montos con `formatoDinero` (`NumberFormat.currency(locale: 'en_US', symbol: '$')`).

#### Valor del paquete + envío = total (15 dic 2026)

El vendedor escribe en **«VALOR DEL PAQUETE»** lo que vale su producto (ayuda:
«Lo que vale tu producto. El envío se suma solo.»). La app manda
`valorPaquete` y el **backend** guarda `montoContraEntrega = valor + envío que
el vendedor paga al recoger`. Ejemplo: paquete $7, envío $3 → el repartidor
cobra $10 al cliente; el vendedor paga $3 al recoger y se le depositan $10.
La suma que se ve en pantalla es solo informativa: el monto real lo calcula el
backend con la facturación vigente. Antes del diálogo, `_enviar()` vuelve a
pedir `previewCostoEnvioProvider` para mostrar el costo actual.

Si se escanea una viñeta con monto, se pone en «Valor del paquete» con el
aviso ámbar «La viñeta dice cobrar $X. Aquí va solo el valor del paquete: el
envío se suma aparte.» (`avisoDeCampo` en `escaneo_vineta/escaneo_vineta.dart`),
porque la viñeta suele traer el total.

En el detalle (`pedido_detalle_pantalla.dart`), `_SeccionDesglose` muestra
PAQUETE, ENVÍO (LO PAGAS TÚ AL RECOGER) y TOTAL A COBRAR A TU CLIENTE. El
valor del paquete sale de `Pedido.valorPaquete` (`montoContraEntrega` menos
`envioAlRecoger`). `_EditorPago` se precarga con ese valor, muestra «+ envío
$3.00 = Total a cobrar a tu cliente $10.00» en vivo y guarda `valorPaquete`.

#### Resolución del contexto del vendedor

El método `_resolverContextoVendedor()` evita una race condition al iniciar:
si el provider aún está cargando cuando el usuario pulsa "Crear pedido",
espera la `future` antes de continuar. Si la carga falló, devuelve `null` y
el caller muestra un `SnackBar` con acción **"Reintentar"** que invalida el
provider:

```dart
Future<ContextoVendedor?> _resolverContextoVendedor() async {
  var asincrono = ref.read(contextoVendedorProvider);
  if (asincrono.isLoading) {
    try {
      await ref.read(contextoVendedorProvider.future);
      asincrono = ref.read(contextoVendedorProvider);
    } catch (_) {
      return null;
    }
  }
  return asincrono.value;
}
```

Después se valida `ctx.tieneUbicacion` para asegurar que el vendedor tiene
dirección y coordenadas configuradas. Si no, se muestra un snack pidiéndole
actualizar el perfil — la pantalla **no** revienta porque el backend devuelve
`200 + tieneUbicacion:false` en lugar de un 400.

#### Diálogo de confirmación

`_mostrarConfirmacion()` arma un `AlertDialog` modal con:
- Título "¿Confirmar pedido?"
- Mensaje "¿Estás seguro de que los datos del pedido son correctos?"
- Filas de resumen: Sale de, Cliente, Dirección, Fecha de entrega y, si es
  CONTRA_ENTREGA, el mismo `ResumenCobro` de la barra (paquete + envío = total).
- Acciones: `TextButton("Cancelar")` y `FilledButton("Sí, crear pedido")`.

Estilo alineado con los otros diálogos del proyecto
(`perfil_pantalla.dart:814-840`, `paquetes_tienda_pantalla.dart:57-76`).

#### Nota informativa del envío

Debajo del total aparece una nota ámbar cuando el envío se suma (se factura
por envío y el costo ya cargó):

> "El envío ($3.00) se lo pagas al repartidor al recoger. Se lo cobramos a tu
> cliente y te vuelve en tu depósito."

Cuando el método de pago no es CONTRA_ENTREGA o el vendedor tiene paquete
activo (no se cobra al entregar), el banner desaparece.

---

## Repositorio (`pedidos_repositorio.dart`)

Clases publicadas:

| Clase | Uso |
|---|---|
| `CrearPedidoEntrada` | Entrada del POST. `programadoPara: DateTime` **required** (no nullable). `aCamposMultipart()` lo serializa con `.toIso8601String()` siempre. |
| `ActualizarPedidoEntrada` | Body del PATCH `/pedidos/:id`. |
| `FiltrosListadoPedidos` | Query params del GET `/pedidos`. |
| **`PreviewCostoEnvio`** | Respuesta de `previewCostoEnvio()`. Campos `modoFacturacion`, `costoEnvio`, `fuente`. Getter `debeMostrarse => fuente != 'PAQUETE'`. |
| **`ContextoVendedor`** | Respuesta de `obtenerContextoVendedor()`. Campos `tieneUbicacion`, `vendedorId?`, `nombreNegocio?`, `direccion?`, `latitud?`, `longitud?`, `urlLogo?`. |

Métodos del repo:

```dart
class PedidosRepositorio {
  Future<Pedido> crear(CrearPedidoEntrada entrada);
  Future<List<Pedido>> listarMios({FiltrosListadoPedidos? filtros});
  Future<Pedido> actualizar(String id, ActualizarPedidoEntrada entrada);
  Future<Pedido> obtenerPorId(String id);
  Future<Pedido> obtenerPorCodigoPublico(String codigo);   // público

  Future<PreviewCostoEnvio>  previewCostoEnvio();          // nuevo
  Future<ContextoVendedor>   obtenerContextoVendedor();    // nuevo
}
```

Providers Riverpod en el mismo archivo:

```dart
final pedidosRepositorioProvider = Provider<PedidosRepositorio>((ref) {
  return PedidosRepositorio(ref.watch(dioClienteProvider));
});

final previewCostoEnvioProvider =
    FutureProvider.autoDispose<PreviewCostoEnvio>((ref) async {
  return ref.watch(pedidosRepositorioProvider).previewCostoEnvio();
});

final contextoVendedorProvider =
    FutureProvider.autoDispose<ContextoVendedor>((ref) async {
  return ref.watch(pedidosRepositorioProvider).obtenerContextoVendedor();
});
```

Ambos providers son `autoDispose`: se cargan al entrar a la pantalla de
creación y se liberan al salir. Si se necesita refrescar (p. ej. tras un
cambio de paquete o regla), usar `ref.invalidate(...)`.

---

## Reglas de negocio que reflejamos en el cliente

- **Fecha obligatoria**: se pre-llena con hoy y se hace required en el DTO
  cliente. El backend también la exige (`@IsDateString() @IsNotEmpty()`), así
  que aunque alguien envíe el POST manualmente, falla con 400.
- **Costo de envío lo calcula el backend**, nunca el cliente. La UI solo
  refleja lo que devuelve `GET /pedidos/preview-costo-envio` y lo que viene
  embebido en el `Pedido` ya creado (`costoEnvio`).
- **Confirmación previa al POST**: una vez el usuario confirma en el
  `AlertDialog`, el botón "Crear pedido" entra en estado `_enviando = true`
  y queda deshabilitado hasta que la petición termina (éxito o error).
- **Manejo de errores del backend** (`_mensajeError`):
  - `PEDIDO_ZONA_INVALIDA` / `PEDIDO_ZONA_INVALIDA_DESTINO` → "La dirección
    de destino está fuera de la zona de cobertura".
  - `PEDIDO_URL_MAPAS_INVALIDA` → "No se pudo leer la ubicación desde la URL
    de Google Maps. Verifica el enlace."
  - Fallback: muestra `mensaje` del backend o "No se pudo crear el pedido.
    Intenta de nuevo."

---

## Verificación manual

Desde `app_clientes/`:

```bash
flutter pub get
flutter analyze lib/caracteristicas/pedidos lib/datos/repositorios
flutter run -d <emulador o dispositivo>
```

Lista de casos a probar:

| Caso | Setup | Esperado |
|---|---|---|
| Valor del paquete $7, envío $3 | seed default | Barra y diálogo: «Paquete $7.00», «Envío + $3.00», «Total a cobrar a tu cliente $10.00». El pedido se guarda con `montoContraEntrega` 10.00. |
| Vendedor con paquete activo | crearle un `PaqueteRecargado` desde admin | Envío «Incluido en tu paquete», total = valor del paquete, sin nota ámbar. |
| Vendedor sin paquete con regla vigente | seed default | El envío muestra el precio de la última regla creada. |
| Vendedor sin paquete sin regla | desactivar reglas POR_ENVIO desde admin | El envío muestra "$3.00" (fallback). |
| Método PREPAGADO | seleccionar Prepagado en la UI | Desaparecen el campo «Valor del paquete», el resumen y la nota. |
| Editar pago en el detalle | pedido con paquete $7, cambiar a 8 | «+ envío $3.00 = Total a cobrar a tu cliente $11.00»; al guardar, el desglose muestra $8 + $3 = $11. |
| Botón "Crear pedido" sin completar | dejar nombre vacío | El formulario muestra los errores en línea y no envía. |
| Cancelar el AlertDialog | pulsar "Cancelar" | No se hace POST, el botón vuelve a estar disponible. |
| Confirmar el AlertDialog | pulsar "Sí, crear pedido" | POST con `programadoPara` = la fecha elegida; al éxito navega a `/pedidos/$id`. |
| Backend caído al abrir la pantalla | apagar el backend | Aparece snack "No pudimos verificar los datos de tu tienda." con acción "Reintentar" que reintenta el `contextoVendedorProvider`. |

---

## Convenciones del repo

Este archivo se llama `README.md` (no `CLAUDE.md`) por la regla del
[`CLAUDE.md` raíz](../../../../CLAUDE.md): solo el archivo de la raíz se
llama `CLAUDE.md`; cualquier doc dentro de una carpeta se llama `README.md`
para que tanto Claude Code como Gemini y otros agentes lo carguen igual.

Identificadores en español sin tildes (`ContextoVendedor`, no
`ContextoVendédor`). Strings de UI **sí** llevan tildes (`"Av. Reforma"`).
