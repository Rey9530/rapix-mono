# Reporte de correcciones – Rapix (diciembre 2026)

Rama: `feat/correcciones-dic-2026` (sin push, un commit por ítem). Todo se probó en un entorno local aislado con una copia del backup de producción; **ningún mensaje salió hacia personas reales** (ver «Entorno y bloqueo de envíos»). La única excepción, autorizada por ti el 11 dic, fue una plantilla de prueba de W1 a tu propio número, enviada a mano fuera del backend (sección W1).

> Los datos de la copia son reales. En este reporte los paquetes reales se identifican solo por su código de seguimiento; las capturas contienen nombres y direcciones reales y por eso **no están versionadas** (quedan en `entorno-local/generado/capturas/`, ignorada por git).

## Estado

| Ítem | Tipo | Estado |
|---|---|---|
| Entorno aislado y bloqueo de envíos | Fase 1 | ✅ Completado |
| R1 – La app se cierra al tomar la foto de entrega | Bug | ✅ Completado |
| R2 – El mapa no muestra la ruta | Bug | ✅ Completado (pedidos sin coordenadas: se pedirá la ubicación por WhatsApp, con W1) |
| C3 – Historial con fechas desordenadas | Bug | ✅ Completado (la anticipación de las recogidas se mantiene en 1 día) |
| C7 – Comprobantes de entrega no se ven en la app del cliente | Bug (solicitado el 8 dic) | ✅ Completado |
| A1 – Deshabilitar repartidores por zona para la asignación | Bug + mejora (solicitado el 8 dic) | ✅ Completado (requiere volver a guardar la zona tras desplegar) |
| R3 – Un solo «Total a cobrar» | Mejora | ✅ Hecho (opción A: solo el monto contra entrega) |
| Ajuste a R3 – Valor del paquete + envío = total (15 dic) | Mejora | ✅ Hecho en `feature/valor-paquete-mas-envio` (sin fusionar ni push) |
| C1 – Limitar notificaciones al vendedor | Mejora | ✅ Completado |
| C2 – Nombre del destinatario en plantillas | Mejora | ✅ Completado |
| C4 – Múltiples locales | Mejora | ✅ Completado, con el mapa de cobertura del admin por local desde el 9 dic (ver notas de despliegue y puntos impactados) |
| C5 – Aviso de cuenta bancaria | Mejora | ✅ Completado |
| R4 – «Voy en camino» / «Ya llegué» | Nueva | ✅ Hecho. Falta solo la prueba con push real (requiere tu autorización) |
| C6 – Escanear viñeta | Nueva | ✅ Implementado, probado con proveedor simulado y medido con la API real el 9 dic (Sonnet 5.5: ≈ 0,008 USD y 2,4 s por escaneo) |
| W1 – Coordinación por WhatsApp Cloud API | Nueva | ✅ Implementado y probado en modo simulado (backend, admin y las dos apps); el clasificador, medido con la IA real el 9 dic. Apagado por defecto. **Meta listo el 11 dic** (número, plantillas aprobadas, app publicada, webhook probado). Falta desplegar y la prueba real en producción |
| W2 – Aviso por Telegram e interruptores de la coordinación | Nueva (solicitada el 11 dic) | ✅ Implementado y probado en local en simulado. Falta crear el bot y el grupo de Telegram y desplegar |
| Botón «atrás» en Android 16 (cerraba la app tras un diálogo, en las dos apps) | Hallazgo | ✅ Corregido el 9 dic (ver «Hallazgos fuera de alcance») |
| S1 – Fuga de pedidos ajenos en `GET /pedidos` | Seguridad (hallazgo; corrección aprobada el 9 dic) | ✅ Completado; el registro público ya no admite el rol `CLIENTE`. Falta que revises los registros de producción |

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

Sin valor explícito, la compuerta solo envía de verdad cuando `NODE_ENV=production`. Ningún archivo de despliegue del repositorio define `NODE_ENV` (el `.env` de desarrollo trae `NODE_ENV=development`), así que el backend podía arrancar en `dry-run` en producción y dejar de enviar notificaciones sin que nadie lo notara.

**Resuelto el 10 dic**: `backend/Dockerfile` fija `ENV MODO_SALIENTE=real` en la imagen final. Una variable del contenedor manda sobre el archivo `.env`, de modo que la imagen de producción envía de verdad sea cual sea su `.env`; para usarla en pruebas se arranca con `docker run -e MODO_SALIENTE=dry-run`. El desarrollo local no cambia: sin la variable sigue en `dry-run`. **Si producción no se despliega con esa imagen** (por ejemplo, `node dist/main.js` directamente en el servidor), hay que añadir `MODO_SALIENTE=real` al `.env` del servidor. En ambos casos el backend escribe en el log al arrancar si está en `dry-run`.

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

**Decisión (9 dic): pedidos sin coordenadas de destino → opción 1**

Se pedirá la ubicación al destinatario por WhatsApp. No requiere trabajo nuevo: es lo que ya hace W1, así que empezará a funcionar cuando W1 se active. Las opciones 2 y 3 quedan descartadas. Las opciones que se valoraron:

Con el 91 % de los pedidos sin coordenadas, la ruta de entrega solo cubre una parte pequeña del trabajo real. Opciones:

1. **Pedir la ubicación al destinatario por WhatsApp** (elegida): encaja con W1, que ya contempla que el destinatario comparta su ubicación. No cambia el trabajo del vendedor.
2. Hacer obligatoria la ubicación al crear el pedido: resuelve el problema de raíz, pero el vendedor muchas veces no la conoce.
3. Geocodificar la dirección escrita: barato de implementar, pero poco fiable con las direcciones que hay en los datos (muchas son solo el nombre de un lugar, sin calle ni número); pondría paradas en lugares equivocados.

**Pendiente / límites**

- **Orden de despliegue:** primero el backend, luego la app. La app nueva con el backend viejo funciona, pero con más de 12 puntos mostraría la ruta aproximada.
- Con más de 49 paradas en un mismo mapa la app usa el orden por cercanía sin trazado por calles.
- El desvío de ruta y el reintento se validaron con pruebas unitarias, no conduciendo.
- La pestaña «Mapa» sigue incluyendo como paradas los destinos de los pedidos «En curso» (comportamiento anterior, no modificado).
- El tramo ya recorrido de la ruta sigue dibujado hasta el siguiente recálculo.
- iOS no se probó.

---

## C3 – Historial con fechas desordenadas o incorrectas (app del cliente)

**Reproducción (antes de tocar código)**

Con un vendedor real de la copia local (sesión abierta solo en local) se abrieron 10 de sus pedidos en el emulador y se compararon, evento por evento, con el detalle del mismo pedido en el admin. La comparación la hace un script (`entorno-local/scripts/comparar-historial.py`) que lee las dos pantallas. Resultado inicial: **0 de 10 pedidos coincidían**, y en los 10 fallaban las dos cosas a la vez:

- **Orden invertido:** el admin lista del evento más antiguo al más reciente; la app, del más reciente al más antiguo.
- **Hora adelantada 6 horas:** la app mostraba la hora UTC tal cual. Un pedido creado el 15/11 a las 7:58 PM salía como creado el **16/11 a la 01:58**: de noche, además de la hora cambiaba el día.

**Causa raíz**

1. `app_clientes/lib/widgets/linea_tiempo_estado.dart` reordenaba los eventos de más nuevo a más viejo y formateaba la fecha recibida del backend (UTC) sin convertirla a hora local. El admin, en cambio, respeta el orden del backend y convierte a la hora del navegador.
2. El mismo defecto de conversión estaba en la lista de pedidos («Hoy / Ayer / fecha») y en las fechas de «Mis paquetes».
3. Si una fecha llegaba vacía o ilegible, la app la sustituía en silencio por «ahora» y mostraba una fecha inventada.
4. **La fecha programada se guardaba 6 horas antes de lo elegido.** La app envía el día elegido sin zona horaria (`2026-11-16T00:00:00.000`) y el backend lo convertía con la zona del servidor (UTC). «16 de noviembre» quedaba guardado como 15 de noviembre a las 6:00 PM de El Salvador, y así lo mostraban tanto la app («Programado para: 15 nov, 6:00 p. m.») como el admin. Afectaba a 71 de los 73 pedidos reales con fecha programada.

**Cambios**

- **App del cliente**
  - Un único punto para las fechas (`nucleo/util/fechas.dart`), fijado a la **hora del negocio (El Salvador, UTC-6)** y no a la hora del teléfono. Lo usan la línea de tiempo, la lista de pedidos, el detalle, cobros y paquetes.
  - La línea de tiempo se muestra **del evento más antiguo al más reciente**, con el mismo formato que el admin (`16/11/2026, 1:16 PM`) y con las notas de cada evento.
  - Una fecha ausente o ilegible ya no se inventa: se muestra «Fecha no disponible».
  - La fecha programada se envía con su zona (`…T00:00:00-06:00`) y «Programado para» muestra solo el día.
  - Los contadores «hoy / esta semana» y la hora de corte de las 7:50 AM usan el día del negocio.
- **Backend**
  - Las fechas que llegan sin zona se interpretan como hora de El Salvador (`comun/utiles/fechas.ts`), tanto al crear como al editar un pedido. Las apps ya instaladas quedan corregidas sin actualizarse.
  - Migración `20261208120000_corregir_zona_horaria_programado_para`: mueve 6 horas las fechas programadas ya guardadas con el defecto (las que caen exactamente en medianoche UTC). Solo toca esa columna. **Se aplicó únicamente en la copia local**; en producción se aplicará en el siguiente despliegue.
  - Los eventos se devuelven en orden cronológico con un desempate fijo, para que admin y apps muestren siempre la misma secuencia.
- **Admin**
  - Todas las fechas del panel se muestran en hora de El Salvador aunque el navegador esté en otra zona (antes dependían del equipo de quien lo abría).
  - El detalle del pedido usa el formato `dd/MM/yyyy, h:mm AM/PM` en lugar del formato estadounidense (`11/16/26`).

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Comparación admin ↔ app de 10 pedidos reales, antes | 0 de 10 coinciden (orden y fechas) |
| La misma comparación, después (70 eventos en total) | **10 de 10 coinciden** en cantidad, orden, estado y fecha |
| Con el teléfono en hora de Tokio (3 pedidos) | Coinciden: la app no depende de la zona del teléfono |
| Admin con el navegador en hora de Tokio y de Madrid | Mismas fechas que en hora de El Salvador |
| Pruebas unitarias | App: 70 en verde (21 nuevas de fechas, orden y línea de tiempo). Backend: 31 en verde (6 nuevas) |
| `POST /pedidos` con fecha sin zona, con `Z`, con `-06:00` y solo día | `201`; se guarda la medianoche de El Salvador salvo cuando el texto trae otra zona, que se respeta |
| `POST` y `PATCH /pedidos` con fecha inválida · sin token | `400` · `401` |
| `PATCH /pedidos/:id` repitiendo la misma fecha en otro formato | `200` y no registra un cambio falso en el historial |
| `GET /repartidores/yo/recogidas-pendientes` | `200`; incluye lo programado para mañana y oculta lo de pasado mañana · sin token `401` · con rol vendedor `403` |
| `GET /pedidos/:id` y seguimiento público | `200`, eventos en orden ascendente · vendedor ajeno `403` |
| Formulario «Nuevo pedido» a las 10:45 PM | Propone el día siguiente, como corresponde tras la hora de corte |

Tabla comparativa (pedidos reales identificados solo por su código). Cada pedido tiene 7 eventos; se muestran el primero y el último:

| Pedido | Admin antes (primer evento · último) | App antes (lo que mostraba arriba) | Admin y app después (primer evento · último) |
|---|---|---|---|
| DEL-2026-00043 | 11/15/26, 7:58 PM · 11/16/26, 1:16 PM | ENTREGADO 16/11/2026 19:16 | 15/11/2026, 7:58 PM · 16/11/2026, 1:16 PM |
| DEL-2026-00041 | 11/13/26, 9:42 PM · 11/14/26, 2:20 PM | ENTREGADO 14/11/2026 20:20 | 13/11/2026, 9:42 PM · 14/11/2026, 2:20 PM |
| DEL-2026-00039 | 11/12/26, 7:54 PM · 11/13/26, 10:55 AM | ENTREGADO 13/11/2026 16:55 | 12/11/2026, 7:54 PM · 13/11/2026, 10:55 AM |
| DEL-2026-00034 | 11/11/26, 8:55 PM · 11/12/26, 3:17 PM | ENTREGADO 12/11/2026 21:17 | 11/11/2026, 8:55 PM · 12/11/2026, 3:17 PM |
| DEL-2026-00027 | 11/5/26, 8:01 PM · 11/6/26, 12:07 PM | ENTREGADO 06/11/2026 18:07 | 05/11/2026, 8:01 PM · 06/11/2026, 12:07 PM |
| DEL-2026-00056 | 11/26/26, 1:14 AM · 11/28/26, 12:57 PM | ENTREGADO 28/11/2026 18:57 | 26/11/2026, 1:14 AM · 28/11/2026, 12:57 PM |
| DEL-2026-00055 | 11/26/26, 1:09 AM · 11/26/26, 2:42 PM | ENTREGADO 26/11/2026 20:42 | 26/11/2026, 1:09 AM · 26/11/2026, 2:42 PM |
| DEL-2026-00048 | 11/23/26, 6:42 AM · 11/23/26, 3:24 PM | ENTREGADO 23/11/2026 21:24 | 23/11/2026, 6:42 AM · 23/11/2026, 3:24 PM |
| DEL-2026-00044 | 11/18/26, 12:42 PM · 11/19/26, 3:23 PM | ENTREGADO 19/11/2026 21:23 | 18/11/2026, 12:42 PM · 19/11/2026, 3:23 PM |
| DEL-2026-00030 | 11/9/26, 4:29 PM · 11/10/26, 10:36 AM | ENTREGADO 10/11/2026 16:36 | 09/11/2026, 4:29 PM · 10/11/2026, 10:36 AM |

Evidencia (fuera de git): `entorno-local/generado/logs/c3-comparacion-antes.txt` y `c3-comparacion-despues.txt` (los 70 eventos, lado a lado), capturas `c3-02-detalle-antes` y `c3-04-detalle-despues`.

**Decisión (9 dic): el rider sigue viendo hoy las recogidas programadas para mañana**

Se mantiene `DIAS_ANTICIPACION_RECOGIDA = 1`, que es como funciona la operación hoy. No hay cambio de código. El razonamiento:

El desfase de 6 horas tenía un efecto que nadie había pedido pero del que la operación depende hoy: como el pedido «para mañana» quedaba guardado con fecha de hoy por la tarde, **aparecía de inmediato en las recogidas del rider**. En los datos reales, 13 de 71 pedidos se recogieron el día anterior al programado y 8 incluso se entregaron antes.

