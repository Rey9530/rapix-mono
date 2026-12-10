import { motivoFechaInvalida, type Franja } from './fechas-entrega.js';
import { conDisculpa, GUION, type MensajeGuion } from './guion.js';

/**
 * Máquina de estados de la coordinación de entrega. Función pura: recibe el
 * estado del hilo y lo que dijo el destinatario (ya interpretado) y devuelve
 * el nuevo estado, los mensajes a enviar y los efectos sobre los pedidos.
 * No toca la base ni la red.
 */

export const ESTADOS_ABIERTOS = [
  'SALUDO_ENVIADO',
  'ESPERANDO_UBICACION',
  'ESPERANDO_DISPONIBILIDAD',
  'ESPERANDO_NUEVA_FECHA',
  'CONFIRMANDO_FECHA',
] as const;
export type EstadoAbierto = (typeof ESTADOS_ABIERTOS)[number];

export type EstadoFinal =
  | 'CONFIRMADA'
  | 'REPROGRAMADA'
  | 'SIN_RESPUESTA'
  | 'NO_CONTACTABLE'
  | 'ESCALADA'
  | 'BAJA';

export type EstadoCoordinacion = EstadoAbierto | EstadoFinal;

export function esEstadoAbierto(estado: string): estado is EstadoAbierto {
  return (ESTADOS_ABIERTOS as readonly string[]).includes(estado);
}

/** Por qué un hilo pasa a una persona del equipo. */
export type MotivoEscalada =
  | 'PIDE_PERSONA'
  | 'NO_ENTENDIDO'
  | 'FUERA_DE_COBERTURA'
  | 'OTRA_ZONA'
  | 'UBICACION_NO_LEIDA'
  | 'FECHA_NO_VALIDA'
  | 'DISTINGUE_PAQUETES'
  | 'RESPUESTA_TARDIA';

/** Dónde cae una ubicación respecto de la zona de entrega de los paquetes. */
export type Cobertura = 'MISMA_ZONA' | 'OTRA_ZONA' | 'FUERA';

/** Lo que dijo el destinatario, ya interpretado. */
export type Entrada =
  // Botones
  | { tipo: 'UBICACION_CORRECTA' }
  | { tipo: 'UBICACION_INCORRECTA' }
  | { tipo: 'COMPARTIR_UBICACION' }
  | { tipo: 'PUEDE_HOY' }
  | { tipo: 'NO_PUEDE_HOY' }
  | { tipo: 'FRANJA'; franja: Franja }
  | { tipo: 'FECHA_CORRECTA' }
  | { tipo: 'FECHA_INCORRECTA' }
  // Ubicación nativa o enlace de Maps ya resuelto
  | {
      tipo: 'UBICACION';
      latitud: number;
      longitud: number;
      cobertura: Cobertura;
    }
  | { tipo: 'ENLACE_NO_LEIDO' }
  // Texto libre
  | { tipo: 'SI' }
  | { tipo: 'NO' }
  | {
      tipo: 'PROPONE_FECHA';
      /** `AAAA-MM-DD`, si dijo un día. */
      dia: string | null;
      franja: Franja | null;
      /** Motivo del cambio en una frase, para «Notas del cambio». */
      resumen: string | null;
    }
  | { tipo: 'PIDE_PERSONA' }
  | { tipo: 'BAJA' }
  | { tipo: 'DISTINGUE_PAQUETES' }
  | { tipo: 'NO_ENTENDIDO' };

export interface ContextoHilo {
  estado: EstadoAbierto;
  /** Todos los paquetes del hilo tienen coordenadas de destino. */
  tieneUbicacion: boolean;
  /** Ya dijo que puede recibir hoy; solo falta la ubicación. */
  disponibilidadConfirmada: boolean;
  /** Veces seguidas que no se le entendió. */
  repreguntas: number;
  diaPropuesto: string | null;
  franjaPropuesta: Franja | null;
  resumenCambio: string | null;
  cantidadPaquetes: number;
  /** Hoy en El Salvador, `AAAA-MM-DD`. */
  hoy: string;
}

export type Efecto =
  | { tipo: 'ACTUALIZAR_UBICACION'; latitud: number; longitud: number }
  | { tipo: 'CONFIRMAR_ENTREGA' }
  | { tipo: 'REPROGRAMAR'; dia: string; franja: Franja; resumen: string | null }
  | { tipo: 'ESCALAR'; motivo: MotivoEscalada }
  | { tipo: 'REGISTRAR_BAJA' };

