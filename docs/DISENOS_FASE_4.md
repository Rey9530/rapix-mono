# Diseños de la Fase 4 (R4, C6, W1, W2)

Propuestas para aprobar **antes de implementar**. Cada una indica opciones, recomendación, costo, riesgos y lo que necesito de ti. El estado de cada una está al inicio de su sección.

País: El Salvador (+503, UTC-6), como en el resto del proyecto.

---

## R4 – «Voy en camino» y «Ya llegué» en la app del repartidor

> **Estado:** aprobado e implementado el 9 dic 2026 (nivel A + B, límites propuestos). Resultado, pruebas y pendientes en `REPORTE_CORRECCIONES.md`, sección R4.

### Qué hay hoy

- La lista de recogidas ya agrupa por tienda + local y tiene un botón «Avísale que estoy aquí» (`POST /repartidores/yo/aviso-llegada-tienda`).
- El aviso llega al vendedor como una notificación normal: mismo canal y mismo sonido que todas las demás. La app del cliente tiene un único canal de Android, sin sonidos propios, y no hace nada especial al recibirlo.
- El único límite contra repeticiones está en la app del repartidor (5 min, en memoria; se pierde al reiniciar). El servidor no limita por parada.
- El aviso no queda en el historial del paquete.
- **iOS:** la app del cliente no tiene los push de iOS terminados de configurar (faltan el entitlement de notificaciones y el `GoogleService-Info.plist`). Lo de iOS es análisis; no se puede probar aquí.

### Opciones para que «Ya llegué» suene tipo alarma

| | A. Push de alta prioridad en canal dedicado | B. Alerta a pantalla completa con la app abierta | C. Pantalla tipo llamada entrante |
|---|---|---|---|
| Qué es | Canal de Android «Llegada del repartidor» con importancia máxima y un sonido propio largo (≈25 s) que usa el **volumen de alarma**. En iOS, notificación *time-sensitive* con sonido propio (<30 s) | Si el vendedor tiene la app abierta: pantalla completa «El repartidor ya llegó», con sonido y vibración en bucle hasta pulsar «Enterado» | Android: *full-screen intent*. iOS: CallKit |
| Teléfono bloqueado | Android: enciende la pantalla, aviso emergente y sonido. iOS: aparece y suena | No aplica (la app no está visible); cae en A | Android: pantalla completa **solo si el usuario concede el permiso a mano**; si no, se comporta como A |
| En silencio / vibración | Android: al usar el volumen de alarma suena en la mayoría de teléfonos, pero **depende del fabricante** (no está garantizado por la documentación oficial; hay que probar en teléfonos reales). iOS: **no suena** con el interruptor de silencio | Suena (la app está en primer plano) | Igual que A |
| «No molestar» / Concentración | Android: silenciada salvo que el usuario permita la app o las alarmas. iOS: *time-sensitive* la atraviesa si el usuario lo permite | Según lo que permita el usuario | Igual que A; en iOS CallKit falla con «No molestar» |
| Tiendas | Sin restricciones | Sin restricciones | **Google Play:** desde Android 14 el permiso solo se concede por defecto a apps cuya función principal sea llamadas o alarmas; exige declaración y revisión. Avisar de un repartidor no califica. **Apple:** CallKit exige push VoIP y una llamada real; usarlo para otra cosa es motivo de rechazo y el sistema puede cortar los push |
| Esfuerzo | Bajo | Bajo | Alto, con riesgo de rechazo |

Lo único que suena en iOS con el teléfono en silencio son las *critical alerts*, que requieren una aprobación de Apple reservada a salud, hogar y seguridad pública: no aplica.

**Recomendación: A + B.** Dan el efecto «alarma» en la gran mayoría de casos sin arriesgar la publicación. **No hacer C.** Para los casos que A no cubre, la app mostrará una vez un consejo: «Para que el aviso de llegada suene siempre, permite Rapix en No molestar», con acceso directo a los ajustes del canal.

### Diseño propuesto

- **App del repartidor:** dos botones por parada (tienda + local).
  - «Voy en camino» → aviso normal: «{rider} va en camino a tu local «{local}» por {n} paquete(s)».
  - «Ya llegué» → aviso de alarma: «{rider} ya llegó y te espera afuera».
  - Reemplazan al botón actual. Cada botón muestra cuánto falta para poder repetirlo.
- **Backend:** un endpoint `POST /repartidores/yo/aviso-recogida` con `{ pedidoId, tipo: EN_CAMINO | LLEGUE }`; aplica a todos los pedidos por recoger de esa parada. El endpoint actual se conserva como alias de `LLEGUE` para versiones anteriores de la app.
- **Límite contra spam, en servidor** (por repartidor y parada): «Voy en camino» una vez cada 30 min; «Ya llegué» mínimo 3 min entre avisos y máximo 3 por parada al día. Estos dos avisos no cuentan para la cuota general de 20 notificaciones por hora, para que la alarma nunca se descarte.
- **Historial:** un evento por cada paquete de la parada («El repartidor va en camino al local» / «El repartidor llegó al local») con hora, repartidor y ubicación. Propongo añadir a `EventoPedido` un campo opcional `tipo` para que el historial lo muestre con su propio título y no como un «ASIGNADO» repetido (migración pequeña, sin tocar datos existentes).
- **App del cliente:** canal nuevo con el sonido de alarma (archivo propio, libre de derechos) y la pantalla de la opción B.
- **C1:** estos dos avisos se suman a la lista de notificaciones permitidas al vendedor, porque los pides aquí expresamente; sustituyen al aviso «rider en tienda» actual.
- Versiones anteriores de la app del cliente recibirán el aviso como notificación normal.