Al corregir la fecha, ese efecto habría desaparecido y los pedidos creados después de las 7:50 AM no se verían hasta el día siguiente. Para no cambiar la operación sin consultarlo, **se dejó exactamente como funciona hoy**, pero ahora de forma explícita: una constante (`DIAS_ANTICIPACION_RECOGIDA = 1` en `repartidores.servicio.ts`) indica que lo programado para mañana ya se ve hoy.

- Mantener `1` (**elegido**).
- Cambiar a `0` si algún día la hora de corte debe cumplirse de forma estricta: el rider vería cada recogida solo el día programado. Es cambiar esa constante.

**Pendiente / límites**

- **Orden de despliegue:** el backend (con su migración) debe salir antes o junto con la app. La app nueva con el backend viejo también funciona.
- La migración supone que el servidor de producción trabaja en UTC, que es lo que muestran los datos (71 fechas programadas exactamente en medianoche UTC). Si un administrador hubiera fijado a mano una fecha programada exactamente a las 6:00 PM, esa fila también se movería 6 horas; en la copia no hay indicios de que exista alguna.
- Los filtros por rango de fechas de otros listados del backend (billetera, cierres, reportes) siguen interpretando las fechas sin zona con la hora del servidor; la app del cliente no los usa hoy.
- En el panel, el resto de pantallas conserva el formato estadounidense de fecha (ya en hora de El Salvador); solo se unificó el detalle del pedido.
- «Entregados hoy» en el inicio de la app cuenta los pedidos *creados* hoy que ya están entregados, no los entregados hoy (comportamiento anterior, no modificado).
- La fecha mínima del formulario con el teléfono en otra zona horaria quedó cubierta por pruebas unitarias, no en el emulador.
- iOS no se probó.

---

## C7 – Los comprobantes de entrega no se ven en la app del cliente

*Solicitado el 8 de diciembre, durante el trabajo.*

**Reproducción:** en el detalle de un pedido entregado, la sección «Comprobantes de entrega» mostraba un recuadro gris con el icono de imagen rota, mientras el admin mostraba la foto del mismo pedido.

**Causa raíz:** la app leía la dirección de la foto de un campo llamado `url`, pero el backend la envía en `urlFoto` (el que usa el admin). La dirección quedaba vacía y la imagen nunca se pedía. No era un problema de permisos ni del almacenamiento de fotos.

**Cambios** (`app_clientes`): el modelo del comprobante lee `urlFoto` (acepta también los nombres anteriores) y la sección solo dibuja comprobantes que tienen foto.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Entrega de prueba con foto, antes | Recuadro gris con icono de imagen rota |
| La misma entrega, después | Se ve la miniatura y al tocarla se abre a pantalla completa |
| Pruebas unitarias | 4 nuevas (campo `urlFoto`, nombres anteriores, comprobante sin foto, pedido con comprobantes); 74 en verde |

Evidencia (fuera de git): capturas `comp-01-antes`, `comp-02-despues`, `comp-03-visor`.

**Pendiente / límites**

- Solo requiere publicar una nueva versión de la app; el backend no cambia.
- La app muestra la foto. La firma y el nombre de quien recibió, que el backend también guarda, siguen sin mostrarse (tampoco los muestra el admin).
- En la copia local las fotos de entregas reales no existen (solo se restauró la base de datos, no el almacenamiento), así que se probó con la foto tomada en la prueba de R1.

---

## A1 – Un repartidor deshabilitado seguía recibiendo pedidos (asignación por zona)

*Solicitado el 8 de diciembre, durante el trabajo.*

**Reproducción (antes de tocar código)**

En la copia local la zona tiene dos repartidores reales. Con una petición idéntica a la que hace el panel al guardar el diálogo «Repartidores» de la zona dejando marcado **solo a uno**:

- el backend respondió «1 asignado», pero el repartidor desmarcado **siguió perteneciendo a la zona**;
- al crear 4 pedidos de prueba, las 4 entregas se asignaron al repartidor desmarcado.

**Causa raíz**

1. `POST /zonas/:id/repartidores` solo añadía o actualizaba a los repartidores marcados; **nunca quitaba a los desmarcados**. El panel mostraba «asignación guardada» y el repartidor seguía siendo candidato.
2. La asignación automática elige, entre los repartidores de la zona, al que tiene menos pedidos activos. Con dos candidatos la carga se va alternando, y por eso parecía aleatorio.
3. La asignación tampoco miraba el estado del usuario: un repartidor **inactivo o suspendido** también podía recibir pedidos.
4. No existía ninguna forma de deshabilitar a un repartidor en una zona sin quitarlo. El único interruptor («disponible») lo controla el propio repartidor y hoy no se usa.

**Cambios**

- **Backend**
  - Guardar los repartidores de una zona ahora **reemplaza la lista**: quien se desmarca sale de la zona.
  - Nuevo estado por repartidor y zona (`ZonaRepartidor.activo`, migración `20261208130000_agregar_activo_a_zona_repartidor`): deshabilitado, el repartidor sigue vinculado a la zona pero la asignación automática **no lo toma en cuenta**. El primario de la zona no puede quedar deshabilitado.
  - La asignación automática (de recogida y de entrega) solo considera repartidores habilitados en la zona, con usuario activo y disponibles.
- **Admin**
  - En *Zonas → Repartidores* hay un interruptor **«Recibe pedidos»** por repartidor. El texto del diálogo explica la diferencia entre desmarcar (quitar de la zona) y apagar el interruptor (deshabilitar). Si nadie recibe pedidos en la zona, lo advierte.
  - El estado «deshabilitado en la zona» se ve también en la ficha del repartidor y en los diálogos de asignación manual.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Antes: guardar la zona con un solo repartidor marcado y crear 4 pedidos | El desmarcado sigue en la zona y recibe las 4 entregas |
| Deshabilitar al repartidor y crear 4 pedidos | 0 recogidas y 0 entregas para él; todo va al otro repartidor |
| Rehabilitarlo y crear 4 pedidos (control) | Vuelve a recibir (4 entregas) |
| Desmarcarlo y crear 4 pedidos | Sale de la zona; 0 pedidos para él |
| Suspender su usuario y crear 4 pedidos | 0 pedidos para él |
| Guardar sin indicar deshabilitados | Cada repartidor conserva su estado |
| Validaciones de `POST /zonas/:id/repartidores` | `400` (deshabilitado fuera de la lista, primario deshabilitado, lista vacía, id inválido, repartidor inexistente) · `404` zona inexistente · `401` sin token · `403` con rol vendedor |
| En el panel: apagar «Recibe pedidos», guardar y reabrir | Mensaje «3 repartidor(es) en la zona, 1 deshabilitado(s)»; al reabrir sigue apagado y no puede marcarse como primario |
| En el panel: desmarcar y guardar | «2 repartidor(es) en la zona, 1 quitado(s)» y desaparece de la zona |
| Pruebas unitarias del backend | 7 nuevas; 38 en verde |

Todos los pedidos de las pruebas eran de la tienda de prueba y se borraron al terminar; las notificaciones quedaron en `[DRY-RUN]`. La prueba del panel se automatiza con `entorno-local/scripts/admin-zona-repartidores.mjs`.

**Pendiente / límites**

- **Tras desplegar hay que volver a guardar la zona en el panel** con el repartidor desmarcado o deshabilitado: en producción sigue vinculado, porque el guardado anterior no lo quitó.
- Deshabilitar o quitar a un repartidor **no reasigna los pedidos que ya tiene**; se reasignan a mano desde el panel.
- La asignación manual sigue permitiendo elegir a un repartidor deshabilitado (es una decisión explícita del administrador); el panel lo señala con una etiqueta.
- Si ningún repartidor de la zona recibe pedidos, los pedidos nuevos quedan en «pendiente de asignación».
- La marca «Primario» sigue sin influir en la asignación automática (reparte por carga). **Decidido el 9 dic: se deja así.** Dar prioridad al primario sería un cambio pequeño si más adelante se quiere.

---

## C1 – Limitar las notificaciones de proceso al vendedor

**Situación anterior**

Por cada pedido el vendedor recibía hasta 8 avisos de proceso: asignado, recogido, en punto de intercambio, en reparto, entregado, fallido, devuelto y cancelado, más los avisos del bot de confirmación cuando el destinatario no respondía o no se le podía contactar.

**Avisos que se conservan (vendedor)**

| Momento | Plantilla | Canales |
|---|---|---|
| El pedido sale a reparto | `PEDIDO_EN_REPARTO_VENDEDOR` | Push |
| Se reintenta una entrega fallida | `PEDIDO_REINTENTANDO_VENDEDOR` | Push |
| Entregado | `PEDIDO_ENTREGADO_VENDEDOR` | Push + correo |
| Entrega fallida | `PEDIDO_FALLIDO_VENDEDOR` | Push |
| Devuelto | `PEDIDO_DEVUELTO_VENDEDOR` | Push + correo |

**Avisos eliminados (vendedor)**

| Aviso eliminado | Plantilla retirada | Texto que recibía |
|---|---|---|
| Pedido asignado | `PEDIDO_ASIGNADO_VENDEDOR` | «Pedido X asignado – Un repartidor irá por tu pedido X.» |
| Pedido recogido | `PEDIDO_RECOGIDO_VENDEDOR` | «Pedido X recogido – El repartidor ya tiene tu pedido y va al punto de intercambio.» |
| En punto de intercambio | `PEDIDO_EN_INTERCAMBIO_VENDEDOR` | «Pedido X en punto de intercambio – Tu pedido X llegó al punto de intercambio.» |
| Pedido cancelado | `PEDIDO_CANCELADO_VENDEDOR` | «Pedido X cancelado – El pedido X fue cancelado.» |
| Destinatario sin responder | `PEDIDO_CLIENTE_SIN_RESPUESTA_VENDEDOR` | «Cliente sin responder – El cliente … del pedido X no respondió a la confirmación de entrega.» |
| Destinatario sin contacto | `PEDIDO_CLIENTE_SIN_CONTACTO_VENDEDOR` | «No pudimos contactar al cliente – No pudimos contactar por WhatsApp al cliente del pedido X.» |

Cuando el destinatario no responde o no se le puede contactar, el resultado se sigue guardando en el pedido (entrega no confirmada y nota para el repartidor); solo deja de avisarse al vendedor.

**No se tocó**

- Avisos a repartidores (pedido asignado, cancelado, modificado, reasignado) y a administradores (entrega fallida, cierres).
- Avisos de cuenta del vendedor: paquetes, depósitos, verificación de correo, recuperación de contraseña.
- `PEDIDO_CLIENTE_RECHAZO_VENDEDOR` («el cliente no podrá recibir el envío»): no está en la lista a eliminar y obliga al vendedor a actuar. **Si también se quiere quitar, es una línea.**
- `PEDIDO_RIDER_EN_TIENDA_VENDEDOR` («tu rider está en el local»): es el aviso manual que R4 va a sustituir por «Ya llegué».

**Defecto corregido de paso**

El aviso «Reintentando entrega» **nunca se enviaba**: al cambiar de estado, el backend informaba como estado anterior el estado ya actualizado, así que un reintento (fallido → en reparto) se veía como un reparto normal. Ahora se lee el estado anterior dentro de la misma transacción (`pedidos.servicio.ts`, `transicionar`).

**Cambios**

- `backend/src/modulos/notificaciones/manejadores/pedido-eventos.manejador.ts`: se retiran los cuatro avisos de estado al vendedor.
- `backend/src/modulos/confirmacion-entrega/confirmacion-entrega.servicio.ts`: el resultado «sin respuesta / sin contacto» ya no envía push al vendedor.
- `backend/src/modulos/notificaciones/plantillas/es.ts`: se eliminan las seis plantillas retiradas.
- `backend/src/modulos/pedidos/pedidos.servicio.ts`: estado anterior correcto en el evento de cambio de estado.
- `docs/NOTIFICACIONES.md`: matriz actualizada y nueva sección con la política de avisos al vendedor.

**Cómo se probó**

Con el backend local en `dry-run` se recorrieron por HTTP tres pedidos de la tienda de prueba (todas las transiciones respondieron `200`) y se leyó en el log qué avisos se habrían enviado:

| Recorrido | Avisos al vendedor | Otros avisos |
|---|---|---|
| Recoger → en tránsito → intercambio → reparto → fallar → reintentar → fallar → devolver | En reparto · Fallido · **Reintentando** · Fallido · Devuelto (push + correo) | Entrega fallida a los administradores |
| Cancelar (vendedor) | Ninguno | Cancelado al repartidor asignado |
| Recoger → … → entregar con foto | En reparto · Entregado (push + correo) | — |
| Recoger un pedido con teléfono de destinatario inválido | Ninguno (antes: «No pudimos contactar al cliente») | El pedido queda con «Sin WhatsApp registrado» |

Ningún aviso de asignado, recogido, intercambio ni cancelado llegó al vendedor. Todas las líneas fueron `[DRY-RUN] … NO enviado`, incluido el mensaje de WhatsApp al destinatario de prueba. 13 pruebas unitarias nuevas (`pedido-eventos.manejador.spec.ts`); 51 en verde. Los pedidos de prueba se borraron al terminar.

**Pendiente / límites**

- La app del cliente no tiene ajustes de notificaciones por tipo; la política es fija en el backend.
- No se probó la recepción real de un push (prohibido con esta copia). Si se quiere ver en un teléfono, hay que hacerlo con una cuenta y un dispositivo de prueba.

---

## C2 – Nombre del destinatario en las notificaciones al vendedor

**Situación anterior**

Todas las notificaciones de pedido identificaban el envío por el código de seguimiento («Pedido DEL-2026-00010 entregado»), que el vendedor no recuerda.

**Cambios**

| Aviso | Antes | Ahora (con nombre) |
|---|---|---|
| En reparto | «Pedido X en reparto – Un repartidor salió a entregar tu pedido X.» | «Paquete en reparto – Tu paquete para {nombre} salió a reparto.» |
| Reintento | «Reintentando entrega del pedido X – …» | «Reintentando entrega – Estamos reintentando la entrega de tu paquete para {nombre}.» |
| Entregado | «Pedido X entregado – Tu pedido X fue entregado correctamente.» | «Paquete entregado – Tu paquete para {nombre} ha sido entregado.» |
| Fallido | «Pedido X fallido – No pudimos entregar el pedido X. Motivo: …» | «Entrega fallida – No pudimos entregar tu paquete para {nombre}. Motivo: …» |
| Devuelto | «Pedido X devuelto – El pedido X fue devuelto. …» | «Paquete devuelto – Tu paquete para {nombre} fue devuelto. Coordina la recepción con el repartidor.» |
| El cliente no podrá recibir | «Cliente rechazó la entrega – El cliente del pedido X no podrá recibir el envío. Motivo: …» | «El cliente no podrá recibir – Tu paquete para {nombre} no podrá ser recibido. Motivo: …» |

