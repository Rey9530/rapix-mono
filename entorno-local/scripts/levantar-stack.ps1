# Levanta el stack Docker aislado (Postgres, Redis, Mailpit, MinIO) y deja listo el bucket.
$ErrorActionPreference = 'Stop'
$raizEntorno = Split-Path -Parent $PSScriptRoot

docker compose -f (Join-Path $raizEntorno 'docker-compose.yml') up -d --wait
if ($LASTEXITCODE -ne 0) { throw 'No se pudo levantar el stack rapix-dic.' }

# El backend arma URLs públicas `${MINIO_PUBLIC_URL}/${clave}` y las apps y el admin las
# cargan sin autenticación: el código asume un bucket de lectura anónima (solo GetObject).
docker exec rapix-dic-minio-1 mc alias set local http://localhost:9000 rapixlocal rapix-secreto-local | Out-Null
docker exec rapix-dic-minio-1 mc mb --ignore-existing local/rapix-local | Out-Null
docker exec rapix-dic-minio-1 mc anonymous set download local/rapix-local | Out-Null

Write-Host 'Stack rapix-dic arriba: Postgres :55442 · Redis :55389 · Mailpit :51026 (buzón http://localhost:58026) · MinIO :59010'