### Costo y riesgos

- Sin costo de servicios (FCM es gratuito). Esfuerzo estimado: 2 días.
- El comportamiento en silencio y «No molestar» varía por fabricante: solo se puede afirmar tras probar en 2 o 3 teléfonos reales.
- Si el vendedor cerró la app a la fuerza o el fabricante restringe la batería, puede llegar con retraso. Por eso la alarma se apoya en una notificación que muestra el propio sistema y no en código de la app.

### Lo que necesito de ti

1. Aprobar el nivel de alarma (**A + B**).
2. Confirmar los límites (30 min / 3 min, máximo 3).
3. Cómo probar: puedo verificar todo el lado de la app sin enviar ningún push real (disparando la alarma localmente en el emulador). Para una prueba de extremo a extremo con FCM necesito tu autorización y un proyecto Firebase de pruebas; el destino sería únicamente el emulador con la cuenta de prueba.

---

## C6 – «Escanear viñeta» en la app del cliente

> **Estado:** implementado el 9 dic 2026 con el proveedor simulado en local y medido ese mismo día con la API real sobre 21 viñetas manuscritas: Sonnet 5.5 ≈ 0,008 USD y 2,4 s por escaneo, sin teléfonos ni montos equivocados; Haiku 5.5 ≈ 0,0006 USD y 4,2 s, con 4 de 21 teléfonos mal. Se mantiene Sonnet 5.5. Resultado, pruebas y pendientes en `REPORTE_CORRECCIONES.md`, sección C6.

### Flujo

1. En «Nuevo pedido» aparece una segunda opción arriba del formulario: **«Escanear viñeta»**.
2. La primera vez se muestra un tutorial de 3 pasos: ejemplo ilustrado de una viñeta (datos inventados), consejos de luz y encuadre, y cómo se ven los datos autollenados. Queda un enlace «Ver tutorial» siempre visible.
3. El usuario toma la foto o la elige de la galería (misma compresión que la foto del paquete: 1600 px, calidad 80).
4. La app la envía al backend; mientras tanto muestra «Leyendo la viñeta…».
5. El formulario se autollena. Los campos vacíos o con baja confianza quedan **resaltados en ámbar** con «Revisa este dato».
6. El usuario corrige y crea el pedido con el botón y la confirmación de siempre. **Nada se crea automáticamente.**

### Backend

- `POST /pedidos/escanear-vineta` (rol `VENDEDOR`), una imagen JPEG/PNG/WebP de hasta 8 MB. La foto se procesa en memoria y **no se guarda**.
- Proveedor: **Claude (Anthropic)** con `@anthropic-ai/sdk`, modelo **Sonnet 5.5** (`claude-sonnet-5-5`), con salida estructurada: por cada campo, valor y confianza (alta / media / baja), más un indicador de «viñeta legible». La clave (`ANTHROPIC_API_KEY`) vive solo en el `.env` del backend.
- Campos: nombre, teléfono, dirección, link de Maps, monto a cobrar y notas.
- **Normalización en código, no en la IA:**
  - Teléfono: se quitan espacios, guiones y el prefijo `+503`; debe quedar en 8 dígitos que empiecen por 2, 6 o 7 (la misma regla del formulario). Si no cumple, el campo queda vacío y resaltado.
  - Link de Maps: solo se acepta el formato que ya admite el formulario (`maps.app.goo.gl`).
  - Monto: número mayor que 0 con dos decimales.
- Límites: 10 escaneos por minuto y 100 por día por vendedor (acota el costo ante un uso anómalo).

### Errores

| Caso | Qué ve el usuario |
|---|---|
| Foto borrosa o que no es una viñeta | «No pudimos leer la viñeta. Acércate y busca buena luz.» con «Reintentar» y «Llenar a mano» |
| Viñeta incompleta | Se llena lo que haya; lo que falta queda resaltado |
| Sin conexión, tiempo agotado (20 s) o proveedor caído | Mensaje claro; el formulario queda intacto para llenarlo a mano |
| Límite alcanzado | «Alcanzaste el límite de escaneos; inténtalo más tarde» |

### Costo y tiempo de respuesta (estimados; se miden al implementar)

- Sonnet 5.5 cuesta 2 USD por millón de tokens de entrada y 10 USD por millón de salida. Una foto de 1600 px son unos 2 000–3 000 tokens (tope ≈4 800), más ≈700 de instrucciones y ≈400–800 de salida.
- **≈ 0,01–0,02 USD por escaneo.** 1 000 escaneos al mes ≈ 10–20 USD.
- Alternativa: Haiku 5.5 (0,10 / 0,50 USD por millón) ≈ 0,001 USD por escaneo, previsiblemente menos fiable con letra manuscrita. Propongo medir ambos con las mismas viñetas de prueba y decidir con datos.
- Tiempo de respuesta esperado: 3–8 s.