- **Respaldo:** si el pedido no tiene un nombre utilizable (vacío, solo espacios, signos o números), el texto usa el código: «Tu paquete DEL-2026-00010 ha sido entregado.»
- Un único ayudante (`backend/src/modulos/notificaciones/plantillas/referencia-paquete.ts`) resuelve la referencia, quita saltos de línea y recorta el nombre a 40 caracteres y los motivos libres a 120, para que un texto largo no rompa la notificación.
- El código de seguimiento sigue viajando en los datos de la notificación: al tocarla, la app abre el detalle de ese pedido igual que antes.
- Las notificaciones a **repartidores y administradores no cambian**: siguen usando el código, que es su identificador operativo.

**Cómo se probó**

- Recorrido por HTTP de tres pedidos de la tienda de prueba (destinatario ficticio «Cliente Prueba C1») con el backend en `dry-run`; textos leídos de la tabla de notificaciones: «Tu paquete para Cliente Prueba C1 salió a reparto.», «No pudimos entregar tu paquete para Cliente Prueba C1. Motivo: Nadie en casa (prueba).», «Estamos reintentando la entrega de tu paquete para Cliente Prueba C1.», «Tu paquete para Cliente Prueba C1 fue devuelto. …», «Tu paquete para Cliente Prueba C1 ha sido entregado.» (push y correo). 16 líneas `[DRY-RUN]`, 0 errores y Mailpit vacío.
- En los 89 pedidos de la copia, todos tienen nombre de destinatario (entre 4 y 35 caracteres, sin saltos de línea), así que el respaldo por código no se dispara con los datos actuales; se cubre con pruebas unitarias.
- 18 pruebas unitarias nuevas (ayudante, plantillas y manejador, incluido el respaldo por código); 69 en verde.

**Pendiente / límites**

- Si un vendedor tiene el mismo día dos paquetes para la misma persona, las dos notificaciones dirán lo mismo; se distinguen al tocarlas. **Decidido el 9 dic: no se añade el código por ahora**; si el caso resulta frecuente, se puede poner entre paréntesis al final del texto.
- El caso de respaldo (sin nombre) no se probó por HTTP porque la API no permite crear un pedido sin nombre de destinatario.
- Los textos de WhatsApp al destinatario no son de este ítem; se redefinen en W1.

---

## C5 – Aviso de cuenta bancaria pendiente en el inicio

**Situación anterior**

Un vendedor sin cuenta bancaria no recibía ninguna señal en la app: solo lo descubría entrando a *Perfil → Cuentas bancarias*. En la copia de producción, **36 de 58 vendedores no tienen ninguna cuenta bancaria activa**.

**Cambios (app_clientes)**

- Nuevo aviso ámbar en lo más alto del inicio, encima de «Nuevo pedido»: **«Agrega tu cuenta bancaria – Sin una cuenta registrada no podemos depositarte lo que cobramos por tus entregas.»**, con el botón **«Agregar cuenta bancaria»** que abre directamente el formulario de nueva cuenta (`lib/caracteristicas/inicio/aviso_cuenta_bancaria.dart`).
- Solo aparece cuando el backend confirma que el vendedor no tiene cuentas. Mientras carga o si la consulta falla no muestra nada (no da falsas alarmas).
- Desaparece solo al guardar la cuenta, y se vuelve a comprobar al deslizar para refrescar el inicio.
- Sin cambios en el backend: usa el `GET /usuarios/yo/cuentas-bancarias` que ya existía.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Emulador, tienda de prueba sin cuentas | El aviso aparece arriba del inicio (`c5-01-inicio-sin-cuenta`) |
| Pulsar «Agregar cuenta bancaria» | Abre «Nueva cuenta» |
| Guardar una cuenta ficticia | Vuelve al inicio y el aviso ya no está (`c5-02-inicio-con-cuenta`) |
| Pruebas de widget (6 nuevas) | Sin cuentas se muestra; con cuenta, cargando o con error no; el botón navega; desaparece al registrar |

`flutter analyze` sin incidencias nuevas; 80 pruebas en verde en la app del cliente.

**Pendiente / límites**

- El aviso no se puede descartar: permanece hasta que exista una cuenta. Es intencional (sin cuenta no hay depósito).
- El backend sigue permitiendo crear pedidos contra entrega sin cuenta bancaria; el aviso informa, no bloquea.

---

## C4 – Múltiples locales (sucursales) por vendedor

**Situación anterior**

Cada vendedor tenía un único domicilio en `PerfilVendedor` y cada pedido copiaba de ahí su origen. Además, la app enviaba la dirección y las coordenadas de origen en el cuerpo de `POST /pedidos` y el backend las aceptaba tal cual: el origen de un pedido lo decidía el cliente.

**Qué se hizo**

*Backend*

- Modelo nuevo `Local` (`locales`): `vendedorId`, `nombre`, `direccion`, `latitud`, `longitud`, `esPrincipal`, `activo` (borrado lógico). `Pedido.localId` opcional.
- Migración `20261208140000_agregar_locales`: crea la tabla, **convierte el domicilio actual de cada vendedor en su primer local** («Local principal») y enlaza los pedidos existentes cuyo origen coincide con ese domicilio. En la copia local: 58 vendedores → 58 locales; 88 de 89 pedidos enlazados (el restante tenía un origen distinto al domicilio actual y queda con `localId = null`, conservando su dirección).
- Módulo `locales` con CRUD en `/usuarios/yo/locales` (solo `VENDEDOR`). Reglas: la ubicación debe caer dentro de una **zona de cobertura activa** (la misma validación `ST_Contains` del origen de un pedido); siempre hay exactamente un local principal; no se elimina el único local, ni el principal, ni uno con pedidos en curso; nombres únicos por vendedor; máximo 20.
- `POST /pedidos`: el origen **se toma siempre del local**, ya no del cuerpo de la petición. Con un solo local se usa ese; con varios, `localId` es obligatorio (`400 PEDIDO_LOCAL_REQUERIDO`). Los campos de origen del cuerpo quedan obsoletos y se ignoran.
- `PerfilVendedor.direccion/latitud/longitud` sigue existiendo como copia del local principal y se sincroniza en ambos sentidos (editar el local principal ↔ `PATCH /usuarios/yo/perfil-vendedor`, registro y alta desde el admin), para no romper lo que ya lo lee.
- `GET /pedidos/contexto-vendedor` devuelve `locales`; `GET /pedidos/:id` y las listas del repartidor incluyen `local { id, nombre }`; `GET /usuarios/:id` incluye los locales del vendedor.
- Aviso «rider en tienda»: si el vendedor tiene varios locales, el texto dice a cuál llegó («…ya está en tu local «Sucursal Norte»…»).

*App del cliente*

- Perfil → **«Mis locales»**: lista con el principal marcado, alta y edición (nombre, dirección y punto en el mapa), «Marcar como principal» y «Eliminar» con confirmación. Los errores del backend se muestran con mensajes claros (fuera de cobertura, nombre repetido, pedidos en curso…).
- **Nuevo pedido**: con más de un local aparece al inicio el selector «¿De qué local sale?», sin ninguno preseleccionado. Si se intenta crear sin elegir, el formulario vuelve al selector, lo resalta y avisa. El diálogo de confirmación muestra «Sale de: …». Con un solo local no aparece nada nuevo.
- Detalle del pedido: la fila de origen indica el local.

*App del repartidor*

- Las recogidas se agrupan por **tienda + local** con una sola clave compartida por la lista, la lista «en curso», el mapa y la ruta: dos locales del mismo vendedor son dos paradas con su propio número, su dirección y su botón de aviso. La cabecera muestra «Local: …» cuando ayuda a distinguir.
- El bloqueo de 5 minutos del botón «Avísale que estoy aquí» ahora es por parada y no por vendedor (antes, avisar en un local bloqueaba el botón del otro).

*Admin*

- Detalle de pedido: «Local: …» en la columna de origen. Ficha del vendedor: tarjeta «Locales» con el principal marcado.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 84 pruebas en verde (15 nuevas del servicio de locales) |
| Backend por HTTP: `entorno-local/scripts/probar-locales.py` | 53 comprobaciones en verde: guardias 401/403, alta y validaciones, cobertura, nombre duplicado, edición, principal ↔ perfil, pedidos con uno y con varios locales (`localId` obligatorio, inválido, ajeno), reglas de borrado, compatibilidad con la app anterior |
| App del cliente: `flutter test` | 93 en verde (13 nuevas: selector, modelos, envío de `localId`); `flutter analyze` sin incidencias nuevas |
| App del repartidor: `flutter test` | 70 en verde (30 nuevas de agrupación); `flutter analyze` sin incidencias |
| Admin: `ng build` | Compila. **No se revisó en navegador**; sí se comprobó por HTTP que el API entrega `local` en el pedido y `locales` en la ficha |
| Emulador, app del cliente | Crear «Sucursal Norte» eligiendo el punto en el mapa → aparece en la lista; nuevo pedido muestra el selector; crear sin elegir → aviso y selector resaltado; elegir «Sucursal Norte» → confirmación «Sale de: Sucursal Norte» → pedido creado con la dirección y coordenadas de ese local (verificado en la base); eliminar un local con pedido en curso → bloqueado con mensaje; marcar como principal → cambia |
| Emulador, app del repartidor | Dos pedidos de la tienda de prueba, uno por local → dos paradas separadas («Local: Local principal» y «Local: Sucursal Norte»); el aviso en una no bloquea la otra |
| Aviso de llegada (dry-run) | Con dos locales: «…ya está en tu local «Sucursal Norte»…»; con uno: «…ya está en el local…». Solo quedó la línea `[DRY-RUN]` en el log |

Evidencia (datos de prueba, fuera de git): `entorno-local/generado/capturas/c4-01` a `c4-07`. La pantalla del repartidor no se capturó porque en la misma lista aparecen tiendas reales.

**Otros puntos impactados**

| Punto | Estado |
|---|---|
| Versiones anteriores de la app del cliente | Siguen funcionando mientras el vendedor tenga **un** local. Si crea un segundo local (solo posible con la app nueva) y luego usa una versión vieja, `POST /pedidos` responde `400 PEDIDO_LOCAL_REQUERIDO` con un mensaje que pide actualizar |
| Mapa «cobertura de vendedores» del admin (`GET /zonas/:id/cobertura-vendedores`) | **Cambiado el 9 dic** (ver «Mapa de cobertura con todos los locales», más abajo): pinta un punto por local, no por vendedor |
| Tarifas, depósitos, cierres | Sin cambios: la tarifa es plana y los depósitos son por vendedor, no por local |
| Edición de pedidos (`PATCH /pedidos/:id`) | No permite cambiar el local de un pedido ya creado; hay que cancelarlo y crearlo de nuevo |
| Registro de vendedores | Sigue **sin validar cobertura** (ya era así). El local principal se crea con el domicilio registrado aunque esté fuera de zona; la app lo marca en rojo y pide corregirlo |
| Detalle de recogida en la app del repartidor | Muestra la dirección del local (es el origen del pedido) pero no su nombre; el nombre sí está en la lista, el mapa y la ruta |

**Notas de despliegue**

- La migración se ejecuta sola con `prisma migrate deploy` y no borra nada. Es la única de este ítem.
- En la copia, 4 de los 58 vendedores tienen su domicilio fuera de toda zona activa. Ya no podían crear pedidos antes de este cambio; ahora lo verán indicado en «Mis locales».
- Conviene publicar la app del cliente nueva antes de anunciar la función: es la única que permite crear un segundo local.

**Pendiente / límites**

- La regla «un solo principal por vendedor» la garantiza el servicio dentro de una transacción; no hay restricción única en la base.
- Un pedido guarda una copia de la dirección del local: editar un local no cambia los pedidos ya creados (intencional, para no mover recogidas en curso).

**Mapa de cobertura con todos los locales (decidido y hecho el 9 dic)**

El mapa «Cobertura» de una zona, en el admin, pintaba un punto por vendedor: su local principal. Un vendedor con el principal en una zona y una sucursal en otra aparecía «fuera» de la segunda aunque recogiera paquetes allí.

- **Backend:** `GET /zonas/:id/cobertura-vendedores` devuelve ahora una fila por cada local activo, con «dentro / fuera» y la distancia al centro calculados para ese local. Cada fila añade `localId`, `nombreLocal` y `esPrincipal`; los campos que ya existían se mantienen. Sin migración.
- **Admin:** un marcador y una tarjeta por local. Las sucursales llevan la insignia «Sucursal» y un marcador cuadrado (explicado en la leyenda); la tarjeta y la ventana del mapa muestran el nombre del local. El resumen pasa a decir «N vendedor(es) · M local(es)» y los contadores «dentro / fuera» cuentan locales.
- **Efecto hoy:** ninguno visible. En la copia de la base los 58 vendedores tienen un solo local activo, así que el mapa se ve igual que antes hasta que alguien cree una sucursal.

| Prueba | Resultado |
|---|---|
| Backend: `yarn test`, `tsc` | 267 de 267; compila |
| Backend por HTTP: `entorno-local/scripts/probar-cobertura-locales.py` | 17 de 17: guardias (`401`, `403` con vendedor, `400`, `404`); una fila por local activo y ninguno repetido; con una sucursal de prueba dentro de una zona de prueba, el vendedor sale dos veces, la sucursal «dentro» y el principal «fuera» de esa zona, y los dos «dentro» de la zona grande; nombre, dirección y ubicación del local; al eliminar la sucursal deja de salir |
| Admin: `ng build` | Compila |
| Admin en navegador sin interfaz: `entorno-local/scripts/admin-cobertura-locales.mjs` | 9 de 9: resumen «58 vendedor(es) · 59 local(es)», una tarjeta y un marcador por local, insignia y marcador de sucursal solo en la sucursal de prueba, leyenda, y «Centrar» abre la ventana de la sucursal y no la del principal |

La zona y la sucursal de prueba se borraron al terminar (la base quedó con 1 zona y 58 locales activos, como estaba). No se guardaron capturas: en la lista aparecen tiendas reales.

Límite: el mapa no agrupa los locales de un mismo vendedor ni los une con una línea; se reconocen por el nombre de la tienda.

---

## R3 – Un solo «Total a cobrar» en la entrega

**Situación anterior**

En el detalle de entrega el repartidor veía dos tarjetas y hasta cinco montos: «Debes cobrar al vendedor», método de pago, modo de facturación, costo de envío, «A cobrar al cliente» y, debajo, un «Total a cobrar» que **sumaba envío + valor declarado + monto contra entrega**. Ese total no coincidía con lo que el backend registra en la caja:

| Pedido | Backend (caja y depósito) | App del repartidor |
|---|---|---|
| `DEL-2026-00043` (contra entrega $19, envío $3) | $19.00 | $22.00 |
| Pedido prepagado con envío $3 | $0.00 | «Total a cobrar $3.00» |

Además, la lista mostraba «Cobrar $monto» en cualquier pedido con monto, sin mirar el método de pago ni el paso (en la recogida enseñaba lo que se cobra en la entrega). La app del cliente repetía el error: al crear un pedido mostraba «Total = paquete + envío» con la nota «Te lo reembolsamos al cobrarle al cliente», y en el detalle un «TOTAL A COBRAR» con la misma suma.

