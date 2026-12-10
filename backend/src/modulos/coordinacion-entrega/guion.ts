import {
  DIAS_MAXIMOS_REPROGRAMACION,
  describirEntrega,
  type Franja,
} from './fechas-entrega.js';

/**
 * Todo lo que el bot le dice al destinatario. Los textos son fijos: la IA solo
 * interpreta lo que escribe la persona, nunca redacta lo que se le envía.
 */

// ── Botones ────────────────────────────────────────────────────────────────

/** Identificadores de los botones de respuesta. */
export const BOTON = {
  UBICACION_CORRECTA: 'UBICACION_CORRECTA',
  UBICACION_INCORRECTA: 'UBICACION_INCORRECTA',
  COMPARTIR_UBICACION: 'COMPARTIR_UBICACION',
  HABLAR_CON_PERSONA: 'HABLAR_CON_PERSONA',
  PUEDE_HOY: 'PUEDE_HOY',
  NO_PUEDE_HOY: 'NO_PUEDE_HOY',
  FRANJA_MANANA: 'FRANJA_MANANA',
  FRANJA_TARDE: 'FRANJA_TARDE',
  FECHA_CORRECTA: 'FECHA_CORRECTA',
  FECHA_INCORRECTA: 'FECHA_INCORRECTA',
} as const;

export type IdBoton = (typeof BOTON)[keyof typeof BOTON];

export interface BotonGuion {
  id: IdBoton;
  /** Máximo 20 caracteres (límite de WhatsApp para botones de respuesta). */
  titulo: string;
}

/**
 * Título de cada botón. Los de las plantillas llegan de vuelta solo como
 * texto, así que el título también sirve para reconocerlos.
 */
export const TITULO_BOTON: Record<IdBoton, string> = {
  UBICACION_CORRECTA: 'Sí, es correcto',
  UBICACION_INCORRECTA: 'No, es otro lugar',
  COMPARTIR_UBICACION: 'Compartir ubicación',
  HABLAR_CON_PERSONA: 'Hablar con una persona',
  PUEDE_HOY: 'Sí, puedo',
  NO_PUEDE_HOY: 'No puedo hoy',
  FRANJA_MANANA: 'Mañana',
  FRANJA_TARDE: 'Tarde',
  FECHA_CORRECTA: 'Sí, correcto',
  FECHA_INCORRECTA: 'No, otra fecha',
};

const boton = (id: IdBoton): BotonGuion => ({ id, titulo: TITULO_BOTON[id] });

// ── Mensajes dentro de la ventana de 24 horas ──────────────────────────────

export type MensajeGuion =
  | { tipo: 'TEXTO'; texto: string }
  | { tipo: 'BOTONES'; texto: string; botones: BotonGuion[] }
  | { tipo: 'SOLICITUD_UBICACION'; texto: string };

const paquete = (cantidad: number) =>
  cantidad > 1 ? 'los paquetes' : 'el paquete';

const REGLA_FECHAS = `Entregamos de lunes a sábado, dentro de los próximos ${DIAS_MAXIMOS_REPROGRAMACION} días, por la mañana o por la tarde.`;

export const GUION = {
  confirmarUbicacion: (): MensajeGuion => ({
    tipo: 'BOTONES',
    texto: '¿Es correcto el lugar de entrega que te enviamos?',
    botones: [
      boton(BOTON.UBICACION_CORRECTA),
      boton(BOTON.UBICACION_INCORRECTA),
    ],
  }),

  pedirUbicacion: (): MensajeGuion => ({
    tipo: 'SOLICITUD_UBICACION',
    texto:
      'Para llevarlo al lugar exacto, comparte la ubicación de entrega con el botón de abajo. También puedes enviarnos un enlace de Google Maps.',
  }),

  preguntarDisponibilidad: (cantidad: number): MensajeGuion => ({
    tipo: 'BOTONES',
    texto: `¿Puedes recibir ${paquete(cantidad)} en el transcurso del día de hoy?`,
    botones: [boton(BOTON.PUEDE_HOY), boton(BOTON.NO_PUEDE_HOY)],
  }),

  ubicacionRecibida: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: 'Gracias, recibimos la ubicación.',
  }),

  confirmada: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto:
      '¡Gracias! El rider se comunicará contigo para hacer una entrega exitosa.',
  }),

  preguntarNuevaFecha: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: `Entendido. ¿Qué día puedes recibirlo? ${REGLA_FECHAS}`,
  }),

  preguntarFranja: (dia: string): MensajeGuion => ({
    tipo: 'BOTONES',
    texto: `¿El ${describirEntrega(dia, null)} te queda mejor por la mañana o por la tarde?`,
    botones: [boton(BOTON.FRANJA_MANANA), boton(BOTON.FRANJA_TARDE)],
  }),

  preguntarDia: (franja: Franja): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: `Anotado, por la ${franja === 'MANANA' ? 'mañana' : 'tarde'}. ¿Qué día? ${REGLA_FECHAS}`,
  }),

  confirmarFecha: (dia: string, franja: Franja): MensajeGuion => ({
    tipo: 'BOTONES',
    texto: `Entonces lo entregamos el ${describirEntrega(dia, franja)}, ¿correcto?`,
    botones: [boton(BOTON.FECHA_CORRECTA), boton(BOTON.FECHA_INCORRECTA)],
  }),

  reprogramada: (dia: string, franja: Franja): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: `Listo. Tu entrega queda para el ${describirEntrega(dia, franja)}. ¡Gracias!`,
  }),

  fechaNoValida: (motivo: 'NO_FUTURA' | 'LEJANA' | 'DOMINGO' | 'FORMATO') => {
    const explicacion = {
      NO_FUTURA: 'Esa fecha ya pasó o es hoy.',
      LEJANA: `Solo podemos reprogramar dentro de los próximos ${DIAS_MAXIMOS_REPROGRAMACION} días.`,
      DOMINGO: 'Los domingos no hacemos entregas.',
      FORMATO: 'No logré entender la fecha.',
    }[motivo];
    return {
      tipo: 'TEXTO',
      texto: `${explicacion} ¿Qué otro día te queda bien? ${REGLA_FECHAS}`,
    } satisfies MensajeGuion;
  },

  ubicacionNoLeida: (): MensajeGuion => ({
    tipo: 'SOLICITUD_UBICACION',
    texto:
      'No pudimos leer esa ubicación. Por favor compártela con el botón de abajo.',
  }),

  fueraDeCobertura: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto:
      'La ubicación que nos compartiste queda fuera de la zona de entrega de este paquete. Una persona de nuestro equipo te escribirá para coordinar.',
  }),

  pasaAPersona: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: 'Un agente te escribirá en breve.',
  }),

  bajaConfirmada: (): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: 'Listo, no volverás a recibir estos mensajes de Rapix.',
  }),

  otroPaquete: (negocio: string): MensajeGuion => ({
    tipo: 'TEXTO',
    texto: `También tenemos otro paquete para ti de parte de ${negocio}. Lo coordinamos junto con el anterior.`,
  }),
} as const;

