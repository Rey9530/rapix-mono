# Traspaso de sesión – Correcciones de diciembre 2026

> Actualizado: 15 dic 2026 (01:15, UTC-6) · `feat/correcciones-dic-2026` y `fix/w2-menores` **fusionadas a `main`** (local, sin push) · Rama en curso `feature/valor-paquete-mas-envio` (sin fusionar) · Worktree `F:\rapix-dic`
> Para quién: el agente (o la persona) que retome este trabajo sin haber visto la conversación anterior.
> Resumen: los 11 ítems del encargo, los 2 añadidos y la corrección de seguridad S1 están implementados y confirmados. **11 dic:** Meta quedó listo para W1 (número registrado, plantillas aprobadas, app publicada, webhook, entrada y salida probadas) y se implementó **W2** (aviso por Telegram e interruptores en el panel; `62a3473`). **14 dic:** la rama se fusionó a `main` (avance rápido, local) y los seis menores de la revisión de W2 quedaron corregidos en `fix/w2-menores` (5 commits, sin fusionar). **15 dic:** `fix/w2-menores` ya está en `main` (`66b2399`). En `feature/valor-paquete-mas-envio` la app del vendedor vuelve a «valor del paquete + envío = total» (ajuste a R3, sección 7c). Falta, del responsable: fusionar `feature/valor-paquete-mas-envio`, desplegar, crear el bot de Telegram, la prueba real de W1 en producción, la de R4 con push real y revisar los registros de producción (S1). Aparte, con diseño propio: eliminar el bot de Baileys.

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
| W1 | Coordinación de entrega por WhatsApp Cloud API (aprobado el 9 dic con lo propuesto) | Hecho; clasificador medido con la IA real (9 dic, esfuerzo `medium`); apagado por defecto. **Meta listo el 11 dic** (sección 7); falta desplegar y la prueba real en producción | `ec13397` `e7e37c0` |
| W2 | Aviso por Telegram cuando una coordinación pasa a una persona, e interruptores en el panel (WhatsApp general, por vendedor y Telegram). Aprobado el 11 dic | Hecho y probado en local en simulado; falta crear el bot y el grupo de Telegram y desplegar | `64fd873` `ff13d2a` `448f760` (diseño), `76b288b` (plan), `62a3473` `9c22e20` |
| W2 menores | Los seis menores de la revisión final de W2 (sección 7b). Corregidos el 14 dic, cada uno con una prueba que fallaba antes, en la rama `fix/w2-menores` | Hecho y fusionado a `main` (`66b2399`) | `24a8eed` `31c05cf` `d4fb4bd` `bb592ad` `742fbc1` |
| Ajuste a R3 | El vendedor escribe el **valor del paquete** y la app muestra paquete + envío = total; el backend guarda `montoContraEntrega = valor + envío al recoger` (sección 7c). Pedido el 15 dic | Hecho en `feature/valor-paquete-mas-envio`; falta fusionar y desplegar | `3b74bce` `07b121a` |
| Atrás | Android 16: «atrás» cerraba la app tras cerrar un diálogo, en las dos apps (hallazgo) | Hecho | `2433f4d` |
| Despliegue | `backend/Dockerfile` fija `ENV MODO_SALIENTE=real` para que producción no arranque en `dry-run` (10 dic, pedido del responsable antes de fusionar a `main`). Verificado construyendo la imagen desde una copia limpia | Hecho | ver `git log` |

Pruebas al cerrar la sesión del 14 dic (rama `fix/w2-menores`): backend 323 de 323 (25 suites), `tsc --noEmit` limpio; admin 21 de 21 y build; `probar-coordinacion-entrega.py` 112 de 112, `admin-coordinacion.mjs` 35 de 35 y `probar-concurrencia-interruptores.py` 0 discrepancias en 100 rondas. Del 9 dic, sin cambios desde entonces: `app_clientes` 171 de 171, `app_rider` 171 de 171, `probar-escaneo-vineta.py` 48 de 48, `probar-cobertura-locales.py` 17 de 17 y `admin-cobertura-locales.mjs` 9 de 9.

Avisos que ya existían y no son de estos cambios: `flutter analyze` de `app_clientes` da 9 avisos; ESLint marca errores en otros módulos del backend (p. ej. `repartidores.servicio.ts`). **Ojo: `yarn lint` del backend lleva `--fix` y reformatea archivos ajenos**; para revisar sin tocar nada, `npx eslint <archivos>`.