### Riesgos

- La letra manuscrita difícil producirá errores: por eso la revisión es obligatoria y la confianza se muestra campo por campo.
- La foto contiene datos personales del destinatario y se envía a la API de Anthropic para procesarse. No se almacena en nuestro servidor.
- Dependencia de un servicio externo: si falla, la creación manual sigue funcionando igual que hoy.

### Lo que necesito de ti

1. Aprobar el diseño y el modelo (Sonnet 5.5, con la comparación contra Haiku 5.5).
2. Una **clave de API de Anthropic** para el entorno local.
3. Permiso para que el backend local llame a `api.anthropic.com` (hoy la guardia de red bloquea todo host externo). Solo viajarían fotos de viñetas **inventadas**; ningún dato de la copia de producción.
4. Si puedes, 10–15 fotos de viñetas escritas a mano **con datos ficticios**, lo más parecidas posible a las reales. Si no, las preparo yo, pero serán menos representativas.

---

## W1 – Coordinación de entrega por WhatsApp (Cloud API)

> **Estado:** aprobado el 9 dic 2026 con lo propuesto e implementado en modo simulado (backend, admin y las dos apps). No se ha enviado ningún mensaje a Meta ni a destinatarios: faltan los prerrequisitos de abajo. Resultado, pruebas, límites y pasos para activarlo en `REPORTE_CORRECCIONES.md`, sección W1, y en `backend/src/modulos/coordinacion-entrega/README.md`.
>
> **Diferencia con lo escrito aquí:** no se reutilizaron las tablas de `confirmacion-entrega`; W1 tiene las suyas (`coordinacion_entrega_*`), porque el modelo «un hilo por destinatario con varios paquetes» no cabía en las anteriores sin romper el bot de Baileys, que sigue disponible por configuración (`COORDINACION_ENTREGA_CANAL`).

### Qué hay hoy

- El módulo `confirmacion-entrega` ya escribe al destinatario cuando el pedido pasa a `RECOGIDO`, guarda la conversación y tiene un cron de tiempos de espera. Pero envía por **Baileys** (WhatsApp Web no oficial), interpreta con OpenAI y su flujo es otro: pregunta si puede recibir «en los próximos minutos», **nunca cambia la fecha de entrega**, no avisa al rider y en varios casos **marca el pedido como fallido por su cuenta**.
- No existe webhook entrante, ni registro de bajas, ni pantalla en el admin para ver estas conversaciones. La app del repartidor no conoce la fecha programada ni la nota del bot.
- Una conversación está atada a un solo pedido (no hay «un hilo por destinatario») y un mensaje entrante repetido puede procesarse dos veces.

Se reutilizan las tablas de conversación, el disparador, el cron, la resolución de links de Maps y la validación de cobertura. Se reemplazan el canal (Cloud API), el intérprete (Claude Haiku 5.5) y el flujo. Baileys queda apagado por configuración.

### Prerrequisitos (los preparas tú)

| # | Qué | Notas |
|---|---|---|
| 1 | **Portafolio de negocio** de Meta | La verificación del negocio no es obligatoria para empezar, pero sube el límite de 250 a 2 000 destinatarios nuevos por día. Con el volumen actual, 250 alcanza |
| 2 | **App de Meta** (developers.facebook.com) con el caso de uso WhatsApp, ligada al portafolio | Puedo configurarla con el MCP de Meta una vez que inicies sesión |
| 3 | **Cuenta de WhatsApp Business (WABA)** con **método de pago** | Sin método de pago Meta deja de entregar al agotar el tramo gratuito |
| 4 | **Número dedicado** que reciba SMS o llamada | **No puede estar activo en la app de WhatsApp.** Si quieres usar el número actual del negocio hay que borrar antes su cuenta de WhatsApp (se pierde el historial del teléfono). Recomiendo un **número nuevo**: permite volver atrás |
| 5 | **Nombre visible** aprobado | Se revisa al registrar el número |
| 6 | **Usuario del sistema** con token permanente | Permisos `whatsapp_business_messaging`, `whatsapp_business_management` y `business_management` |
| 7 | **App secret** de la app | Para validar la firma de los webhooks |
| 8 | **URL pública HTTPS** con certificado válido | Producción: `https://<tu-dominio>/api/v1/whatsapp-cloud/webhook`. Para pruebas locales, un túnel temporal que exponga solo esa ruta |
| 9 | **Consentimiento del destinatario** | La política de WhatsApp exige que la persona haya aceptado recibir mensajes del negocio, sin excepción para avisos de entrega. Hay que decidir cómo se obtiene (ver riesgos) |
| 10 | Para pruebas: el **número de prueba de Meta** y tu número personal registrado como destinatario | El número de prueba solo escribe a una lista corta de destinatarios verificados |