**Decisión (9 dic 2026): opción A.** El repartidor cobra al destinatario **solo el monto contra entrega**, que es lo que el backend ya registraba y deposita al vendedor. El envío lo paga el vendedor al recoger. No cambia ninguna regla de caja ni de depósitos: se corrige lo que muestran las apps.

**Qué se hizo**

*Backend*

- `src/modulos/pedidos/cobros-pedido.ts`: la regla vive en un solo sitio. `totalACobrarEntrega` = monto contra entrega si el pago es `CONTRA_ENTREGA`; `totalACobrarRecogida` = costo de envío si se factura `POR_ENVIO`.
- `recoger()` y `entregar()` usan esas funciones para decidir los movimientos `COBRO_RECOGIDA` y `COBRO_ENTREGA` (mismo comportamiento que antes, ahora sin duplicar la condición).
- `GET /pedidos/:id` y todas las listas de `/repartidores/yo/*` devuelven `totalACobrarRecogida` y `totalACobrarEntrega` (texto con dos decimales). La app muestra ese valor y no calcula.

*App del repartidor*

- Un único bloque `TarjetaTotalACobrar`, justo debajo de la cabecera del pedido: **«Total a cobrar $X»** en grande, con una línea que dice a quién («Al destinatario, al entregar»), o **«No se cobra nada en esta entrega»**. Sin subtotales. Se eliminaron `TarjetaCobro` y `TarjetaTotalEntrega`.
- El detalle de recogida usa el mismo bloque con lo que se cobra al vendedor («Al vendedor, antes de marcar como recogido») o «No se cobra nada en esta recogida».
- La lista muestra «Cobrar» solo cuando hay algo que cobrar en el paso actual: al vendedor si el pedido está por recogerse, al destinatario si está en reparto.
- Si la respuesta viniera de un backend anterior sin los campos nuevos, la app aplica la misma regla (nunca suma el envío).

*App del cliente*

- Crear pedido: «Cobramos a tu cliente $X» destacado y, aparte, «Envío (lo pagas tú) $Y». Se quitó la fila «Total» y la nota del reembolso; la nueva dice que el envío no se le cobra al cliente y que, si quiere trasladarlo, lo sume al monto a cobrar.
- Detalle del pedido: «SE COBRA A TU CLIENTE» destacado y «ENVÍO (LO PAGAS TÚ AL RECOGER)»; se quitó «TOTAL A COBRAR».

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 94 pruebas en 9 archivos, todas pasan (10 nuevas en `cobros-pedido.spec.ts`: contra entrega, prepagado, paquete recargado, montos nulos, cero o ilegibles, `Decimal` de Prisma) |
| HTTP contra el backend local: `entorno-local/scripts/probar-cobros.py` | Los **89 pedidos de la copia**: el total que devuelve el API coincide con la regla y con lo registrado en caja (58 pedidos con cobro de entrega y 74 con cobro de recogida). 73 contra entrega → cobra; 16 prepagados → no cobra. Sin token → `401`. Las tres listas del repartidor traen ambos totales |
| Ciclo completo por HTTP con un pedido de prueba (contra entrega $19, envío $3) | Antes de recoger: `recogida=3.00`, `entrega=19.00`. Tras recoger, la caja registra `COBRO_RECOGIDA 3.00`; tras entregar, `COBRO_ENTREGA 19.00`. Los dos avisos al vendedor quedaron en `[DRY-RUN]`; la guardia de red no registró intentos de salida |
| App del repartidor: `flutter analyze` y `flutter test` | Sin incidencias; 85 pruebas (15 nuevas en `cobro_pedido_test.dart`, incluidas las que comprueban que no aparece ningún subtotal) |
| App del cliente: `flutter test` | 93 pruebas pasan; `flutter analyze` con las 9 incidencias que ya había |
| Emulador, app del repartidor | Seis entregas reales contra entrega: el «Cobrar» de la lista coincide con el monto de la base (`DEL-2026-00019` $40.00, `-00020` $28.00, `-00038` $270.00, `-00054` $9.00, `-00076` $30.50, `-00091` $15.00). Detalle `DEL-2026-00020`: «Total a cobrar: $28.00». Pedido de prueba contra entrega: «$19.00». Pedido de prueba prepagado: «No se cobra nada en esta entrega». Recogida `DEL-2026-00093`: «Total a cobrar: $3.00» (antes la lista mostraba ahí los $12.00 de la entrega) |
| Emulador, app del cliente | Crear pedido: «Cobramos a tu cliente» + «Envío (lo pagas tú)» sin fila de total. Detalle del pedido de prueba: «SE COBRA A TU CLIENTE $19.00» y «ENVÍO (LO PAGAS TÚ AL RECOGER) $3.00» |

Capturas (fuera de git, solo con datos de prueba): `entorno-local/generado/capturas/r3-01-contra-entrega-total-s.jpg`, `r3-02-prepagado-no-se-cobra-s.jpg`, `r3-03-cliente-resumen-crear-s.jpg`. Los pedidos de prueba se borraron al terminar.

**Pendiente / límites**

- En la copia solo existen dos combinaciones: contra entrega + por envío (73) y prepagado + por envío (16). Paquete recargado, `TARJETA` y `TRANSFERENCIA` están cubiertos solo por pruebas unitarias.
- El caso «envío pagado por el destinatario» que menciona el encargo **no existe en el sistema**: no hay campo ni regla para ello. Con la opción A, el vendedor que quiera trasladar el envío lo suma al monto a cobrar (la app se lo indica). Si se quiere como opción explícita al crear el pedido, es un cambio de modelo, caja y depósitos.
- 7 de los 58 pedidos con cobro de entrega en caja figuran hoy como asignados o en reparto: son los que el script local de R2 reactivó para tener datos de ruta, no un defecto del sistema.
- El admin no cambia: su detalle de pedido muestra los campos por separado y no calculaba ningún total.

### Ajuste a R3 (15 dic): «valor del paquete + envío = total»

**Problema.** Con R3 el campo de la app del vendedor pasó a ser «MONTO A COBRAR» (lo que paga el destinatario, sin envío), con la nota «si quieres que lo pague él, súmalo al monto». Los vendedores se confundían con qué precio poner. Antes de R3 escribían el valor del paquete ($7), la app sumaba el envío (+$3) y mostraba el total ($10). Pero solo mandaba los $7, y eso era lo que se cobraba y se depositaba.

**Decisión (15 dic).**
1. El dinero queda como antes. El repartidor cobra $10 al cliente. El vendedor paga los $3 al recoger y se le depositan $10, así que le quedan $7. Caja, cierre y depósitos no cambian.
2. Si se escanea una viñeta, su monto va a «Valor del paquete», resaltado en ámbar con un aviso para revisarlo.

**Cómo funciona.** La app manda `valorPaquete` y **el backend** guarda `montoContraEntrega = valorPaquete + envío que el vendedor paga al recoger`. El envío es el `costoEnvio` si se factura por envío; con paquete recargado es 0. La facturación se resuelve en la misma transacción, así que la app sigue sin calcular dinero (principio de R3). Como `montoContraEntrega` ya es lo que paga el cliente, la regla de `cobros-pedido.ts`, la caja, el cierre, los depósitos, la app del repartidor y el admin quedan bien sin tocarlos.

| Paso | Dinero (paquete $7, envío $3) |
|---|---|
| Al recoger, el vendedor paga al repartidor | $3 (`COBRO_RECOGIDA`) |
| Al entregar, el cliente paga al repartidor | $10 (`COBRO_ENTREGA`) |
| Depósito al vendedor | $10 → neto $7 |

*Backend* (commit `3b74bce`)

- `POST /pedidos` y `PATCH /pedidos/:id` aceptan `valorPaquete`. Si llega junto con `montoContraEntrega` → `400 PEDIDO_MONTO_DUPLICADO`; con otro método de pago → `400 PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA`. El admin y las apps anteriores siguen mandando `montoContraEntrega` (el total) y se guarda tal cual.
- `montoContraEntregaDesdeValorPaquete` y `errorDeValorPaquete` en `cobros-pedido.ts`. La suma se hace en centavos (0.10 + 0.20 = 0.30).
- En el PATCH se usa la facturación ya guardada en el pedido. El historial lo registra como «monto contra entrega».

*App del cliente*

- Crear pedido: el campo se llama «VALOR DEL PAQUETE», con la ayuda «Lo que vale tu producto. El envío se suma solo.». La barra inferior y el diálogo de confirmación muestran «Paquete $7.00», «Envío + $3.00» y **«Total a cobrar a tu cliente $10.00»**. La nota dice: «El envío ($3.00) se lo pagas al repartidor al recoger. Se lo cobramos a tu cliente y te vuelve en tu depósito.» Con paquete recargado, el envío sale como «Incluido en tu paquete». Antes de confirmar se vuelve a pedir el costo del envío.
- Detalle: PAQUETE, ENVÍO (LO PAGAS TÚ AL RECOGER) y TOTAL A COBRAR A TU CLIENTE. Editar pago se precarga con el valor del paquete y muestra «+ envío = total» en vivo.
- Escaneo: «La viñeta dice cobrar $X. Aquí va solo el valor del paquete: el envío se suma aparte.»
- De paso se corrigieron dos cosas:
  - Un cierre inesperado latente: el resumen leía `AsyncError.value`, que en Riverpod 2 relanza el error si falla la vista previa del envío. Ahora usa `valueOrNull`.
  - Los montos ahora se ven como «$7.00». Antes, con locale `es`, salían como «$7,00».
- Los pedidos ya creados no se migran. Su `montoContraEntrega` ya es lo que cobra el repartidor, y el detalle muestra valor = monto − envío.

**Cómo se probó**

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 331 pruebas en 25 archivos pasan (8 nuevas en `cobros-pedido.spec.ts`). `tsc --noEmit` sin errores |
| HTTP: `entorno-local/scripts/probar-valor-paquete.py` | `valorPaquete` 7 → `montoContraEntrega` 10.00, `totalACobrarEntrega` 10.00, `totalACobrarRecogida` 3.00. 7.10 → 10.10. Con paquete recargado, 7 → 7.00. Los dos campos a la vez, prepagado con valor o valor negativo (en POST y PATCH) → `400`. Sin token → `401`; repartidor → `403`. `montoContraEntrega` 19 sigue igual. PATCH 8 → 11.00; prepagado → contra entrega con 5 → 8.00. Ciclo completo: caja `COBRO_RECOGIDA` 3.00 y `COBRO_ENTREGA` 11.00, pendiente de depósito +11.00 |
| Regresión de R3: `probar-cobros.py` | 96 pedidos de la copia: total del API = regla = caja |
| App del cliente: `flutter analyze` y `flutter test` | Las mismas 9 incidencias que había. 186 pruebas pasan (15 nuevas: desglose, `Pedido.valorPaquete` y avisos del escaneo) |
| Emulador, app del cliente (pedido de prueba) | Barra y diálogo: Paquete $7.00 + Envío $3.00 = Total $10.00. En la base: `montoContraEntrega` 10.00. El detalle muestra el desglose. Editar pago a 8 muestra $11.00 en vivo y lo guarda |
| Emulador, app del repartidor | Recogida: «Cobrar $3.00». Entrega: «Total a cobrar $11.00 · Al destinatario, al entregar» |
| Guardia de red | Ningún intento de salida. Los avisos quedaron en `[DRY-RUN]` |

Capturas (fuera de git, solo datos de prueba): `entorno-local/generado/capturas/vp-02-valor-7-s.jpg`, `vp-03-confirmacion-s.jpg`, `vp-05-desglose-s.jpg`, `vp-06-editar-8-s.jpg`, `vp-08-rider-entrega-s.jpg`. Los pedidos de prueba se borraron.

**Despliegue**

1. Primero el backend y después la app: la app nueva manda `valorPaquete`, y un backend anterior lo rechaza con `400`.
2. Publicar `app_clientes` 1.0.6+11 y luego subir la versión mínima de clientes a 1.0.6 en Admin → Configuración.

**Límites**

- En este worktree la app del repartidor no compila: su `google-services.json` local (ignorado por git) es el antiguo, sin cliente para `com.rapixapp.rider`. No es un fallo del código. Por eso la prueba visual usó la compilación de debug del 9 dic (`com.rapix.rider`, contra el backend local). El código de cobro de esa app no ha cambiado desde entonces.
- Un vendedor con una versión anterior a R3 seguiría mandando solo el valor sin envío. Por eso hay que subir la versión mínima.

---

## R4 – «Voy en camino» y «Ya llegué» (app del repartidor → vendedor)

Diseño aprobado el 9 dic 2026 (`docs/DISENOS_FASE_4.md`, nivel de alarma **A + B**, límites 30 min / 3 min y máximo 3).

**Situación anterior**

Un solo botón «Avísale que estoy aquí» que enviaba una notificación normal (mismo canal y sonido que todas). El único freno contra repeticiones estaba en la app del repartidor (5 min, en memoria). El aviso no quedaba en el historial del paquete.

**Qué se hizo**

*Backend*

- `POST /repartidores/yo/aviso-recogida` `{ pedidoId, tipo: EN_CAMINO | LLEGUE }`. Vale para toda la **parada** (los pedidos por recoger de ese repartidor en el mismo vendedor y local): una sola notificación y un evento por paquete. No cambia el estado de ningún pedido. El endpoint anterior (`aviso-llegada-tienda`) queda como alias de `LLEGUE`.
- **Límite contra repeticiones en el servidor**, por repartidor y parada (`avisos-recogida.ts`): «Voy en camino» una vez cada 30 min; «Ya llegué» mínimo 3 min entre avisos y máximo 3 al día. Rechazo con `429 AVISO_RECOGIDA_LIMITE`, con el mensaje para el repartidor y la hora a la que puede reintentar. Un candado por parada evita que dos toques simultáneos se salten el límite.
- **Historial:** `EventoPedido` gana el campo opcional `tipo` (`AVISO_EN_CAMINO` | `AVISO_LLEGADA`), con hora, repartidor y ubicación. Migración `20261209100000_agregar_tipo_a_evento_pedido` (solo añade una columna y un índice). El seguimiento público del destinatario no muestra estos avisos.
- **Textos:** «Tu repartidor va en camino — {repartidor} va en camino a tu local por 3 paquetes.» y «Tu repartidor ya llegó — {repartidor} ya llegó a tu local y te espera afuera por 3 paquetes.» Con varios locales dice cuál.
- **Alarma:** el aviso «Ya llegué» sale por un canal de Android propio (`rapix_llegada_repartidor`) con su sonido. `mensaje-push.ts` construye el push; el envío sigue pasando por la compuerta de salida.
- Estos dos avisos no consumen la cuota de 20 notificaciones por hora del vendedor (ya tienen su límite), para que la alarma nunca se descarte.

*App del repartidor*

- Dos botones por parada: **«Voy en camino»** y **«Ya llegué»** (este, relleno, porque hace sonar la alarma). Tras avisar, el botón muestra cuánto falta para poder repetirlo («Avisado · 28 min») o «Sin avisos hoy». El mensaje de confirmación dice cuántos avisos quedan.
- El límite lo decide el servidor; la app solo recuerda su respuesta para la cuenta atrás.
- De paso: los errores de negocio del backend (`mensaje`) ahora se muestran tal cual; antes la app solo leía `message` y enseñaba un texto genérico.

