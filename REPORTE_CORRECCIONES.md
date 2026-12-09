# Reporte de correcciones – Rapix (diciembre 2026)

Rama: `feat/correcciones-dic-2026` (sin push, un commit por ítem). Todo se probó en un entorno local aislado con una copia del backup de producción; **ningún mensaje salió hacia personas reales** (ver «Entorno y bloqueo de envíos»).

> Los datos de la copia son reales. En este reporte los paquetes reales se identifican solo por su código de seguimiento; las capturas contienen nombres y direcciones reales y por eso **no están versionadas** (quedan en `entorno-local/generado/capturas/`, ignorada por git).

## Estado

| Ítem | Tipo | Estado |
|---|---|---|
| Entorno aislado y bloqueo de envíos | Fase 1 | ✅ Completado |
| R1 – La app se cierra al tomar la foto de entrega | Bug | ✅ Completado |
| R2 – El mapa no muestra la ruta | Bug | ✅ Completado (con una decisión pendiente sobre pedidos sin coordenadas) |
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

---

## R2 – El mapa no muestra la ruta (recogida y entrega)

**Causa raíz (reproducida en el emulador con 7 recogidas y 5 entregas reales reactivadas)**

Había tres mapas con tres comportamientos distintos, y ninguno dibujaba una ruta real:

1. **Pestañas «Ruta» de Recoger y de Entregar**: nunca pedían una ruta. Ordenaban las paradas en el teléfono y las unían con **líneas rectas**. Además solo dibujaban la línea si había al menos dos puntos, y la ubicación del repartidor solo se pedía al pulsar «Iniciar ruta»: con una sola parada no se veía nada.
2. **Pestaña «Mapa»**: sí llamaba al backend, pero este rechazaba con `400` cualquier petición de más de 12 puntos (el límite de Mapbox Optimization). Con el repartidor más 12 paradas, el caso del emulador, la respuesta fue `400 puntos must contain no more than 12 elements`. La app **ocultaba el error** y caía a un respaldo que ordenaba con una distancia mal calculada (`lat2 - lng1` en vez de `lng2 - lng1`) y dibujaba rectas.
3. Aun con 12 puntos o menos, el backend forzaba como final de la ruta la última parada de la lista recibida, que era arbitraria.

Otros defectos encontrados en el mismo código:

- La parada actual se identificaba por su posición en la lista. Al completar una recogida la lista se acortaba y la posición avanzaba a la vez, así que **se saltaba una parada**.
- La lista y el mapa se ordenaban por separado, por lo que no coincidían.
- Cada posición nueva del GPS (cada 5 m) reordenaba toda la ruta.

**Hallazgo sobre los datos: la mayoría de los pedidos no tiene coordenadas de destino**

En la copia de producción solo **8 de 89 pedidos** tienen coordenadas de destino. Al crear un pedido la ubicación del destinatario es opcional (enlace de Google Maps o punto en el mapa) y casi nunca se envía. Un pedido sin coordenadas no se puede colocar en el mapa ni entrar en una ruta, con ningún proveedor. Antes esos pedidos simplemente no aparecían, sin explicación. Ver «Decisión pendiente».

**Cambios**

*Backend* (`backend/src/modulos/mapas/`), `POST /mapas/optimizar-ruta`:

- El primer punto es la ubicación del repartidor; el final de la ruta es libre. Acepta hasta 50 puntos.
- Hasta 12 puntos: Mapbox Optimization ordena con tiempos reales de conducción y devuelve el trazado (una llamada).
- Más de 12 puntos: orden «más cercano primero» mejorado (2-opt) y trazado por calles con Mapbox Directions, en bloques de 25 puntos.
- Si Mapbox falla, falta el token o se alcanza el límite diario, **ya no responde error**: devuelve el orden por cercanía con `aproximada: true`.
- Caché de 10 minutos por conjunto de paradas (el punto de partida se redondea a unos 11 m).
- Límite configurable de cálculos por repartidor y día (`MAPAS_LIMITE_DIARIO_POR_USUARIO`, 300 por defecto).
- Contadores diarios de llamadas reales a Mapbox en Redis, para medir el costo.

*App del rider*:

- `lib/features/rutas/` (nuevo): una sola ruta por modo (`rutaProveedor`), que usan los tres mapas y las dos listas. Agrupa las recogidas por tienda, pide la ruta al backend y, si no hay conexión, usa «más cercano primero» en el teléfono.
- Los tres mapas dibujan el trazado por calles y los marcadores numerados en orden de visita, y encuadran la ruta completa al abrir.
- Las listas de Recoger y Entregar muestran los pedidos **en el mismo orden que el mapa**, con el número de parada.
- La parada actual se identifica por clave, no por posición.
- La ruta se calcula desde la ubicación del repartidor sin esperar a «Iniciar ruta» (si el permiso ya está concedido; no se piden permisos nuevos).
- Aviso visible cuando la ruta es aproximada y cuando hay pedidos sin ubicación; en la lista esos pedidos van al final, bajo «Sin ubicación en el mapa».

