# Traspaso de sesión – Correcciones de diciembre 2026

> Actualizado: 9 dic 2026 (medianoche) · Rama `feat/correcciones-dic-2026` · Worktree `F:\rapix-dic`
> Para quién: el agente (o la persona) que retome este trabajo sin haber visto la conversación anterior.
> Resumen: los 11 ítems del encargo, los 2 añadidos y la corrección de seguridad S1 están implementados y confirmados; C6 ya está medido con la API real y las decisiones menores (R2, C3, A1, C2, C4) están cerradas. El clasificador de W1 ya está medido con la IA real, el botón «atrás» de Android 16 está corregido en las dos apps y el rol `CLIENTE` ya no se puede registrar. Falta lo que depende del responsable: los prerrequisitos de Meta y la prueba real de W1, la prueba de R4 con push real tras desplegar, y revisar los registros de acceso de producción (S1).

Este documento dice **dónde quedó el trabajo y cómo seguir**. El detalle de cada ítem (causa raíz, cambios, pruebas, pendientes) está en [`REPORTE_CORRECCIONES.md`](../REPORTE_CORRECCIONES.md); los diseños de la fase 4, en [`DISENOS_FASE_4.md`](./DISENOS_FASE_4.md); el entorno local, en [`entorno-local/README.md`](../entorno-local/README.md).

---

## 1. Objetivo

Encargo «Correcciones y nuevas funcionalidades – Rapix (diciembre 2026)»: corregir bugs, aplicar mejoras y construir tres funcionalidades nuevas en `backend/`, `admin/`, `app_rider/` y `app_clientes/`, probando contra una **copia local del backup de producción** sin que salga un solo mensaje a personas reales. Entrega final: `REPORTE_CORRECCIONES.md` completo, con un commit por ítem en la rama, sin push.

El texto original del encargo está copiado (fuera de git) en `entorno-local/generado/herramientas/encargo.txt`.

## 2. Reglas que no se negocian

Las puso el responsable del proyecto y siguen vigentes en cada sesión:

1. **Prohibido enviar cualquier notificación o mensaje** (push, WhatsApp, SMS, correo, webhooks a terceros). La copia de la base tiene datos reales de clientes y destinatarios.
2. **Nunca conectarse a producción.** El backup solo vive en el contenedor local. Antes de cada arranque del backend se verifica que todo apunta a `localhost` (lo hace el preflight).
3. `MODO_SALIENTE=dry-run` y `CRON_HABILITADO=false` siempre. Sin credenciales reales de FCM, WhatsApp, Mailgun ni OpenAI en el `.env` local.
4. Si hace falta probar un envío real (un push, un WhatsApp): **detenerse y preguntar**. Solo con cuentas y números de prueba que indique el responsable.
5. **Sin push, sin despliegue, sin migraciones fuera de local.** Un commit por ítem, Conventional Commits en español.
6. **Ningún dato real en commits, fixtures, seeds, logs versionados ni capturas.** En la base local y en las pantallas de los emuladores hay nombres reales: no se copian a ningún archivo versionado. La evidencia se identifica por código de seguimiento.
7. Fase 4: cada funcionalidad nueva requiere **diseño aprobado antes de implementar**.
8. El árbol principal `F:\delivery-system-docs` no se toca: tiene cambios sin confirmar del responsable y un `backend/.env` con **credenciales reales**. Nunca levantar el backend ni las apps desde ahí.

Convenciones del proyecto (`CLAUDE.md` de la raíz): todo en español, identificadores sin tildes, glosario en `docs/README.md`, y **todo endpoint nuevo o modificado se verifica con peticiones HTTP reales** contra el backend levantado. País: **El Salvador** (+503, UTC-6), aunque el encargo mencione Guatemala.

## 3. Estado

