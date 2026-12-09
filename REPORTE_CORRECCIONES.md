# Reporte de correcciones – Rapix (diciembre 2026)

Rama: `feat/correcciones-dic-2026` (sin push, un commit por ítem). Todo se probó en un entorno local aislado con una copia del backup de producción; **ningún mensaje salió hacia personas reales** (ver «Entorno y bloqueo de envíos»).

> Los datos de la copia son reales. En este reporte los paquetes reales se identifican solo por su código de seguimiento; las capturas contienen nombres y direcciones reales y por eso **no están versionadas** (quedan en `entorno-local/generado/capturas/`, ignorada por git).

## Estado

| Ítem | Tipo | Estado |
|---|---|---|
| Entorno aislado y bloqueo de envíos | Fase 1 | ✅ Completado |
| R1 – La app se cierra al tomar la foto de entrega | Bug | ✅ Completado |
| R2 – El mapa no muestra la ruta | Bug | ⏳ Pendiente |
| C3 – Historial con fechas desordenadas | Bug | ⏳ Pendiente |
| R3 – Un solo «Total a cobrar» | Mejora | ⏳ Pendiente |
| C1 – Limitar notificaciones al vendedor | Mejora | ⏳ Pendiente |
| C2 – Nombre del destinatario en plantillas | Mejora | ⏳ Pendiente |
| C4 – Múltiples locales | Mejora | ⏳ Pendiente |
| C5 – Aviso de cuenta bancaria | Mejora | ⏳ Pendiente |
| R4 – «Voy en camino» / «Ya llegué» | Nueva | ⏳ Diseño pendiente de aprobación |
| C6 – Escanear viñeta | Nueva | ⏳ Diseño pendiente de aprobación |
| W1 – Coordinación por WhatsApp Cloud API | Nueva | ⏳ Diseño pendiente de aprobación |

---

## Entorno y bloqueo de envíos (Fase 1)

**Qué se hizo**

- Worktree aparte (`F:\rapix-dic`) con un stack Docker propio ligado a `127.0.0.1` (PostGIS, Redis, Mailpit, MinIO). El backup se restauró en la base local `rapix_dic`; nunca hubo conexión a producción.
- Interruptor global `MODO_SALIENTE=real|dry-run` (`backend/src/comun/compuerta-saliente/`). En `dry-run`, push (FCM), correo (SMTP y Mailgun) y WhatsApp (los cuatro tipos de envío y la propia conexión de Baileys, incluido `POST /whatsapp/sesion/vincular`) quedan registrados en el log como `[DRY-RUN]` y no salen. El log lleva solo identificadores internos, nunca teléfonos ni correos.
- `CRON_HABILITADO=false` apaga las dos tareas programadas.
- `.env` sintético sin credenciales de proveedores; el correo apunta a Mailpit local.
- Neutralización de la copia (`entorno-local/neutralizar.sql`): 197 tokens de dispositivo y la sesión de WhatsApp eliminados; teléfonos y correos reemplazados por valores ficticios.
- Guardia de red (`entorno-local/scripts/guardia-red.cjs`): el proceso del backend solo puede abrir conexiones a loopback y a `api.mapbox.com`.
- Preflight (`verificar-entorno-seguro.mjs`) que impide arrancar el backend con una configuración que no sea la de este entorno.

**Cómo se probó**

- `node entorno-local/scripts/demostrar-bloqueo.mjs`: recorre un pedido de prueba completo (crear → asignar → aviso de llegada → recoger → tránsito → intercambio → reparto → entregar). Resultado: 9 envíos interceptados (7 push, 1 correo, 1 WhatsApp), buzón de Mailpit vacío, 0 intentos de salida en la guardia, 0 tokens de dispositivo. Imprime `BLOQUEO VERIFICADO`.
- Autoprueba de la guardia: `fetch`, `https.get` y TCP crudo hacia fuera quedan bloqueados; loopback funciona.
- El preflight rechaza 6 configuraciones inseguras (BD remota, credenciales presentes, `MODO_SALIENTE=real`, etc.).
- Prueba unitaria de la compuerta (6 casos).

**⚠️ Requisito de despliegue**

Sin valor explícito, la compuerta solo envía de verdad cuando `NODE_ENV=production`. Ningún archivo de despliegue del repositorio define `NODE_ENV`, así que **en producción hay que fijar `MODO_SALIENTE=real`**; de lo contrario el backend arrancará en `dry-run` y no enviará notificaciones. El backend lo avisa en el log al arrancar.

---

## R1 – La app del rider se cierra al tomar la foto de entrega

**Causa raíz (reproducida en el emulador con `adb logcat`)**

