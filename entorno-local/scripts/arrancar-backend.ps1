# Arranca el backend del worktree aislado con todas las barreras puestas:
#   1. Preflight (aborta si algo apunta fuera de local o hay credenciales reales).
#   2. Comprobación de que la copia de datos está neutralizada.
#   3. Guardia de red precargada: solo loopback y api.mapbox.com (cálculo de rutas).
#
# Uso: pwsh entorno-local/scripts/arrancar-backend.ps1
#      pwsh entorno-local/scripts/arrancar-backend.ps1 -SinMapbox   # ni siquiera Mapbox
param(
  [switch]$SinMapbox
)
$ErrorActionPreference = 'Stop'
$raizEntorno = Split-Path -Parent $PSScriptRoot
$raizRepo = Split-Path -Parent $raizEntorno
$guardia = Join-Path $PSScriptRoot 'guardia-red.cjs'
$dirGenerado = Join-Path $raizEntorno 'generado'
New-Item -ItemType Directory -Force (Join-Path $dirGenerado 'logs') | Out-Null
$log = Join-Path $dirGenerado 'logs\backend.log'

node (Join-Path $PSScriptRoot 'verificar-entorno-seguro.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Preflight inseguro: no se arranca el backend.' }

# La copia debe estar neutralizada: ningún correo real y ninguna sesión de WhatsApp.
$consulta = "select (select count(*) from usuarios where email not like '%@example.com') + (select count(*) from sesiones_whatsapp) + (select count(*) from auth_state_whatsapp) + (select count(*) from pedidos where ""telefonoCliente"" not like '+5032%')"
$sinNeutralizar = docker exec rapix-dic-postgres-1 psql -U postgres -d rapix_dic -At -c $consulta
if ($LASTEXITCODE -ne 0 -or "$sinNeutralizar".Trim() -ne '0') {
  throw "La base rapix_dic no está neutralizada (filas con datos reales: $sinNeutralizar). Ejecuta restaurar-backup.ps1."
}

# NODE_OPTIONS trata "\" como escape: la ruta va con barras normales.
$env:NODE_OPTIONS = "--require `"$($guardia -replace '\\', '/')`""
$env:GUARDIA_RED_LOG = Join-Path $dirGenerado 'red\backend-bloqueos.log'
$env:GUARDIA_RED_PERMITIR = if ($SinMapbox) { '' } else { 'api.mapbox.com' }
# El negocio opera en El Salvador (UTC-6); la imagen de producción corre en UTC.
$env:TZ = 'UTC'

Set-Location (Join-Path $raizRepo 'backend')
yarn start:dev *>&1 | Tee-Object -FilePath $log