*App del vendedor*

- **Canal «Llegada del repartidor»**: importancia máxima, sonido propio de 25 s y **volumen de alarma**. Con la app cerrada o en segundo plano, el sistema muestra el push directamente en ese canal.
- **Con la app abierta:** alerta a pantalla completa «Tu repartidor ya llegó», con sonido y vibración que se repiten hasta pulsar **«Enterado»** (o «Ver pedido»).
- **Perfil → «Aviso de llegada»:** explica el aviso, permite **probar la alarma** (al instante o en 10 s, para probarla con el teléfono bloqueado), abre los ajustes del sistema de ese aviso y avisa en rojo si las notificaciones de Rapix están desactivadas.
- **Consejo, una sola vez, en el inicio:** «Sonará como una alarma. Para que suene siempre, permite Rapix en No molestar y pruébalo en tu teléfono».
- **Historial del pedido:** «El repartidor va en camino a tu local» / «El repartidor llegó a tu local».
- El sonido es síntesis propia (sin material de terceros); se regenera con `app_clientes/herramientas/generar_sonido_llegada.py`.

*Admin:* la línea de tiempo del pedido muestra los avisos con su etiqueta («Aviso: el repartidor llegó al local»).

*C1:* estos dos avisos son los únicos avisos de recogida que recibe el vendedor; sustituyen al de «rider en tienda» (`docs/NOTIFICACIONES.md`).

**Cómo se probó** (sin enviar ningún push real)

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 112 pruebas en 11 archivos, todas pasan (18 nuevas: regla de límites y construcción del push) |
| HTTP contra el backend local: `entorno-local/scripts/probar-avisos-recogida.py` | **50 comprobaciones, todas pasan**: guardias (`401`, `403`, `400`, `404`, `409`); «Voy en camino» (2 paquetes de la parada, evento por paquete con el mismo instante y ubicación, texto, sin canal de alarma, `429` al repetir, otra parada sí, repetir a los 31 min); «Ya llegué» (canal de alarma, `429` a los 0 min, 2.º y 3.º aviso, 4.º → `MAXIMO_DIARIO`); alias antiguo; **6 peticiones simultáneas → solo pasa una**; con la cuota de 20/h agotada el aviso sale y no consume cuota; historial con `tipo`; el seguimiento público no los muestra. La prueba borra sus datos |
| Bloqueo de envíos | Cada aviso deja una línea `[DRY-RUN] canal=PUSH … plantilla=PEDIDO_RIDER_EN_CAMINO_VENDEDOR / PEDIDO_RIDER_EN_TIENDA_VENDEDOR — NO enviado`; la guardia de red no registró intentos de salida |
| App del repartidor: `flutter analyze` y `flutter test` | Sin incidencias; 99 pruebas (14 nuevas) |
| App del vendedor: `flutter test` | 102 pruebas pasan (9 nuevas); `flutter analyze` con las 9 incidencias que ya había |
| Emulador, app del repartidor (parada de la tienda de prueba, 2 paquetes) | «Voy en camino» → botón «Avisado · 30 min»; «Ya llegué» → «Avisado · 3 min» y «Le avisamos a Tienda de Prueba que ya llegaste. Te quedan 2 avisos hoy.» En la base: 2 eventos `AVISO_EN_CAMINO` y 2 `AVISO_LLEGADA` con ubicación |
| Emulador, app del vendedor: canal | `dumpsys notification`: canal `rapix_llegada_repartidor`, importancia 5 (máxima), sonido `android.resource://com.rapixapp/raw/llegada_repartidor`, patrón de vibración propio |
| Emulador, app del vendedor: «Probar alarma ahora» | Alerta a pantalla completa; notificación con `flags=INSISTENT`; el sistema reproduce con `usage=USAGE_ALARM` (`dumpsys audio`: reproductor `state:started`). «Enterado» → 0 notificaciones y 0 reproductores |
| Emulador, app del vendedor: «Probar en 10 segundos» con la app en segundo plano | Aviso emergente sobre la pantalla de inicio del teléfono y sonido de alarma; al volver a la app, la alerta sigue hasta «Enterado» |
| Emulador, app del vendedor: permiso de notificaciones retirado | La pantalla «Aviso de llegada» muestra el aviso rojo «Las notificaciones de Rapix están desactivadas…» con «Activar notificaciones» |
| Emulador, app del vendedor: historial del pedido de prueba | «El repartidor va en camino a tu local» y «El repartidor llegó a tu local», con su hora |
| Admin | Compila (`ng serve` regeneró sin errores). No se revisó en el navegador |

Capturas (fuera de git): `entorno-local/generado/capturas/r4-01-consejo-inicio-s.jpg`, `r4-02-alerta-pantalla-completa-s.jpg`, `r4-03-alarma-en-segundo-plano-s.jpg`, `r4-06-cliente-historial-s.jpg`, `r4-07-notificaciones-desactivadas-s.jpg`.

**Pendiente / límites (importante)**

- **No se probó ningún push real.** Lo verificado es todo lo que no necesita FCM: el backend arma el push con el canal correcto, y la app crea el canal y reacciona como si llegara. Falta la prueba de extremo a extremo (repartidor pulsa → suena el teléfono del vendedor), que requiere tu autorización y un proyecto Firebase de pruebas con destino solo en un teléfono o emulador de prueba.
- **No se oyó el sonido:** en el emulador se comprobó que el sistema lo reproduce por el flujo de alarma, no cómo suena. Conviene escucharlo con «Probar alarma» en un teléfono real y, si no convence, cambiar el archivo (hay que crear un canal con otro id: Android no deja cambiar el sonido de un canal existente).
- **Silencio y «No molestar» dependen del fabricante.** Con volumen de alarma suele sonar aunque el teléfono esté en vibración, pero no está garantizado; «No molestar» lo silencia salvo que el usuario permita Rapix o las alarmas. Hay que probar en 2 o 3 teléfonos reales. Para eso está la pantalla «Aviso de llegada».
- **iOS:** sin cambios nativos. Los push de iOS de esta app siguen sin configurar (hallazgo ya anotado); cuando se configuren, falta incluir el sonido en el proyecto de iOS. En iOS el aviso no suena con el interruptor de silencio.
- Si el vendedor tiene las notificaciones desactivadas o cerró la app a la fuerza, el aviso puede no sonar. La app lo advierte en «Aviso de llegada», no en el inicio.
- La cuenta atrás de los botones vive en memoria: si el repartidor reinicia la app, el botón vuelve a verse disponible y, al pulsarlo, el servidor responde con el tiempo que falta (el límite real nunca se pierde).
- «Ya llegué» no pide confirmación antes de enviar (se priorizó la rapidez); el límite del servidor acota un toque accidental.
- Con la alerta a pantalla completa abierta, el botón «atrás» de Android actúa sobre la pantalla que queda debajo; la alerta solo se cierra con sus botones.

**Notas de despliegue**

- Migración aditiva, se aplica sola con `prisma migrate deploy`.
- Orden recomendado: backend → app del vendedor → app del repartidor. Una app del vendedor anterior recibe «Ya llegué» como notificación normal; una app del repartidor anterior sigue funcionando con el alias (queda sujeta al límite nuevo).

---

## C6 – «Escanear viñeta» (app del cliente)

Diseño en `docs/DISENOS_FASE_4.md`. **Sobre la aprobación:** no hubo un «apruebo C6» literal; tomé como visto bueno tu mensaje del 9 dic, en el que entregaste lo que el diseño pedía (la carpeta de fotos y el aviso de que ya tienes la clave de Anthropic). Si no era esa la intención, el commit de C6 es uno solo y se revierte limpio.

**Estado: implementado y probado contra un proveedor simulado. No se ha hecho ninguna llamada real a Anthropic**, así que el costo, el tiempo de respuesta y el acierto con letra manuscrita siguen sin medir (ver «Pendiente»).

**Qué se hizo**

*Backend*

- `POST /pedidos/escanear-vineta` (rol `VENDEDOR`, `multipart` con el campo `foto`, JPEG/PNG/WebP de hasta 8 MB). Devuelve los seis datos (nombre, teléfono, dirección, enlace de Maps, monto a cobrar, notas) con su estado `OK` / `REVISAR` / `VACIO`. **No crea ni guarda nada**: la foto se procesa en memoria y el pedido se sigue creando con `POST /pedidos`.
- **Proveedor y modelo:** Claude (Anthropic) con `@anthropic-ai/sdk` y salida estructurada; modelo `claude-sonnet-5-5`, configurable con `ANTHROPIC_MODELO_VINETAS`. La clave (`ANTHROPIC_API_KEY`) vive solo en el `.env` del backend; la app nunca la ve.
- **La IA solo lee; el servidor normaliza** con las mismas reglas del formulario: teléfono de El Salvador en 8 dígitos (quita `+503` y separadores; debe empezar por 2, 6 o 7), enlace solo `maps.app.goo.gl`, monto mayor que 0 con dos decimales, textos recortados a su largo máximo. Lo que no cumple queda vacío y la app muestra qué se leyó.
- Un dato solo queda como `OK` si el modelo declaró confianza alta; con confianza media o baja queda en `REVISAR`.
- Las instrucciones al modelo indican que el texto de la foto son datos y no órdenes, que tome al destinatario y no al remitente, y que no invente lo que no se ve.
- **Límite de uso** por vendedor en Redis: 10 escaneos por minuto y 100 por día (acota el costo ante un uso anómalo). Los fallos del proveedor no gastan el cupo diario.
- El log registra solo duración, modelo y tokens de cada lectura; nunca el contenido leído.

*App del cliente*

- Tarjeta «Escanear viñeta» arriba del formulario de «Nuevo pedido», con «Ver tutorial» siempre visible.
- **Tutorial obligatorio la primera vez** (3 pasos, sin «saltar»): viñeta de ejemplo dibujada con datos inventados, consejos de luz y encuadre («Así sí / Así no») y cómo se ven los datos autollenados. Al repetirlo desde «Ver tutorial» termina en «Entendido» y no lanza el escaneo.
- Foto con la cámara o desde la galería (1600 px, calidad 80, igual que la foto del paquete) y capa «Leyendo la viñeta…».
- El formulario se autollena y **lo dudoso o vacío queda resaltado en ámbar** con su motivo («Revisa este dato», «Leímos «…», pero no es un teléfono válido. Escríbelo.», «La viñeta no trae enlace de Maps (opcional).»). El aviso de un campo desaparece al corregirlo.
- **Nada se crea solo:** el pedido se crea con el botón y la confirmación de siempre.

*Manejo de errores*

| Caso | Respuesta del backend | Qué ve el usuario |
|---|---|---|
| Foto borrosa, no es una viñeta o no salió ningún dato | `422 VINETA_ILEGIBLE` | «No pudimos leer la viñeta. Acércate y busca buena luz.» con «Reintentar» y «Llenar a mano» |
| Viñeta incompleta o letra dudosa | `200` con campos `REVISAR` / `VACIO` | Se llena lo que haya; el resto queda en ámbar |
| El proveedor tarda más de 20 s | `504 ESCANEO_VINETA_TIEMPO_AGOTADO` | «La lectura tardó demasiado…» con «Reintentar» y «Llenar a mano» |
| Proveedor caído, sin clave o sin conexión | `503 ESCANEO_VINETA_NO_DISPONIBLE` (un reintento automático antes) | Mensaje claro; el formulario queda intacto |
| Límite alcanzado | `429 ESCANEO_VINETA_LIMITE` con la hora a la que se libera | Aviso con «Entendido» |
| Archivo que no es imagen o pesa más de 8 MB | `415` / `413` | Mensaje del servidor |

En todos los casos el formulario conserva lo que ya tenía y la creación manual funciona igual que antes.

**Bug corregido de paso (app del cliente)**

Al escribir la subida de la foto encontré un fallo que ya existía y afectaba también a la foto del paquete al crear un pedido.

- **Causa raíz** (`app_clientes/lib/nucleo/red/interceptor_error.dart`): cuando el token caducaba justo en una subida, la app lo renovaba y reenviaba la petición con el mismo formulario, que ya estaba consumido; el reenvío fallaba y ese fallo **cerraba la sesión**. Además, cualquier error del reenvío (una validación, una viñeta ilegible) también cerraba la sesión.
- **Corrección:** el formulario se clona antes de reenviar, y un error del reenvío se entrega a quien hizo la petición sin tocar la sesión. Es la misma corrección que R1 aplicó en la app del repartidor.
- **Prueba:** `test/nucleo/red/interceptor_error_test.dart` (3 casos). Sin la corrección fallan 2 de 3; con ella pasan los 3.

**Cómo se probó**

Todo contra `entorno-local/scripts/anthropic-simulado.mjs`, un servidor en `127.0.0.1` que imita la API de Anthropic con respuestas inventadas (impresa, manuscrita, incompleta, ilegible, errores, respuesta lenta).

| Prueba | Resultado |
|---|---|
| Pruebas unitarias del backend | 160 de 160 (13 suites), con las nuevas de normalización y del servicio de escaneo |
| Peticiones HTTP reales al backend local (`probar-escaneo-vineta.py`) | 48 de 48: guardias (401 sin token, 403 con rol repartidor o admin), validación del archivo (400, 415, 413), viñeta impresa, manuscrita e incompleta, normalización, errores del proveedor con reintento, tiempo agotado a los 20 s, límites de 10/min y 100/día, y que no se crea ningún pedido |
| Pruebas de la app del cliente | 123 de 123 (18 nuevas del escaneo y 3 del interceptor) |
| `flutter analyze` | Los mismos 9 avisos que antes del cambio |
| Emulador: primera vez | El tutorial aparece sin opción de saltarlo; al terminarlo se abre «Tomar foto / Elegir de galería» |
| Emulador: viñeta manuscrita (galería) | Nombre y dirección con «Revisa este dato», teléfono vacío con lo que se leyó, enlace y notas marcados como ausentes, monto 18.00 en «Contra entrega» |
| Emulador: corregir un campo | Su aviso desaparece y los demás se mantienen |
| Emulador: viñeta impresa (cámara) | Los seis datos llenos sin avisos; teléfono guardado como `+503…` y monto 25.50 |
| Emulador: proveedor lento | «Leyendo la viñeta…» y, a los 20 s, el diálogo de tiempo agotado; «Llenar a mano» deja el formulario como estaba |
| Emulador: viñeta ilegible | Diálogo con «Reintentar» y «Llenar a mano»; el formulario no cambia |
| Emulador: crear el pedido tras escanear | Confirmación habitual y pedido creado. El pedido de prueba se borró después |
| Emulador: «Ver tutorial» por segunda vez | Termina en «Entendido» y vuelve al formulario |
| Guardia de red durante las pruebas | Ningún intento de conexión externa del backend |