export interface Decision {
  estado: EstadoCoordinacion;
  /** Campos del hilo que cambian. */
  hilo: Partial<
    Pick<
      ContextoHilo,
      | 'disponibilidadConfirmada'
      | 'repreguntas'
      | 'diaPropuesto'
      | 'franjaPropuesta'
      | 'resumenCambio'
    >
  >;
  mensajes: MensajeGuion[];
  efectos: Efecto[];
}

/** Veces que se repregunta antes de pasar el hilo a una persona. */
export const MAXIMO_REPREGUNTAS = 1;

/** La pregunta que el destinatario tiene pendiente en el estado actual. */
export function preguntaPendiente(contexto: ContextoHilo): MensajeGuion {
  switch (contexto.estado) {
    case 'SALUDO_ENVIADO':
      return contexto.tieneUbicacion
        ? GUION.confirmarUbicacion()
        : GUION.pedirUbicacion();
    case 'ESPERANDO_UBICACION':
      return GUION.pedirUbicacion();
    case 'ESPERANDO_DISPONIBILIDAD':
      return GUION.preguntarDisponibilidad(contexto.cantidadPaquetes);
    case 'ESPERANDO_NUEVA_FECHA':
      if (contexto.diaPropuesto && !contexto.franjaPropuesta)
        return GUION.preguntarFranja(contexto.diaPropuesto);
      if (!contexto.diaPropuesto && contexto.franjaPropuesta)
        return GUION.preguntarDia(contexto.franjaPropuesta);
      return GUION.preguntarNuevaFecha();
    case 'CONFIRMANDO_FECHA':
      return contexto.diaPropuesto && contexto.franjaPropuesta
        ? GUION.confirmarFecha(contexto.diaPropuesto, contexto.franjaPropuesta)
        : GUION.preguntarNuevaFecha();
  }
}