**MCP de Meta Developer Tools.** Se instala con `claude mcp add --transport http meta-devtools https://mcp.facebook.com/devtools` y luego se inicia sesión con `/mcp` (OAuth con **tu** cuenta de desarrollador; ese paso no puedo hacerlo yo). Está en beta y Meta lo habilita gradualmente: si tu cuenta aún no tiene acceso, aparece «this app isn't available». Sirve para crear y configurar la app, los webhooks y consultar documentación. **No envía mensajes ni gestiona plantillas o números**: las plantillas se crean en WhatsApp Manager o por API con el token.

### Plantillas para someter a Meta (categoría *utility*, idioma español)

El primer mensaje lo inicia el negocio y debe ser una plantilla. Uno el saludo y la primera pregunta en un solo mensaje para ahorrar un envío.

**1. `coordinacion_entrega_con_ubicacion`**

> Hola {{nombre}}, tenemos un paquete para ti de parte de {{negocio}}. Te escribimos para coordinar la entrega.
>
> ¿Es correcto que este es el lugar de entrega?
> {{enlace_mapa}}
>
> _Responde BAJA si no deseas recibir estos mensajes._

Botones: «Sí, es correcto» · «No, es otro lugar»

**2. `coordinacion_entrega_sin_ubicacion`**

> Hola {{nombre}}, tenemos un paquete para ti de parte de {{negocio}}. Te escribimos para coordinar la entrega.
>
> Para llevarlo al lugar exacto, ¿nos compartes la ubicación de entrega?
>
> _Responde BAJA si no deseas recibir estos mensajes._

Botones: «Compartir ubicación» · «Hablar con una persona»

**3. `coordinacion_entrega_recordatorio`** (si no responde y la ventana está cerrada)

> Hola {{nombre}}, seguimos pendientes de coordinar la entrega de tu paquete de {{negocio}}. ¿Puedes recibirlo hoy?

Botones: «Sí, puedo» · «No puedo hoy»

El resto de la conversación ocurre dentro de la ventana de 24 horas que abre la respuesta del destinatario, con mensajes libres, botones y la solicitud nativa de ubicación.

### Flujo (máquina de estados)

Disparador: el pedido pasa a `RECOGIDO` (el rider confirma que tiene el paquete), igual que hoy.

```
SALUDO_ENVIADO ──► ESPERANDO_UBICACION ──► ESPERANDO_DISPONIBILIDAD ──► CONFIRMADA
      │                    │                        │
      │                    │                        └─► ESPERANDO_NUEVA_FECHA ─► CONFIRMANDO_FECHA ─► REPROGRAMADA
      │                    └─► fuera de cobertura / otra zona ─► ESCALADA
      └─► NO_CONTACTABLE (sin WhatsApp)      en cualquier punto: SIN_RESPUESTA · ESCALADA · BAJA
```

- **Ubicación.** Con link: «¿es correcto este lugar?». Sin link o si dice que no: se pide la ubicación (acepta la ubicación nativa de WhatsApp o un link de Maps, incluidos los cortos `maps.app.goo.gl`). Se valida contra las zonas de cobertura.
  - Dentro de la misma zona: se actualizan las coordenadas del pedido.
  - Fuera de cobertura o en otra zona: se le informa, la conversación pasa a `ESCALADA` y se avisa al equipo. **El bot no marca pedidos como fallidos.**
- **Disponibilidad.** «¿Puedes recibir el paquete en el transcurso del día de hoy?»
  - **Sí:** «El rider se comunicará contigo para hacer una entrega exitosa.» Se notifica al vendedor: «{nombre} nos confirmó que puede recibir el paquete.» (es el tercer aviso permitido en C1).
  - **No:** se pregunta cuándo; se propone la fecha entendida y **se le pide confirmarla** («Entonces lo entregamos el jueves 11 por la tarde, ¿correcto?») antes de guardar. Al confirmar: se actualiza la fecha de entrega, se guarda la franja y las «Notas del cambio», queda en el historial y **se alerta al rider**.
- **Detalle del paquete (app del repartidor y admin).** Si la fecha cambió: aviso rojo «**NO ENTREGAR HOY** – reprogramado para jueves 11 dic (tarde)» y sección «Notas del cambio» con el resumen. Se muestra aunque el rider no haya visto la notificación.

**Papel de la IA (Claude Haiku 5.5, salida estructurada).** Solo **clasifica** lo que escribe el destinatario (confirma, niega, propone fecha, pide una persona, baja, fuera de contexto), extrae fecha y franja, y redacta el resumen de «Notas del cambio». **Los textos que envía el bot son fijos**, no generados: así no puede decir nada fuera del guion. Las respuestas con botón y las ubicaciones se interpretan sin IA.

### Casos contemplados

