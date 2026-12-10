# Coordinación de entrega (W1)

Conversación por **WhatsApp Cloud API** con el destinatario de un paquete para confirmar el lugar de entrega y si puede recibirlo hoy, o acordar otro día. Diseño aprobado en [`docs/DISENOS_FASE_4.md`](../../../../docs/DISENOS_FASE_4.md) (sección W1).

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
4. Lo que no entiende o no puede resolver lo **escala** a una persona (pantalla «Coordinación de entregas» del admin).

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

Tablas propias: `coordinacion_entrega_hilos`, `coordinacion_entrega_paquetes`, `coordinacion_entrega_mensajes` y `bajas_whatsapp` (migración `20261210090000_agregar_coordinacion_entrega`).

## Barreras de salida

Un mensaje solo sale hacia Meta si pasan todas:

1. `CompuertaSalienteServicio` lo permite (`MODO_SALIENTE`). En `dry-run` se registra `[DRY-RUN] … NO enviado` y el mensaje queda guardado con estado `SIMULADO`.
2. Fuera de producción, el teléfono está en `WHATSAPP_LISTA_BLANCA` (obligatoria: vacía = no sale nada).
3. Hay credenciales (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`).

Además, antes de escribir a nadie:

- **Consentimiento del vendedor.** Solo se escribe a destinatarios de vendedores que declararon en la app que sus clientes aceptan ser contactados (`perfiles_vendedor.contactoWhatsappAutorizadoEn`).
- **Bajas.** Quien responde BAJA entra en `bajas_whatsapp` y no vuelve a recibir mensajes hasta que un administrador revierta la baja.
- **Ventana de 24 horas.** Fuera de ella solo pueden enviarse plantillas; el agente no puede escribir texto libre.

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

## Puesta en marcha (pendiente; nada de esto se ha hecho)

1. Número nuevo dado de alta en WhatsApp Business, con token permanente y *app secret*.
2. Registrar en Meta las tres plantillas de `guion.ts` (categoría *utility*, idioma `es`, parámetros con nombre, botones de respuesta rápida en el orden de `BOTONES_PLANTILLA`) y esperar su aprobación.
3. Configurar el webhook de la app de Meta hacia `/api/v1/whatsapp-cloud/webhook`, suscrito a `messages`.
4. Probar primero con `WHATSAPP_LISTA_BLANCA` limitada a números de prueba.
5. Cambiar `COORDINACION_ENTREGA_CANAL` a `cloud-api`.

## Pruebas

- Unitarias: `yarn test coordinacion-entrega` (máquina, fechas, interpretación, webhook).
- De extremo a extremo, por HTTP y con webhooks simulados y firmados: `entorno-local/scripts/probar-coordinacion-entrega.py` (crea datos inventados y los borra).
- Admin: `entorno-local/scripts/admin-coordinacion.mjs`.
- Clasificador contra la API real de Claude, solo con mensajes inventados: `node entorno-local/scripts/medir-clasificador-coordinacion.mjs` (lee la clave de `backend/.env`, no necesita el backend y solo deja salir hacia `api.anthropic.com`). Requiere autorización del responsable: cada tanda son 52 llamadas reales (≈ 0,02 USD). Resultados del 9 dic en `REPORTE_CORRECCIONES.md`, sección W1.

No se ha enviado ningún mensaje real a Meta: todo lo anterior corre en `dry-run`.

## Límites conocidos

- Las respuestas que llegan con el hilo ya cerrado se escalan (salvo un «gracias» tras confirmar o reprogramar).
- El día reprogramado el bot no vuelve a escribir: el paquete simplemente vuelve a la ruta.
- Un hilo cuyos paquetes ya se entregaron o cancelaron no se cierra solo: no recibe recordatorio y se cierra a los 60 minutos sin tocar los pedidos.
- El recordatorio con la ventana de 24 horas cerrada usa la plantilla y pregunta directamente si puede recibir hoy (omite la confirmación del lugar).
- La app del repartidor avisa «No entregar hoy», pero no bloquea la entrega.
- El administrador puede reprogramar a más de 7 días; el bot no.
