# Coordinación de entrega (W1 y W2)

Conversación por **WhatsApp Cloud API** con el destinatario de un paquete para confirmar el lugar de entrega y si puede recibirlo hoy, o acordar otro día. Diseño aprobado en [`docs/DISENOS_FASE_4.md`](../../../../docs/DISENOS_FASE_4.md) (secciones W1 y W2).

W2 añade un aviso a un grupo de Telegram cuando una conversación pasa a una persona, y tres interruptores en el panel para cortar los envíos sin tocar el servidor (ver «Interruptores y aviso por Telegram»).

Sustituye al bot de [`confirmacion-entrega`](../confirmacion-entrega/README.md) (Baileys). Los dos módulos conviven; cuál atiende los pedidos lo decide una variable:

| `COORDINACION_ENTREGA_CANAL` | Quién coordina |
|---|---|
| `baileys` (por defecto) | El bot anterior. Este módulo no hace nada |
| `cloud-api` | Este módulo. El bot anterior no arranca conversaciones nuevas |
| `apagado` | Nadie |

## Qué hace

1. Cuando un pedido pasa a `RECOGIDO`, se abre un **hilo** con el teléfono del destinatario y se le envía una plantilla: con el enlace al mapa si el pedido tiene coordenadas («¿Es correcto que este es el lugar de entrega?») o pidiéndole la ubicación si no las tiene.
2. Según lo que responda (botones, texto libre, ubicación o enlace de Google Maps), el bot confirma el lugar, pregunta si puede recibir hoy y, si no puede, acuerda día y franja (mañana/tarde, hasta 7 días, lunes a sábado).
3. Si no responde: recordatorio a los 30 minutos y cierre a los 60 (`SIN_RESPUESTA`).
4. Lo que no entiende o no puede resolver lo **escala** a una persona (pantalla «Coordinación de entregas» del admin), con un push a los administradores y un aviso al grupo de Telegram del equipo.

Un teléfono tiene como máximo un hilo abierto: si llega otro paquete para la misma persona mientras se coordina, se agrega al hilo.

### Qué cambia en el pedido

El bot **nunca cambia el estado del pedido ni lo marca como fallido**. Solo escribe:

| Resultado | Efecto en el pedido |
|---|---|
| Confirmó que recibe hoy | `entregaConfirmada = true`, `notaRider = «Confirmó por WhatsApp que puede recibir hoy»`; aviso al vendedor |
| Corrigió la ubicación (dentro de la misma zona) | Nuevas coordenadas de destino |
| Reprogramó | `entregaReprogramadaPara`, `franjaEntrega`, `notasCambioEntrega`, evento `ENTREGA_REPROGRAMADA` en el historial y aviso al repartidor asignado |
| Sin respuesta / no contactable / escalada / baja | `entregaConfirmada = false` y una nota para el repartidor («…llama antes de ir») |

Los pedidos ya `ENTREGADO`, `CANCELADO`, `FALLIDO` o `DEVUELTO` no se tocan. Las respuestas de pedidos (`/pedidos`, `/repartidores/yo/…`) incluyen `noEntregarHoy`, calculado en el servidor con el día de El Salvador.

## Piezas