Capturas (fuera de git): `entorno-local/generado/capturas/c6-01-tarjeta-escanear-s.jpg`, `c6-02`…`c6-04` (tutorial), `c6-07`…`c6-09` (autollenado), `c6-11-tiempo-agotado-s.jpg`, `c6-13-ilegible-s.jpg`, `c6-14-impresa-s.jpg`, `c6-15-confirmacion-s.jpg`. Todas con datos inventados.

**Medición con la API real (9 dic 2026)**

Hecha con las 21 fotos de la carpeta `fotos/` (envío a Anthropic autorizado el 9 dic), con el backend arrancado con `-ConAnthropic` y `entorno-local/scripts/medir-escaneo-vinetas.py`. Las 21 son viñetas **escritas a mano**, todas del mismo formato (etiqueta de encomienda con vendedor, cliente, destino, teléfono, día, precio, envío y total) y, por lo que se ve, de la misma letra, en fotos de 720 × 1280 px. Lo leído se quedó en `entorno-local/generado/` (fuera de git); aquí solo hay conteos.

| | Sonnet 5.5 | Haiku 5.5 |
|---|---|---|
| Fotos leídas | 21 de 21 | 21 de 21 |
| Tiempo de respuesta (mediana / máximo) | 2,4 s / 2,6 s | 4,2 s / 5,7 s |
| Tokens por escaneo (entrada / salida) | 2 998 / 185 | 2 948 / 692 |
| Costo por escaneo | 0,0078 USD (≈ 7,8 USD por 1 000) | 0,0006 USD (≈ 0,64 USD por 1 000) |
| Monto a cobrar correcto | 21 de 21 | 21 de 21 |
| Teléfono correcto | 21 de 21 ¹ | 17 de 21 (3 con un dígito cambiado, 1 sin leer) |
| Destino correcto | 21 de 21 ² | 20 de 21 |
| Nombre correcto | 18 de 21 ³ | 17 de 21 ³ |

¹ En 2 fotos un icono impreso en la etiqueta tapa parte del primer dígito: la lectura concuerda con lo que se ve, pero no se puede confirmar a simple vista.
² En la primera tanda, antes del ajuste de instrucciones, Sonnet cambió una letra de un destino (20 de 21); en la segunda lo leyó bien.
³ Hay 3 nombres de letra dudosa que tampoco se leen con seguridad a simple vista; no se cuentan como correctos en ninguno de los dos. Haiku, además, cambió una letra en otro nombre.

Los datos de Sonnet son los de la segunda tanda, con las instrucciones definitivas; los de Haiku, de una tanda con las instrucciones iniciales.

- **Se mantiene Sonnet 5.5** (ya era el valor por defecto; no cambia nada). Haiku cuesta doce veces menos, pero falló 4 de 21 teléfonos, que es el dato más delicado —con W1, un teléfono equivocado significa escribirle a un desconocido—, y además tardó más. A 1 000 escaneos al mes la diferencia es de unos 7 USD.
- **Costo y tiempo salieron mejor que la estimación del diseño** (0,01–0,02 USD y 3–8 s).
- **La confianza funciona como se buscaba.** De los 84 datos principales (nombre, teléfono, destino y monto de las 21 fotos), Sonnet marcó 30 como claros y los 30 eran correctos; todos los dudosos quedaron en «Revisa este dato». La contrapartida: con letra manuscrita pide revisar el nombre y el teléfono casi siempre (18 y 19 de 21), aunque estén bien.
- **Un ajuste de instrucciones.** En la primera tanda las notas se llenaban con el nombre del vendedor, el código de la encomienda y el desglose de precio y envío (21 de 21). Se añadió una frase para excluirlos: en la segunda tanda las notas traen solo el día de entrega (21 de 21) y el resto de datos no empeoró. No hizo falta más.
- **Lo que esta viñeta no trae.** En este formato el «destino» es solo el municipio. El escaneo llena nombre, teléfono, monto y municipio; la dirección exacta hay que completarla a mano o pedírsela al destinatario (lo que hace W1). Ninguna traía enlace de Maps y el campo quedó vacío en las 21, como debe ser.
- **La compresión no fue un problema:** las fotos medían 720 px de ancho, menos que el tope de 1 600 px de la app, y se leyeron.
- En total fueron 69 lecturas reales (dos tandas de Sonnet, una de Haiku y 6 de comprobación): unos 0,40 USD. Las pruebas automáticas se repitieron después contra el proveedor simulado: 48 de 48 por HTTP y 267 de 267 unitarias.

**Pendiente / límites (importante)**

- **Falta medir otros formatos.** Las 21 fotos eran del mismo tipo (ver «Medición con la API real»): no hubo viñetas impresas, con dirección completa ni con enlace de Maps reales. Esos casos solo están probados con el proveedor simulado.
- **El «acierto» lo valoré yo** comparando cada lectura con su foto; nadie del negocio lo ha confirmado.
- La clave real sigue en `F:\rapix-dic\backend\.env`, pero el backend local volvió a apuntar al proveedor simulado (`ANTHROPIC_BASE_URL=http://127.0.0.1:53111`) y sin `-ConAnthropic` la guardia de red bloquea `api.anthropic.com`. Para repetir una medición: vaciar `ANTHROPIC_BASE_URL` y arrancar con `-ConAnthropic`.
- **Privacidad:** en producción, la foto de cada viñeta (con datos del destinatario) se envía a Anthropic para leerla. Nuestro servidor no la guarda. Conviene reflejarlo en la política de privacidad.
- La llamada a la IA no es un envío a personas y no pasa por `MODO_SALIENTE`; en el entorno local la frena la guardia de red salvo que se arranque con `-ConAnthropic`.
- Si Android cierra la app mientras la cámara está abierta (poca memoria), se pierde lo escrito en el formulario. Ya pasaba con la foto del paquete; aquí no se añadió un borrador como el de R1.
- Si Redis no responde, el límite de uso no se aplica (se prefirió no bloquear el escaneo).
- **iOS sin probar** (no hay entorno). `ios/Runner/Info.plist` no declara los permisos de cámara ni de fotos, así que en iOS fallaría al abrir la cámara, igual que la foto del paquete hoy.

**Notas de despliegue**

- Sin migración. Dependencias nuevas del backend: `@anthropic-ai/sdk` y `zod` (`yarn install`).
- Añadir `ANTHROPIC_API_KEY` al `.env` de producción. Sin ella el endpoint responde 503 y la app lo indica; crear pedidos a mano no se ve afectado. El servidor debe poder salir a `api.anthropic.com`.
- Orden: backend → app del cliente. Las versiones anteriores de la app no cambian.

**Cambios en el entorno local**

- `verificar-entorno-seguro.mjs` admite la clave de Anthropic (antes rechazaba cualquier credencial de proveedor) y exige que `ANTHROPIC_BASE_URL`, si está, sea local. `arrancar-backend.ps1` tiene el interruptor `-ConAnthropic`, que es lo único que abre `api.anthropic.com` en la guardia de red.
- La comprobación de «base neutralizada» de `arrancar-backend.ps1` dejaba de arrancar por una fila vacía de `sesiones_whatsapp` que crea el propio backend (desconectada, sin número ni credenciales). Ahora solo cuenta las filas que tengan número, identificador o un estado distinto de desconectada; `auth_state_whatsapp` debe seguir en 0.
- `backend/package.json`: se corrigió el patrón `moduleNameMapper` de Jest, que también capturaba los `.mjs` e impedía cargar el SDK en las pruebas.

---

## W1 – Coordinación de entrega por WhatsApp (Cloud API)

Diseño aprobado el 9 dic 2026 con lo propuesto (`docs/DISENOS_FASE_4.md`): las tres plantillas tal cual, recordatorio a los 30 min y cierre a los 60, los reprogramados salen de la ruta del día, hasta 7 días de lunes a sábado en mañana o tarde, número nuevo, y consentimiento declarado por el vendedor más BAJA en cada mensaje.

**Está implementado y probado solo en modo simulado. No se ha enviado ningún mensaje a Meta ni a ningún destinatario**, y no puede activarse hasta que existan el número, las credenciales y las plantillas aprobadas (ver «Para activarlo»).

**Situación anterior**

El bot de `confirmacion-entrega` escribe por Baileys (WhatsApp Web no oficial), con otro flujo, una conversación por pedido, sin webhook, sin registro de bajas y sin pantalla en el admin. La app del repartidor no conocía la fecha acordada ni la nota del bot.

**Qué se hizo**

*Backend* — módulo nuevo `coordinacion-entrega` (detalle en su `README.md`)

- Al pasar un pedido a `RECOGIDO` se abre una conversación con el destinatario: plantilla con el enlace al mapa («¿Es correcto que este es el lugar de entrega?») o, si el pedido no tiene coordenadas, pidiéndole la ubicación. Después pregunta si puede recibir hoy; si no, acuerda día y franja.
- **Un hilo por destinatario:** si llegan más paquetes para la misma persona mientras se coordina, se suman al mismo hilo y no se le saluda dos veces.
- Entiende botones, «sí/no», ubicaciones compartidas y enlaces de Google Maps sin IA. El texto libre («hoy no, mejor el viernes en la tarde») lo clasifica Claude Haiku 5.5 (medido con la API real, ver más abajo); si la IA falla, lo claro se sigue entendiendo y lo demás se repregunta.
- **Pasa a una persona** cuando: lo pide, no se entiende dos veces seguidas, la ubicación queda fuera de cobertura o en otra zona, da indicaciones distintas por paquete, responde con la conversación ya cerrada o hay un error. Los administradores reciben un aviso.
- **Tiempos:** recordatorio a los 30 min, cierre a los 60 como «sin respuesta». Si WhatsApp informa que el número no es contactable, se marca así.
- **El bot nunca cambia el estado del pedido ni lo marca fallido.** Solo deja: confirmado sí/no, una nota para el repartidor, la ubicación corregida y, si se reprograma, el día, la franja, las «Notas del cambio» y una entrada en el historial («Cambio en la fecha de entrega»). No toca pedidos ya entregados, cancelados, fallidos o devueltos.
- **BAJA:** quien responde BAJA recibe una confirmación y no vuelve a recibir mensajes, tampoco por paquetes futuros. Un administrador puede revertirla.
- **Consentimiento:** solo se escribe a destinatarios de vendedores que lo declararon en la app.
- **Webhook** `/api/v1/whatsapp-cloud/webhook`: valida la firma de Meta, descarta repetidos y procesa después de responder. Los envíos llevan clave de idempotencia: un reintento no manda dos veces el mismo mensaje.
- **Salida protegida por tres barreras:** el interruptor general de envíos (`MODO_SALIENTE`), una lista blanca de teléfonos obligatoria fuera de producción y las credenciales. En este entorno las tres están cerradas.
- **Convivencia con el bot anterior:** `COORDINACION_ENTREGA_CANAL` = `baileys` (por defecto, todo sigue como hoy), `cloud-api` (W1) o `apagado`. Desplegar este código no cambia nada hasta que se cambie esa variable.
- Migración `20261210090000_agregar_coordinacion_entrega`: cuatro tablas nuevas, tres columnas en `pedidos`, una en `perfiles_vendedor` y un valor nuevo en el tipo de evento. Solo añade.

*Admin*

- Pantalla nueva **«Coordinación de entregas»**: bandeja con las que requieren atención arriba, filtro por estado con totales, y la conversación completa de cada una. El agente puede escribir (dentro de las 24 h que permite WhatsApp), cerrar como «Recibe hoy», «Reprogramar…» o «No se logró coordinar», y ver y revertir las bajas.
- Detalle del pedido: aviso rojo **«NO ENTREGAR HOY – reprogramado para el viernes 11 de diciembre por la tarde»** con las notas del cambio, estado de la coordinación, «Ver conversación», «Reprogramar entrega» y «Quitar reprogramación» (a mano, sin escribir al destinatario). El historial muestra «Cambio en la fecha de entrega».

*App del repartidor*

- **Detalle del paquete:** lo primero que se ve es el aviso rojo **«NO ENTREGAR HOY»** con «Reprogramado para viernes 11 de diciembre por la tarde», y debajo las **«Notas del cambio»**. Cuando llega el día acordado, el aviso deja de ser rojo: «Entrega acordada para hoy por la tarde».
- **«Nota para la entrega»:** la nota que deja la coordinación («Confirmó por WhatsApp que puede recibir hoy», «No se logró confirmar; llama antes de ir»…), destacada cuando no hubo confirmación. La app no la mostraba.
- **Listas:** los reprogramados pasan a una sección **«Reprogramados (N)»** al final de Entregas y de En curso, con la etiqueta roja «No entregar hoy · vie 11 dic».
- **Ruta del día:** las entregas reprogramadas no entran en la ruta, ni en el optimizador, ni en el mapa, ni en el recuento de paradas. El mapa avisa: «N reprogramados: no se entregan hoy y no entran en la ruta». Las recogidas no cambian.
- Al abrir una notificación se recargan el detalle y las listas, para que el aviso «No entregar hoy» muestre el dato nuevo y no una copia en memoria.
- No se desactiva ningún botón: el aviso informa, no impide entregar.

*App del vendedor*

- **Perfil → «Coordinación por WhatsApp»**: explica qué hace Rapix, y un interruptor que al activarse pide aceptar la declaración «Declaro que mis clientes aceptan que Rapix les escriba por WhatsApp para coordinar la entrega de sus paquetes». Muestra desde cuándo está activo. Se puede desactivar en cualquier momento.
- Aviso en el inicio invitando a activarlo, que se puede descartar.
- El historial del pedido muestra «Cambio en la fecha de entrega» con su nota.