## 4. Qué falta y de quién depende

| # | Pendiente | Depende de |
|---|---|---|
| 1 | ~~C6: medir con la API real~~ **Hecho el 9 dic** (resultados en la sección C6 del reporte). Queda, si se quiere, medir otros formatos de viñeta: las 21 fotos eran manuscritas y del mismo tipo | Que el responsable aporte fotos de otros formatos y lo autorice |
| 2 | **W1: activarlo.** Lo de Meta está hecho (sección 7). Falta desplegar, cambiar la URL del webhook al dominio de producción, la prueba real con la lista blanca y cambiar el canal | Fusión y despliegue (responsable); autorización expresa para la prueba real |
| 2b | **W2: activarlo.** Crear el bot con @BotFather, el grupo y sacar el `chat_id`; poner `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` y `URL_PANEL_ADMIN` en producción; migración `20261211090000`; «Enviar aviso de prueba» | Responsable (el bot y el grupo); el `chat_id` lo puedo sacar yo con la API de Telegram si me pasa el token |
| 2c | ~~Fusionar `feat/correcciones-dic-2026` y `fix/w2-menores` a `main`~~ **Hechas el 14 dic** (local, sin push; los 4 archivos de entorno del responsable restaurados y sin commitear). Queda **fusionar `feature/valor-paquete-mas-envio`** (sale de `main` `66b2399`, avance rápido) | Responsable |
| 2d | **Eliminar el bot de Baileys** (`confirmacion-entrega`). Ojo: Baileys también es el canal `WHATSAPP` de las notificaciones; eliminarlo exige decidir qué pasa con esos avisos | Diseño propio, aprobado antes de tocar nada |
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
| `emulator-5556` | `app_rider` | `com.rapixapp.rider` | repartidor de prueba |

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

Scripts de verificación HTTP por ítem (versionados, en `entorno-local/scripts/`): `demostrar-bloqueo.mjs`, `probar-foto-entrega.sh`, `comparar-historial.py`, `probar-cobros.py`, `probar-locales.py`, `probar-avisos-recogida.py`, `probar-escaneo-vineta.py`, `probar-alcance-listado.py`, `probar-coordinacion-entrega.py`, `admin-coordinacion.mjs`, `probar-cobertura-locales.py`, `admin-cobertura-locales.mjs`, `probar-concurrencia-interruptores.py` (cambios simultáneos de los interruptores de W2; solo necesita el backend).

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

**Meta (11 dic).** Ids, estado y lo que falta en `entorno-local/generado/meta/LEEME.md` (fuera de git: los ids de Meta no se versionan). En resumen: cuenta de WhatsApp Business y app de Meta propias de Rapix dentro de la empresa del responsable, número registrado en la Cloud API con método de pago, **las tres plantillas aprobadas**, app publicada y suscrita, webhook (`messages`) verificado contra un backend local en el puerto 3101 a través de un túnel temporal del responsable. Llegó un mensaje real con firma válida y, con autorización expresa, una plantilla de prueba enviada a mano a la Graph API llegó al teléfono del responsable. Pendiente: aprobación del nombre visible «Rapix», y que **la URL del webhook en Meta sigue apuntando al túnel**: hay que cambiarla al desplegar. El token real y el número están en `entorno-local/generado/meta/whatsapp-produccion.env`; nunca en `backend/.env`.