| Archivo | Responsabilidad |
|---|---|
| `maquina-coordinacion.ts` | Núcleo puro: `decidir(contexto, entrada)` devuelve el nuevo estado, los mensajes y los efectos. Sin base de datos ni red |
| `guion.ts` | Textos, botones y las tres plantillas (fuente para registrarlas en Meta) |
| `fechas-entrega.ts` | Días y franjas válidos, `noEntregarHoy`, día de El Salvador (UTC-6) |
| `interpretacion.ts` | Lectura determinista de botones, «sí/no», BAJA y enlaces de mapa |
| `interprete-coordinacion.servicio.ts` | Clasificador con Claude (`ANTHROPIC_MODELO_COORDINACION`) para el texto libre. Si falla o no hay clave, se usa `interpretarSinIa` |
| `whatsapp-cloud/whatsapp-cloud.servicio.ts` | Único punto de salida hacia Meta |
| `whatsapp-cloud/webhook-whatsapp.*` | Verificación, firma e interpretación del webhook |
| `coordinacion-entrega.servicio.ts` | Orquestador: inicio, webhook, procesamiento del hilo, vencimientos |
| `efectos-coordinacion.servicio.ts` | Aplica los resultados a los pedidos y avisa a vendedor, repartidor y administradores |
| `coordinacion-entrega-admin.servicio.ts` | Bandeja del admin, respuesta manual, cierre, reprogramación, bajas, consentimiento |
| `coordinacion-entrega.listener.ts` / `-cron.servicio.ts` | Arranque al recoger; recordatorios y cierres cada minuto |
| `ajustes-coordinacion.servicio.ts` | Interruptores (W2): lectura, cambio y auditoría de los generales y del de cada vendedor |
| `telegram/telegram.servicio.ts` | Único punto de salida hacia Telegram: `enviarAlEquipo(texto, accion)`. Nunca lanza error ni registra el token |
| `telegram/texto-aviso-escalada.ts` | Texto del aviso de escalada (sin datos personales) y del aviso de prueba |

Tablas propias: `coordinacion_entrega_hilos`, `coordinacion_entrega_paquetes`, `coordinacion_entrega_mensajes` y `bajas_whatsapp` (migración `20261210090000_agregar_coordinacion_entrega`); `ajustes_coordinacion` y la columna `perfiles_vendedor.coordinacionWhatsappActiva` (migración `20261211090000_agregar_ajustes_coordinacion`, W2).

## Barreras de salida

Un mensaje solo sale hacia Meta si pasan todas:

1. `CompuertaSalienteServicio` lo permite (`MODO_SALIENTE`). En `dry-run` se registra `[DRY-RUN] … NO enviado` y el mensaje queda guardado con estado `SIMULADO`.
2. Fuera de producción, el teléfono está en `WHATSAPP_LISTA_BLANCA` (obligatoria: vacía = no sale nada).
3. Hay credenciales (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`).

Además, antes de escribir a nadie:

- **Interruptores del panel (W2).** WhatsApp general encendido y la coordinación del vendedor encendida (ver más abajo).
- **Consentimiento del vendedor.** Solo se escribe a destinatarios de vendedores que declararon en la app que sus clientes aceptan ser contactados (`perfiles_vendedor.contactoWhatsappAutorizadoEn`).
- **Bajas.** Quien responde BAJA entra en `bajas_whatsapp` y no vuelve a recibir mensajes hasta que un administrador revierta la baja.
- **Ventana de 24 horas.** Fuera de ella solo pueden enviarse plantillas; el agente no puede escribir texto libre.

## Interruptores y aviso por Telegram (W2)

Los cambia un administrador en el panel; se guardan en la base y se leen en cada uso, sin caché, así que aplican al instante. Cada cambio queda en `registros_auditoria` (acciones `COORDINACION_WHATSAPP_GENERAL`, `COORDINACION_TELEGRAM_GENERAL` y `COORDINACION_WHATSAPP_VENDEDOR`, con `{ activo }`) y el panel muestra el último como «Último cambio». Sin la fila `global` en `ajustes_coordinacion`, todo se considera encendido.

| Interruptor | Dónde | Apagado significa |
|---|---|---|
| WhatsApp a destinatarios (general) | Configuración › Coordinación de entregas | Los paquetes recogidos desde ese momento no abren conversación ni se suman a una abierta (`PAUSADA`). En las conversaciones abiertas no sale el recordatorio: se marca como hecho, para que no salga tarde al volver a encender. Si la persona escribe, se le sigue atendiendo y la conversación se cierra por tiempo como siempre. El inicio manual responde `409 COORDINACION_PAUSADA` |
| Coordinación por WhatsApp (por vendedor) | Usuarios › detalle del vendedor › Perfil de vendedor | Sus paquetes nuevos no abren conversación (`VENDEDOR_PAUSADO`). Las abiertas siguen su curso, recordatorio incluido. El inicio manual responde `409 VENDEDOR_PAUSADO`. Es independiente del consentimiento que declara el vendedor, que no se toca |
| Avisos por Telegram (general) | Configuración › Coordinación de entregas | No sale el aviso al grupo. El push a los administradores sigue igual |

**Aviso por Telegram.** Sale en cada escalada, con cualquier motivo salvo `TOMADA_POR_AGENTE` (ya hay alguien atendiendo):

```
🔔 Coordinación de entrega: requiere atención
Paquete DEL-2026-00001 · Motivo: pidió hablar con una persona
Abrir conversación: https://<panel>/coordinacion-entregas?hilo=<id>
```

- Sin nombre, teléfono ni dirección del destinatario: Telegram es un servicio externo. El motivo es el de `MOTIVO_ESCALADA_LEGIBLE`, el mismo del push.
- Pasa por `CompuertaSalienteServicio` (canal `TELEGRAM`): en `dry-run` solo deja `[DRY-RUN] canal=TELEGRAM accion=escalada … NO enviado` en el log.
- Sin `TELEGRAM_BOT_TOKEN` o sin `TELEGRAM_CHAT_ID` no hace nada (lo advierte una vez al arrancar). Si Telegram falla, se registra el código de error, no se reintenta y la escalada sigue igual.
- El enlace abre el panel; sin sesión pasa por «Iniciar sesión» (`?retorno=`, solo rutas internas) y vuelve a la conversación. Sin `URL_PANEL_ADMIN` se omite la línea del enlace.
- **Aviso de prueba:** botón «Enviar aviso de prueba» en Configuración (`POST /coordinacion-entrega/ajustes/telegram/prueba`). Funciona aunque los avisos estén apagados y responde `SIMULADO`, `SIN_CONFIGURAR` o `ERROR` si no salió.

**Para activarlo en producción:**

1. Crear el bot con @BotFather y copiar su token.
2. Crear el grupo del equipo y añadir el bot.
3. Sacar el `chat_id` del grupo: escribir algo en el grupo y consultar `https://api.telegram.org/bot<token>/getUpdates` (el id de un grupo empieza por `-`).
4. Poner `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `URL_PANEL_ADMIN` en el servidor, aplicar la migración y reiniciar.
5. Pulsar «Enviar aviso de prueba» en Configuración.

## Webhook

`/api/v1/whatsapp-cloud/webhook`, público y sin límite de peticiones:

- `GET`: verificación de Meta (`hub.verify_token` = `WHATSAPP_WEBHOOK_VERIFY_TOKEN`).
- `POST`: exige `X-Hub-Signature-256` (HMAC-SHA256 del cuerpo crudo con `WHATSAPP_APP_SECRET`); sin firma válida, `403`. Guarda los mensajes (sin duplicados, por `waId`), responde `200` y procesa después, con un candado por hilo.

## Endpoints

Ver [`docs/API_ENDPOINTS.md`](../../../../docs/API_ENDPOINTS.md), sección «Coordinación de entrega».

## Variables de entorno

| Variable | Por defecto | Uso |
|---|---|---|
| `COORDINACION_ENTREGA_CANAL` | `baileys` | `baileys` \| `cloud-api` \| `apagado` |
| `COORDINACION_ENTREGA_RECORDATORIO_MINUTOS` | `30` | Minutos sin respuesta hasta el recordatorio |
| `COORDINACION_ENTREGA_CIERRE_MINUTOS` | `60` | Minutos sin respuesta hasta cerrar |
| `ANTHROPIC_MODELO_COORDINACION` | `claude-haiku-5-5` | Modelo del clasificador (esfuerzo `medium`; con `low` las respuestas dudosas variaban de una llamada a otra) |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` | — | Credenciales y versión de la Cloud API |
| `WHATSAPP_APP_SECRET` | — | Firma del webhook |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | — | Verificación del webhook |
| `WHATSAPP_LISTA_BLANCA` | vacía | Teléfonos (con código de país, separados por coma) a los que se permite escribir fuera de producción |
| `WHATSAPP_CLOUD_URL_BASE` | `https://graph.facebook.com` | Solo se cambia en pruebas |
| `TELEGRAM_BOT_TOKEN` | — | Token del bot de Telegram (W2). En local debe estar vacío: lo exige el preflight |
| `TELEGRAM_CHAT_ID` | — | Id del grupo del equipo (empieza por `-`) |
| `URL_PANEL_ADMIN` | — | Dirección del panel, sin barra al final, para el enlace del aviso. No sirve `FRONTEND_URL`, que es la lista de orígenes de CORS |

## Puesta en marcha

Hecho el 11 dic 2026 (detalle en `docs/TRASPASO_SESION.md`):

1. ~~Número nuevo dado de alta en WhatsApp Business, con token y *app secret*.~~ Registrado en la Cloud API, con método de pago, en una cuenta y una app de Meta propias de Rapix (app publicada).
2. ~~Registrar en Meta las tres plantillas de `guion.ts`~~ (categoría *utility*, idioma `es`, parámetros con nombre, botones de respuesta rápida en el orden de `BOTONES_PLANTILLA`): **aprobadas**.
3. ~~Configurar el webhook de la app de Meta~~, suscrito a `messages`: verificado contra un backend local a través de un túnel temporal; llegaron un mensaje real y los estados de entrega, con firma válida. Una plantilla de prueba salió por la Graph API y llegó.

Falta:

4. Desplegar, con las variables de WhatsApp en el servidor, y cambiar la URL del webhook en Meta al dominio de producción.
5. Probar primero con `WHATSAPP_LISTA_BLANCA` limitada a números de prueba.
6. Cambiar `COORDINACION_ENTREGA_CANAL` a `cloud-api`.

El conector MCP de Meta no sirve para enviar estas plantillas: no manda `parameter_name` en las plantillas con parámetros con nombre. El backend sí (`construirCuerpo()` de `whatsapp-cloud.servicio.ts`).

## Pruebas

- Unitarias: `yarn test coordinacion-entrega` (máquina, fechas, interpretación, webhook, interruptores, Telegram y controlador).
- De extremo a extremo, por HTTP y con webhooks simulados y firmados: `entorno-local/scripts/probar-coordinacion-entrega.py` (crea datos inventados y los borra).
- De extremo a extremo de W2 (sección «7b» del mismo script): los cinco endpoints con sus 401/403/400/404, apagar WhatsApp y comprobar que un paquete recogido no abre conversación ni sale el recordatorio, vendedor apagado, escalada con `[DRY-RUN] canal=TELEGRAM` en el log y el aviso de prueba. Deja los interruptores como estaban.
- Admin: `entorno-local/scripts/admin-coordinacion.mjs` (bandeja y conversación de W1; interruptores, franja de aviso y enlace `?hilo=` sin sesión y con la sesión caducada de W2).
- Clasificador contra la API real de Claude, solo con mensajes inventados: `node entorno-local/scripts/medir-clasificador-coordinacion.mjs` (lee la clave de `backend/.env`, no necesita el backend y solo deja salir hacia `api.anthropic.com`). Requiere autorización del responsable: cada tanda son 52 llamadas reales (≈ 0,02 USD). Resultados del 9 dic en `REPORTE_CORRECCIONES.md`, sección W1.

Todo lo anterior corre en `dry-run`. El único envío real fue la plantilla de prueba del 11 dic, autorizado y hecho a mano, fuera del backend.

## Límites conocidos

- Las respuestas que llegan con el hilo ya cerrado se escalan (salvo un «gracias» tras confirmar o reprogramar).
- El día reprogramado el bot no vuelve a escribir: el paquete simplemente vuelve a la ruta.
- Un hilo cuyos paquetes ya se entregaron o cancelaron no se cierra solo: no recibe recordatorio y se cierra a los 60 minutos sin tocar los pedidos.
- El recordatorio con la ventana de 24 horas cerrada usa la plantilla y pregunta directamente si puede recibir hoy (omite la confirmación del lugar).
- La app del repartidor avisa «No entregar hoy», pero no bloquea la entrega.
- El administrador puede reprogramar a más de 7 días; el bot no.
- Con WhatsApp general apagado, quien responde a una conversación abierta sigue recibiendo respuestas del bot (sin plantilla, dentro de la ventana de 24 h).
- Si Telegram falla, el aviso se pierde (sin reintento); la conversación sigue arriba en la bandeja y el push a los administradores sale igual.