export function decidir(contexto: ContextoHilo, entrada: Entrada): Decision {
  const e = normalizar(contexto, entrada);

  // Válidos en cualquier momento.
  if (e.tipo === 'BAJA') {
    return {
      estado: 'BAJA',
      hilo: {},
      mensajes: [GUION.bajaConfirmada()],
      efectos: [{ tipo: 'REGISTRAR_BAJA' }],
    };
  }
  if (e.tipo === 'PIDE_PERSONA') return escalar('PIDE_PERSONA');
  if (e.tipo === 'DISTINGUE_PAQUETES') return escalar('DISTINGUE_PAQUETES');
  if (e.tipo === 'UBICACION') return alRecibirUbicacion(contexto, e);
  if (e.tipo === 'ENLACE_NO_LEIDO') {
    return contexto.repreguntas >= MAXIMO_REPREGUNTAS
      ? escalar('UBICACION_NO_LEIDA')
      : {
          estado: 'ESPERANDO_UBICACION',
          hilo: { repreguntas: contexto.repreguntas + 1 },
          mensajes: [GUION.ubicacionNoLeida()],
          efectos: [],
        };
  }

  switch (e.tipo) {
    case 'UBICACION_CORRECTA':
      if (contexto.estado === 'SALUDO_ENVIADO' && contexto.tieneUbicacion)
        return trasUbicacionResuelta(contexto, []);
      break;

    case 'UBICACION_INCORRECTA':
    case 'COMPARTIR_UBICACION':
      if (
        contexto.estado === 'SALUDO_ENVIADO' ||
        contexto.estado === 'ESPERANDO_UBICACION'
      ) {
        return {
          estado: 'ESPERANDO_UBICACION',
          hilo: { repreguntas: 0 },
          mensajes: [GUION.pedirUbicacion()],
          efectos: [],
        };
      }
      break;

    case 'PUEDE_HOY':
      if (contexto.estado !== 'CONFIRMANDO_FECHA') {
        // Si se le está pidiendo la ubicación (no hay, o dijo que la que hay
        // no es correcta), el «sí puedo» se anota pero la ubicación sigue
        // pendiente.
        if (
          !contexto.tieneUbicacion ||
          contexto.estado === 'ESPERANDO_UBICACION'
        ) {
          return {
            estado: 'ESPERANDO_UBICACION',
            hilo: {
              disponibilidadConfirmada: true,
              repreguntas: 0,
              diaPropuesto: null,
              franjaPropuesta: null,
            },
            mensajes: [GUION.pedirUbicacion()],
            efectos: [],
          };
        }
        return confirmar([]);
      }
      break;

    case 'NO_PUEDE_HOY':
      if (
        contexto.estado === 'SALUDO_ENVIADO' ||
        contexto.estado === 'ESPERANDO_DISPONIBILIDAD'
      ) {
        return {
          estado: 'ESPERANDO_NUEVA_FECHA',
          hilo: {
            disponibilidadConfirmada: false,
            repreguntas: 0,
            diaPropuesto: null,
            franjaPropuesta: null,
          },
          mensajes: [GUION.preguntarNuevaFecha()],
          efectos: [],
        };
      }
      break;

    case 'PROPONE_FECHA':
      if (contexto.estado !== 'ESPERANDO_UBICACION')
        return alProponerFecha(contexto, e.dia, e.franja, e.resumen);
      break;

    case 'FRANJA':
      if (
        contexto.estado === 'ESPERANDO_NUEVA_FECHA' ||
        contexto.estado === 'CONFIRMANDO_FECHA'
      )
        return alProponerFecha(contexto, null, e.franja, null);
      break;

    case 'FECHA_CORRECTA':
      if (
        contexto.estado === 'CONFIRMANDO_FECHA' &&
        contexto.diaPropuesto &&
        contexto.franjaPropuesta
      ) {
        // Entre la propuesta y el «sí» pudo cambiar el día: se valida otra vez.
        const motivo = motivoFechaInvalida(contexto.diaPropuesto, contexto.hoy);
        if (motivo) return fechaRechazada(contexto, motivo);
        return {
          estado: 'REPROGRAMADA',
          hilo: { repreguntas: 0 },
          mensajes: [
            GUION.reprogramada(contexto.diaPropuesto, contexto.franjaPropuesta),
          ],
          efectos: [
            {
              tipo: 'REPROGRAMAR',
              dia: contexto.diaPropuesto,
              franja: contexto.franjaPropuesta,
              resumen: contexto.resumenCambio,
            },
          ],
        };
      }
      break;

    case 'FECHA_INCORRECTA':
      if (contexto.estado === 'CONFIRMANDO_FECHA') {
        return {
          estado: 'ESPERANDO_NUEVA_FECHA',
          hilo: { repreguntas: 0, diaPropuesto: null, franjaPropuesta: null },
          mensajes: [GUION.preguntarNuevaFecha()],
          efectos: [],
        };
      }
      break;

    default:
      break;
  }

  return noEntendido(contexto);
}

/**
 * Un «sí» o un «no» escritos a mano significan cosas distintas según la
 * pregunta pendiente. Se traducen a la respuesta concreta de ese paso.
 */
function normalizar(contexto: ContextoHilo, entrada: Entrada): Entrada {
  if (entrada.tipo !== 'SI' && entrada.tipo !== 'NO') return entrada;
  const si = entrada.tipo === 'SI';
  switch (contexto.estado) {
    case 'SALUDO_ENVIADO':
      if (contexto.tieneUbicacion)
        return { tipo: si ? 'UBICACION_CORRECTA' : 'UBICACION_INCORRECTA' };
      return si ? { tipo: 'COMPARTIR_UBICACION' } : { tipo: 'NO_ENTENDIDO' };
    case 'ESPERANDO_DISPONIBILIDAD':
      return { tipo: si ? 'PUEDE_HOY' : 'NO_PUEDE_HOY' };
    case 'CONFIRMANDO_FECHA':
      return { tipo: si ? 'FECHA_CORRECTA' : 'FECHA_INCORRECTA' };
    default:
      return { tipo: 'NO_ENTENDIDO' };
  }
}