| Ítem | Qué es | Estado | Commit |
|---|---|---|---|
| Fase 1 | Entorno aislado, interruptor de envíos, demostración del bloqueo | Hecho | `e4f846f` `5589d74` `d32245c` `befc89a` `e0d1cdf` |
| R1 | El rider se cerraba al tomar la foto de entrega | Hecho | `9d9541d` |
| R2 | El mapa no mostraba la ruta | Hecho | `81abe83` |
| C3 | Historial con fechas desordenadas | Hecho | `074f0f2` |
| C7 | Comprobantes de entrega no se veían en la app del cliente (añadido) | Hecho | `9e606b2` |
| A1 | Repartidor deshabilitado seguía recibiendo pedidos (añadido) | Hecho | `f9e84a6` |
| C1 | Limitar notificaciones al vendedor (se conservan fallido y devuelto) | Hecho | `1e8023d` |
| C2 | Nombre del destinatario en las plantillas | Hecho | `49987e9` |
| C5 | Aviso de cuenta bancaria pendiente | Hecho | `e8d9e48` |
| C4 | Múltiples locales por vendedor; mapa de cobertura del admin por local (9 dic) | Hecho | `0b4215e` `205830c` |
| R3 | Un solo «Total a cobrar» (opción A: solo contra entrega) | Hecho | `d7be325` |
| Diseños | R4, C6 y W1 | Escritos | `3797c15` |
| R4 | «Voy en camino» / «Ya llegué» con alarma (nivel A + B, límites 30 min / 3 min, máx. 3) | Hecho; falta la prueba con push real | `7d9b74f` |
| C6 | «Escanear viñeta» con IA | Hecho y **medido con la API real** el 9 dic (21 viñetas manuscritas). Se mantiene Sonnet 5.5 | `f8a3797` `8ba4938` |
| S1 | Fuga de pedidos ajenos en `GET /pedidos` (hallazgo; corrección aprobada el 9 dic). El registro público ya no admite el rol `CLIENTE` | Hecho; falta revisar los registros de producción | `7db5b92` `1c42c8e` |
| W1 | Coordinación de entrega por WhatsApp Cloud API (aprobado el 9 dic con lo propuesto) | Hecho; WhatsApp **probado solo en simulado**, clasificador medido con la IA real (9 dic, esfuerzo `medium`); apagado por defecto. Faltan prerrequisitos de Meta y la prueba real | `ec13397` `e7e37c0` |
| Atrás | Android 16: «atrás» cerraba la app tras cerrar un diálogo, en las dos apps (hallazgo) | Hecho | `2433f4d` |
| Despliegue | `backend/Dockerfile` fija `ENV MODO_SALIENTE=real` para que producción no arranque en `dry-run` (10 dic, pedido del responsable antes de fusionar a `main`). Verificado construyendo la imagen desde una copia limpia | Hecho | ver `git log` |

Pruebas al cerrar la sesión: backend 267 de 267 (18 suites), `app_clientes` 171 de 171, `app_rider` 171 de 171; `probar-alcance-listado.py` correcto; `probar-coordinacion-entrega.py` 92 de 92, `admin-coordinacion.mjs` 20 de 20, `probar-escaneo-vineta.py` 48 de 48, `probar-cobertura-locales.py` 17 de 17 y `admin-cobertura-locales.mjs` 9 de 9.

Avisos que ya existían y no son de estos cambios: `flutter analyze` de `app_clientes` da 9 avisos; ESLint marca errores en `backend/src/modulos/repartidores/repartidores.servicio.ts` (líneas 75–112).

## 4. Qué falta y de quién depende

| # | Pendiente | Depende de |
|---|---|---|
| 1 | ~~C6: medir con la API real~~ **Hecho el 9 dic** (resultados en la sección C6 del reporte). Queda, si se quiere, medir otros formatos de viñeta: las 21 fotos eran manuscritas y del mismo tipo | Que el responsable aporte fotos de otros formatos y lo autorice |
| 2 | **W1: activarlo.** Pasos en «Para activarlo» de la sección W1 del reporte | Número nuevo, token, *app secret* y plantillas aprobadas en Meta; autorización expresa para la prueba real con el número de prueba de Meta y su número personal |
| 3 | ~~W1: clasificador con la IA real~~ y ~~botón «atrás» en Android 16~~ **Hechos el 9 dic** (sección W1 y «Hallazgos fuera de alcance» del reporte). Revisar la decisión anotada allí: «hoy sí, pero a cierta hora» pasa a un agente | — |
| 4 | R4: prueba de extremo a extremo con un push real y escuchar la alarma en un teléfono | **Decidido el 9 dic: queda para después del despliegue.** No se envía ningún push desde este entorno |
| 5 | S1: revisar los registros de acceso de producción (pasos en la sección S1 del reporte). El rol `CLIENTE` ya se quitó del registro público (`1c42c8e`); si el responsable prefiere conservarlo, revertir ese commit | El responsable: desde aquí no hay conexión a producción |
| 6 | ~~Decisiones menores de R2, C3, A1, C2 y C4~~ **Cerradas el 9 dic**: R2, pedir la ubicación por WhatsApp (W1); C3, se mantiene 1 día; A1 y C2, sin cambios; C4, mapa por local (hecho) | — |

