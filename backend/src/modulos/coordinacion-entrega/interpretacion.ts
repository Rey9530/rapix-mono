import { clasificarSiNo } from '../confirmacion-entrega/parser-respuesta-cliente.js';
import type { Franja } from './fechas-entrega.js';
import { BOTON, TITULO_BOTON, type IdBoton } from './guion.js';
import type { Entrada } from './maquina-coordinacion.js';

/**
 * Interpretación sin IA de lo que envía el destinatario: botones, la palabra
 * BAJA, enlaces de Maps y respuestas cortas de sí o no. Lo que no se resuelve
 * aquí pasa al intérprete con IA.
 */

export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ENTRADA_DE_BOTON: Record<IdBoton, Entrada> = {
  UBICACION_CORRECTA: { tipo: 'UBICACION_CORRECTA' },
  UBICACION_INCORRECTA: { tipo: 'UBICACION_INCORRECTA' },
  COMPARTIR_UBICACION: { tipo: 'COMPARTIR_UBICACION' },
  HABLAR_CON_PERSONA: { tipo: 'PIDE_PERSONA' },
  PUEDE_HOY: { tipo: 'PUEDE_HOY' },
  NO_PUEDE_HOY: { tipo: 'NO_PUEDE_HOY' },
  FRANJA_MANANA: { tipo: 'FRANJA', franja: 'MANANA' },
  FRANJA_TARDE: { tipo: 'FRANJA', franja: 'TARDE' },
  FECHA_CORRECTA: { tipo: 'FECHA_CORRECTA' },
  FECHA_INCORRECTA: { tipo: 'FECHA_INCORRECTA' },
};

const BOTON_POR_TITULO = new Map<string, IdBoton>(
  (Object.keys(TITULO_BOTON) as IdBoton[]).map((id) => [
    normalizarTexto(TITULO_BOTON[id]),
    id,
  ]),
);

/**
 * Reconoce un botón por su identificador (botones de respuesta) o, si no lo
 * trae, por su título (los botones de las plantillas llegan solo como texto).
 */
export function interpretarBoton(
  id: string | null,
  titulo: string | null,
): Entrada | null {
  if (id && id in BOTON) return ENTRADA_DE_BOTON[id as IdBoton];
  for (const candidato of [id, titulo]) {
    if (!candidato) continue;
    const porTitulo = BOTON_POR_TITULO.get(normalizarTexto(candidato));
    if (porTitulo) return ENTRADA_DE_BOTON[porTitulo];
  }
  return null;
}

const FRASES_BAJA = [
  'baja',
  'dar de baja',
  'darme de baja',
  'dame de baja',
  'denme de baja',
  'quiero la baja',
  'no me escriban',
  'no me escriban mas',
  'no me escribas',
  'no me manden mensajes',
  'no quiero recibir mensajes',
  'no quiero mas mensajes',
  'no deseo recibir mensajes',
  'no deseo recibir estos mensajes',
  'stop',
  'unsubscribe',
];

/**
 * `true` si el mensaje pide no recibir más mensajes. Es deliberadamente
 * estricto con la palabra suelta («baja») y amplio con las frases: un «bajo a
 * recibirlo» no debe darse de baja.
 */
export function pideBaja(texto: string): boolean {
  const norm = normalizarTexto(texto);
  if (!norm) return false;
  if (FRASES_BAJA.includes(norm)) return true;
  return FRASES_BAJA.some(
    (frase) => frase.includes(' ') && ` ${norm} `.includes(` ${frase} `),
  );
}

const REGEX_ENLACE_MAPA =
  /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)[^\s]*/i;

/** Primer enlace de Google Maps (corto o largo) que aparezca en el texto. */
export function extraerEnlaceMapa(texto: string): string | null {
  const coincidencia = texto.match(REGEX_ENLACE_MAPA);
  return coincidencia ? coincidencia[0].replace(/[).,;]+$/, '') : null;
}

