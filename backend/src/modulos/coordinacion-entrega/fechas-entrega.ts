/**
 * Fechas de la coordinación de entrega. Todo se razona en días de calendario
 * de El Salvador (UTC-6 todo el año), escritos como `AAAA-MM-DD`.
 */

export type Franja = 'MANANA' | 'TARDE';

/** Hasta cuántos días después de hoy se puede reprogramar una entrega. */
export const DIAS_MAXIMOS_REPROGRAMACION = 7;

const MS_POR_DIA = 24 * 60 * 60 * 1000;
const DESFASE_EL_SALVADOR_MS = -6 * 60 * 60 * 1000;

const DIAS = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
] as const;

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** Día de calendario en El Salvador del instante dado. */
export function diaElSalvador(instante: Date = new Date()): string {
  return new Date(instante.getTime() + DESFASE_EL_SALVADOR_MS)
    .toISOString()
    .slice(0, 10);
}

/** `AAAA-MM-DD` → medianoche UTC de ese día, o `null` si no es una fecha real. */
function aUtc(dia: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  const fecha = new Date(`${dia}T00:00:00Z`);
  if (Number.isNaN(fecha.getTime())) return null;
  // `new Date('2026-02-31')` desborda a marzo: se rechaza.
  return fecha.toISOString().slice(0, 10) === dia ? fecha : null;
}

/** Valor para una columna `DATE` de Prisma a partir de `AAAA-MM-DD`. */
export function diaAFechaBd(dia: string): Date {
  const fecha = aUtc(dia);
  if (!fecha) throw new Error(`Día inválido: ${dia}`);
  return fecha;
}

/** `AAAA-MM-DD` de una columna `DATE` leída con Prisma. */
export function fechaBdADia(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function sumarDias(dia: string, dias: number): string {
  return new Date(diaAFechaBd(dia).getTime() + dias * MS_POR_DIA)
    .toISOString()
    .slice(0, 10);
}

export type MotivoFechaInvalida =
  /** No es una fecha. */
  | 'FORMATO'
  /** Es hoy o un día anterior. */
  | 'NO_FUTURA'
  /** Pasa del máximo de días. */
  | 'LEJANA'
  /** Los domingos no se entrega. */
  | 'DOMINGO';

/**
 * Regla para reprogramar: desde mañana y hasta {@link DIAS_MAXIMOS_REPROGRAMACION}
 * días después de hoy, de lunes a sábado. Devuelve `null` si la fecha sirve.
 */
export function motivoFechaInvalida(
  dia: string,
  hoy: string,
): MotivoFechaInvalida | null {
  const fecha = aUtc(dia);
  if (!fecha) return 'FORMATO';
  if (dia <= hoy) return 'NO_FUTURA';
  if (dia > sumarDias(hoy, DIAS_MAXIMOS_REPROGRAMACION)) return 'LEJANA';
  if (fecha.getUTCDay() === 0) return 'DOMINGO';
  return null;
}

/** «jueves 11 de diciembre». */
export function describirDia(dia: string): string {
  const fecha = diaAFechaBd(dia);
  return `${DIAS[fecha.getUTCDay()]} ${fecha.getUTCDate()} de ${MESES[fecha.getUTCMonth()]}`;
}

/** «mañana» / «tarde», para frases como «por la tarde». */
export function describirFranja(franja: Franja): string {
  return franja === 'MANANA' ? 'mañana' : 'tarde';
}

/** «jueves 11 de diciembre por la tarde»; sin franja, solo el día. */
export function describirEntrega(dia: string, franja: Franja | null): string {
  const texto = describirDia(dia);
  return franja ? `${texto} por la ${describirFranja(franja)}` : texto;
}

/**
 * `true` si el paquete está reprogramado para un día posterior a hoy: no debe
 * salir en la ruta de hoy ni entregarse.
 */
export function noEntregarHoy(
  entregaReprogramadaPara: Date | null | undefined,
  ahora: Date = new Date(),
): boolean {
  if (!entregaReprogramadaPara) return false;
  return fechaBdADia(entregaReprogramadaPara) > diaElSalvador(ahora);
}