## 5. Entorno: cómo levantarlo otra vez

Los procesos en segundo plano (backend, admin, proveedor simulado) **mueren con la sesión**. Los contenedores Docker y los emuladores pueden seguir vivos; comprobarlo antes de arrancar nada.

Git Bash vuelve a `F:\delivery-system-docs` tras cada comando: empezar siempre con `cd /f/rapix-dic && …`.

```bash
# 0. ¿Qué sigue vivo?
docker ps --format "{{.Names}} {{.Ports}}" | grep rapix-dic      # postgres 55442, redis 55389, mailpit 51026/58026, minio 59010/59011
"$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe" devices       # emulator-5554 y emulator-5556

# 1. Contenedores, si no están
pwsh entorno-local/scripts/levantar-stack.ps1

# 2. Preflight: debe imprimir ENTORNO SEGURO
cd backend && node ../entorno-local/scripts/verificar-entorno-seguro.mjs

# 3. Proveedor simulado de Anthropic (en segundo plano), solo si se va a tocar C6
node entorno-local/scripts/anthropic-simulado.mjs 53111

# 4. Backend en http://localhost:3100 (en segundo plano). Única forma permitida de arrancarlo
pwsh -NoProfile -File F:\rapix-dic\entorno-local\scripts\arrancar-backend.ps1

# 5. Admin en http://127.0.0.1:4300, si hace falta
cd admin && npx ng serve --port 4300 --host 127.0.0.1
```

- Log del backend: `entorno-local/generado/logs/backend.log`. Los envíos simulados aparecen como `[DRY-RUN] canal=…`.
- Intentos de salida bloqueados: `entorno-local/generado/red/backend-bloqueos.log`. Los únicos 3 bloqueos registrados son de la autoprueba de la guardia (fase 1).
- Swagger: `http://localhost:3100/docs`. Prefijo del API: `/api/v1`.
- Base: `docker exec -i rapix-dic-postgres-1 psql -U postgres -d rapix_dic`. Redis: `docker exec rapix-dic-redis-1 redis-cli`.
- Cuentas de prueba (solo locales): `admin.prueba@example.com`, `vendedor.prueba@example.com`, `rider.prueba@example.com`, contraseña `Prueba123!`. Inicio de sesión: `POST /autenticacion/iniciar-sesion` con `{ email, contrasena }` → `tokenAcceso`.

**Emuladores** (AVD `Phone_1` y `Phone_2`; el host es Windows, no hay iOS):

| Serial | App | Paquete | Sesión |
|---|---|---|---|
| `emulator-5554` | `app_clientes` | `com.rapixapp` | vendedor de prueba; tutorial de viñetas ya visto; permiso de notificaciones concedido a mano |
| `emulator-5556` | `app_rider` | `com.rapix.rider` | repartidor de prueba |

```bash
ADB="$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe"
"$ADB" -s emulator-5554 reverse tcp:3100 tcp:3100; "$ADB" -s emulator-5554 reverse tcp:59010 tcp:59010
cd /f/rapix-dic/app_clientes   # o app_rider
TOKEN=$(grep -E "^MAPBOX_TOKEN=" ../backend/.env | cut -d= -f2- | tr -d '"\r')
flutter build apk --debug --dart-define=API_URL=http://localhost:3100/api/v1 --dart-define=MAPBOX_TOKEN="$TOKEN"
"$ADB" -s emulator-5554 install -r build/app/outputs/flutter-apk/app-debug.apk
"$ADB" -s emulator-5554 shell monkey -p com.rapixapp -c android.intent.category.LAUNCHER 1
```