/** Antepone la disculpa de «no entendí» a la pregunta que sigue pendiente. */
export function conDisculpa(mensaje: MensajeGuion): MensajeGuion {
  return {
    ...mensaje,
    texto: `Disculpa, no logré entenderte. ${mensaje.texto}`,
  };
}

// ── Plantillas (primer contacto y recordatorio con la ventana cerrada) ─────

export const PLANTILLA = {
  CON_UBICACION: 'coordinacion_entrega_con_ubicacion',
  SIN_UBICACION: 'coordinacion_entrega_sin_ubicacion',
  RECORDATORIO: 'coordinacion_entrega_recordatorio',
} as const;

export type NombrePlantilla = (typeof PLANTILLA)[keyof typeof PLANTILLA];

/** Idioma con que se registran las plantillas en Meta. */
export const IDIOMA_PLANTILLAS = 'es';

const PIE_BAJA = '_Responde BAJA si no deseas recibir estos mensajes._';

/**
 * Cuerpo de cada plantilla tal como se somete a Meta (categoría *utility*,
 * parámetros con nombre). Es la fuente para registrarlas y para guardar en la
 * conversación el texto que vio el destinatario.
 */
export const CUERPO_PLANTILLA: Record<NombrePlantilla, string> = {
  coordinacion_entrega_con_ubicacion: `Hola {{nombre}}, tenemos un paquete para ti de parte de {{negocio}}. Te escribimos para coordinar la entrega.\n\n¿Es correcto que este es el lugar de entrega?\n{{enlace_mapa}}\n\n${PIE_BAJA}`,
  coordinacion_entrega_sin_ubicacion: `Hola {{nombre}}, tenemos un paquete para ti de parte de {{negocio}}. Te escribimos para coordinar la entrega.\n\nPara llevarlo al lugar exacto, ¿nos compartes la ubicación de entrega?\n\n${PIE_BAJA}`,
  coordinacion_entrega_recordatorio:
    'Hola {{nombre}}, seguimos pendientes de coordinar la entrega de tu paquete de {{negocio}}. ¿Puedes recibirlo hoy?',
};

/** Botones de respuesta rápida de cada plantilla, en su orden. */
export const BOTONES_PLANTILLA: Record<NombrePlantilla, IdBoton[]> = {
  coordinacion_entrega_con_ubicacion: [
    BOTON.UBICACION_CORRECTA,
    BOTON.UBICACION_INCORRECTA,
  ],
  coordinacion_entrega_sin_ubicacion: [
    BOTON.COMPARTIR_UBICACION,
    BOTON.HABLAR_CON_PERSONA,
  ],
  coordinacion_entrega_recordatorio: [BOTON.PUEDE_HOY, BOTON.NO_PUEDE_HOY],
};

export type ParametrosPlantilla = Record<string, string>;

/** Rellena el cuerpo de una plantilla con sus parámetros. */
export function renderizarPlantilla(
  plantilla: NombrePlantilla,
  parametros: ParametrosPlantilla,
): string {
  return CUERPO_PLANTILLA[plantilla].replace(
    /\{\{(\w+)\}\}/g,
    (_, nombre: string) => parametros[nombre] ?? '',
  );
}

/** Enlace de Google Maps a unas coordenadas, para la plantilla con ubicación. */
export function enlaceMapa(latitud: number, longitud: number): string {
  return `https://maps.google.com/?q=${latitud},${longitud}`;
}

/**
 * Valor seguro para un parámetro de plantilla: WhatsApp rechaza saltos de
 * línea, tabulaciones y más de cuatro espacios seguidos dentro de un parámetro.
 */
export function limpiarParametro(valor: string, maximo = 60): string {
  const limpio = valor.replace(/\s+/g, ' ').trim();
  return limpio.length > maximo
    ? `${limpio.slice(0, maximo - 1).trimEnd()}…`
    : limpio;
}
