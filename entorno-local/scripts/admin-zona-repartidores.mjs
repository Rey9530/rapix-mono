// Abre en el ADMIN local el diálogo «Repartidores» de una zona, cambia el
// estado de un repartidor como lo haría una persona y guarda (ítem A1).
//
//   node entorno-local/scripts/admin-zona-repartidores.mjs <codigoZona> <accion> [<emailRepartidor>] [captura.png]
//
// Acciones:
//   ver           solo lee el diálogo
//   deshabilitar  apaga «Recibe pedidos» del repartidor
//   habilitar     enciende «Recibe pedidos» del repartidor
//   desmarcar     quita al repartidor de la zona
//   marcar        añade al repartidor a la zona
//
// Imprime, por repartidor (identificado por su correo, que en la copia local
// es ficticio): si está marcado, si recibe pedidos y si es el primario; y el
// mensaje que mostró el panel al guardar.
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
const [codigoZona, accion = 'ver', email, rutaCaptura] = process.argv.slice(2);
const ACCIONES = ['ver', 'deshabilitar', 'habilitar', 'desmarcar', 'marcar'];
if (!codigoZona || !ACCIONES.includes(accion) || (accion !== 'ver' && !email)) {
  console.error('Uso: admin-zona-repartidores.mjs <codigoZona> <ver|deshabilitar|habilitar|desmarcar|marcar> [<email>] [captura.png]');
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

const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Estado de cada fila del diálogo, leído del DOM. */
const leerFilas = (pagina) =>
  pagina.evaluate(() =>
    [...document.querySelectorAll('.modal-body tbody tr')].map((tr) => {
      const [marca, interruptor] = tr.querySelectorAll('input[type=checkbox]');
      const primario = tr.querySelector('input[type=radio]');
      return {
        email: (tr.querySelector('label small')?.textContent ?? '').trim(),
        marcado: marca.checked,
        recibePedidos: interruptor.checked,
        interruptorBloqueado: interruptor.disabled,
        primario: primario.checked,
        primarioBloqueado: primario.disabled,
      };
    }),
  );

const instancia = await puppeteer.launch({
  executablePath: navegador,
  headless: true,
  args: ['--window-size=1400,1200', '--lang=es-SV'],
});
try {
  const pagina = await instancia.newPage();
  await pagina.setViewport({ width: 1400, height: 1200 });
  await pagina.emulateTimezone('America/El_Salvador');
  await pagina.evaluateOnNewDocument((s) => {
    localStorage.setItem('delivery.tokenAcceso', s.tokenAcceso);
    localStorage.setItem('delivery.tokenRefresco', s.tokenRefresco);
    localStorage.setItem('delivery.usuario', JSON.stringify(s.usuario));
  }, sesion);
  await pagina.goto(`${ADMIN}/zonas`, { waitUntil: 'networkidle2', timeout: 60000 });
  await pagina.waitForFunction((c) => document.body.innerText.includes(c), { timeout: 30000 }, codigoZona);

  // Botón «Repartidores» de la fila de la zona.
  const abierto = await pagina.evaluate((codigo) => {
    const fila = [...document.querySelectorAll('tr')].find((tr) =>
      [...tr.querySelectorAll('td')].some((td) => td.textContent.trim().startsWith(codigo)),
    );
    const boton = fila && [...fila.querySelectorAll('button, a')].find((b) => b.textContent.includes('Repartidores'));
    boton?.click();
    return Boolean(boton);
  }, codigoZona);
  if (!abierto) throw new Error(`No se encontró la zona ${codigoZona} en la lista.`);
  await pagina.waitForSelector('.modal-body tbody tr', { timeout: 30000 });
  await pausa(500);

  const antes = await leerFilas(pagina);
  let mensaje = null;
  if (accion !== 'ver') {
    const indice = antes.findIndex((f) => f.email === email);
    if (indice < 0) throw new Error(`El repartidor ${email} no aparece en el diálogo.`);
    const fila = antes[indice];
    // 0 = casilla «pertenece a la zona», 1 = interruptor «Recibe pedidos».
    const objetivo = accion === 'marcar' || accion === 'desmarcar' ? 0 : 1;
    const deseado = accion === 'marcar' || accion === 'habilitar';
    const actual = objetivo === 0 ? fila.marcado : fila.recibePedidos;
    if (actual !== deseado) {
      const casillas = await pagina.$$(`.modal-body tbody tr:nth-child(${indice + 1}) input[type=checkbox]`);
      await casillas[objetivo].click();
      await pausa(300);
    }
    if (rutaCaptura) await pagina.screenshot({ path: rutaCaptura });
    await pagina.evaluate(() => {
      [...document.querySelectorAll('.modal-footer button')].find((b) => b.textContent.includes('Guardar'))?.click();
    });
    await pagina.waitForSelector('.toast-message', { timeout: 15000 });
    mensaje = await pagina.evaluate(() => document.querySelector('.toast-message').textContent.trim());
  } else if (rutaCaptura) {
    await pagina.screenshot({ path: rutaCaptura });
  }

  const filas = accion === 'ver' ? antes : await leerFilas(pagina).catch(() => []);
  console.log(JSON.stringify({ zona: codigoZona, accion, email: email ?? null, mensaje, antes, alGuardar: filas }, null, 2));
} finally {
  await instancia.close();
}