La foto se toma con la cámara del sistema, que pasa al frente y deja la app en segundo plano. En teléfonos con poca memoria Android **mata el proceso de la app** mientras la cámara está abierta. Se reprodujo matando el proceso con la cámara delante:

```
I/ActivityManager: Killing 7072:com.rapix.rider/u0a230 (adj 700): kill background
I/ActivityManager: Start proc 8777:com.rapix.rider/u0a230 for content provider {…ImagePickerFileProvider}
```

Al aceptar la foto la app arrancaba de cero en «Recoger»: el rider lo percibe como que «la app se cerró». La foto y el formulario se perdían porque:

1. la entrega en curso vivía solo en memoria (`File? _foto` y los campos de texto en el estado del widget);
2. nunca se llamaba a `retrieveLostData()`, el mecanismo de `image_picker` para recuperar la foto tras la muerte del proceso;
3. el arranque iba siempre a `/inicio/recogidas`.

Causas secundarias encontradas en el código:

- Un error de la cámara (por ejemplo, permiso denegado) no se capturaba y no mostraba nada.
- `_enviar` solo capturaba `ExcepcionApi`; cualquier otro error dejaba la pantalla sin respuesta.
- Si el token expiraba durante la subida, el reintento reutilizaba un `FormData` ya consumido, fallaba y **cerraba la sesión**.
- Tiempos de espera de 20 s para subir una foto con datos móviles.
- El backend cargaba en memoria la subida completa antes de rechazarla por tamaño.

**Cambios**

- `app_rider/lib/features/entregas/borrador_entrega.dart` (nuevo): la entrega en curso (pedido, foto, «recibido por», notas) se guarda en disco, con la foto copiada al directorio de documentos de la app. Vigencia de 24 h; se descarta si es de otro usuario.
- `pantalla_comprobante_entrega.dart`: guarda el borrador antes de abrir la cámara y al escribir; al abrir restaura el borrador y recupera la foto con `retrieveLostData()`; captura los errores de cámara (con acceso a Ajustes si falta el permiso); captura cualquier error del envío sin perder la foto; no deja salir mientras se envía; botón para descartar la entrega.
- `enrutador_app.dart` y `pantalla_splash.dart`: al abrir la app con una entrega a medias se vuelve directo a su comprobante.
- Foto redimensionada a un máximo de 1600 px por lado y calidad 80 antes de subir (antes solo se limitaba el ancho).
- `interceptor_error.dart`: el reintento tras refrescar el token clona el `FormData`.
- `pedidos_repositorio.dart`: 60 s de espera para la subida de la entrega.
- `main.dart`: registro de errores no capturados.
- `pantalla_cierre_diario.dart`: mismo resguardo de la cámara para la foto del cierre.
- Backend, `POST /pedidos/:id/entregar`: límite de 10 MB por archivo aplicado durante la subida (responde 413).

**Cómo se probó** (emulador Android 16, con el pedido real `DEL-2026-00008`)

| Prueba | Resultado |
|---|---|
| 10 fotos seguidas matando el proceso con la cámara delante (`probar-foto-entrega.sh … matar`) | 10 de 10 recuperadas |
| 10 fotos seguidas con «No conservar actividades» activo (`… no-conservar`; actividad en `state=DESTROYED` en cada vuelta) | 10 de 10 recuperadas |
| Cerrar la app a la fuerza y reabrirla | Vuelve al comprobante con la foto y el texto |
| Reiniciar el dispositivo y abrir la app | Vuelve al comprobante con la foto |
| Permiso de cámara denegado | Mensaje «Rapix necesita permiso para usar la cámara» con «Abrir ajustes»; la app sigue viva y conserva la foto anterior |
| Permiso concedido después | La captura vuelve a funcionar |
| Confirmar la entrega | Pedido `ENTREGADO`, borrador eliminado, lista actualizada |
| Foto en el admin | Visible en «Comprobantes» (1200×1600 px, 23 KB), con «Recibido por» |
| Backend por HTTP | 200 con foto; 413 con 11 MB; 400 sin foto; 401 sin token; 403 como vendedor; 400 con id inválido; 409 si ya estaba entregado |
| Pruebas unitarias del borrador (`flutter test`) | 10 de 10 |

Las notificaciones de esa entrega al vendedor real quedaron en el log como `[DRY-RUN]`.

**Pendiente / límites**

- La firma (opcional) no se guarda en el borrador: si la app se cierra hay que volver a firmar.
- En el emulador no se pudo forzar la falta de memoria real; se simuló con las dos vías que la provocan (muerte del proceso y destrucción de la actividad).
- iOS no se probó (el equipo es Windows). En iOS la cámara se presenta dentro de la app y el sistema no la mata en ese momento, pero el borrador persistente protege igual ante un cierre.
- El formulario del cierre diario no tiene borrador persistente; solo se protegió la cámara.
