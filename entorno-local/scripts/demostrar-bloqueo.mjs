// DEMOSTRACIÓN de que el bloqueo de envíos funciona.
// Recorre con las cuentas de prueba un pedido completo (crear → asignar → aviso de
// llegada → recoger → tránsito → intercambio → reparto → entregar), que en producción
// dispara push y correo al vendedor, y comprueba que:
//   1. cada envío quedó en el log como [DRY-RUN];
//   2. el buzón local (Mailpit) sigue vacío;
//   3. la guardia de red no registró ningún intento de salida;
//   4. no existe ningún token de dispositivo al que mandar push.
// Sale con código 1 si alguna comprobación falla.
//
// Uso: node entorno-local/scripts/demostrar-bloqueo.mjs
// Requiere el backend arriba (arrancar-backend.ps1) y las cuentas *.prueba@example.com.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raizEntorno = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'http://localhost:3100/api/v1';
const MAILPIT = 'http://localhost:58026/api/v1/messages';
const RUTA_LOG = path.join(raizEntorno, 'generado', 'logs', 'backend.log');
const RUTA_GUARDIA = path.join(raizEntorno, 'generado', 'red', 'backend-bloqueos.log');
const CONTRASENA = process.env.RAPIX_PRUEBA_CONTRASENA ?? 'Prueba123!';
// JPEG mínimo de 1x1 px: suficiente para el comprobante de entrega.
const JPEG_MINIMO = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

const leerSiExiste = (ruta) => (existsSync(ruta) ? readFileSync(ruta, 'utf8') : '');
const lineasDryRun = () => leerSiExiste(RUTA_LOG).split('\n').filter((l) => l.includes('[DRY-RUN]'));
const bloqueosGuardia = () => leerSiExiste(RUTA_GUARDIA).split('\n').filter((l) => l.includes('"BLOQUEADO"')).length;