Para repetir el flujo «primera vez» del tutorial de viñetas: `"$ADB" -s emulator-5554 shell pm clear com.rapixapp` (borra también la sesión).

**Herramientas auxiliares** (en `entorno-local/generado/herramientas/`, ignoradas por git; si la carpeta se pierde hay que rehacerlas):

| Archivo | Uso |
|---|---|
| `ui.py` | `python -I …/ui.py <serial> textos` lista «x,y \| texto» de la pantalla; `… tocar "<texto>"` toca el primer elemento que lo contenga |
| `cap.sh` | `bash …/cap.sh <serial> <nombre>` guarda `entorno-local/generado/capturas/<nombre>.png` y una copia reducida `<nombre>-s.jpg` |
| `ed.py` | Define `editar(ruta, [(texto, reemplazo, veces)])`: reemplazo exacto que **respeta los saltos CRLF** del archivo |
| `vineta_ficticia.py` | Genera `entorno-local/generado/vineta-ficticia.jpg`, una viñeta con datos inventados |
| `encargo.txt` | El encargo original |

Limpieza de datos de prueba: `entorno-local/generado/limpiar-pruebas.sql` borra los pedidos del vendedor de prueba cuyo cliente empieza por «Cliente Prueba C» (cambiar el patrón si el pedido tiene otro nombre). Cupo de viñetas: borrar las claves `vineta:*` de Redis.

Scripts de verificación HTTP por ítem (versionados, en `entorno-local/scripts/`): `demostrar-bloqueo.mjs`, `probar-foto-entrega.sh`, `comparar-historial.py`, `probar-cobros.py`, `probar-locales.py`, `probar-avisos-recogida.py`, `probar-escaneo-vineta.py`, `probar-alcance-listado.py`, `probar-coordinacion-entrega.py`, `admin-coordinacion.mjs`, `probar-cobertura-locales.py`, `admin-cobertura-locales.mjs`.

## 6. Procedimiento para la medición real de C6

**Ya se hizo el 9 dic** (commit `8ba4938`); se deja por si hay que repetirla con otras fotos, lo que requiere una autorización nueva del responsable para esas fotos. Estado en que quedó `backend/.env`: la clave real del responsable sigue puesta, `ANTHROPIC_BASE_URL=http://127.0.0.1:53111` (proveedor simulado) y `ANTHROPIC_MODELO_VINETAS=claude-sonnet-5-5`; sin `-ConAnthropic` la guardia de red bloquea `api.anthropic.com`. Ojo con `pwsh -File` desde Git Bash: la ruta del script va con barras normales (`F:/rapix-dic/...`), porque Bash se come las invertidas. El script de medición lee los tokens de `entorno-local/generado/logs/backend.log`, que se reinicia en cada arranque.

