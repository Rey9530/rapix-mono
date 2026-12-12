// PREFLIGHT de seguridad del entorno local aislado. Sale con código 1 ante cualquier
// configuración que pudiera tocar producción, enviar mensajes reales o usar
// credenciales reales. Los scripts que arrancan algo lo invocan primero.
//
// Uso: node entorno-local/scripts/verificar-entorno-seguro.mjs [--env <ruta .env alternativa>]
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirScripts = path.dirname(fileURLToPath(import.meta.url));
const raizRepo = path.resolve(dirScripts, '..', '..');
const MARCA = 'Plantilla del .env del backend para el ENTORNO LOCAL AISLADO';
const PROYECTO_FIREBASE_FICTICIO = 'rapix-local-ficticio';

const HOSTS_PROHIBIDOS = [
  'rapixapp.com',
  'devtunnels.ms',
  '89.116.187.83',
  'ar3-solutions.com',
  'mailgun.net',
  'mailgun.org',
  'api.openai.com',
  'api.anthropic.com',
  'fcm.googleapis.com',
  'graph.facebook.com',
];
const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const errores = [];
const avisos = [];
const fallar = (m) => errores.push(m);

function parsearEnv(texto) {
  const valores = {};
  for (const linea of texto.split(/\r?\n/)) {
    const t = linea.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 0) continue;
    const clave = t.slice(0, i).trim();
    let valor = t.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    valores[clave] = valor;
  }
  return valores;
}