function alRecibirUbicacion(
  contexto: ContextoHilo,
  entrada: Extract<Entrada, { tipo: 'UBICACION' }>,
): Decision {
  if (entrada.cobertura !== 'MISMA_ZONA') {
    const motivo: MotivoEscalada =
      entrada.cobertura === 'FUERA' ? 'FUERA_DE_COBERTURA' : 'OTRA_ZONA';
    return {
      estado: 'ESCALADA',
      hilo: {},
      mensajes: [GUION.fueraDeCobertura()],
      efectos: [{ tipo: 'ESCALAR', motivo }],
    };
  }
  const actualizar: Efecto = {
    tipo: 'ACTUALIZAR_UBICACION',
    latitud: entrada.latitud,
    longitud: entrada.longitud,
  };
  // Fuera de los pasos de ubicación solo se guarda y se repite lo pendiente.
  if (
    contexto.estado !== 'SALUDO_ENVIADO' &&
    contexto.estado !== 'ESPERANDO_UBICACION'
  ) {
    return {
      estado: contexto.estado,
      hilo: { repreguntas: 0 },
      mensajes: [GUION.ubicacionRecibida(), preguntaPendiente(contexto)],
      efectos: [actualizar],
    };
  }
  return trasUbicacionResuelta(contexto, [actualizar]);
}

/** La ubicación ya está clara: se confirma o se pregunta la disponibilidad. */
function trasUbicacionResuelta(
  contexto: ContextoHilo,
  efectos: Efecto[],
): Decision {
  if (contexto.disponibilidadConfirmada) return confirmar(efectos);
  const recibida = efectos.length > 0 ? [GUION.ubicacionRecibida()] : [];
  return {
    estado: 'ESPERANDO_DISPONIBILIDAD',
    hilo: { repreguntas: 0 },
    mensajes: [
      ...recibida,
      GUION.preguntarDisponibilidad(contexto.cantidadPaquetes),
    ],
    efectos,
  };
}

function confirmar(efectos: Efecto[]): Decision {
  return {
    estado: 'CONFIRMADA',
    hilo: { repreguntas: 0, disponibilidadConfirmada: true },
    mensajes: [GUION.confirmada()],
    efectos: [...efectos, { tipo: 'CONFIRMAR_ENTREGA' }],
  };
}

function alProponerFecha(
  contexto: ContextoHilo,
  dia: string | null,
  franja: Franja | null,
  resumen: string | null,
): Decision {
  const diaFinal = dia ?? contexto.diaPropuesto;
  const franjaFinal = franja ?? contexto.franjaPropuesta;
  const resumenFinal = resumen ?? contexto.resumenCambio;
  if (!dia && !franja) return noEntendido(contexto);

  if (diaFinal) {
    const motivo = motivoFechaInvalida(diaFinal, contexto.hoy);
    if (motivo) return fechaRechazada(contexto, motivo);
  }
  const hilo: Decision['hilo'] = {
    repreguntas: 0,
    disponibilidadConfirmada: false,
    diaPropuesto: diaFinal,
    franjaPropuesta: franjaFinal,
    resumenCambio: resumenFinal,
  };
  if (diaFinal && franjaFinal) {
    return {
      estado: 'CONFIRMANDO_FECHA',
      hilo,
      mensajes: [GUION.confirmarFecha(diaFinal, franjaFinal)],
      efectos: [],
    };
  }
  return {
    estado: 'ESPERANDO_NUEVA_FECHA',
    hilo,
    mensajes: [
      diaFinal
        ? GUION.preguntarFranja(diaFinal)
        : GUION.preguntarDia(franjaFinal!),
    ],
    efectos: [],
  };
}

function fechaRechazada(
  contexto: ContextoHilo,
  motivo: NonNullable<ReturnType<typeof motivoFechaInvalida>>,
): Decision {
  if (contexto.repreguntas >= MAXIMO_REPREGUNTAS)
    return escalar('FECHA_NO_VALIDA');
  return {
    estado: 'ESPERANDO_NUEVA_FECHA',
    hilo: {
      repreguntas: contexto.repreguntas + 1,
      diaPropuesto: null,
    },
    mensajes: [GUION.fechaNoValida(motivo)],
    efectos: [],
  };
}

function noEntendido(contexto: ContextoHilo): Decision {
  if (contexto.repreguntas >= MAXIMO_REPREGUNTAS)
    return escalar('NO_ENTENDIDO');
  return {
    estado: contexto.estado,
    hilo: { repreguntas: contexto.repreguntas + 1 },
    mensajes: [conDisculpa(preguntaPendiente(contexto))],
    efectos: [],
  };
}

function escalar(motivo: MotivoEscalada): Decision {
  return {
    estado: 'ESCALADA',
    hilo: {},
    mensajes: [GUION.pasaAPersona()],
    efectos: [{ tipo: 'ESCALAR', motivo }],
  };
}