- Módulo nuevo `coordinacion-entrega`, con **tablas propias** (no reutiliza las de `confirmacion-entrega`, que sigue intacto). Cuál de los dos atiende los pedidos lo decide `COORDINACION_ENTREGA_CANAL` (`baileys` por defecto; en el `.env` local también está en `baileys`: para probar W1 o W2 se cambia a `cloud-api` como en la sección 7b).
- En local todo queda como `SIMULADO`: `MODO_SALIENTE=dry-run`, sin token ni número de Meta y `WHATSAPP_LISTA_BLANCA` vacía (el preflight falla si no lo está). En `backend/.env` están el *app secret* y el verify token reales de la app «Rapix» (sin el token de envío no sale nada). **No cambiar nada de eso sin autorización expresa.**
- Verificación: `python -I entorno-local/scripts/probar-coordinacion-entrega.py` (necesita el backend y el proveedor simulado de Anthropic; `--conservar` deja los datos inventados y `--limpiar` los borra) y `node entorno-local/scripts/admin-coordinacion.mjs` (necesita el admin en `:4300` y los datos conservados).
- Clasificador con la IA real: `node entorno-local/scripts/medir-clasificador-coordinacion.mjs` (52 mensajes inventados, ≈ 0,02 USD por tanda; no necesita el backend; requiere autorización). El flujo completo con la IA real se hace como en C6: `ANTHROPIC_BASE_URL=` vacío, `arrancar-backend.ps1 -ConAnthropic` y `probar-coordinacion-entrega.py`; fallan por diseño las dos comprobaciones que comparan con las respuestas fijas del simulado. Al terminar, volver a poner la URL del simulado.
- El proveedor simulado de Anthropic también responde al clasificador de W1, con reglas fijas (`clasificar()` en `anthropic-simulado.mjs`): una frase que no contemple se clasifica como «no entendido».
- Para la prueba real hará falta el MCP de Meta o el panel de desarrolladores para registrar las plantillas (texto exacto en `guion.ts`) y configurar el webhook. Solo con el número de prueba de Meta y el número personal que dé el responsable, en `WHATSAPP_LISTA_BLANCA`.
- Al detener `ng serve` desde una tarea en segundo plano puede quedar vivo el proceso `node` en el puerto 4300: comprobarlo con `netstat -ano | grep ":4300 "` y detener ese proceso.

## 7b. W2: dónde quedó

Implementado en `62a3473`, con la corrección de la revisión final en `9c22e20` (diseño en la sección W2 de `DISENOS_FASE_4.md`; plan en `docs/superpowers/plans/2026-12-11-w2-telegram-interruptores.md`; detalle y pasos de activación en el README del módulo, sección «Interruptores y aviso por Telegram»; endpoints en `API_ENDPOINTS.md`).

- **Aviso por Telegram** en cada escalada salvo `TOMADA_POR_AGENTE`: código del paquete, motivo y enlace `URL_PANEL_ADMIN/coordinacion-entregas?hilo=<id>`; sin datos del destinatario. Pasa por la compuerta (`[DRY-RUN] canal=TELEGRAM` en local) y un fallo de Telegram no afecta la escalada.
- **Interruptores** (tabla `ajustes_coordinacion`, fila `global`; columna `perfiles_vendedor.coordinacionWhatsappActiva`), con auditoría y «Último cambio» en el panel: WhatsApp general (Configuración), por vendedor (Usuarios › detalle) y Telegram (Configuración, con «Enviar aviso de prueba»).
- **Admin:** franja de aviso en la bandeja con WhatsApp apagado; `?hilo=` abre la conversación; sin sesión o con la sesión caducada, el inicio de sesión guarda `?retorno=` (solo rutas internas) y vuelve. El interceptor ahora hace **una sola renovación del token** aunque fallen varias peticiones a la vez (antes cada una renovaba, el backend revoca el token en el primer uso y la sesión se cerraba; afectaba a todo el panel). Son las primeras pruebas unitarias del admin (`npx ng test --watch=false --browsers=ChromeHeadless`).
- No toca el bot de Baileys.
- Migración `20261211090000_agregar_ajustes_coordinacion` aplicada solo en la base local.

**Cómo se probó en local (y cómo repetirlo).** El `.env` local no sirve tal cual para W1/W2 porque tiene el canal en `baileys`, el *app secret* real (las pruebas firman los webhooks con uno de prueba) y la API real de Anthropic. Se hace así, y al final se deja como estaba:

```bash
cd /f/rapix-dic
cp backend/.env entorno-local/generado/meta/backend.env.respaldo     # respaldo (generado/ está fuera de git)
# En backend/.env, temporalmente:
#   COORDINACION_ENTREGA_CANAL=cloud-api
#   WHATSAPP_APP_SECRET=secreto-local-de-prueba
#   WHATSAPP_WEBHOOK_VERIFY_TOKEN=token-local-de-prueba
#   ANTHROPIC_BASE_URL=http://127.0.0.1:53111        (requiere permiso del responsable: ver sección 9)
#   URL_PANEL_ADMIN=http://localhost:4300
node entorno-local/scripts/anthropic-simulado.mjs 53111                    # en segundo plano
pwsh -NoProfile -File F:/rapix-dic/entorno-local/scripts/arrancar-backend.ps1   # en segundo plano
python -I entorno-local/scripts/probar-coordinacion-entrega.py              # 112 comprobaciones (sección 7b = W2)
cd admin && yarn start --port 4300                                          # en segundo plano
python -I entorno-local/scripts/probar-coordinacion-entrega.py --conservar
node entorno-local/scripts/admin-coordinacion.mjs entorno-local/generado/capturas/w2   # 32 comprobaciones y capturas
python -I entorno-local/scripts/probar-coordinacion-entrega.py --limpiar
cp entorno-local/generado/meta/backend.env.respaldo backend/.env              # dejarlo como estaba
```