function hostDe(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

// 1. Ubicación: solo el worktree aislado, nunca el árbol principal.
const ruta = raizRepo.toLowerCase().replace(/\\/g, '/');
if (!ruta.endsWith('/rapix-dic')) {
  fallar(`Se ejecuta fuera del worktree aislado (raíz: ${raizRepo}). Debe ser F:\\rapix-dic.`);
}

// 2. .env del backend.
const iEnv = process.argv.indexOf('--env');
const rutaEnv = iEnv > 0 ? path.resolve(process.argv[iEnv + 1]) : path.join(raizRepo, 'backend', '.env');
if (!existsSync(rutaEnv)) {
  fallar(`No existe ${rutaEnv}. Ejecuta "node entorno-local/scripts/preparar-entorno.mjs".`);
} else {
  const texto = readFileSync(rutaEnv, 'utf8');
  if (!texto.includes(MARCA)) fallar(`${rutaEnv} no es el .env del entorno local (falta la marca de plantilla).`);
  const env = parsearEnv(texto);

  // Interruptor global de envíos y tareas programadas
  if (env.MODO_SALIENTE !== 'dry-run') {
    fallar(`MODO_SALIENTE debe ser exactamente "dry-run" (actual: "${env.MODO_SALIENTE}").`);
  }
  if (env.CRON_HABILITADO !== 'false') {
    fallar(`CRON_HABILITADO debe ser exactamente "false" (actual: "${env.CRON_HABILITADO}").`);
  }
  if (env.NODE_ENV === 'production') fallar('NODE_ENV no puede ser "production" en el entorno local.');

  // Base de datos
  const db = env.DATABASE_URL ?? '';
  const mDb = db.match(/@([^:/]+):(\d+)\/([^?]+)/);
  if (!mDb || !HOSTS_LOCALES.has(mDb[1]) || mDb[2] !== '55442' || mDb[3] !== 'rapix_dic') {
    fallar(`DATABASE_URL debe ser localhost:55442/rapix_dic (actual: ${db.replace(/:[^:@/]+@/, ':***@')}).`);
  }
  // Redis
  if (!HOSTS_LOCALES.has(env.REDIS_HOST ?? '') || env.REDIS_PORT !== '55389') {
    fallar(`Redis debe ser localhost:55389 (actual: ${env.REDIS_HOST}:${env.REDIS_PORT}).`);
  }
  // Correo
  if (env.MAIL_DRIVER !== 'smtp') fallar(`MAIL_DRIVER debe ser "smtp" (actual: "${env.MAIL_DRIVER}").`);
  if (!HOSTS_LOCALES.has(env.SMTP_HOST ?? '') || env.SMTP_PORT !== '51026') {
    fallar(`SMTP debe ser localhost:51026 (Mailpit local) (actual: ${env.SMTP_HOST}:${env.SMTP_PORT}).`);
  }
  // Credenciales que deben estar vacías
  for (const clave of [
    'MAILGUN_API_KEY',
    'FIREBASE_PROJECT_ID',
    'FIREBASE_PRIVATE_KEY',
    'FIREBASE_CLIENT_EMAIL',
    'OPENAI_API_KEY',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'TELEGRAM_BOT_TOKEN',
    'GOOGLE_CLIENT_ID_WEB',
    'GOOGLE_CLIENT_ID_ANDROID',
    'GOOGLE_CLIENT_ID_IOS',
  ]) {
    if ((env[clave] ?? '') !== '') fallar(`${clave} debe estar vacío en el entorno local.`);
  }
  // WhatsApp Cloud API (coordinación de entrega): sin token ni número (arriba),
  // sin lista blanca y sin URL alternativa, ningún mensaje puede salir.
  if ((env.WHATSAPP_LISTA_BLANCA ?? '') !== '') {
    fallar('WHATSAPP_LISTA_BLANCA debe estar vacía en el entorno local: con teléfonos en la lista se podría escribir a personas reales.');
  }
  if ((env.WHATSAPP_CLOUD_URL_BASE ?? '') !== '') {
    const h = hostDe(env.WHATSAPP_CLOUD_URL_BASE);
    if (!h || !HOSTS_LOCALES.has(h)) fallar(`WHATSAPP_CLOUD_URL_BASE solo puede apuntar a localhost (actual: ${env.WHATSAPP_CLOUD_URL_BASE}).`);
  }
  // Anthropic («Escanear viñeta»): la clave SÍ puede estar. No envía mensajes a
  // nadie: solo lee la foto que sube el vendedor de prueba. Con ANTHROPIC_BASE_URL
  // local se usa el servidor simulado; sin ella, la API real, que además exige
  // arrancar con `arrancar-backend.ps1 -ConAnthropic` (la guardia de red la bloquea si no).
  if ((env.ANTHROPIC_BASE_URL ?? '') !== '') {
    const h = hostDe(env.ANTHROPIC_BASE_URL);
    if (!h || !HOSTS_LOCALES.has(h)) fallar(`ANTHROPIC_BASE_URL solo puede apuntar a localhost (actual: ${env.ANTHROPIC_BASE_URL}).`);
  } else if ((env.ANTHROPIC_API_KEY ?? '') !== '') {
    avisos.push('ANTHROPIC_API_KEY definida sin ANTHROPIC_BASE_URL: «Escanear viñeta» usará la API real de Anthropic (solo si se arranca con -ConAnthropic).');
  }
  // Mapbox: única credencial externa permitida, y solo un token público.
  if ((env.MAPBOX_TOKEN ?? '') !== '' && !env.MAPBOX_TOKEN.startsWith('pk.')) {
    fallar('MAPBOX_TOKEN debe estar vacío o ser un token público (pk.).');
  }
  // WhatsApp Baileys
  if (env.WHATSAPP_BAILEYS_HABILITADO !== 'false') {
    fallar(`WHATSAPP_BAILEYS_HABILITADO debe ser exactamente "false" (actual: "${env.WHATSAPP_BAILEYS_HABILITADO}").`);
  }
  // MinIO
  for (const clave of ['MINIO_ENDPOINT', 'MINIO_PUBLIC_URL']) {
    const h = hostDe(env[clave] ?? '');
    if (!h || !HOSTS_LOCALES.has(h)) fallar(`${clave} debe apuntar a localhost (actual: ${env[clave]}).`);
  }
  // JWT
  if (!env.JWT_ACCESS_SECRET || env.JWT_ACCESS_SECRET.startsWith('__')) fallar('JWT_ACCESS_SECRET sin generar.');
  if (env.JWT_ACCESS_SECRET && env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    fallar('Los secretos JWT de acceso y refresco deben ser distintos.');
  }
  // Cualquier URL no local en valores
  for (const [clave, valor] of Object.entries(env)) {
    for (const prohibido of HOSTS_PROHIBIDOS) {
      if (valor.toLowerCase().includes(prohibido)) fallar(`${clave} contiene el host prohibido ${prohibido}.`);
    }
    if (/^https?:\/\//i.test(valor)) {
      const h = hostDe(valor);
      if (h && !HOSTS_LOCALES.has(h)) fallar(`${clave} apunta a un host no local: ${h}.`);
    }
  }
}

// 3. Variables del proceso actual (tienen prioridad sobre el .env en @nestjs/config).
const PERMITIDAS_EN_PROCESO = {
  WHATSAPP_BAILEYS_HABILITADO: 'false',
  MAIL_DRIVER: 'smtp',
  MODO_SALIENTE: 'dry-run',
  CRON_HABILITADO: 'false',
};
for (const clave of [
  'MODO_SALIENTE',
  'CRON_HABILITADO',
  'MAIL_DRIVER',
  'MAILGUN_API_KEY',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_PRIVATE_KEY',
  'FIREBASE_CLIENT_EMAIL',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_AUTH_TOKEN',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WHATSAPP_LISTA_BLANCA',
  'WHATSAPP_CLOUD_URL_BASE',
  'TELEGRAM_BOT_TOKEN',
  'DATABASE_URL',
  'SMTP_HOST',
  'MINIO_ENDPOINT',
  'WHATSAPP_BAILEYS_HABILITADO',
  'GOOGLE_CLIENT_ID_WEB',
]) {
  const valor = process.env[clave];
  if (valor !== undefined && valor !== '' && PERMITIDAS_EN_PROCESO[clave] !== valor) {
    fallar(`La variable de proceso ${clave} está definida en la consola y anularía el .env.`);
  }
}

// 4. Environments del admin en el worktree.
for (const archivo of ['environment.ts', 'environment.development.ts']) {
  const r = path.join(raizRepo, 'admin', 'src', 'environments', archivo);
  if (!existsSync(r)) continue;
  const t = readFileSync(r, 'utf8');
  const m = t.match(/urlApi:\s*["'`]([^"'`]+)["'`]/);
  const h = m ? hostDe(m[1]) : null;
  if (!h || !HOSTS_LOCALES.has(h)) {
    fallar(`admin/src/environments/${archivo}: urlApi no es local (${m ? m[1] : 'no encontrado'}). Ejecuta preparar-entorno.mjs.`);
  }
}

// 5. Configuración de Firebase en las apps del worktree: nunca la real.
for (const app of ['app_rider', 'app_clientes']) {
  const r = path.join(raizRepo, app, 'android', 'app', 'google-services.json');
  if (!existsSync(r)) {
    avisos.push(`${app}: falta google-services.json (lo genera preparar-entorno.mjs).`);
    continue;
  }
  const t = readFileSync(r, 'utf8');
  if (!t.includes(PROYECTO_FIREBASE_FICTICIO)) fallar(`${app}/android/app/google-services.json NO es el ficticio del entorno local.`);
}

// 6. Las apps no pueden traer producción como URL por defecto en este worktree.
for (const r of [
  path.join(raizRepo, 'app_rider', 'lib', 'core', 'config', 'entorno.dart'),
  path.join(raizRepo, 'app_clientes', 'lib', 'nucleo', 'config', 'entorno.dart'),
]) {
  if (existsSync(r) && readFileSync(r, 'utf8').includes('rapixapp.com')) {
    fallar(`${path.relative(raizRepo, r)} tiene producción como URL por defecto.`);
  }
}

// 7. Guardia de red disponible.
if (!existsSync(path.join(dirScripts, 'guardia-red.cjs'))) fallar('Falta entorno-local/scripts/guardia-red.cjs.');

for (const a of avisos) console.warn(`AVISO: ${a}`);
if (errores.length > 0) {
  console.error('ENTORNO INSEGURO — se aborta:');
  for (const e of errores) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('ENTORNO SEGURO');