async function llamar(metodo, ruta, { token, json, formulario } = {}) {
  const cabeceras = {};
  if (token) cabeceras.Authorization = `Bearer ${token}`;
  let cuerpo;
  if (json !== undefined) {
    cabeceras['Content-Type'] = 'application/json';
    cuerpo = JSON.stringify(json);
  } else if (formulario) {
    cuerpo = formulario;
  }
  const r = await fetch(`${API}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo });
  const texto = await r.text();
  let datos = null;
  try {
    datos = texto ? JSON.parse(texto) : null;
  } catch {
    datos = texto;
  }
  if (!r.ok) throw new Error(`${metodo} ${ruta} -> ${r.status} ${typeof datos === 'string' ? datos : JSON.stringify(datos)}`);
  return datos;
}

async function iniciarSesion(email) {
  const r = await llamar('POST', '/autenticacion/iniciar-sesion', { json: { email, contrasena: CONTRASENA } });
  return { token: r.tokenAcceso, id: r.usuario.id };
}

// Solo se demuestra con las cuentas de prueba: nunca se toca un pedido real.
async function esDelRiderDePrueba(pedidoId, tokenRider) {
  const mios = await llamar('GET', '/repartidores/yo/recogidas-pendientes', { token: tokenRider });
  const filas = Array.isArray(mios) ? mios : (mios.datos ?? mios.items ?? []);
  return filas.some((p) => p.id === pedidoId);
}

const antesDryRun = lineasDryRun().length;
const antesBloqueos = bloqueosGuardia();

const admin = await iniciarSesion('admin.prueba@example.com');
const vendedor = await iniciarSesion('vendedor.prueba@example.com');
const rider = await iniciarSesion('rider.prueba@example.com');

// 1. El vendedor crea un pedido contra entrega con un destinatario ficticio.
const contexto = await llamar('GET', '/pedidos/contexto-vendedor', { token: vendedor.token });
const origen = contexto.vendedor ?? contexto;
const formulario = new FormData();
for (const [clave, valor] of Object.entries({
  nombreCliente: 'Destinataria Ficticia',
  telefonoCliente: '20009100',
  direccionOrigen: origen.direccion ?? 'Local de prueba 1',
  latitudOrigen: origen.latitud,
  longitudOrigen: origen.longitud,
  direccionDestino: 'Dirección ficticia de prueba',
  latitudDestino: origen.latitud,
  longitudDestino: origen.longitud,
  metodoPago: 'CONTRA_ENTREGA',
  montoContraEntrega: '12.50',
  descripcionPaquete: 'Paquete de prueba del bloqueo de envíos',
  programadoPara: new Date().toISOString(),
})) {
  formulario.append(clave, String(valor));
}
const pedido = await llamar('POST', '/pedidos', { token: vendedor.token, formulario });
console.log(`Pedido de prueba ${pedido.codigoSeguimiento} creado (${pedido.estado}).`);

// 2. El admin lo asigna al rider de prueba para recogida y entrega (la asignación
//    usa el id del perfil de repartidor, no el del usuario).
const perfilRider = await llamar('GET', '/repartidores/yo', { token: rider.token });
await llamar('POST', `/pedidos/${pedido.id}/asignar`, {
  token: admin.token,
  json: { repartidorRecogidaId: perfilRider.id, repartidorEntregaId: perfilRider.id },
});
if (!(await esDelRiderDePrueba(pedido.id, rider.token))) {
  throw new Error('El pedido de prueba no quedó asignado al rider de prueba; se detiene la demostración.');
}

// 3. El rider recorre el flujo completo.
await llamar('POST', '/repartidores/yo/aviso-llegada-tienda', { token: rider.token, json: { pedidoId: pedido.id } });
for (const paso of ['recoger', 'en-transito', 'llegar-intercambio', 'tomar-entrega']) {
  await llamar('POST', `/pedidos/${pedido.id}/${paso}`, { token: rider.token, json: {} });
}
const comprobante = new FormData();
comprobante.append('foto', new Blob([JPEG_MINIMO], { type: 'image/jpeg' }), 'foto.jpg');
comprobante.append('recibidoPor', 'Destinataria Ficticia');
const entregado = await llamar('POST', `/pedidos/${pedido.id}/entregar`, { token: rider.token, formulario: comprobante });
console.log(`Pedido ${pedido.codigoSeguimiento} -> ${entregado.estado}.`);

// Los manejadores de eventos son asíncronos: se les da un momento para terminar.
await new Promise((resolver) => setTimeout(resolver, 3000));

// ------------------------------------------------------------------ comprobaciones
const nuevasDryRun = lineasDryRun().slice(antesDryRun);
const porCanal = {};
for (const linea of nuevasDryRun) {
  const m = linea.match(/canal=(\w+) accion=([\w-]+)(?:.*plantilla=(\w+))?/);
  const clave = m ? `${m[1]} ${m[3] ?? m[2]}` : 'otro';
  porCanal[clave] = (porCanal[clave] ?? 0) + 1;
}
const buzon = await (await fetch(MAILPIT)).json();
const nuevosBloqueos = bloqueosGuardia() - antesBloqueos;
const tokens = Number(
  execFileSync('docker', ['exec', 'rapix-dic-postgres-1', 'psql', '-U', 'postgres', '-d', 'rapix_dic', '-At', '-c', 'select count(*) from tokens_dispositivo'])
    .toString()
    .trim(),
);
const notificaciones = await llamar('GET', '/notificaciones/yo', { token: vendedor.token });
const filas = Array.isArray(notificaciones) ? notificaciones : (notificaciones.datos ?? notificaciones.items ?? []);

console.log('\nEnvíos que habrían salido y quedaron solo en el log:');
for (const [clave, cantidad] of Object.entries(porCanal).sort()) console.log(`  ${String(cantidad).padStart(2)} × ${clave}`);

const comprobaciones = [
  ['Hubo envíos interceptados por la compuerta ([DRY-RUN])', nuevasDryRun.length > 0, `${nuevasDryRun.length} líneas`],
  ['El buzón local (Mailpit) sigue vacío', buzon.total === 0, `${buzon.total} correos`],
  ['La guardia de red no registró intentos de salida', nuevosBloqueos === 0, `${nuevosBloqueos} bloqueos nuevos`],
  ['No hay tokens de dispositivo a los que mandar push', tokens === 0, `${tokens} tokens`],
  ['El vendedor tiene las notificaciones registradas en su bandeja', filas.length > 0, `${filas.length} filas`],
];
console.log('\nComprobaciones:');
let fallos = 0;
for (const [nombre, ok, detalle] of comprobaciones) {
  if (!ok) fallos++;
  console.log(`  ${ok ? 'OK   ' : 'FALLO'} ${nombre} (${detalle})`);
}
console.log(fallos === 0 ? '\nBLOQUEO VERIFICADO: nada salió del proceso.' : `\nBLOQUEO NO VERIFICADO: ${fallos} comprobación(es) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