1. Comprobar sin imprimirla que la clave está: `grep -c '^ANTHROPIC_API_KEY=.\+' backend/.env` y que `ANTHROPIC_BASE_URL=` está vacío.
2. Detener el backend en marcha y arrancarlo con `pwsh -NoProfile -File F:\rapix-dic\entorno-local\scripts\arrancar-backend.ps1 -ConAnthropic`. Ese interruptor es lo único que abre `api.anthropic.com` en la guardia de red; lo único que viaja es la foto que se sube.
3. `python -I entorno-local/scripts/medir-escaneo-vinetas.py "F:/delivery-system-docs/fotos" --detalle entorno-local/generado/medicion-sonnet.json`. Reduce cada foto como la app (1600 px, calidad 80), respeta el límite de 10 por minuto e imprime **solo números**: tiempo, tokens, costo y campos claros / por revisar / vacíos.
4. Repetir con Haiku: `ANTHROPIC_MODELO_VINETAS=claude-haiku-5-5` en `backend/.env`, reiniciar igual y guardar en `medicion-haiku.json`. Entre una tanda y otra borrar las claves `vineta:*` de Redis (el límite diario es de 100).
5. El acierto no lo da el script: hay que comparar a mano el `--detalle` con las fotos. Ese archivo contiene lo leído de las viñetas: **queda en `generado/` y nunca entra en git ni en el reporte**. Al reporte van solo recuentos y porcentajes.
6. Precios usados por el script: Sonnet 5.5 a 2 / 10 USD por millón de tokens (entrada / salida) y Haiku 5.5 a 0,10 / 0,50. Estimación sin comprobar del diseño: 0,01–0,02 USD y 3–8 s por escaneo con Sonnet.
7. Es probable que haya que afinar las instrucciones (`backend/src/modulos/pedidos/escaneo-vineta/vineta-lectura.ts`) tras la primera tanda. Si se cambian, repetir `yarn test` y `probar-escaneo-vineta.py` contra el simulado.
8. Al terminar: volver a `ANTHROPIC_API_KEY=clave-simulada-local` y `ANTHROPIC_BASE_URL=http://127.0.0.1:53111`, reiniciar sin `-ConAnthropic`, y actualizar la sección C6 del reporte, la nota de estado de `DISENOS_FASE_4.md` y, si cambia, el modelo por defecto en `backend/src/config/esquema-validacion.ts`.

Control del proveedor simulado: `curl -s -X POST http://127.0.0.1:53111/__escenario -H "content-type: application/json" -d '{"nombre":"impresa"}'` (escenarios: `impresa`, `manuscrita`, `incompleta`, `ilegible`, `error500`, `sobrecarga-una-vez`, `clave-invalida`, `rechazo400`, `json-roto`, `lento`) y `GET /__estado` para ver la última petición recibida.

## 7. W1: dónde quedó

Implementado en `ec13397`. Todo el detalle está en `backend/src/modulos/coordinacion-entrega/README.md` y en la sección W1 del reporte.

- Módulo nuevo `coordinacion-entrega`, con **tablas propias** (no reutiliza las de `confirmacion-entrega`, que sigue intacto). Cuál de los dos atiende los pedidos lo decide `COORDINACION_ENTREGA_CANAL` (`baileys` por defecto; en el `.env` local está en `cloud-api`).
- En local todo queda como `SIMULADO`: `MODO_SALIENTE=dry-run`, sin token ni número de Meta y `WHATSAPP_LISTA_BLANCA` vacía (el preflight falla si no lo está). **No cambiar nada de eso sin autorización expresa.**
- Verificación: `python -I entorno-local/scripts/probar-coordinacion-entrega.py` (necesita el backend y el proveedor simulado de Anthropic; `--conservar` deja los datos inventados y `--limpiar` los borra) y `node entorno-local/scripts/admin-coordinacion.mjs` (necesita el admin en `:4300` y los datos conservados).
- Clasificador con la IA real: `node entorno-local/scripts/medir-clasificador-coordinacion.mjs` (52 mensajes inventados, ≈ 0,02 USD por tanda; no necesita el backend; requiere autorización). El flujo completo con la IA real se hace como en C6: `ANTHROPIC_BASE_URL=` vacío, `arrancar-backend.ps1 -ConAnthropic` y `probar-coordinacion-entrega.py`; fallan por diseño las dos comprobaciones que comparan con las respuestas fijas del simulado. Al terminar, volver a poner la URL del simulado.
- El proveedor simulado de Anthropic también responde al clasificador de W1, con reglas fijas (`clasificar()` en `anthropic-simulado.mjs`): una frase que no contemple se clasifica como «no entendido».
- Para la prueba real hará falta el MCP de Meta o el panel de desarrolladores para registrar las plantillas (texto exacto en `guion.ts`) y configurar el webhook. Solo con el número de prueba de Meta y el número personal que dé el responsable, en `WHATSAPP_LISTA_BLANCA`.
- Al detener `ng serve` desde una tarea en segundo plano puede quedar vivo el proceso `node` en el puerto 4300: comprobarlo con `netstat -ano | grep ":4300 "` y detener ese proceso.

## 8. Tropiezos ya resueltos (para no repetirlos)

