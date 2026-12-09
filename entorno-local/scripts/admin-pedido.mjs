// Abre el detalle de un pedido en el ADMIN local con la cuenta de prueba, en un
// navegador sin interfaz, y deja evidencia de lo que ve un administrador:
//   · una captura de pantalla (opcional);
//   · en la salida estándar, un JSON con el historial tal como lo pinta el admin
//     (estado, fecha y nota de cada evento) y cuántas fotos de comprobante cargaron.
//
// Uso:
//   node entorno-local/scripts/admin-pedido.mjs <codigoSeguimiento> [captura.png]
//
// Requiere el backend (:3100) y el admin (:4300) locales, y `puppeteer-core`
// instalado en entorno-local/generado/herramientas (no versionado):
//   npm --prefix entorno-local/generado/herramientas install puppeteer-core
// La zona horaria del navegador se fija en America/El_Salvador, la del negocio.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raizEntorno = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requerir = createRequire(path.join(raizEntorno, 'generado', 'herramientas', 'package.json'));
const puppeteer = requerir('puppeteer-core');

const API = 'http://localhost:3100/api/v1';
// Debe coincidir con FRONTEND_URL del backend (CORS).
const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:4300';
// Zona del navegador. Cambiarla (p. ej. ZONA_HORARIA=Asia/Tokyo) sirve para
// comprobar que el panel muestra siempre la hora del negocio.
const ZONA_HORARIA = process.env.ZONA_HORARIA ?? 'America/El_Salvador';
const [codigo, rutaCaptura] = process.argv.slice(2);
if (!codigo) {
  console.error('Falta el código de seguimiento.');
  process.exit(2);
}

const navegador = [
  process.env.NAVEGADOR,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((ruta) => ruta && existsSync(ruta));
if (!navegador) {
  console.error('No se encontró Chrome ni Edge; indica la ruta en la variable NAVEGADOR.');
  process.exit(2);
}

const sesion = await (
  await fetch(`${API}/autenticacion/iniciar-sesion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin.prueba@example.com',
      contrasena: process.env.RAPIX_PRUEBA_CONTRASENA ?? 'Prueba123!',
    }),
  })
).json();
if (!sesion.tokenAcceso) {
  console.error('No se pudo iniciar sesión con el admin de prueba.');
  process.exit(1);
}

const lista = await (
  await fetch(`${API}/pedidos?busqueda=${encodeURIComponent(codigo)}`, {
    headers: { Authorization: `Bearer ${sesion.tokenAcceso}` },
  })
).json();
const filas = Array.isArray(lista) ? lista : (lista.datos ?? lista.items ?? lista.data ?? []);
const pedido = filas.find((p) => p.codigoSeguimiento === codigo);
if (!pedido) {
  console.error(`No se encontró el pedido ${codigo}.`);
  process.exit(1);
}

const instancia = await puppeteer.launch({
  executablePath: navegador,
  headless: true,
  args: ['--window-size=1400,1800', '--lang=es-SV'],
});
try {
  const pagina = await instancia.newPage();
  await pagina.setViewport({ width: 1400, height: 1800 });
  await pagina.emulateTimezone(ZONA_HORARIA);
  await pagina.evaluateOnNewDocument((s) => {
    localStorage.setItem('delivery.tokenAcceso', s.tokenAcceso);
    localStorage.setItem('delivery.tokenRefresco', s.tokenRefresco);
    localStorage.setItem('delivery.usuario', JSON.stringify(s.usuario));
  }, sesion);
  await pagina.goto(`${ADMIN}/pedidos/${pedido.id}`, { waitUntil: 'networkidle2', timeout: 60000 });
  await pagina.waitForFunction((c) => document.body.innerText.includes(c), { timeout: 30000 }, codigo);
  // Las fotos de los comprobantes se cargan después del resto de la página.
  await new Promise((resolver) => setTimeout(resolver, 1500));

  const resultado = await pagina.evaluate(() => {
    const texto = (nodo) => (nodo?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const tarjeta = (titulo) =>
      [...document.querySelectorAll('.card')].find((c) => texto(c.querySelector('.card-header')).startsWith(titulo));
    const historial = tarjeta('Línea de tiempo');
    const eventos = historial
      ? [...historial.querySelectorAll('ul.timeline > li')].map((li) => ({
          estado: texto(li.querySelector('strong')),
          fecha: texto(li.querySelector('.text-muted')),
          nota: texto(li.querySelector('div.small:not(.text-muted)')) || null,
        }))
      : [];
    const comprobantes = tarjeta('Comprobantes');
    const fotos = comprobantes
      ? [...comprobantes.querySelectorAll('img')].map((img) => ({
          cargada: img.complete && img.naturalWidth > 0,
          ancho: img.naturalWidth,
          alto: img.naturalHeight,
        }))
      : [];
    return { eventos, fotos };
  });

  if (rutaCaptura) await pagina.screenshot({ path: rutaCaptura, fullPage: true });
  console.log(JSON.stringify({ codigo, zonaHoraria: ZONA_HORARIA, ...resultado }, null, 2));
} finally {
  await instancia.close();
}
