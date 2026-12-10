// Servidor SIMULADO de la API de mensajes de Anthropic, solo para pruebas
// locales de «Escanear viñeta» sin clave real y sin salir de la máquina.
// Escucha únicamente en 127.0.0.1.
//
// Uso:   node entorno-local/scripts/anthropic-simulado.mjs [puerto]
// .env:  ANTHROPIC_API_KEY=clave-simulada-local
//        ANTHROPIC_BASE_URL=http://127.0.0.1:53111
//
// Control (para los scripts de prueba):
//   POST /__escenario {"nombre": "<escenario>"}   elige la próxima respuesta
//   GET  /__estado                                 última petición recibida
//
// Los datos de las respuestas son inventados.
import http from 'node:http';

const PUERTO = Number(process.argv[2] ?? 53111);

const campo = (valor, confianza = 'ALTA') => ({ valor, confianza });
const VACIO = campo('', 'BAJA');

const LECTURAS = {
  // Viñeta impresa, todo claro.
  impresa: {
    legible: true,
    nombre: campo('María Fernanda López'),
    telefono: campo('+503 7000-1234'),
    direccion: campo('Col. Escalón, 79 Av. Norte #123, San Salvador'),
    urlMapas: campo('maps.app.goo.gl/Ab12Cd34Ef'),
    montoACobrar: campo('$25.50'),
    notas: campo('Portón negro. Entregar después de las 2 pm.'),
  },
  // Manuscrita: dudas en varios campos y un teléfono incompleto.
  manuscrita: {
    legible: true,
    nombre: campo('Jose Antonio Rivas', 'MEDIA'),
    telefono: campo('7123-45', 'BAJA'),
    direccion: campo('Res. Altavista pol. 12 casa 8, Ilopango', 'MEDIA'),
    urlMapas: VACIO,
    montoACobrar: campo('18', 'BAJA'),
    notas: VACIO,
  },
  // Solo nombre y dirección.
  incompleta: {
    legible: true,
    nombre: campo('Carlos Méndez'),
    telefono: VACIO,
    direccion: campo('Barrio El Centro, Santa Tecla'),
    urlMapas: VACIO,
    montoACobrar: VACIO,
    notas: VACIO,
  },
  ilegible: {
    legible: false,
    nombre: VACIO,
    telefono: VACIO,
    direccion: VACIO,
    urlMapas: VACIO,
    montoACobrar: VACIO,
    notas: VACIO,
  },
};

const ESCENARIOS = new Set([
  ...Object.keys(LECTURAS),
  'error500',
  'sobrecarga-una-vez',
  'clave-invalida',
  'rechazo400',
  'json-roto',
  'lento',
]);

let escenario = 'impresa';
let clasificaciones = 0;
let ultima = null;
let peticiones = 0;

function responder(res, estado, cuerpo) {
  const texto = JSON.stringify(cuerpo);
  res.writeHead(estado, {
    'content-type': 'application/json',
    'request-id': `req_simulado_${peticiones}`,
  });
  res.end(texto);
}

// Clasificador de juguete para probar la coordinación de entrega sin llamar a
// nadie. Reglas fijas sobre el texto entre <mensaje> y </mensaje>; la fecha se
// calcula desde la «Fecha de hoy» que trae la petición.
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];

function clasificar(peticion) {
  const hoy = /Fecha de hoy: (\d{4}-\d{2}-\d{2})/.exec(peticion)?.[1] ?? null;
  const texto = (/<mensaje>\n([\s\S]*)\n<\/mensaje>/.exec(peticion)?.[1] ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const base = { dia: null, franja: null, resumen: null };
  if (/no me escriban|dejen de escribir/.test(texto)) return { ...base, intencion: 'BAJA' };
  if (/persona|agente|humano|queja/.test(texto)) return { ...base, intencion: 'PIDE_PERSONA' };
  if (/el otro|cada paquete/.test(texto)) return { ...base, intencion: 'DISTINGUE_PAQUETES' };

  const franja = /tarde|noche|despues de/.test(texto)
    ? 'TARDE'
    : /(por|en) la manana|temprano|antes de mediodia/.test(texto)
      ? 'MANANA'
      : null;
  let dias = null;
  const diaSemana = DIAS_SEMANA.findIndex((d) => new RegExp(`\\b${d}\\b`).test(texto));
  if (/pasado manana/.test(texto)) dias = 2;
  else if (/\b(en|dentro de) un mes\b/.test(texto)) dias = 30;
  else if (hoy && diaSemana >= 0) {
    const actual = new Date(`${hoy}T00:00:00Z`).getUTCDay();
    dias = (diaSemana - actual + 7) % 7 || 7;
  } else if (/(^|[^a-z])manana\b/.test(texto.replace(/(por|en) la manana/g, ''))) dias = 1;

  if (dias !== null || franja) {
    const dia =
      hoy && dias !== null
        ? new Date(new Date(`${hoy}T00:00:00Z`).getTime() + dias * 86_400_000).toISOString().slice(0, 10)
        : null;
    const resumen = /porque|trabaj|viaj|no (voy a )?est/.test(texto) ? 'Dijo que hoy no puede recibirlo.' : null;
    return { intencion: 'PROPONE_FECHA', dia, franja, resumen };
  }
  if (/^(si|claro|correcto|de acuerdo|ahi estare)\b/.test(texto)) return { ...base, intencion: 'CONFIRMA' };
  if (/^no\b|no puedo|no estare/.test(texto)) return { ...base, intencion: 'NIEGA' };
  return { ...base, intencion: 'FUERA_DE_CONTEXTO' };
}

function errorApi(res, estado, tipo, mensaje) {
  responder(res, estado, { type: 'error', error: { type: tipo, message: mensaje } });
}

function mensaje(modelo, texto) {
  return {
    id: `msg_simulado_${peticiones}`,
    type: 'message',
    role: 'assistant',
    model: modelo,
    content: [{ type: 'text', text: texto }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 2900, output_tokens: 320 },
  };
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    req.on('data', (t) => trozos.push(t));
    req.on('end', () => resolve(Buffer.concat(trozos).toString('utf8')));
    req.on('error', reject);
  });
}