**Revisión final (11 dic, revisor independiente):** sin problemas críticos; el importante (el enlace perdía la conversación con la sesión caducada) quedó corregido en `9c22e20`. Los seis menores que dejó se **corrigieron el 14 dic** en `fix/w2-menores` (detalle y commits en la sección W2 del reporte):

1. `PATCH /coordinacion-entrega/ajustes` con `null` → ahora 400 (`@OpcionalSinNulo` en el DTO).
2. Auditoría de los interruptores atómica: candado `pg_advisory_xact_lock` (uno general y uno por vendedor) y lectura, cambio y auditoría en la misma transacción. Se reproduce con `probar-concurrencia-interruptores.py`: 12 de 30 rondas fallaban antes, 0 de 100 después.
3. La escalada ya no espera al aviso de Telegram.
4. El panel descarta un `?hilo=` que no es un UUID sin consultar al servidor.
5. «Último cambio» filtra por `tipoEntidad` y `entidadId` y usa el índice (comprobado con `EXPLAIN`).
6. Pruebas de las cuatro condiciones en sus 16 combinaciones y de la confirmación al apagar como comportamiento, ambas comprobadas rompiendo el código a propósito.

**Decidido por el responsable el 14 dic:** el aviso de Telegram **conserva el código de seguimiento**.

Las capturas del 11 dic están en `entorno-local/generado/capturas/w2/`. La plantilla del panel tapa la página con una animación de carga al navegar: los scripts de Puppeteer deben esperar a que se quite antes de pulsar.

## 7c. Ajuste a R3: valor del paquete + envío = total (15 dic)

Los vendedores se confundían con el «MONTO A COBRAR» de R3. **Decidido por el responsable el 15 dic:**
1. El dinero queda como antes: el cliente paga $10, el vendedor paga $3 al recoger y se le depositan $10.
2. El escaneo pone el monto en «Valor del paquete», con un aviso ámbar.

La app manda `valorPaquete` y el backend guarda `montoContraEntrega = valorPaquete + totalACobrarRecogida` (`montoContraEntregaDesdeValorPaquete` en `cobros-pedido.ts`). Caja, depósitos, la app del repartidor y el admin no cambian. Detalle y pruebas en la sección «Ajuste a R3 (15 dic)» del reporte.

- Pruebas: backend 331 de 331; `probar-valor-paquete.py` todo correcto (limpia sus pedidos al terminar); `probar-cobros.py` 96 pedidos; `app_clientes` 186 de 186 y `flutter analyze` con los 9 avisos de siempre. En el emulador se probaron las dos apps.
- **Desplegar primero el backend** (un backend anterior rechaza `valorPaquete` con 400). Después publicar `app_clientes` 1.0.6+11 y subir la versión mínima de clientes a 1.0.6. La versión no se sube en la rama: `pubspec.yaml` de `main` tiene cambios locales del responsable.
- No hay migración: los pedidos anteriores ya guardan el total que cobra el repartidor.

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
| El backend no arrancaba: «La base rapix_dic no está neutralizada (filas con datos reales: 9)» (14 dic) | Los pedidos inventados para el video del 12 dic llevaban teléfonos con formato de móvil (`+5037…`), que podrían ser de alguien | Se pasaron al rango de prueba `+50320009001`–`009`, solo en la base local. Al crear datos de demostración, usar siempre teléfonos `+5032000…` |
| `probar-coordinacion-entrega.py` fallaba con `PEDIDO_LOCAL_REQUERIDO` (14 dic) | El video del 12 dic dejó activa una segunda sucursal del vendedor de prueba («Sucursal Santa Tecla») | Desactivarla durante la prueba (`update locales set activo = false …`) y reactivarla al terminar |
| Al reiniciar el backend: «backend.log está siendo usado por otro proceso» | Matar solo el proceso del puerto 3100 deja vivos el `pwsh` de `arrancar-backend.ps1` y el vigilante de Nest | Detener el árbol de ese `pwsh` (buscarlo por la línea de órdenes con `Get-CimInstance Win32_Process`) |
| `flutter build apk` de `app_rider` falla en este worktree: «No matching client found for package name 'com.rapixapp.rider'» (15 dic) | El `google-services.json` local (ignorado por git) es el antiguo, de `com.rapix.rider`; el real está fuera del repo | Para pruebas visuales, usar la compilación de debug anterior (`com.rapix.rider`, contra `localhost:3100`) si el código de la app no cambió. **No usar `com.rapixapp.rider` de Phone_2: es una compilación de release.** Ojo: `… \| tail` oculta el fallo de la compilación (código de salida 0); mirar la salida |
| Una pantalla de Flutter se caía si fallaba la vista previa del envío | En Riverpod 2, `AsyncError.value` relanza el error | Leer con `valueOrNull` |
| `admin-coordinacion.mjs` falla «con las notas del cambio» en una segunda pasada | La primera pasada reprograma el pedido desde el panel sin notas | Repetirlo siempre sobre datos nuevos: `--limpiar` y `--conservar` antes de cada pasada |