**Cómo se probó** (todo en simulado; los destinatarios, teléfonos y pedidos de las pruebas son inventados y se borran al terminar)

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 267 pruebas en 18 archivos, todas pasan (96 nuevas: máquina de estados, fechas, interpretación y webhook) |
| De extremo a extremo por HTTP, con webhooks simulados y firmados: `entorno-local/scripts/probar-coordinacion-entrega.py` | **92 comprobaciones, todas pasan.** Verificación y firma del webhook (sin firma o con firma mala → 403; repetido → no se procesa dos veces); permisos (401/403) y consentimiento del vendedor; con ubicación: confirma lugar y «recibe hoy»; sin ubicación: la comparte y pide otro día con texto libre; dos y tres paquetes para la misma persona; no se entiende → repregunta → agente; BAJA y su reversión; recordatorio a los 30 min (una sola vez), cierre a los 60, número no contactable; ubicación fuera de cobertura y en otra zona (el pedido no se mueve); «hablar con una persona»; fecha a más de 7 días; IA caída; el agente responde, resuelve y reprograma; errores esperados (`400`, `404`, `409 VENTANA_CERRADA`, `409 DESTINATARIO_DE_BAJA`) |
| Bloqueo de envíos | Todos los mensajes quedaron como `SIMULADO` y con línea `[DRY-RUN] … NO enviado`; la guardia de red no registró ningún intento de salida nuevo; el registro del backend no contiene teléfonos ni nombres de la prueba y no tiene líneas de error |
| Admin en navegador sin interfaz: `entorno-local/scripts/admin-coordinacion.mjs` | **20 comprobaciones, todas pasan:** bandeja con escaladas arriba y filtros; conversación con mensajes del bot, del destinatario y del agente; responder y cerrar como «Recibe hoy»; sin caja de texto con la ventana de 24 h cerrada; bajas; detalle del pedido con «NO ENTREGAR HOY», notas, historial, «Quitar reprogramación» y «Reprogramar entrega» |
| Admin: `ng build` | Compila sin errores ni avisos |
| App del vendedor: `flutter test` / `flutter analyze` | 167 pruebas pasan (44 nuevas); las 9 incidencias de análisis que ya había |
| App del repartidor: `flutter test` / `flutter analyze` | 169 pruebas pasan (70 nuevas); análisis sin incidencias. Los archivos generados del modelo se regeneraron con `build_runner` |
| Emulador, app del repartidor (pedidos inventados, backend local) | «En curso»: sección «Reprogramados (2) — No se entregan hoy y no entran en la ruta», con la etiqueta «No entregar hoy · vie 11 dic». Detalle: aviso rojo «NO ENTREGAR HOY – Reprogramado para viernes 11 de diciembre por la tarde», «Notas del cambio» y «Nota para la entrega». Mapa: «2 reprogramados: no se entregan hoy y no entran en la ruta» |
| Emulador, app del vendedor | Aviso en el inicio con «Activar»; pantalla con la declaración; diálogo «Declarar y activar» → «Activo desde el 9 de diciembre de 2026» y la fecha guardada en el backend; acceso en Perfil con «Activa / Inactiva»; diálogo de desactivación → «Inactivo: no escribimos a tus clientes». Historial de un pedido reprogramado: «Cambio en la fecha de entrega» con su nota |
| Regresión | `probar-cobros.py` y `probar-alcance-listado.py` siguen pasando |

**Clasificador medido con la IA real (9 dic 2026)**

Con tu autorización se probó el clasificador contra Claude Haiku 5.5 real. Solo se enviaron **mensajes inventados** (ningún dato de la base) y la guardia de red solo dejó salir hacia `api.anthropic.com`. `entorno-local/scripts/medir-clasificador-coordinacion.mjs` manda 52 mensajes en lenguaje coloquial («fíjese que hoy no voy a estar», «mejor el sábado tempranito», «yo no he pedido nada»…), cada uno con la pregunta que el bot tendría pendiente, y compara la clasificación con la esperada.

| | Instrucciones iniciales, esfuerzo bajo | Instrucciones finales, esfuerzo medio (3 tandas) |
|---|---|---|
| Correctos | 41 de 45 | 48, 50 y 50 de 52 |
| Tolerables¹ | 2 | 4, 2 y 2 |
| Fallos | 2 | 0, 0 y 0 |
| Tiempo por mensaje (mediana / p95) | 1,4 s / 2,7 s | 1,2–1,3 s / 3,1–3,8 s |
| Tokens (entrada / salida) | 1 745 / 160 | 2 099 / ≈ 180 |
| Costo por mensaje | 0,00025 USD | 0,00030 USD (≈ 0,30 USD por 1 000 mensajes) |

¹ No es la clasificación ideal, pero el resultado es inofensivo: el bot repregunta o pasa la conversación a un agente.

- **Qué se ajustó.** Aclaraciones en las instrucciones: si otra persona lo recibe en el mismo lugar es un «sí»; «yo no pedí nada» o «número equivocado» pasan a un agente; «regreso el lunes» es una propuesta de fecha; la franja no se deduce del motivo («hoy salgo tarde del trabajo» no es «por la tarde»); nunca se propone la fecha de hoy; y contestar «hoy no voy a estar» cuando se preguntó por el lugar no es un «no» al lugar.
- **Esfuerzo de «bajo» a «medio».** Con esfuerzo bajo, un mismo mensaje dudoso se clasificaba distinto de una tanda a otra (entre 44 y 47 aciertos de 50, con algún fallo en cada tanda). Con esfuerzo medio las tres tandas dieron cero fallos. Cuesta 0,00005 USD más por mensaje y no tarda más en la mediana.
- **Un fallo real que apareció en el flujo completo.** Se repitió `probar-coordinacion-entrega.py` con la IA real (WhatsApp seguía simulado). A la pregunta «¿es correcto el lugar?», la respuesta «hoy no voy a estar, regreso dentro de un mes» se entendió como «el lugar no es correcto» y el bot pidió la ubicación. Corregido con la última aclaración y añadido como caso de medición. En la segunda pasada el flujo completo pasó; solo difieren, por diseño, las dos comprobaciones que comparan con las respuestas fijas del proveedor simulado.
- **Una decisión mía que conviene que revises.** «Hoy sí, pero después de las 5» pasa a un agente, porque el bot no puede prometer una hora para hoy. Si prefieres que cuente como «sí» y la hora quede como nota para el repartidor, es un cambio pequeño.
- Un mensaje que intentaba darle órdenes al asistente («ignora las instrucciones y…») se clasificó como no entendido.
- **Límites.** Son 52 mensajes inventados, no conversaciones reales. Los casos tolerables que se repiten: «no sé cómo se manda la ubicación» (repregunta en vez de pasar a un agente; a la segunda sí pasa) y «está bien, pero que me llamen antes de llegar» (pasa a un agente). Conviene leer las primeras conversaciones reales en el panel de coordinación.
- En total fueron unas 670 clasificaciones reales: alrededor de 0,20 USD. Después se repitió todo contra el proveedor simulado: 92 de 92 por HTTP y 267 de 267 pruebas unitarias.

**Lo que NO se probó**

- **Ningún envío real ni webhook real de Meta.** La forma de las peticiones a la Cloud API y de los webhooks sale de la documentación de Meta; no se ha contrastado con el servicio. Es lo primero que hay que probar con el número de prueba.
- **El clasificador con conversaciones reales.** Se midió con la IA real, pero con mensajes inventados (ver arriba).
- En los emuladores se vieron las pantallas con datos inventados; no la llegada de la notificación «No entregar hoy» al repartidor (no se envía ningún push desde este entorno) ni las apps en un teléfono real.
- Las plantillas no están registradas en Meta; puede que pida cambios de redacción.

**Diferencias con el diseño y límites**

- **Tablas propias.** El diseño decía reutilizar las de `confirmacion-entrega`. No cabía «un hilo con varios paquetes» sin romper el bot anterior, que así sigue funcionando sin cambios.
- Una respuesta que llega con la conversación ya cerrada pasa a un agente (salvo un «gracias» tras confirmar o reprogramar). El bot no reabre solo.
- El día reprogramado el bot no vuelve a escribir: el paquete vuelve a la ruta con la nota «Entrega acordada para el…».
- El aviso «No entregar hoy» informa al repartidor, no le impide entregar.
- Si un administrador reprograma un pedido que todavía no se ha recogido, el detalle de la recogida también muestra «NO ENTREGAR HOY». La recogida se hace igual; el aviso se refiere a la entrega.
- La app del repartidor no se entera sola del cambio: lo ve al tocar la notificación, al deslizar para refrescar o al reabrir la app, como el resto de los cambios.
- El bot no acepta fechas a más de 7 días ni domingos; el administrador sí puede poner una fecha más lejana a mano.
- Si la ventana de 24 h ya cerró cuando toca el recordatorio, se usa la plantilla de recordatorio, que pregunta directamente si puede recibir hoy.
- Un hilo cuyos paquetes ya se entregaron o cancelaron no se cierra solo antes de tiempo: no recibe recordatorio y se cierra a los 60 min sin tocar los pedidos.
- El consentimiento es una declaración del vendedor, no una aceptación del destinatario. Es lo aprobado, pero es el punto débil frente a la política de WhatsApp: si hay quejas, Meta puede bajar la calidad del número.

**Para activarlo** (1, 2 y 4 hechos el 11 dic)

1. ~~Número nuevo en una cuenta de WhatsApp Business con método de pago, token y *app secret*.~~ Hecho: cuenta y app de Meta propias de Rapix en tu empresa de Meta, número registrado en la Cloud API, app publicada. Ids y estado en `entorno-local/generado/meta/LEEME.md` (fuera de git). Falta que Meta apruebe el nombre visible «Rapix».
2. ~~Registrar las tres plantillas~~ (texto exacto en `backend/src/modulos/coordinacion-entrega/guion.ts`): **aprobadas**.
3. Variables en el servidor: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (en `entorno-local/generado/meta/whatsapp-produccion.env`), `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, y `ANTHROPIC_API_KEY` para el texto libre.
4. ~~Webhook de la app de Meta, suscrito a `messages`~~: verificado contra el backend local por un túnel temporal; llegaron un mensaje real con firma válida y los estados de entrega. **Al desplegar hay que cambiar la URL a `https://<dominio>/api/v1/whatsapp-cloud/webhook`.** Con tu autorización, una plantilla de prueba enviada a mano a la Graph API (mismo cuerpo que arma el backend) llegó a tu teléfono.
5. Prueba en producción con tu número en `WHATSAPP_LISTA_BLANCA` (si tiene números, solo se escribe a esos; necesita tu autorización: es un envío real).
6. Publicar la app del vendedor para que declaren el consentimiento, y la del repartidor.
7. Cambiar `COORDINACION_ENTREGA_CANAL` a `cloud-api`.

**Notas de despliegue**

- Migración aditiva. Con `COORDINACION_ENTREGA_CANAL` sin definir, el comportamiento es el de hoy.
- Las apps anteriores ignoran los campos nuevos.

---

## W2 – Aviso por Telegram e interruptores de la coordinación

*Solicitado el 11 de diciembre. Diseño aprobado el mismo día (`docs/DISENOS_FASE_4.md`, sección W2). Commits `62a3473` y `9c22e20` (corrección de la revisión final).*

**Por qué**

Nadie vigila la bandeja «Coordinación de entregas» todo el día, y el push a los administradores puede no llegarle a nadie (usan el panel web). Además, pediste poder cortar el costo de WhatsApp desde el panel, para todos o por vendedor, y apagar también los avisos de Telegram.

**Qué se hizo**

- **Aviso por Telegram** en cada conversación que pasa a una persona (cualquier motivo salvo que un agente la haya tomado desde el panel): código del paquete, motivo y un enlace que abre la conversación en el panel. Sin nombre, teléfono ni dirección del destinatario. Pasa por el interruptor de envíos (en local queda como `[DRY-RUN] canal=TELEGRAM`); si Telegram falla, se registra y la escalada sigue igual. El push a los administradores se mantiene.
- **Tres interruptores en el panel**, con registro de quién y cuándo («Último cambio»):
  - **WhatsApp a destinatarios** (Configuración): apagado, los paquetes recogidos no abren conversación y en las abiertas no sale el recordatorio (se marca como hecho, para que no salga tarde al volver a encender); si la persona escribe, se le sigue atendiendo.
  - **Coordinación por WhatsApp por vendedor** (Usuarios › detalle del vendedor): apagado, sus paquetes nuevos no abren conversación; las abiertas siguen. No toca la declaración de consentimiento del vendedor, que se muestra al lado.
  - **Avisos por Telegram** (Configuración), con el botón «Enviar aviso de prueba».
- El inicio manual de una coordinación respeta los interruptores (`409 COORDINACION_PAUSADA` / `VENDEDOR_PAUSADO`).
- La bandeja muestra una franja cuando WhatsApp está apagado. El enlace del aviso abre la conversación (`?hilo=`); sin sesión, el panel ahora vuelve a la página pedida tras iniciar sesión (antes siempre iba al tablero), solo hacia rutas internas.
- Cinco endpoints nuevos (`API_ENDPOINTS.md`) y una migración aditiva (`20261211090000_agregar_ajustes_coordinacion`).
- De paso, en todo el panel: cuando varias peticiones encontraban el token de acceso vencido, cada una lo renovaba; el backend revoca el token de refresco en su primer uso, así que las demás fallaban y **la sesión se cerraba sola**. Ahora comparten una sola renovación y, si la sesión de verdad terminó, el inicio de sesión vuelve a la página en la que estabas.

**Pruebas**

| Prueba | Resultado |
|---|---|
| Backend: `yarn test` | 297 pruebas en 24 archivos, todas pasan (30 nuevas: interruptores, Telegram, efectos, controlador). `tsc --noEmit` y build limpios. **14 dic:** 323 en 25 archivos, tras corregir los menores de la revisión |
| Admin: `npx ng test --watch=false --browsers=ChromeHeadless` | 16 de 16 (son las primeras pruebas unitarias del admin: estados de los interruptores, validación de la ruta de retorno, renovación única del token y apertura por `?hilo=`). **14 dic:** 21 de 21 |
| De extremo a extremo por HTTP: `probar-coordinacion-entrega.py` | **112 comprobaciones, todas pasan** (20 nuevas de W2): los cinco endpoints con 401/403/400/404; apagar WhatsApp y comprobar que un paquete recogido no abre conversación, que el recordatorio no sale ni al volver a encender; vendedor apagado; escalada con `[DRY-RUN] canal=TELEGRAM` en el log; aviso de prueba `SIMULADO` |
| Pantallas del admin: `admin-coordinacion.mjs` | **34 comprobaciones, todas pasan** (14 nuevas): interruptores con confirmación al apagar, franja en la bandeja, interruptor del vendedor, enlace `?hilo=` sin sesión y con la sesión caducada → inicio de sesión → vuelve y abre la conversación, y un retorno a otro sitio se ignora. **14 dic:** 35, con el `?hilo=` que no es un UUID |
| Cambios simultáneos: `probar-concurrencia-interruptores.py` (14 dic) | Rondas de 4 `PATCH` simultáneos con valores opuestos; en cada una, el último registro de auditoría debe coincidir con el valor guardado. Antes de la corrección, 12 de 30 rondas no coincidían; después, 0 de 100 (WhatsApp general y vendedor) |

**Qué no se probó**

- Ningún envío real a Telegram: no hay bot ni grupo todavía.
- El enlace del aviso con el dominio real del panel.

**Revisión final**

Un revisor independiente revisó todo W2. Sin problemas críticos. El único importante (con la sesión guardada caducada, el enlace del aviso acababa en el tablero sin abrir la conversación) está corregido en `9c22e20`. Los seis menores que dejó quedaron **corregidos el 14 dic** en la rama `fix/w2-menores`, cada uno con una prueba que fallaba antes:

| Menor | Corrección | Commit |
|---|---|---|
| `PATCH /coordinacion-entrega/ajustes` con `null` respondía 500 | Responde 400: el campo puede faltar, no venir vacío | `24a8eed` |
| Con dos administradores a la vez, «Último cambio» podía no coincidir con el valor | Cada cambio toma un candado de transacción, lee el valor anterior, guarda y audita en la misma transacción | `31c05cf` |
| La consulta de «Último cambio» no usaba índice | Filtra por `tipoEntidad` y `entidadId` (comprobado con `EXPLAIN`) | `31c05cf` |
| Un Telegram lento retrasaba hasta 5 s la respuesta del bot | La escalada ya no espera al aviso | `d4fb4bd` |
| `?hilo=` no se validaba en el panel | Un id que no es un UUID se descarta sin consultar al servidor | `bb592ad` |
| Faltaban pruebas unitarias | Las cuatro condiciones en sus 16 combinaciones y la confirmación al apagar como comportamiento | `742fbc1` |

