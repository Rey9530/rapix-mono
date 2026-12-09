// GUARDIA DE RED del entorno local aislado.
// Se precarga en el proceso Node del backend con:
//   NODE_OPTIONS=--require <ruta>/guardia-red.cjs
// Parchea net.Socket.prototype.connect (lo usan http, https, tls, ws, undici/fetch,
// pg e ioredis) y BLOQUEA toda conexión TCP que no sea a loopback. Cada intento
// bloqueado se registra con su pila en entorno-local/generado/red/backend-bloqueos.log:
// así, además de impedir envíos reales, deja evidencia de qué integración intentó salir.
'use strict';

const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');

const RUTA_LOG =
  process.env.GUARDIA_RED_LOG || path.resolve(__dirname, '..', 'generado', 'red', 'backend-bloqueos.log');
const PERMITIDOS_EXTRA = (process.env.GUARDIA_RED_PERMITIR || '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

try {
  fs.mkdirSync(path.dirname(RUTA_LOG), { recursive: true });
} catch {
  /* sin directorio de log no se detiene la guardia */
}

function registrar(entrada) {
  try {
    fs.appendFileSync(RUTA_LOG, JSON.stringify({ ts: new Date().toISOString(), pid: process.pid, ...entrada }) + '\n');
  } catch {
    /* el registro nunca debe romper la guardia */
  }
}

function esLocal(host) {
  if (host === undefined || host === null || host === '') return true; // por defecto Node usa localhost
  const h = String(host).toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h === '0:0:0:0:0:0:0:1' || h === '0.0.0.0') return true;
  if (/^127\./.test(h)) return true;
  if (/^::ffff:127\./.test(h)) return true;
  if (PERMITIDOS_EXTRA.includes(h)) return true;
  return false;
}

// Extrae { host, port, path } de cualquiera de las firmas de Socket#connect.
function destinoDe(args) {
  let a = args;
  if (Array.isArray(a[0])) a = a[0]; // argumentos normalizados internos de Node: [opciones, cb]
  const primero = a[0];
  if (primero && typeof primero === 'object') {
    return { host: primero.host ?? primero.hostname, port: primero.port, ruta: primero.path };
  }
  if (typeof primero === 'number' || (typeof primero === 'string' && /^\d+$/.test(primero))) {
    return { host: typeof a[1] === 'string' ? a[1] : undefined, port: Number(primero), ruta: undefined };
  }
  if (typeof primero === 'string') return { host: undefined, port: undefined, ruta: primero }; // IPC / pipe
  return { host: undefined, port: undefined, ruta: undefined };
}

const conectarOriginal = net.Socket.prototype.connect;

net.Socket.prototype.connect = function connectConGuardia(...args) {
  const destino = destinoDe(args);
  // Sockets IPC / named pipes (procesos hijos, watch) son locales por definición.
  if (destino.ruta) return conectarOriginal.apply(this, args);
  if (esLocal(destino.host)) return conectarOriginal.apply(this, args);

  const err = new Error(`GUARDIA_RED: conexión saliente bloqueada a ${destino.host}:${destino.port}`);
  err.code = 'ECONNREFUSED';
  err.guardiaRed = true;
  const pila = (new Error().stack || '')
    .split('\n')
    .slice(2, 14)
    .map((l) => l.trim());
  registrar({ evento: 'BLOQUEADO', host: destino.host, port: destino.port, pila });
  process.nextTick(() => this.destroy(err));
  return this;
};

registrar({ evento: 'GUARDIA_ACTIVA', argv: process.argv.slice(1, 3) });
if (!process.env.GUARDIA_RED_SILENCIOSA) {
  process.stderr.write(`[GUARDIA_RED] activa en pid ${process.pid}; solo se permite loopback${PERMITIDOS_EXTRA.length ? " y " + PERMITIDOS_EXTRA.join(", ") : ""}. Log: ${RUTA_LOG}\n`);
}