| Caso | Tratamiento |
|---|---|
| No responde | Recordatorio a los 30 min; a los 60 min queda «sin confirmar». La entrega sigue normal, el rider ve «No se logró confirmar; llama antes de ir» y el admin lo ve en el panel |
| Número inválido o sin WhatsApp | Meta lo informa por webhook: `NO_CONTACTABLE`, sin reintentos, nota para el rider |
| Respuesta fuera de contexto | Se repregunta una vez con botones; a la segunda se escala |
| Pide hablar con una persona | «Un agente te escribirá en breve», el bot deja de responder en ese hilo, alerta al equipo; el admin contesta desde el panel |
| Varios paquetes para el mismo destinatario el mismo día | **Un solo hilo por teléfono**: un paquete nuevo se suma a la conversación abierta; las respuestas aplican a todos. Si el destinatario los distingue, se escala |
| No enviar dos veces | Cada envío lleva una clave única por paquete y paso; cada mensaje entrante se procesa una sola vez por su identificador de WhatsApp (Meta reintenta webhooks hasta 7 días) |
| No recibir más mensajes | Palabra BAJA (y variantes): se registra el teléfono y no se le vuelve a escribir. El admin puede consultar y revertir |

**Registro.** Se guarda la conversación completa y el estado por paquete. En el admin: pantalla nueva «Coordinación de entregas» (lista por estado, con las escaladas arriba) y la conversación dentro del detalle del pedido.

### Costo estimado

- **WhatsApp:** se cobra por mensaje entregado. El Salvador entra en «Resto de Latinoamérica». Plantilla *utility* ≈ **0,011 USD**; *marketing* ≈ 0,074 USD. Estas cifras vienen de terceros: **no pude abrir la tarifa oficial**, hay que confirmarla en la hoja de tarifas de Meta.
- Desde el 1 de octubre de 2026 Meta también cobra los mensajes dentro de la ventana, pasados los primeros 1 000 al mes por número.
- Por paquete: 1 plantilla y entre 3 y 6 mensajes dentro de la ventana. Con 1 000 paquetes al mes: **≈ 35–70 USD al mes**. Con el volumen actual de la copia (89 pedidos en total) casi todo cae en el tramo gratuito.
- **IA:** Haiku 5.5 cuesta 0,10 / 0,50 USD por millón de tokens: ≈ 0,001–0,002 USD por conversación.

### Riesgos

- **Consentimiento.** Hoy el teléfono lo da el vendedor, no el destinatario. Propuesta mínima: el vendedor declara en la app que su cliente aceptó ser contactado por WhatsApp para la entrega, y cada mensaje ofrece la baja. Conviene que lo valides como decisión de negocio.
- **Reclasificación de plantillas.** Si Meta considera una plantilla promocional o genérica la pasa a *marketing* (unas 6 veces más cara). Por eso los textos son concretos y sin promoción.
- **Reputación del número.** Si muchos destinatarios bloquean o reportan, Meta baja la calidad y puede limitar los envíos.
- **Errores al entender la fecha.** Se mitiga pidiendo confirmación explícita antes de reprogramar.
- **Logística del paquete reprogramado.** El rider ya tiene el paquete en su poder cuando se reprograma: hay que definir dónde queda hasta la nueva fecha.
- **Precios cambiantes.** Meta ha cambiado el modelo dos veces en 18 meses.

### Pruebas

- **Con la copia de producción:** siempre `dry-run`. Toda la máquina de estados se prueba con webhooks simulados (firmados con un secreto de prueba) y el emisor en modo registro: cero tráfico hacia Meta.
- **Envíos reales:** solo en una base local **aparte, sin datos de producción**, con un pedido ficticio cuyo teléfono sea tu número personal, el número de prueba de Meta y una lista blanca de destinatarios en el backend como barrera adicional.

Esfuerzo estimado: 7–9 días.

### Lo que necesito de ti

1. Aprobar el flujo y las tres plantillas (o corregir los textos) para que las sometas a Meta.
2. Tiempos de espera: recordatorio a los 30 min y cierre a los 60 min.
3. ¿Los paquetes reprogramados salen automáticamente de la ruta del día del rider? (recomiendo que sí, quedando en una sección «Reprogramados»).
4. Reglas para reprogramar: propongo hasta 7 días, de lunes a sábado, franjas mañana / tarde.
5. Número nuevo o el actual del negocio.
6. Cómo se obtiene el consentimiento del destinatario.
7. Cuando estén listos: identificador del número, token, app secret, y tu número personal para las pruebas. Además de iniciar sesión en el MCP de Meta.

---

## W2 – Aviso por Telegram e interruptores de la coordinación

> **Estado:** el aviso por Telegram se aprobó el 11 dic 2026. Ese mismo día el responsable pidió añadir tres interruptores en el panel; el diseño completo está pendiente de aprobación.

### Por qué

- **Nadie vigila la bandeja «Coordinación de entregas» todo el día.** Cuando el bot de W1 pasa una conversación a una persona, hoy se avisa a los administradores con un push, que solo llega a quien tenga un dispositivo registrado; los administradores usan el panel web, así que en la práctica puede no llegarle a nadie. Se quiere un aviso en un grupo de Telegram del equipo para que quien esté libre la atienda sin tener el panel abierto.
- **El costo debe poder cortarse sin tocar el servidor.** Si las plantillas de WhatsApp salen caras, el responsable quiere apagar la coordinación desde el panel, para todos o para vendedores concretos, y también apagar los avisos de Telegram.

### Objetivos

