// Recorre en el ADMIN local la pantalla «Coordinación de entregas» (W1) con la
// cuenta de prueba, en un navegador sin interfaz, y comprueba lo que ve y hace
// un administrador:
//   · la bandeja, con las conversaciones que requieren atención arriba;
//   · una conversación: mensajes, respuesta del agente y cierre;
//   · el detalle de un pedido reprogramado: aviso «NO ENTREGAR HOY».
//
// Antes hay que dejar datos de prueba (inventados):
//   python -I entorno-local/scripts/probar-coordinacion-entrega.py --conservar
// y al terminar borrarlos con `--limpiar`.
//
// Uso:
//   node entorno-local/scripts/admin-coordinacion.mjs [carpeta-de-capturas]
//
// Requiere el backend (:3100) y el admin (:4300) locales, y `puppeteer-core`
// en entorno-local/generado/herramientas (ver admin-pedido.mjs).
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raizEntorno = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requerir = createRequire(path.join(raizEntorno, 'generado', 'herramientas', 'package.json'));
const puppeteer = requerir('puppeteer-core');

const API = 'http://localhost:3100/api/v1';
const ADMIN = process.env.ADMIN_URL ?? 'http://localhost:4300';
const CLIENTE = 'Destinatario Prueba W1';
const carpeta = process.argv[2];
if (carpeta) mkdirSync(carpeta, { recursive: true });

