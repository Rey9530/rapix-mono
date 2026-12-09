# Entorno local aislado

Entorno para probar Rapix contra una **copia del backup de producción** sin que salga un solo mensaje a personas reales. Todo corre en la máquina local; nada de aquí se conecta a producción.

> Los datos de la copia son reales. No se copian a commits, fixtures, logs versionados ni capturas. La carpeta `generado/` (logs, tokens de sesión de prueba) y `db/` están en `.gitignore`.

## Barreras contra envíos

Son independientes: cada una basta por sí sola para que no salga nada.

| # | Barrera | Dónde |
|---|---|---|
| 1 | `MODO_SALIENTE=dry-run`: push, correo y WhatsApp se registran en el log como `[DRY-RUN]` y no se envían | `backend/src/comun/compuerta-saliente/` |
| 2 | Sin credenciales de proveedores (FCM, Mailgun, OpenAI, WhatsApp); el correo apunta a Mailpit local | `backend.env.plantilla` |
| 3 | Datos de contacto neutralizados: sin tokens de dispositivo ni sesión de WhatsApp; teléfonos y correos ficticios | `neutralizar.sql` |
| 4 | Guardia de red: el proceso del backend solo puede abrir conexiones a loopback (y a `api.mapbox.com` para rutas) | `scripts/guardia-red.cjs` |
| 5 | `CRON_HABILITADO=false`: las tareas programadas no corren | `backend/src/comun/utiles/tareas-programadas.ts` |
| 6 | Preflight: el backend no arranca si la configuración no es la de este entorno | `scripts/verificar-entorno-seguro.mjs` |

## Puesta en marcha

Requisitos: Docker Desktop, Node ≥ 24.10, Yarn 4, PowerShell 7, y el worktree en una carpeta llamada `rapix-dic`.

```powershell
# 1. Contenedores (PostGIS 55442, Redis 55389, Mailpit 51026/58026, MinIO 59010/59011), solo en 127.0.0.1
pwsh entorno-local/scripts/levantar-stack.ps1

# 2. Restaurar el backup en la base local `rapix_dic` y neutralizar los datos de contacto
pwsh entorno-local/scripts/restaurar-backup.ps1 -Respaldo <ruta-al-.backup>

# 3. Generar backend/.env sintético, apuntar el admin a local y crear los google-services.json ficticios
node entorno-local/scripts/preparar-entorno.mjs

# 4. Dependencias y migraciones (solo contra la base local)
cd backend; yarn install --immutable; yarn prisma generate; yarn prisma migrate deploy; cd ..

# 5. Arrancar el backend (preflight + guardia de red) en http://localhost:3100
pwsh entorno-local/scripts/arrancar-backend.ps1
```

`arrancar-backend.ps1` es la **única** forma permitida de levantar el backend con esta copia. No usar `yarn start:dev` directamente.

## Comprobar que el bloqueo funciona

```powershell
node entorno-local/scripts/verificar-entorno-seguro.mjs      # debe imprimir ENTORNO SEGURO
node -r ./entorno-local/scripts/guardia-red.cjs entorno-local/scripts/autoprueba-guardia.mjs
node entorno-local/scripts/demostrar-bloqueo.mjs             # debe imprimir BLOQUEO VERIFICADO
```

`demostrar-bloqueo.mjs` recorre con las cuentas de prueba un pedido completo (crear → asignar → aviso de llegada → recoger → tránsito → intercambio → reparto → entregar) y verifica que los envíos quedaron solo en el log, que Mailpit sigue vacío, que la guardia no registró salidas y que no hay tokens de dispositivo.

## Cuentas de prueba

Creadas en la copia local, con datos ficticios. La contraseña de las tres es la misma de prueba (ver `demostrar-bloqueo.mjs`).

| Rol | Correo |
|---|---|
| ADMIN | `admin.prueba@example.com` |
| VENDEDOR | `vendedor.prueba@example.com` |
| REPARTIDOR | `rider.prueba@example.com` |

## Admin y apps

- **Admin:** `cd admin; yarn start --port 4300` (los `environment*.ts` quedan apuntando a `http://localhost:3100/api/v1` y marcados `skip-worktree`).
- **Apps Flutter (emulador Android):**
  ```powershell
  adb reverse tcp:3100 tcp:3100; adb reverse tcp:59010 tcp:59010
  flutter run --dart-define=API_URL=http://localhost:3100/api/v1 --dart-define=MAPBOX_TOKEN=<token pk.>
  ```
  El `google-services.json` es ficticio: las apps no registran tokens de push reales.

## Si hace falta un envío real

No se cambia `MODO_SALIENTE` ni se añaden credenciales por cuenta propia. Un envío real (un push al emulador, un WhatsApp) solo se prueba con cuentas y números de prueba indicados expresamente por el responsable del proyecto.