1. Un mensaje en un grupo de Telegram cada vez que una coordinación pasa a una persona, con un enlace que abre esa conversación en el panel.
2. Tres interruptores en el panel, solo para administradores, cada uno con registro de quién lo cambió y cuándo:
   - **WhatsApp a destinatarios**, general.
   - **Coordinación por WhatsApp**, por vendedor.
   - **Avisos por Telegram**, general.

### Fuera de alcance

- Responder al destinatario desde Telegram. Descartado por el responsable: se responde desde el panel.
- Que el bot resuelva dudas libres con IA. Se mantiene la regla de W1: los textos del bot son fijos.
- Avisos de Telegram para otros eventos.
- Un interruptor propio para la IA. Su costo es mínimo frente al de las plantillas (sección «Costo estimado» de W1).
- Cambiar desde el panel el canal técnico (`COORDINACION_ENTREGA_CANAL`).

### No debe pasar

- Datos personales del destinatario en Telegram (nombre, teléfono, dirección): es un servicio externo.
- Un envío real desde el entorno local.
- Que un fallo de Telegram afecte la coordinación.
- Que el interruptor del administrador modifique la declaración de consentimiento del vendedor. Son dos cosas distintas y se guardan aparte.
- Que al encender de nuevo un interruptor salgan recordatorios atrasados.

### Enfoques considerados

| Enfoque | Qué implica | Decisión |
|---|---|---|
| Aviso: envío directo desde el backend | Una llamada a la API de Telegram en el mismo punto donde hoy se avisa por push | **Elegido** |
| Aviso: canal nuevo `TELEGRAM` en el sistema de notificaciones | Migración de `CanalNotificacion` y un aviso por usuario; el grupo no es un usuario | Descartado: más trabajo y encaja mal |
| Aviso: herramienta externa (n8n, Zapier) que vigile la base | Otro servicio que mantener y con acceso a los datos | Descartado |
| Interruptores: tabla en la base editada desde el panel | Una tabla de una sola fila para los generales y una columna en `perfiles_vendedor` | **Elegido** |
| Interruptores: variables de entorno | Exigen editar el servidor y reiniciar: justo lo que se quiere evitar | Descartado |
| Interruptores: banderas en Redis | Se pierden si se vacía Redis; sin historial | Descartado |

### Datos (una migración, solo añade)

- **Tabla nueva `ajustes_coordinacion`** (modelo `AjustesCoordinacion`), con una sola fila de `id = 'global'` que crea la propia migración:
  - `whatsappActivo` (booleano, por defecto `true`).
  - `telegramActivo` (booleano, por defecto `true`).
  - `actualizadoEn`.
- **Columna nueva en `perfiles_vendedor`:** `coordinacionWhatsappActiva` (booleano, por defecto `true`). Es independiente de `contactoWhatsappAutorizadoEn`, que sigue siendo la declaración del vendedor.
- **Quién y cuándo:** no se guarda en estas tablas, sino en `RegistroAuditoria` mediante `AuditoriaServicio.registrar`:
  - Acciones `COORDINACION_WHATSAPP_GENERAL`, `COORDINACION_TELEGRAM_GENERAL` y `COORDINACION_WHATSAPP_VENDEDOR`.
  - En `metadatos`, `{ activo: boolean }`; para la de vendedor, `entidadId` es el id del perfil.
  - El panel muestra el último registro de cada acción como «Último cambio».
- **Sin la fila `global`** (base sin migrar del todo), todo se considera encendido. Es el comportamiento de hoy.

### Comportamiento

Hay un punto único que decide si se escribe al destinatario de un paquete, con el mismo criterio para los dos canales. Se escribe solo si se cumplen estas condiciones:

1. `COORDINACION_ENTREGA_CANAL` permite un canal (`cloud-api` o `baileys`).
2. `whatsappActivo = true`.
3. El vendedor del paquete tiene `coordinacionWhatsappActiva = true`.
4. **Solo para `cloud-api`:** el vendedor declaró el consentimiento (`contactoWhatsappAutorizadoEn`). Es la comprobación que ya hace hoy `iniciarParaPedido`.

El bot anterior de Baileys (`ConfirmacionEntregaServicio.iniciarConversacion`) nunca ha comprobado el consentimiento y **sigue sin hacerlo**: exigirlo dejaría de escribir a los destinatarios de los vendedores que aún no hicieron esa declaración, que es nueva, y cambiaría lo que hoy funciona en producción. Las condiciones 2 y 3 sí se aplican a Baileys, porque el responsable quiere poder apagar los mensajes a destinatarios en general y por vendedor, sea cual sea el canal.

El punto único vive en un servicio de ajustes que usan los dos módulos (`coordinacion-entrega` y `confirmacion-entrega`). Ese servicio solo lee y escribe los ajustes y no depende de ninguno de los dos.

**WhatsApp general apagado:**