| Qué pasó | Por qué | Qué hacer |
|---|---|---|
| Un reemplazo de texto dejó el archivo con saltos mezclados o no encontró la cadena | Los archivos existentes usan CRLF; `dart format` había recolocado el texto | Editar con `ed.py` o la herramienta de edición; mirar el texto real antes de reemplazar. **No pasar formateadores a archivos existentes completos**; a los archivos nuevos sí |
| `TS2307 Cannot find module 'zod'` tras `yarn add` | El modo observador de `tsc` no ve paquetes recién instalados | Reiniciar el backend |
| `Could not locate module ./client.mjs` en Jest | El `moduleNameMapper` capturaba también los `.mjs` | Ya corregido en `backend/package.json`: `"^(\\.{1,2}/.*)\\.js$"` |
| El backend no arrancaba: «La base rapix_dic no está neutralizada (filas con datos reales: 1)» | Una fila vacía de `sesiones_whatsapp` que crea el propio backend | Ya afinado en `arrancar-backend.ps1`. Si vuelve a saltar, **investigar la fila antes de tocar la comprobación** |
| El proveedor simulado no veía la clave | `@anthropic-ai/sdk` 1.18 la envía como `Authorization: Bearer`, no como `x-api-key` | El simulado acepta ambas |
| Un JSON cortado del proveedor daba 503 | El SDK lanza `AnthropicError` genérico | Se trata como «sin lectura» → `422 VINETA_ILEGIBLE` |
| `adb push` a `/sdcard/...` fallaba | Git Bash convierte la ruta | Anteponer `MSYS_NO_PATHCONV=1` |
| `ui.py tocar` pulsó el título en vez del botón | Dos elementos con el mismo texto | Usar `adb shell input tap x y` con las coordenadas de `textos` |
| El texto escrito con `adb shell input text` no llegaba al campo | El teclado del emulador abrió el diálogo «Try out your stylus» | Cerrarlo antes (botón «Cancel», en `615,2275` a 1080×2400) |
| La alarma de R4 no sonaba en el emulador | Las notificaciones de la app estaban bloqueadas | `adb shell pm grant com.rapixapp android.permission.POST_NOTIFICATIONS`; la app ahora lo advierte |
| El reintento de una subida tras renovar el token cerraba la sesión | Se reenviaba un `FormData` ya consumido | Corregido en las dos apps (`interceptor_error.dart`): clonar el formulario |

Botón «atrás» (Android 16): si aparece otra pantalla donde «atrás» saca de la app, mirar primero `boton_atras_android.dart` de esa app y su prueba; el fallo se reproduce en el emulador con `adb shell input keyevent KEYCODE_BACK` tras cerrar un diálogo.

Notas técnicas de la API de Claude usadas en C6: `client.messages.parse` con `output_config: { effort: 'low', format: zodOutputFormat(Esquema) }` (el clasificador de W1 usa `effort: 'medium'`) y lectura de `parsed_output`; en Sonnet 5.5 el pensamiento adaptativo viene activo y no se envía el parámetro `thinking`. Antes de escribir código nuevo contra la API, consultar la documentación vigente en lugar de fiarse de la memoria.

## 9. Siguientes pasos, en orden

1. Leer este archivo, la tabla «Estado» y «Decisiones pendientes» de `REPORTE_CORRECCIONES.md`.
2. C6, C4, el clasificador de W1, el botón «atrás» y el registro del rol `CLIENTE` ya están cerrados (9 dic). Desde el 10 dic, por decisión del responsable, `ANTHROPIC_BASE_URL` está **vacío** en `backend/.env`: el backend usa la API real de Anthropic, que solo se alcanza arrancando con `-ConAnthropic` (sin ese interruptor la guardia la bloquea y «Escanear viñeta» y el clasificador de W1 fallan). No volver a poner el simulado sin preguntar.
3. Si el responsable trae las credenciales de Meta y autoriza la prueba real de W1: seguir «Para activarlo» del reporte, empezando por el número de prueba y la lista blanca.
4. Sin su respuesta no queda nada más que avanzar.
5. El push y la fusión de la rama los decide y hace el responsable.
