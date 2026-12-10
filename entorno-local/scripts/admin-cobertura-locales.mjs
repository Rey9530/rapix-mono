// Abre en el ADMIN local el mapa «Cobertura» de una zona y comprueba que
// pinta un marcador y una tarjeta por local, no por vendedor (ítem C4).
//
//   node entorno-local/scripts/admin-cobertura-locales.mjs [<codigoZona>]
//
// Requiere el admin en :4300, el backend en :3100 y la sucursal de prueba que
// deja `python -I entorno-local/scripts/probar-cobertura-locales.py --conservar`.
// Sin código de zona usa la primera zona activa.
//
// Solo imprime conteos y el texto de la sucursal de prueba (datos inventados).
// No guarda capturas: en la misma lista aparecen tiendas reales.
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
const NOMBRE_SUCURSAL = 'Sucursal de prueba cobertura';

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
const cabeceras = { Authorization: `Bearer ${sesion.tokenAcceso}` };

const zonas = await (await fetch(`${API}/zonas`, { headers: cabeceras })).json();
const codigoZona = process.argv[2] ?? zonas[0]?.codigo;
const zona = zonas.find((z) => z.codigo === codigoZona);
if (!zona) {
  console.error(`No hay una zona activa con código ${codigoZona}.`);
  process.exit(2);
}

// Lo que el API dice que debe verse.
const cobertura = await (
  await fetch(`${API}/zonas/${zona.id}/cobertura-vendedores`, { headers: cabeceras })
).json();
const esperado = {
  locales: cobertura.vendedores.length,
  vendedores: new Set(cobertura.vendedores.map((v) => v.usuarioId)).size,
  sucursales: cobertura.vendedores.filter((v) => !v.esPrincipal).length,
  dentro: cobertura.vendedores.filter((v) => v.dentroDeZona).length,
};
if (!cobertura.vendedores.some((v) => v.nombreLocal === NOMBRE_SUCURSAL)) {
  console.error('Falta la sucursal de prueba: ejecuta antes probar-cobertura-locales.py --conservar');
  process.exit(2);
}

let fallos = 0;
const comprobar = (nombre, condicion, detalle = '') => {
  console.log(`  [${condicion ? 'OK ' : 'FALLO'}] ${nombre}${!condicion && detalle ? ` — ${detalle}` : ''}`);
  if (!condicion) fallos += 1;
};

const instancia = await puppeteer.launch({
  executablePath: navegador,
  headless: true,
  // El mapa necesita WebGL; sin tarjeta gráfica se usa el dibujado por software.
  args: ['--window-size=1500,1100', '--lang=es-SV', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
try {
  const pagina = await instancia.newPage();
  await pagina.setViewport({ width: 1500, height: 1100 });
  await pagina.emulateTimezone('America/El_Salvador');
  await pagina.evaluateOnNewDocument((s) => {
    localStorage.setItem('delivery.tokenAcceso', s.tokenAcceso);
    localStorage.setItem('delivery.tokenRefresco', s.tokenRefresco);
    localStorage.setItem('delivery.usuario', JSON.stringify(s.usuario));
  }, sesion);
  await pagina.goto(`${ADMIN}/zonas`, { waitUntil: 'networkidle2', timeout: 60000 });
  await pagina.waitForFunction((c) => document.body.innerText.includes(c), { timeout: 30000 }, codigoZona);

  const abierto = await pagina.evaluate((codigo) => {
    const fila = [...document.querySelectorAll('tr')].find((tr) =>
      [...tr.querySelectorAll('td')].some((td) => td.textContent.trim().startsWith(codigo)),
    );
    const boton = fila && [...fila.querySelectorAll('button')].find((b) => b.textContent.includes('Cobertura'));
    boton?.click();
    return Boolean(boton);
  }, codigoZona);
  if (!abierto) throw new Error(`No se encontró la zona ${codigoZona} en la lista.`);
  await pagina.waitForSelector('.lista-vendedores .vendedor-item', { timeout: 30000 });

  console.log(`Lista (zona ${codigoZona})`);
  const lista = await pagina.evaluate((nombre) => {
    const tarjetas = [...document.querySelectorAll('.lista-vendedores .vendedor-item')];
    const deSucursal = tarjetas.filter((t) => t.textContent.includes(nombre));
    return {
      resumen: document.querySelector('.cobertura-lista .card .fw-semibold')?.textContent.replace(/\s+/g, ' ').trim(),
      dentro: document.querySelector('.cobertura-lista .card .badge.bg-success')?.textContent.trim(),
      tarjetas: tarjetas.length,
      conInsignia: tarjetas.filter((t) => [...t.querySelectorAll('.badge')].some((b) => b.textContent.trim() === 'Sucursal')).length,
      deSucursal: deSucursal.length,
      sucursalConInsignia: deSucursal.some((t) => t.textContent.includes('Sucursal')),
      leyenda: document.querySelector('.leyenda')?.textContent.includes('Sucursal') ?? false,
    };
  }, NOMBRE_SUCURSAL);
  comprobar(`resumen «${esperado.vendedores} vendedor(es) · ${esperado.locales} local(es)»`,
    lista.resumen === `${esperado.vendedores} vendedor(es) · ${esperado.locales} local(es)`, lista.resumen);
  comprobar('«dentro» cuenta locales', lista.dentro === `${esperado.dentro} dentro`, lista.dentro);
  comprobar('una tarjeta por local', lista.tarjetas === esperado.locales, String(lista.tarjetas));
  comprobar('la insignia «Sucursal» solo en los locales no principales',
    lista.conInsignia === esperado.sucursales, `${lista.conInsignia} de ${esperado.sucursales}`);
  comprobar('la sucursal de prueba tiene su tarjeta con nombre e insignia',
    lista.deSucursal === 1 && lista.sucursalConInsignia);
  comprobar('la leyenda explica el marcador de sucursal', lista.leyenda);

  console.log('Mapa');
  const mapaCargo = await pagina
    .waitForFunction((n) => document.querySelectorAll('.marcador-vendedor').length === n, { timeout: 45000 }, esperado.locales)
    .then(() => true, () => false);
  const marcadores = await pagina.evaluate(() => ({
    total: document.querySelectorAll('.marcador-vendedor').length,
    sucursales: document.querySelectorAll('.marcador-vendedor.sucursal').length,
  }));
  comprobar('un marcador por local', mapaCargo, `${marcadores.total} de ${esperado.locales}`);
  comprobar('los de sucursal llevan su forma propia', marcadores.sucursales === esperado.sucursales,
    `${marcadores.sucursales} de ${esperado.sucursales}`);

  // «Centrar» en la tarjeta de la sucursal debe abrir la ventana de ESE local.
  await pagina.evaluate((nombre) => {
    const tarjeta = [...document.querySelectorAll('.lista-vendedores .vendedor-item')].find((t) => t.textContent.includes(nombre));
    tarjeta?.querySelector('button')?.click();
  }, NOMBRE_SUCURSAL);
  const ventana = await pagina
    .waitForSelector('.mapboxgl-popup-content', { timeout: 15000 })
    .then((el) => el.evaluate((n) => n.textContent.replace(/\s+/g, ' ').trim()), () => null);
  comprobar('«Centrar» abre la ventana de la sucursal',
    Boolean(ventana?.includes(NOMBRE_SUCURSAL) && ventana.includes('Sucursal') && ventana.includes('Calle Inventada')));
} finally {
  await instancia.close();
}

console.log(fallos ? `\n${fallos} comprobación(es) fallida(s).` : '\nTodo correcto.');
process.exit(fallos ? 1 : 0);
