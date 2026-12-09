// Autoprueba de la guardia de red. Debe ejecutarse con la guardia precargada:
//   node -r ./scripts/guardia-red.cjs scripts/autoprueba-guardia.mjs
// Verifica: (1) una conexión externa por fetch, https y TCP crudo queda BLOQUEADA;
// (2) una conexión local (Mailpit local) funciona.
import https from 'node:https';
import net from 'node:net';

let fallos = 0;
const ok = (m) => console.log(`OK   ${m}`);
const ko = (m) => {
  fallos++;
  console.log(`FALLO ${m}`);
};

// 1a. fetch (undici) a un host externo
try {
  await fetch('https://example.com', { signal: AbortSignal.timeout(5000) });
  ko('fetch a example.com NO fue bloqueado');
} catch (e) {
  const texto = `${e.message} ${e.cause?.message ?? ''}`;
  texto.includes('GUARDIA_RED') ? ok('fetch externo bloqueado por GUARDIA_RED') : ko(`fetch falló por otra causa: ${texto}`);
}

// 1b. https.get (módulo clásico, lo usan firebase-admin, axios, mailgun.js)
await new Promise((resolver) => {
  const req = https.get('https://www.googleapis.com/', () => {
    ko('https.get a googleapis NO fue bloqueado');
    resolver();
  });
  req.on('error', (e) => {
    e.message.includes('GUARDIA_RED') ? ok('https.get externo bloqueado') : ko(`https.get otra causa: ${e.message}`);
    resolver();
  });
});

// 1c. TCP crudo a una IP (simula SMTP remoto)
await new Promise((resolver) => {
  const s = net.connect({ host: '89.116.187.83', port: 9000 });
  s.on('connect', () => {
    ko('TCP a 89.116.187.83 NO fue bloqueado');
    s.destroy();
    resolver();
  });
  s.on('error', (e) => {
    e.message.includes('GUARDIA_RED') ? ok('TCP crudo a IP remota bloqueado') : ko(`TCP otra causa: ${e.message}`);
    resolver();
  });
});

// 2. Conexión local permitida (Mailpit local)
try {
  const r = await fetch('http://localhost:58026/api/v1/info');
  r.status === 200 ? ok('fetch local a Mailpit (200)') : ko(`Mailpit respondió ${r.status}`);
} catch (e) {
  ko(`fetch local falló: ${e.message} ${e.cause?.message ?? ''}`);
}

process.exit(fallos === 0 ? 0 : 1);