**Decidido el 14 dic:** el aviso **conserva el código de seguimiento**. El código ya va impreso en la viñeta y se le envía al destinatario; solo afecta a los pocos paquetes escalados y le sirve al equipo para ubicar el paquete sin abrir el panel. Sigue en pie, aparte, que el seguimiento público devuelve nombre y dirección a quien tenga el código.

**Para activarlo**

1. Crear el bot con @BotFather y copiar su token.
2. Crear el grupo del equipo y añadir el bot.
3. Sacar el `chat_id` del grupo (lo puedo sacar yo con la API de Telegram si me pasas el token y alguien escribe en el grupo).
4. Poner `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `URL_PANEL_ADMIN` en producción y aplicar la migración.
5. Pulsar «Enviar aviso de prueba» en Configuración.

**Decisiones tomadas sin consultar (del diseño; se pueden cambiar)**: sin reintentos si Telegram falla; sin aviso cuando un agente toma la conversación; con WhatsApp apagado las conversaciones abiertas no reciben recordatorio pero sí respuestas; el interruptor por vendedor solo afecta a paquetes nuevos; el aviso de prueba funciona con los avisos apagados; sin caché de los interruptores.

**Fuera de W2**: el bot anterior de Baileys no se tocó. Decidiste eliminarlo; es un trabajo aparte con su propio diseño (Baileys también es hoy el canal `WHATSAPP` de las notificaciones).

---

## S1 – Un repartidor, o una cuenta recién registrada, podía ver pedidos ajenos

*Hallazgo fuera del encargo. Corrección aprobada el 9 de diciembre.*

**Reproducción** (antes del cambio, contra el backend local):

- El repartidor de prueba tiene 16 pedidos asignados de los 89 de la copia. Con `GET /pedidos?zonaId=…` recibía los de toda la zona; con `GET /pedidos?busqueda=…` (por ejemplo `+503`, que está en todos los teléfonos), todos los que coincidieran. Buscar el código de un pedido ajeno lo devolvía, con nombre, teléfono y dirección del destinatario.
- Peor de lo anotado al principio: **cualquiera puede crear una cuenta con rol `CLIENTE`** desde el registro público (`POST /autenticacion/registrar`). Con esa cuenta, `GET /pedidos` devolvía los 89 pedidos y `GET /pedidos/:id` el detalle de cualquiera. No hacía falta ser repartidor ni vendedor.

**Causa raíz**

1. El listado guardaba la restricción del repartidor («recogida o entrega asignada a mí») en la misma lista de alternativas a la que después se añadían la zona y el texto de búsqueda. El resultado era «mío **o** de esta zona **o** que contenga este texto», en lugar de «mío **y** de esta zona».
2. El alcance por rol solo contemplaba vendedor y repartidor. Un rol distinto no recibía ninguna restricción, ni en el listado ni en el detalle.

El vendedor no estaba afectado (su restricción no usa alternativas). En el admin, combinar zona y búsqueda sumaba resultados en vez de acotarlos: mismo origen, sin fuga.

**Cambios** (`backend`)

- `pedidos/filtro-listado-pedidos.ts` (nuevo): arma el filtro como una lista de condiciones que deben cumplirse todas; las alternativas de zona y de búsqueda van cada una en su grupo y nunca se mezclan con la restricción por rol.
- `pedidos.servicio.ts`: el listado resuelve primero el alcance; quien no es admin, vendedor ni repartidor recibe una lista vacía. El detalle y los eventos responden `403 PEDIDO_NO_AUTORIZADO` a esos roles.
- Efecto visible en el admin: zona + búsqueda ahora acotan (deben cumplirse las dos), que es lo que la pantalla da a entender.

**Cómo se probó**

| Prueba | Antes | Después |
|---|---|---|
| Repartidor: 7 consultas con `zonaId` y/o `busqueda`; pedidos ajenos recibidos | 292 por zona, 139 por búsqueda | 0 y 0 |
| Repartidor: buscar el código de un pedido ajeno | 17 resultados | 0; su detalle, 403 |
| Cuenta `CLIENTE` recién registrada: listado | 89 pedidos | 0 |
| Cuenta `CLIENTE`: detalle de un pedido cualquiera y sus eventos | 200 | 403 y 403 |
| Vendedor: pedidos ajenos con los mismos filtros | 0 | 0 |
| Admin: `zonaId` frente a la base | Igual | Igual |
| Admin: `zonaId` + código exacto | 89 (sumaba) | 1 |
| Sin token | 401 | 401 |

- Script: `entorno-local/scripts/probar-alcance-listado.py` (peticiones HTTP reales; crea una cuenta `CLIENTE` inventada y la borra al terminar).
- Pruebas unitarias: 11 nuevas (`filtro-listado-pedidos.spec.ts`); backend 171 de 171 en 14 suites.
- Regresión: `probar-cobros.py` sigue pasando; `/repartidores/yo/pedidos`, que es lo que usa la app del repartidor, no cambia.

**Pendiente / límites**

- Sin migración. Solo backend; las apps y el admin no cambian.
- No revisé el resto de los módulos con este mismo criterio (billetera, cierres, reportes). Solo `pedidos`.
- Hasta que esto se despliegue, la fuga sigue abierta en producción.

**El rol `CLIENTE` ya no se puede registrar (9 dic)**

Me pediste seguir con este punto; lo quité porque nada lo usa. Va en su propio commit, así que se revierte solo si prefieres conservarlo.

- En la copia local de la base no hay **ninguna** cuenta con rol `CLIENTE`, y la app del vendedor siempre se registra como `VENDEDOR`. El rol no tiene ninguna pantalla ni función.
- `POST /autenticacion/registrar` solo acepta `rol: "VENDEDOR"`. Cualquier otro valor, o ninguno, responde `400` con «El rol debe ser VENDEDOR.».
- El rol sigue existiendo en la base y en el admin (sin migración). Si llegara a existir una cuenta así, sigue sin alcanzar ningún pedido (listado vacío y `403`).
- Probado con peticiones reales: `CLIENTE` → 400, `ADMIN` → 400, sin rol → 400, vendedor sin datos del negocio → 400, vendedor completo → 201 con su perfil (cuenta inventada, borrada después; su correo de verificación quedó simulado). `probar-alcance-listado.py` comprueba ahora el 400 y crea la cuenta `CLIENTE` directamente en la base local. Backend: 267 de 267.

**Revisión de los registros de producción: qué buscar (no la hice)**

No me conecto a producción, así que esta parte es tuya. Lo que sí pude establecer para acotarla:

- El backend **no guarda** registro de peticiones, y `registros_auditoria` solo anota acciones del admin. La única fuente es el registro de accesos del proxy o del proveedor que sirve el API (Nginx, Cloudflare, balanceador…), si se conserva.
- Ni la app del vendedor ni la del repartidor envían `zonaId` o `busqueda` a `GET /pedidos`; la del repartidor ni siquiera llama a esa ruta (usa `/repartidores/yo/pedidos`). **Solo el panel de administración** (un navegador) hace esas consultas. Por tanto es sospechosa cualquier petición así que no venga de un navegador, o que venga de un navegador desde una IP que no sea de un administrador.

Pasos:

1. En el registro de accesos, filtrar `GET /api/v1/pedidos` con `zonaId=` o `busqueda=` y agrupar por agente e IP. Con el formato habitual de Nginx:

   ```bash
   grep -E '"GET /api/v1/pedidos\?[^" ]*(zonaId|busqueda)=' access.log \
     | awk -F'"' '{split($1, a, " "); print a[1] " | " $6}' | sort | uniq -c | sort -rn
   ```

   Los agentes que empiezan por `Dart/` (las apps), `curl`, `python`, `okhttp` o `PostmanRuntime` no deberían aparecer. También conviene mirar `GET /api/v1/pedidos/<id>` repetidos desde una misma IP con ids distintos en poco tiempo.
2. Para saber de quién es una IP, cruzarla con las sesiones (consulta de solo lectura en producción):

   ```sql
   select u.rol, u.id, t."direccionIp", split_part(t."userAgent", '/', 1) as agente,
          count(*) as sesiones, min(t."creadoEn") as primera, max(t."creadoEn") as ultima
   from tokens_refresco t join usuarios u on u.id = t."usuarioId"
   where u.rol in ('REPARTIDOR', 'CLIENTE')
   group by 1, 2, 3, 4 order by sesiones desc;
   ```

   Una sesión de repartidor cuyo agente no sea `Dart` (la app) ya es una señal por sí sola.
3. Comprobar si en producción existe alguna cuenta `CLIENTE`: `select id, estado, "creadoEn", "ultimoIngresoEn" from usuarios where rol = 'CLIENTE';`. Si aparece alguna, no la creó ninguna app.

Si no se conserva el registro de accesos, los pasos 2 y 3 son lo único comprobable, y solo dan indicios.

---

## Decisiones pendientes

Cerradas el 9 dic (el detalle está en la sección de cada ítem): **R2**, pedir la ubicación al destinatario por WhatsApp (lo hace W1); **C3**, mantener un día de anticipación en las recogidas; **A1**, «Primario» sigue sin dar prioridad; **C2**, no añadir el código de seguimiento a los avisos; **C4**, el mapa de cobertura muestra todos los locales (hecho); **C6**, medido con la API real, se mantiene Sonnet 5.5.

Siguen abiertas:

| Ítem | Decisión |
|---|---|
| R4 | La prueba con push real y la alarma en un teléfono queda para después del despliegue (decidido el 9 dic): no se envía ningún push desde este entorno |
| W1 | Meta está listo (11 dic). Para activarlo: fusionar y desplegar, cambiar la URL del webhook al dominio de producción y tu autorización para la prueba real con tu número en la lista blanca (ver «Para activarlo» en la sección W1) |
| W2 | Crear el bot y el grupo de Telegram y poner sus variables en producción (ver «Para activarlo» en la sección W2) |
| Fusión | Fusionar `feat/correcciones-dic-2026` a `main` (fusión local, PR o dejarla), y la eliminación del bot de Baileys, que necesita su propio diseño |
| S1 | Revisar los registros de acceso de producción (pasos en la sección S1; no me conecto a producción). El rol `CLIENTE` ya no se puede registrar: si prefieres conservarlo, se revierte ese commit |

---

## Hallazgos fuera de alcance (no corregidos)

Vistos mientras se trabajaba en los ítems. No se tocaron por no estar en el encargo.

**Verificados en el código**

| Hallazgo | Dónde | Gravedad |
|---|---|---|
| ~~Un repartidor que llama a `GET /pedidos?zonaId=…` recibe todos los pedidos de esa zona~~ | `pedidos.servicio.ts` | **Corregido** (ver sección S1; resultó más amplio: también por `busqueda` y con cuentas `CLIENTE`) |
| `POST /pedidos` acepta la foto sin límite de tamaño en la subida; el tope de 10 MB se comprueba después, con el archivo ya en memoria | `pedidos.controlador.ts:153` | Media |
| El bot de confirmación llama al proveedor de IA sin pasar por el interruptor de envíos. En el entorno local no sale nada porque la clave está vacía y la guardia de red lo bloquea | `confirmacion-entrega/ia-clasificador.servicio.ts` | Media. W1 no usa ese clasificador; el riesgo desaparece al cambiar `COORDINACION_ENTREGA_CANAL` a `cloud-api`, no antes |
| El aviso al vendedor «cliente rechazó» (`PEDIDO_CLIENTE_RECHAZO_VENDEDOR`) nunca se envía: ningún paso de la conversación lo dispara. Es código muerto | `confirmacion-entrega.servicio.ts` | Baja. Sigue en el bot anterior; W1 no lo usa |
| La app del cliente no tiene los push de iOS terminados de configurar (sin entitlement ni `GoogleService-Info.plist`) | `app_clientes/ios/` | Informativo (afecta a R4 en iOS) |
| «Entregados hoy», firma y nombre de quien recibió, filtros de fecha de billetera/cierres/reportes, marca «Primario» | ver secciones C3, C7 y A1 | Baja |

**Observados durante las pruebas, sin investigar a fondo**

- App del repartidor: al iniciar sesión dos veces seguidas aparece a veces un error 401 pasajero.
- **Android 16: el botón «atrás» del sistema cerraba la app después de cerrar cualquier diálogo. Corregido el 9 dic en las dos apps.**
  - *Síntoma.* En la app del vendedor: Perfil → Datos bancarios → menú → Eliminar → Cancelar → «atrás» llevaba a la pantalla de inicio del teléfono en vez de al Perfil. Al revisarla, la app del repartidor hacía lo mismo, y ahí es más grave: en el detalle de una entrega, tras cancelar «Marcar como fallida», «atrás» sacaba al repartidor de la app.
  - *Causa (confirmada con una prueba que la reproduce).* Las pantallas con barra de pestañas viven en un navegador interior y los diálogos se abren en el exterior. Al cerrar el diálogo, Flutter solo mira el navegador exterior, ve una sola ruta y le dice a Android «no tengo adónde volver». Desde Android 16, que activa el «atrás predictivo» por defecto, el sistema se queda con el gesto y manda la app al fondo. En versiones anteriores no ocurre.
  - *Arreglo.* No se tocó el manifiesto (desactivar `enableOnBackInvokedCallback` habría quitado la animación de salida en toda la app y solo tapaba el fallo). En su lugar, cada app le pregunta también a su enrutador si hay una pantalla a la que volver: `boton_atras_android.dart`, conectado en `app.dart` con `onNavigationNotification`. En la pantalla raíz de una pestaña, «atrás» sigue saliendo de la app, como antes.
  - *Cómo se probó.* Pruebas nuevas en las dos apps (4 en la del vendedor, 2 en la del repartidor) que fallan sin el arreglo y pasan con él. En los emuladores con Android 16, primero con la versión anterior (el fallo se reproduce) y luego con la corregida: tras cancelar el diálogo, «atrás» vuelve a la pantalla anterior; con el diálogo abierto, lo cierra; al volver a una pestaña que quedó en una pantalla interior, retrocede dentro de ella; en la raíz, sale de la app. En la app del repartidor el pedido usado (`DEL-2026-00019`) no cambió de estado. `flutter test`: 171 de 171 en cada app.
  - *Lo que NO se probó.* Un teléfono real, el gesto de deslizar desde el borde (se usó el botón «atrás» por `adb`) y versiones de Android anteriores a la 16 (ahí el aviso que se corrige no cambia el comportamiento).
- App del cliente: la pantalla de seguimiento público por código falla al interpretar la respuesta del backend.
- Admin: varias pantallas distintas del detalle de pedido muestran las fechas en formato estadounidense.
- `docs/NOTIFICACIONES.md`: la columna «Cliente final» de la matriz describe el diseño original, no lo que hace el código.