const navegador = [
  process.env.NAVEGADOR,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((ruta) => ruta && existsSync(ruta));
if (!navegador) {
  console.error('No se encontró Chrome ni Edge; indica la ruta en la variable NAVEGADOR.');
  process.exit(2);
}

let fallos = 0;
let total = 0;
function comprobar(nombre, condicion, detalle = '') {
  total += 1;
  if (!condicion) fallos += 1;
  console.log(`   ${condicion ? '✔' : '✘'} ${nombre}${!condicion && detalle ? `  → ${detalle}` : ''}`);
}
const pausa = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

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
const api = async (ruta) =>
  (await fetch(API + ruta, { headers: { Authorization: `Bearer ${sesion.tokenAcceso}` } })).json();

const bandeja = await api('/coordinacion-entrega?limite=100');
const deprueba = bandeja.datos.filter((h) => h.nombreDestinatario === CLIENTE);
if (deprueba.length === 0) {
  console.error('No hay conversaciones de prueba. Ejecuta antes probar-coordinacion-entrega.py --conservar');
  process.exit(1);
}

const instancia = await puppeteer.launch({
  executablePath: navegador,
  headless: true,
  args: ['--window-size=1400,1400', '--lang=es-SV'],
});
try {
  const pagina = await instancia.newPage();
  await pagina.setViewport({ width: 1400, height: 1400 });
  await pagina.emulateTimezone('America/El_Salvador');
  await pagina.evaluateOnNewDocument((s) => {
    localStorage.setItem('delivery.tokenAcceso', s.tokenAcceso);
    localStorage.setItem('delivery.tokenRefresco', s.tokenRefresco);
    localStorage.setItem('delivery.usuario', JSON.stringify(s.usuario));
  }, sesion);
  // Los `confirm()` de la pantalla se aceptan.
  pagina.on('dialog', (dialogo) => dialogo.accept());
  const texto = (selector) =>
    pagina.$$eval(selector, (nodos) => nodos.map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim()));
  const pulsar = async (selector, contiene) => {
    const hecho = await pagina.evaluate(
      (sel, cont) => {
        const boton = [...document.querySelectorAll(sel)].find((b) => (b.textContent ?? '').includes(cont));
        boton?.click();
        return Boolean(boton);
      },
      selector,
      contiene,
    );
    await pausa(900);
    return hecho;
  };

  console.log('1) Bandeja');
  await pagina.goto(`${ADMIN}/coordinacion-entregas`, { waitUntil: 'networkidle2', timeout: 90000 });
  await pagina.waitForSelector('tr.fila-hilo', { timeout: 30000 });
  comprobar('aparece en el menú lateral', (await pagina.content()).includes('Coordinación de entregas'));
  let filas = await texto('tr.fila-hilo');
  comprobar('lista las conversaciones', filas.length === Math.min(bandeja.meta.total, 20), `${filas.length} de ${bandeja.meta.total}`);
  const escaladas = bandeja.totalesPorEstado.ESCALADA ?? 0;
  comprobar(
    'las que requieren atención van arriba',
    escaladas > 0 && filas.slice(0, Math.min(escaladas, 20)).every((f) => f.includes('Requiere atención')),
    `${escaladas} escaladas`,
  );
  const filtros = await texto('.card-body > button');
  comprobar('filtros por estado con su total', filtros.some((f) => f === `Requiere atención (${escaladas})`) && filtros[0].startsWith('Todas ('), filtros.join(' | '));
  if (carpeta) await pagina.screenshot({ path: path.join(carpeta, 'w1-admin-bandeja.png'), fullPage: true });
  await pulsar('.card-body > button', 'Requiere atención');
  filas = await texto('tr.fila-hilo');
  comprobar('el filtro deja solo las escaladas, con su motivo', filas.length === escaladas && filas.every((f) => f.includes('Requiere atención')), String(filas.length));

  console.log('2) Conversación');
  const escalada = (await api('/coordinacion-entrega?estado=ESCALADA&limite=100')).datos.find(
    (h) => h.nombreDestinatario === CLIENTE && h.ventanaAbierta,
  );
  const indice = (await api('/coordinacion-entrega?estado=ESCALADA&limite=100')).datos.findIndex((h) => h.id === escalada.id);
  await pagina.evaluate((i) => document.querySelectorAll('tr.fila-hilo')[i].click(), indice);
  await pagina.waitForSelector('.conversacion .mensaje', { timeout: 15000 });
  const antes = await api(`/coordinacion-entrega/${escalada.id}`);
  let burbujas = await texto('.conversacion .mensaje');
  comprobar('muestra todos los mensajes', burbujas.length === antes.mensajes.length, `${burbujas.length} de ${antes.mensajes.length}`);
  comprobar('distingue al destinatario del bot', burbujas.some((b) => b.includes('Destinatario ·')) && burbujas.some((b) => b.includes('Rapix (automático) ·')));
  comprobar('los envíos simulados se ven como tales', burbujas.some((b) => b.includes('Simulado (no se envió)')));
  comprobar('lista el paquete con su nota para el repartidor', (await texto('.modal-body .list-group-item')).some((p) => p.includes('Nota para el repartidor:')));
  await pagina.type('.modal-body textarea', 'Hola, le escribe una persona de Rapix (mensaje de prueba).');
  await pulsar('.modal-body button', 'Enviar');
  await pagina.waitForFunction((n) => document.querySelectorAll('.conversacion .mensaje').length > n, { timeout: 15000 }, burbujas.length);
  burbujas = await texto('.conversacion .mensaje');
  comprobar('el agente responde y su mensaje aparece', burbujas.at(-1).includes('mensaje de prueba') && burbujas.at(-1).includes('Agente ·'), burbujas.at(-1));
  if (carpeta) await pagina.screenshot({ path: path.join(carpeta, 'w1-admin-conversacion.png') });
  await pulsar('.modal-body button', 'Recibe hoy');
  await pausa(1200);
  const despues = await api(`/coordinacion-entrega/${escalada.id}`);
  comprobar('«Recibe hoy» cierra la conversación como confirmada', despues.estado === 'CONFIRMADA' && Boolean(despues.cerradoEn), despues.estado);
  comprobar('y los botones de cierre desaparecen', !(await texto('.modal-body h6')).includes('Cerrar la coordinación'));
  await pulsar('.modal-footer button', 'Cerrar');

  console.log('3) Ventana cerrada y bajas');
  const sinVentana = deprueba.find((h) => !h.ventanaAbierta);
  await pagina.goto(`${ADMIN}/coordinacion-entregas`, { waitUntil: 'networkidle2', timeout: 60000 });
  await pagina.waitForSelector('tr.fila-hilo', { timeout: 30000 });
  if (sinVentana) {
    const posicion = (await api('/coordinacion-entrega?limite=100')).datos.findIndex((h) => h.id === sinVentana.id);
    await pagina.evaluate((i) => document.querySelectorAll('tr.fila-hilo')[i].click(), posicion);
    await pagina.waitForSelector('.conversacion .mensaje', { timeout: 15000 });
    comprobar(
      'con la ventana de 24 h cerrada no hay caja de texto y se explica por qué',
      (await pagina.$('.modal-body textarea')) === null && (await texto('.modal-body .alert')).some((a) => a.includes('24 horas')),
    );
    await pulsar('.modal-footer button', 'Cerrar');
  }
  await pulsar('.card-header button', 'Ver bajas');
  comprobar('la sección de bajas carga', (await texto('.card-body')).some((c) => c.includes('Nadie ha pedido la baja') || c.includes('Revertir')));

  console.log('4) Detalle de un pedido reprogramado');
  const reprogramado = deprueba
    .flatMap((h) => h.pedidos)
    .reduce(async (previo, p) => (await previo) ?? ((await api(`/pedidos/${p.id}`)).noEntregarHoy ? p : null), Promise.resolve(null));
  const pedido = await reprogramado;
  if (!pedido) {
    comprobar('hay un pedido de prueba reprogramado', false);
  } else {
    await pagina.goto(`${ADMIN}/pedidos/${pedido.id}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await pagina.waitForFunction((c) => document.body.innerText.includes(c), { timeout: 30000 }, pedido.codigoSeguimiento);
    const aviso = (await texto('.alert.alert-danger'))[0] ?? '';
    comprobar('aviso rojo «NO ENTREGAR HOY» con el día y la franja', /NO ENTREGAR HOY – reprogramado para el \S+ \d+ de \S+ por la (mañana|tarde)\./.test(aviso), aviso);
    comprobar('con las notas del cambio', aviso.includes('Notas del cambio:'), aviso);
    const linea = await texto('ul.timeline > li');
    comprobar('el historial dice «Cambio en la fecha de entrega»', linea.some((l) => l.startsWith('Cambio en la fecha de entrega')), linea.join(' | ').slice(0, 200));
    if (carpeta) await pagina.screenshot({ path: path.join(carpeta, 'w1-admin-pedido.png'), fullPage: true });
    await pulsar('button', 'Ver conversación');
    await pagina.waitForSelector('.conversacion .mensaje', { timeout: 15000 });
    comprobar('«Ver conversación» abre la del pedido', (await texto('.conversacion .mensaje')).length > 0);
    await pulsar('.modal-footer button', 'Cerrar');
    await pulsar('button', 'Quitar reprogramación');
    await pausa(1500);
    comprobar('«Quitar reprogramación» retira el aviso', (await texto('.alert.alert-danger')).length === 0 && (await api(`/pedidos/${pedido.id}`)).noEntregarHoy === false);
    await pulsar('button', 'Reprogramar entrega');
    await pagina.waitForSelector('.modal-body input[type=date]', { timeout: 10000 });
    const manana = new Date(Date.now() - 6 * 3600_000 + 2 * 86_400_000);
    if (manana.getUTCDay() === 0) manana.setUTCDate(manana.getUTCDate() + 1);
    const dia = manana.toISOString().slice(0, 10);
    await pagina.$eval(
      '.modal-body input[type=date]',
      (campo, valor) => {
        campo.value = valor;
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        campo.dispatchEvent(new Event('change', { bubbles: true }));
      },
      dia,
    );
    await pulsar('.modal-footer button', 'Reprogramar');
    await pausa(1500);
    const final = await api(`/pedidos/${pedido.id}`);
    comprobar('«Reprogramar entrega» guarda la fecha y vuelve el aviso', (final.entregaReprogramadaPara ?? '').startsWith(dia) && (await texto('.alert.alert-danger')).length === 1, final.entregaReprogramadaPara);
  }
} finally {
  await instancia.close();
}

console.log(fallos ? `\nFALLARON ${fallos} de ${total} comprobaciones.` : `\nOK: ${total} comprobaciones.`);
process.exit(fallos ? 1 : 0);
