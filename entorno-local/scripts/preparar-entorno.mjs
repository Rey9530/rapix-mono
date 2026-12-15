// Prepara el worktree aislado para ejecutar el proyecto sin tocar producción:
//   1. backend/.env sintético a partir de entorno-local/backend.env.plantilla.
//   2. admin/src/environments/*.ts apuntando al backend local (cambio local, no versionado).
//   3. google-services.json ficticios para las dos apps Flutter (los push no pueden salir).
// Se niega a ejecutarse fuera del worktree y a pisar un .env que no sea el del entorno local.
//
// El token público de Mapbox (pk.) se lee del árbol principal sin imprimirlo.
// Ruta del árbol principal: variable RAPIX_ARBOL_PRINCIPAL o F:\delivery-system-docs.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirScripts = path.dirname(fileURLToPath(import.meta.url));
const raizEntorno = path.resolve(dirScripts, '..');
const raizRepo = path.resolve(raizEntorno, '..');
const arbolPrincipal = process.env.RAPIX_ARBOL_PRINCIPAL || 'F:/delivery-system-docs';
const MARCA = 'Plantilla del .env del backend para el ENTORNO LOCAL AISLADO';
const URL_API_LOCAL = 'http://localhost:3100/api/v1';
const PROYECTO_FIREBASE_FICTICIO = 'rapix-local-ficticio';

function abortar(mensaje) {
  console.error(`PREPARAR-ENTORNO ABORTADO: ${mensaje}`);
  process.exit(1);
}

if (!raizRepo.toLowerCase().replace(/\\/g, '/').endsWith('/rapix-dic')) {
  abortar(`este script solo corre en el worktree F:\\rapix-dic (raíz actual: ${raizRepo}).`);
}

// Lee un token público de Mapbox de un archivo del árbol principal. Nunca lo imprime.
function tokenMapboxDe(rutaArchivo, patron) {
  if (!existsSync(rutaArchivo)) return '';
  const m = readFileSync(rutaArchivo, 'utf8').match(patron);
  const token = m ? m[1].trim() : '';
  return token.startsWith('pk.') ? token : '';
}

// ---------------------------------------------------------------- 1. backend/.env
const destinoEnv = path.join(raizRepo, 'backend', '.env');
if (existsSync(destinoEnv) && !readFileSync(destinoEnv, 'utf8').includes(MARCA)) {
  abortar(`${destinoEnv} existe y no es un .env del entorno local. No se sobrescribe.`);
}
const aleatorio = () => randomBytes(48).toString('base64url').slice(0, 64);
const acceso = aleatorio();
let refresco = aleatorio();
while (refresco === acceso) refresco = aleatorio();

const tokenMapbox =
  tokenMapboxDe(path.join(arbolPrincipal, 'backend', '.env'), /^MAPBOX_TOKEN=["']?([^"'\r\n]*)/m) ||
  tokenMapboxDe(
    path.join(arbolPrincipal, 'admin', 'src', 'environments', 'environment.ts'),
    /tokenMapboxPublico:\s*["'`]([^"'`]*)["'`]/,
  );

writeFileSync(
  destinoEnv,
  readFileSync(path.join(raizEntorno, 'backend.env.plantilla'), 'utf8')
    .replace('__ALEATORIO_64_ACCESO__', acceso)
    .replace('__ALEATORIO_64_REFRESCO__', refresco)
    .replace('__MAPBOX_TOKEN__', tokenMapbox),
  'utf8',
);
console.log(`backend/.env del entorno local escrito (Mapbox: ${tokenMapbox ? 'token público copiado' : 'SIN token'}).`);

// ---------------------------------------------------------------- 2. admin
for (const archivo of ['environment.ts', 'environment.development.ts']) {
  const relativa = `admin/src/environments/${archivo}`;
  const r = path.join(raizRepo, relativa);
  let t = readFileSync(r, 'utf8');
  t = t.replace(/urlApi:\s*["'`][^"'`]*["'`]/, `urlApi: "${URL_API_LOCAL}"`);
  t = t.replace(/produccion:\s*true/, 'produccion: false');
  if (tokenMapbox) t = t.replace(/tokenMapboxPublico:\s*["'`][^"'`]*["'`]/, `tokenMapboxPublico: "${tokenMapbox}"`);
  writeFileSync(r, t, 'utf8');
  // El cambio es solo local: git deja de mirar el archivo para que no entre en ningún commit.
  execFileSync('git', ['update-index', '--skip-worktree', relativa], { cwd: raizRepo });
  console.log(`${relativa} -> ${URL_API_LOCAL} (marcado skip-worktree).`);
}

// ---------------------------------------------------------------- 3. Firebase ficticio
const NUMERO = '000000000000';
// Formato de API key de Google (39 caracteres, prefijo AIza) para que el SDK no la rechace;
// no corresponde a ninguna clave real.
const claveFalsa = () => 'AIza' + randomBytes(32).toString('base64url').replace(/[-_]/g, 'x').slice(0, 35);
const googleServices = (paquete) =>
  JSON.stringify(
    {
      project_info: {
        project_number: NUMERO,
        project_id: PROYECTO_FIREBASE_FICTICIO,
        storage_bucket: `${PROYECTO_FIREBASE_FICTICIO}.firebasestorage.app`,
      },
      client: [
        {
          client_info: {
            mobilesdk_app_id: `1:${NUMERO}:android:0000000000000001`,
            android_client_info: { package_name: paquete },
          },
          oauth_client: [],
          api_key: [{ current_key: claveFalsa() }],
          services: { appinvite_service: { other_platform_oauth_client: [] } },
        },
      ],
      configuration_version: '1',
    },
    null,
    2,
  );
for (const [app, paquete] of [
  ['app_rider', 'com.rapixapp.rider'],
  ['app_clientes', 'com.rapixapp'],
]) {
  writeFileSync(path.join(raizRepo, app, 'android', 'app', 'google-services.json'), googleServices(paquete), 'utf8');
  console.log(`${app}: google-services.json ficticio (${PROYECTO_FIREBASE_FICTICIO}).`);
}

console.log('\nListo. Para las apps, compilar SIEMPRE con:');
console.log(`  --dart-define=API_URL=${URL_API_LOCAL}${tokenMapbox ? ' --dart-define=MAPBOX_TOKEN=<pk>' : ''}`);
console.log('y exponer los puertos al emulador: adb reverse tcp:3100 tcp:3100 ; adb reverse tcp:59010 tcp:59010');
