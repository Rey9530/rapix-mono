# Restaura un respaldo de producción en la base LOCAL rapix_dic y lo neutraliza.
# Nunca se conecta a producción: pg_restore corre en un contenedor que comparte la red
# del Postgres local y no tiene acceso a ninguna otra.
#
# Uso: pwsh entorno-local/scripts/restaurar-backup.ps1 -Respaldo F:\delivery-system-docs\db\dump-rapix-AAAAMMDDHHMM.backup
param(
  [Parameter(Mandatory = $true)][string]$Respaldo
)
$ErrorActionPreference = 'Stop'
$raizEntorno = Split-Path -Parent $PSScriptRoot
$contenedor = 'rapix-dic-postgres-1'
$base = 'rapix_dic'

if (-not (Test-Path $Respaldo)) { throw "No existe el respaldo: $Respaldo" }
$carpeta = (Resolve-Path (Split-Path -Parent $Respaldo)).Path -replace '\\', '/'
$archivo = Split-Path -Leaf $Respaldo

docker exec $contenedor pg_isready -U postgres -q
if ($LASTEXITCODE -ne 0) { throw 'El Postgres local no está arriba. Ejecuta levantar-stack.ps1.' }

# Base nueva desde template0 para que el respaldo traiga sus propias extensiones.
docker exec $contenedor psql -U postgres -d postgres -q `
  -c "DROP DATABASE IF EXISTS $base WITH (FORCE);" `
  -c "CREATE DATABASE $base TEMPLATE template0 ENCODING 'UTF8';"

# pg_restore 17 lee respaldos hechos con pg_dump 17. El único error esperado es el
# parámetro "transaction_timeout", que no existe en PostgreSQL 16.
docker run --rm --network "container:$contenedor" -e PGPASSWORD=postgres `
  -v "${carpeta}:/respaldo:ro" postgres:17 `
  pg_restore -h 127.0.0.1 -U postgres -d $base --no-owner --no-acl "/respaldo/$archivo"

# Neutralización inmediata: antes de que nada pueda leer la copia.
Get-Content (Join-Path $raizEntorno 'neutralizar.sql') -Raw |
  docker exec -i $contenedor psql -U postgres -d $base -q -At -F ' | '
if ($LASTEXITCODE -ne 0) { throw 'La neutralización falló: NO arranques el backend contra esta copia.' }

Write-Host "Respaldo restaurado y neutralizado en $base. Todas las comprobaciones deben mostrar 0."