Botón «atrás» (Android 16): si aparece otra pantalla donde «atrás» saca de la app, mirar primero `boton_atras_android.dart` de esa app y su prueba; el fallo se reproduce en el emulador con `adb shell input keyevent KEYCODE_BACK` tras cerrar un diálogo.

Notas técnicas de la API de Claude usadas en C6: `client.messages.parse` con `output_config: { effort: 'low', format: zodOutputFormat(Esquema) }` (el clasificador de W1 usa `effort: 'medium'`) y lectura de `parsed_output`; en Sonnet 5.5 el pensamiento adaptativo viene activo y no se envía el parámetro `thinking`. Antes de escribir código nuevo contra la API, consultar la documentación vigente en lugar de fiarse de la memoria.

## 9. Siguientes pasos, en orden

1. Leer este archivo, `entorno-local/generado/meta/LEEME.md`, la tabla «Estado» y «Decisiones pendientes» de `REPORTE_CORRECCIONES.md`.
2. Estado de `backend/.env` al cerrar el 14 dic, sin cambios el 15 dic (restaurado del respaldo `entorno-local/generado/meta/backend.env.respaldo-14dic` tras la regresión de W1/W2, para la que el responsable autorizó el simulado): `ANTHROPIC_BASE_URL` **vacío** (API real de Anthropic, solo alcanzable con `-ConAnthropic`; no volver a poner el simulado sin preguntar, salvo para una tanda de pruebas autorizada y deshaciéndolo al final), `COORDINACION_ENTREGA_CANAL=baileys`, `MODO_SALIENTE=dry-run`, *app secret* y verify token reales de Meta, sin token de envío, `WHATSAPP_LISTA_BLANCA` vacía y sin variables de Telegram. Procesos y contenedores apagados.
3. ~~Fusión de `feat/correcciones-dic-2026` y `fix/w2-menores`~~ **hechas el 14 dic** (local). Queda fusionar `feature/valor-paquete-mas-envio` a `main` (avance rápido) cuando el responsable lo decida.
4. **Despliegue** (responsable): respaldo de la base y `prisma migrate deploy` (6 migraciones de la rama, una mueve `programadoPara` +6 h; la de W2 solo añade); la imagen fija `MODO_SALIENTE=real`; variables de W1, W2 y `ANTHROPIC_API_KEY` (lista en `entorno-local/generado/meta/LEEME.md`); subir la versión de las apps (`app_clientes` 1.0.6+11 con el ajuste a R3, **después** del backend, y luego la versión mínima de clientes a 1.0.6); comprobar que el servidor del panel sirve `index.html` en rutas profundas (el enlace del aviso abre `/coordinacion-entregas?hilo=…` directamente).
5. Tras desplegar: cambiar la URL del webhook en la app «Rapix» de Meta al dominio de producción; prueba real de W1 con la lista blanca (con autorización); crear el bot y el grupo de Telegram y pulsar «Enviar aviso de prueba»; prueba de R4 con push real.
6. Eliminar el bot de Baileys: primero un diseño (afecta también al canal `WHATSAPP` de las notificaciones), aprobado antes de tocar código.
7. El push lo decide y hace el responsable.