- **Paquetes recogidos a partir de ese momento:** no se abre conversación ni con el bot nuevo (`iniciarParaPedido` devuelve un resultado nuevo, `PAUSADA`, antes de cualquier otra comprobación) ni con el de Baileys (`confirmacion-entrega.listener.ts`). Tampoco se suman a una conversación que ya esté abierta para el mismo destinatario.
- **Conversaciones ya abiertas:** no se envían recordatorios. En `procesarVencimientos`, el recordatorio se marca como hecho sin enviarse, así que al volver a encender no sale tarde. Si la persona responde, se le sigue atendiendo (mensajes dentro de la ventana de 24 h, sin plantilla) y la conversación se cierra por tiempo como siempre.
- **Inicio manual desde el panel** (`POST /coordinacion-entrega/pedidos/:pedidoId/iniciar`): se rechaza con `COORDINACION_PAUSADA` y un mensaje claro.

**Vendedor apagado:**

- Sus paquetes recogidos a partir de ese momento se tratan como hoy los de un vendedor sin consentimiento: no se escribe al destinatario y no se suman a una conversación abierta. El resultado nuevo es `VENDEDOR_PAUSADO`, aparte de `SIN_CONSENTIMIENTO`, para que se distinga en el log. En Baileys, no se inicia la conversación de ese paquete.
- Las conversaciones ya abiertas siguen su curso, incluido el recordatorio. Pueden mezclar paquetes de varios vendedores, y cortar a medias confundiría al destinatario.
- El inicio manual desde el panel se rechaza con `VENDEDOR_PAUSADO`.

**Telegram apagado:** no sale el aviso; el push a los administradores sigue igual.

**Lectura de los interruptores:** se leen de la base en cada uso, sin caché. Los eventos son pocos (un paquete recogido, una escalada, un recordatorio) y así un cambio en el panel aplica al instante en todas las instancias del backend.

### Aviso por Telegram

**Cuándo se envía.** En los mismos puntos que hoy llaman a `avisarEscalada` (`efectos-coordinacion.servicio.ts`), es decir, con cualquier motivo de escalada: pidió una persona, no se le entendió, ubicación fuera de cobertura o en otra zona, ubicación no leída, fecha no válida, indicaciones distintas por paquete, respuesta después del cierre y error interno. Un aviso por escalada, solo si `telegramActivo = true`.

No se envía cuando un agente toma la conversación desde el panel (`TOMADA_POR_AGENTE`): ya hay alguien atendiendo. Hoy ese caso tampoco avisa por push.

**Texto:**

```
🔔 Coordinación de entrega: requiere atención
Paquete {código de seguimiento} · Motivo: {motivo}
Abrir conversación: {URL_PANEL_ADMIN}/coordinacion-entregas?hilo={id del hilo}
```

- El motivo sale de `MOTIVO_ESCALADA_LEGIBLE`, el mismo texto del push.
- Sin nombre, teléfono ni dirección del destinatario.
- Si `URL_PANEL_ADMIN` está vacía, se omite la línea del enlace.
- Texto plano, sin vista previa del enlace.

**Envío:**

- Servicio nuevo con un único método para enviar un texto al grupo del equipo: `POST https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage` con `chat_id` y `text`, y un tiempo máximo corto.
- Antes de enviar pasa por `CompuertaSalienteServicio` con un canal nuevo `TELEGRAM` en `CanalSaliente`. Con `MODO_SALIENTE=dry-run` registra `[DRY-RUN] canal=TELEGRAM … NO enviado` y no sale nada.
- Sin `TELEGRAM_BOT_TOKEN` o sin `TELEGRAM_CHAT_ID` no hace nada; lo advierte una vez en el log al arrancar.
- Si Telegram falla, se registra en el log y no se reintenta ni se propaga el error. La conversación sigue apareciendo arriba en la bandeja.

**Aviso de prueba.** `POST /coordinacion-entrega/ajustes/telegram/prueba` envía «✅ Prueba de avisos de Rapix: el bot y el grupo están bien configurados.» y responde si salió:

- `{ enviado: true }`.
- `{ enviado: false, motivo: 'SIN_CONFIGURAR' | 'SIMULADO' | 'ERROR' }`.

Este envío no depende de `telegramActivo`, para poder probar antes de encender.