/** Palabras a partir de las cuales una respuesta deja de ser «corta». */
const MAXIMO_PALABRAS_RESPUESTA_CORTA = 4;

/**
 * Resuelve sin IA un texto libre cuando es inequívoco: BAJA, o un sí / no
 * corto. Devuelve `null` si hay que pasarlo al intérprete con IA.
 */
export function interpretarTextoSimple(texto: string): Entrada | null {
  if (pideBaja(texto)) return { tipo: 'BAJA' };
  const norm = normalizarTexto(texto);
  if (!norm) return { tipo: 'NO_ENTENDIDO' };
  if (norm.split(' ').length > MAXIMO_PALABRAS_RESPUESTA_CORTA) return null;
  const decision = clasificarSiNo(texto);
  if (decision === 'SI') return { tipo: 'SI' };
  if (decision === 'NO') return { tipo: 'NO' };
  return null;
}

/**
 * Último recurso cuando la IA no está disponible: sí / no sobre el texto
 * completo; cualquier otra cosa cuenta como no entendida.
 */
export function interpretarSinIa(texto: string): Entrada {
  const decision = clasificarSiNo(texto);
  if (decision === 'SI') return { tipo: 'SI' };
  if (decision === 'NO') return { tipo: 'NO' };
  return { tipo: 'NO_ENTENDIDO' };
}

const CORTESIAS = new Set([
  'gracias',
  'muchas gracias',
  'mil gracias',
  'gracias a ustedes',
  'ok',
  'okay',
  'oki',
  'vale',
  'listo',
  'perfecto',
  'excelente',
  'muy bien',
  'esta bien',
  'bueno',
  'de acuerdo',
  'entendido',
  'enterado',
  'igualmente',
  'bendiciones',
  'ok gracias',
  'listo gracias',
  'perfecto gracias',
  'muy amable',
]);

/**
 * `true` si el mensaje solo es una cortesía («gracias», «ok», un emoji).
 * Sirve para no molestar a un agente cuando alguien agradece después de que
 * su entrega ya quedó coordinada.
 */
export function esCortesia(texto: string): boolean {
  const norm = normalizarTexto(texto);
  return norm === '' || CORTESIAS.has(norm);
}

/** Lo que devuelve el intérprete con IA. */
export interface ClasificacionIa {
  intencion:
    | 'CONFIRMA'
    | 'NIEGA'
    | 'PROPONE_FECHA'
    | 'PIDE_PERSONA'
    | 'BAJA'
    | 'DISTINGUE_PAQUETES'
    | 'FUERA_DE_CONTEXTO';
  dia: string | null;
  franja: Franja | null;
  resumen: string | null;
}

/** Largo máximo del motivo que se guarda en «Notas del cambio». */
export const MAXIMO_RESUMEN = 200;

export function entradaDeClasificacion(c: ClasificacionIa): Entrada {
  switch (c.intencion) {
    case 'CONFIRMA':
      return { tipo: 'SI' };
    case 'NIEGA':
      // «Hoy no, mejor el jueves» llega como NIEGA con fecha: es una propuesta.
      return c.dia || c.franja ? propuesta(c) : { tipo: 'NO' };
    case 'PROPONE_FECHA':
      return propuesta(c);
    case 'PIDE_PERSONA':
      return { tipo: 'PIDE_PERSONA' };
    case 'BAJA':
      return { tipo: 'BAJA' };
    case 'DISTINGUE_PAQUETES':
      return { tipo: 'DISTINGUE_PAQUETES' };
    default:
      return { tipo: 'NO_ENTENDIDO' };
  }
}

function propuesta(c: ClasificacionIa): Entrada {
  const resumen = c.resumen?.replace(/\s+/g, ' ').trim() ?? '';
  return {
    tipo: 'PROPONE_FECHA',
    dia: c.dia && /^\d{4}-\d{2}-\d{2}$/.test(c.dia) ? c.dia : null,
    franja: c.franja,
    resumen: resumen ? resumen.slice(0, MAXIMO_RESUMEN) : null,
  };
}