**Cuándo se recalcula (control de costo)**

| Situación | ¿Llama a Mapbox? |
|---|---|
| Cambia el conjunto de paradas (una completada, una nueva) | Sí, de inmediato |
| El repartidor se desvía más de 150 m del trazado | Sí, como máximo una vez por minuto |
| La ruta era aproximada | Reintenta, como máximo una vez por minuto |
| Botón «Recargar» del mapa | Sí (la caché del backend absorbe repeticiones) |
| El repartidor avanza sobre la ruta | No |
| Deslizar para refrescar sin cambios en las paradas | No |

**Costo estimado**

Mapbox cobra por petición, sin importar cuántas paradas lleve. Directions y Optimization tienen cada una **100 000 peticiones gratis al mes**; después, 2 USD por cada 1 000 (precios publicados en mapbox.com/pricing; conviene confirmarlos en la cuenta).

- Por repartidor y día: entre 45 y 80 cálculos (uno al abrir, uno por parada completada en cada mapa que use, más los desvíos). Cada cálculo es 1 petición, o 2 si la ruta pasa de 25 paradas.
- Hoy (2 repartidores, 2 a 5 pedidos al día): menos de 1 000 peticiones al mes. **Costo: 0 USD.**
- Con 20 repartidores y 26 días: unas 42 000 peticiones al mes, repartidas entre las dos APIs. **Costo: 0 USD.**
- El nivel gratuito alcanza hasta unos 45 repartidores con ese uso. El peor caso está acotado por el límite diario: 20 repartidores agotando los 300 cálculos todos los días serían 156 000 peticiones, unos 112 USD al mes.
- Si la cuenta de Mapbox no tiene medio de pago registrado, el límite es de 10 000 peticiones al mes por API.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Recoger › Ruta con 7 tiendas reales | Trazado por calles, marcadores 1 a 7, parte de la ubicación del repartidor |
| Entregar › Ruta con 5 entregas reales | Trazado por calles, marcadores 1 a 5 |
| Mapa con 12 paradas (antes fallaba con `400`) | Trazado por calles, marcadores 1 a 12, ruta completa encuadrada |
| Lista de Entregar | Mismo orden y numeración que el mapa; 2 pedidos reales sin coordenadas al final, bajo «Sin ubicación en el mapa» |
| Lista de Recoger | Tiendas en el orden del mapa, con su número |
| Recálculo al completar una parada | Con la ruta iniciada, al llegar a la primera tienda el pedido pasó a `RECOGIDO`, la ruta pasó de 7 a 6 paradas y se registró una sola llamada nueva a Mapbox |
| Respaldo | Con el límite diario forzado: aviso «Ruta aproximada», orden por cercanía y rectas; al restaurarlo y recargar vuelve el trazado por calles |
| Backend por HTTP | 200 con 5, 12, 13 y 50 puntos; 400 con 51, con 1, con latitud inválida y sin cuerpo; 401 sin token; 403 como vendedor; la petición repetida no vuelve a llamar a Mapbox; la respuesta aproximada no se guarda en caché |
| Pruebas unitarias del backend | 19 (orden, polyline, bloques, servicio con Mapbox simulado: fallo, límite, caché) |
| Pruebas unitarias de la app | 30 nuevas (paradas, orden, desvío, política de recálculo) |

Las notificaciones de la recogida de prueba quedaron en `[DRY-RUN]`. A Mapbox solo se enviaron coordenadas de paradas.

**Decisión pendiente: pedidos sin coordenadas de destino**

Con el 91 % de los pedidos sin coordenadas, la ruta de entrega solo cubre una parte pequeña del trabajo real. Opciones:

1. **Pedir la ubicación al destinatario por WhatsApp** (recomendada): encaja con W1, que ya contempla que el destinatario comparta su ubicación. No cambia el trabajo del vendedor.
2. Hacer obligatoria la ubicación al crear el pedido: resuelve el problema de raíz, pero el vendedor muchas veces no la conoce.
3. Geocodificar la dirección escrita: barato de implementar, pero poco fiable con las direcciones que hay en los datos (muchas son solo el nombre de un lugar, sin calle ni número); pondría paradas en lugares equivocados.

**Pendiente / límites**

- **Orden de despliegue:** primero el backend, luego la app. La app nueva con el backend viejo funciona, pero con más de 12 puntos mostraría la ruta aproximada.
- Con más de 49 paradas en un mismo mapa la app usa el orden por cercanía sin trazado por calles.
- El desvío de ruta y el reintento se validaron con pruebas unitarias, no conduciendo.
- La pestaña «Mapa» sigue incluyendo como paradas los destinos de los pedidos «En curso» (comportamiento anterior, no modificado).
- El tramo ya recorrido de la ruta sigue dibujado hasta el siguiente recálculo.
- iOS no se probó.