### API (todo con rol `ADMIN`, en `CoordinacionEntregaControlador`)

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /coordinacion-entrega/ajustes` | — | `whatsappActivo`, `telegramActivo`, `canalServidor` (valor de `COORDINACION_ENTREGA_CANAL`), `telegramConfigurado` (hay token y chat), y para cada interruptor general su último cambio (`{ usuario, fecha }` o `null`) |
| `PATCH /coordinacion-entrega/ajustes` | `{ whatsappActivo?: boolean, telegramActivo?: boolean }`, al menos uno | Los ajustes actualizados. Se audita cada interruptor que cambió de valor; si no cambia, no se audita |
| `POST /coordinacion-entrega/ajustes/telegram/prueba` | — | `{ enviado, motivo? }` |
| `GET /coordinacion-entrega/vendedores/:usuarioId` | — | `{ activa, consentimiento: { autorizado, autorizadoEn }, ultimoCambio }`. 404 si no es vendedor |
| `PATCH /coordinacion-entrega/vendedores/:usuarioId` | `{ activa: boolean }` | Lo mismo que el `GET`. Se audita si cambia |

Las rutas por vendedor usan el id del usuario, que es el que ya maneja el panel en «Usuarios».

### Admin

- **«Configuración»:** sección nueva «Coordinación de entregas» con los dos interruptores generales, su último cambio y el botón «Enviar aviso de prueba».
  - Si `canalServidor` es `apagado`, el interruptor de WhatsApp aparece deshabilitado con el texto «Apagado en el servidor (COORDINACION_ENTREGA_CANAL)».
  - Si Telegram no está configurado, se indica «Falta configurar el bot en el servidor» y el botón de prueba queda deshabilitado.
  - Apagar WhatsApp pide confirmación: «Los paquetes recogidos desde ahora no recibirán mensajes y no se enviarán recordatorios. ¿Apagar?».
- **«Usuarios» › detalle de un vendedor:** dentro de la tarjeta «Perfil de vendedor», el interruptor «Coordinación por WhatsApp», la línea «El vendedor autorizó el contacto: Sí (fecha) / No» y el último cambio.
- **«Coordinación de entregas»:**
  - Franja de aviso arriba cuando WhatsApp general está apagado: «La coordinación por WhatsApp está apagada desde Configuración».
  - Lee `?hilo=<id>` al cargar y abre esa conversación. Si el hilo no existe, muestra un aviso y deja la bandeja normal.
- **Inicio de sesión:** hoy la guardia de autenticación manda a «Iniciar sesión» y, al entrar, se pierde la página pedida. Se guarda la ruta en `?retorno=` y, tras iniciar sesión, se vuelve a ella. Solo se aceptan rutas internas (empiezan con `/` y no con `//`) para no permitir redirecciones a otros sitios.

```
Configuración › Coordinación de entregas
  WhatsApp a destinatarios   [● Encendido]   Último cambio: Ana, 11/12 21:30
  Avisos por Telegram        [○ Apagado ]    [Enviar aviso de prueba]

Usuarios › Detalle del vendedor › Perfil de vendedor
  Coordinación por WhatsApp  [● Encendida]   El vendedor autorizó el contacto: Sí (05/12)
```

### Configuración en el servidor

- Variables nuevas, opcionales, en `esquema-validacion.ts` y `.env.example`: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `URL_PANEL_ADMIN` (la dirección del panel, sin barra al final). `FRONTEND_URL` no sirve para el enlace: hoy es la lista de orígenes permitidos por CORS.
- **Entorno local:** el preflight exige `TELEGRAM_BOT_TOKEN` vacío, igual que con WhatsApp. La guardia de red ya bloquea `api.telegram.org`.

**Lo que haces tú:**

1. Crear el bot con @BotFather y copiar su token.
2. Crear el grupo del equipo y añadir el bot.
3. Obtener el identificador del grupo (`chat_id`). Puedo sacarlo con la API de Telegram una vez que alguien escriba en el grupo.
4. Poner las tres variables en producción y aplicar la migración.

### Pruebas

- **Unitarias (backend):**
  - Las cuatro condiciones para escribir, en sus combinaciones.
  - `PAUSADA` y `VENDEDOR_PAUSADO` en `iniciarParaPedido` y en el inicio manual.
  - El bot de Baileys no inicia con WhatsApp general apagado ni con el vendedor apagado, y sigue iniciando para un vendedor sin consentimiento.
  - El recordatorio se marca sin enviarse con WhatsApp general apagado y no sale al volver a encender.
  - Telegram: texto sin datos personales, con y sin enlace; no se envía con `telegramActivo = false`, ni en `dry-run`, ni sin configuración, ni con `TOMADA_POR_AGENTE`; un error de Telegram no rompe la escalada.
  - Auditoría solo cuando el valor cambia.
  - Sin la fila `global`, todo encendido.
- **Unitarias (admin):** interruptores y sus estados deshabilitados, confirmación al apagar, apertura por `?hilo=`, y retorno tras iniciar sesión, incluido el rechazo de rutas externas.
- **Locales, con peticiones reales** (regla del proyecto para endpoints nuevos):
  - Los cinco endpoints, con sus validaciones, el 401 sin sesión y el 403 con rol distinto de `ADMIN`.
  - Forzar una escalada con un webhook simulado y ver `[DRY-RUN] canal=TELEGRAM` en el log.
  - Apagar WhatsApp general y comprobar que un paquete recogido no abre conversación.
  - Revisar las tres pantallas del admin.
- **Envío real a Telegram:** solo con tu autorización y hacia un grupo de prueba.

### Decisiones tomadas sin consultar (se pueden cambiar)

- El push a los administradores se mantiene.
- Sin reintentos si Telegram falla.
- Sin aviso cuando un agente toma la conversación.
- Nombre de la variable del panel: `URL_PANEL_ADMIN`.
- Los interruptores general y por vendedor también detienen el bot anterior de Baileys; el requisito de consentimiento sigue siendo solo del bot nuevo.
- Con WhatsApp general apagado, las conversaciones abiertas no reciben recordatorio, pero sí respuestas si la persona escribe.
- El interruptor por vendedor solo afecta a paquetes nuevos.
- El inicio manual desde el panel respeta los interruptores.
- El aviso de prueba de Telegram funciona aunque los avisos estén apagados.
- Sin caché de los interruptores.

Esfuerzo estimado: día y medio.