const servidor = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/__estado') {
      return responder(res, 200, { escenario, peticiones, clasificaciones, ultima });
    }
    if (req.method === 'POST' && req.url === '/__escenario') {
      const { nombre } = JSON.parse(await leerCuerpo(req));
      if (!ESCENARIOS.has(nombre)) return responder(res, 400, { error: 'escenario desconocido' });
      escenario = nombre;
      peticiones = 0;
      ultima = null;
      return responder(res, 200, { escenario });
    }
    if (req.method !== 'POST' || !req.url.startsWith('/v1/messages')) {
      return errorApi(res, 404, 'not_found_error', 'ruta no simulada');
    }

    peticiones += 1;
    const cuerpo = JSON.parse(await leerCuerpo(req));
    const contenido = cuerpo.messages?.[0]?.content ?? [];
    const imagen = Array.isArray(contenido) ? contenido.find((b) => b.type === 'image') : null;
    // El SDK manda la clave en `Authorization: Bearer …` (o en `x-api-key`).
    const conClave = Boolean(req.headers['x-api-key'] || req.headers.authorization);
    // Solo metadatos: la imagen no se guarda ni se escribe en ningún lado.
    ultima = {
      conClave,
      modelo: cuerpo.model,
      esfuerzo: cuerpo.output_config?.effort ?? null,
      conEsquema: cuerpo.output_config?.format?.type === 'json_schema',
      conInstrucciones: typeof cuerpo.system === 'string' && cuerpo.system.length > 100,
      tipoImagen: imagen?.source?.media_type ?? null,
      bytesImagen: imagen ? Math.floor((imagen.source.data.length * 3) / 4) : 0,
      conThinking: 'thinking' in cuerpo,
    };

    if (!conClave) {
      return errorApi(res, 401, 'authentication_error', 'falta la clave');
    }

    // Coordinación de entrega (W1): clasificación de un texto, sin imagen.
    const esClasificacion =
      typeof cuerpo.system === 'string' && cuerpo.system.startsWith('Clasificas respuestas de WhatsApp');
    if (esClasificacion) {
      if (!ultima.conEsquema) {
        return errorApi(res, 400, 'invalid_request_error', 'se esperaba un esquema de salida');
      }
      if (escenario === 'error500') return errorApi(res, 500, 'api_error', 'fallo interno simulado');
      if (escenario === 'clave-invalida') {
        return errorApi(res, 401, 'authentication_error', 'clave inválida simulada');
      }
      clasificaciones += 1;
      const peticion = typeof contenido === 'string' ? contenido : '';
      return responder(res, 200, mensaje(cuerpo.model, JSON.stringify(clasificar(peticion))));
    }
    if (!imagen || !ultima.conEsquema) {
      return errorApi(res, 400, 'invalid_request_error', 'se esperaba una imagen y un esquema de salida');
    }

    switch (escenario) {
      case 'error500':
        return errorApi(res, 500, 'api_error', 'fallo interno simulado');
      case 'sobrecarga-una-vez':
        if (peticiones === 1) return errorApi(res, 529, 'overloaded_error', 'sobrecarga simulada');
        return responder(res, 200, mensaje(cuerpo.model, JSON.stringify(LECTURAS.impresa)));
      case 'clave-invalida':
        return errorApi(res, 401, 'authentication_error', 'clave inválida simulada');
      case 'rechazo400':
        return errorApi(res, 400, 'invalid_request_error', 'imagen no procesable (simulado)');
      case 'json-roto':
        return responder(res, 200, mensaje(cuerpo.model, '{"legible": true, "nombre": '));
      case 'lento':
        await new Promise((r) => setTimeout(r, 30_000));
        return responder(res, 200, mensaje(cuerpo.model, JSON.stringify(LECTURAS.impresa)));
      default:
        return responder(res, 200, mensaje(cuerpo.model, JSON.stringify(LECTURAS[escenario])));
    }
  } catch (error) {
    if (!res.headersSent) errorApi(res, 500, 'api_error', String(error));
  }
});

servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`Anthropic SIMULADO en http://127.0.0.1:${PUERTO} (solo loopback)`);
});
