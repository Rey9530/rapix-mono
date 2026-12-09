// El Salvador opera en UTC-6 todo el año (sin horario de verano).
const OFFSET_EL_SALVADOR_MIN = -6 * 60;

/** Desfase de la hora del negocio en formato ISO 8601. */
export const DESFASE_EL_SALVADOR = '-06:00';

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Convierte una fecha ISO 8601 recibida de un cliente en un instante.
 *
 * Si el texto trae zona (`Z` o `±hh:mm`) se respeta. Si NO la trae —las apps
 * envían la hora de pared del teléfono, p. ej. `2026-11-16T00:00:00.000`— se
 * interpreta como hora de El Salvador. Sin esto, `new Date(texto)` usa la
 * zona del servidor y el resultado cambia según dónde corra el backend (en un
 * servidor en UTC, «16 de noviembre» se guardaba como 15 de noviembre 18:00).
 */
export function interpretarFechaNegocio(texto: string): Date {
  const valor = texto.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return new Date(`${valor}T00:00:00${DESFASE_EL_SALVADOR}`);
  }
  const traeZona = /(?:[zZ]|[+-]\d{2}(?::?\d{2})?)$/.test(valor);
  return new Date(traeZona ? valor : `${valor}${DESFASE_EL_SALVADOR}`);
}

/**
 * Último instante en que un pedido programado puede entrar en la lista de
 * recogidas de hoy: fin del día (hora de El Salvador) que está
 * `diasAnticipacion` días después de hoy.
 */
export function limiteRecogidasProgramadas(
  diasAnticipacion: number,
  ahora: Date = new Date(),
): Date {
  const { fin } = rangoDelDiaElSalvador(ahora);
  return new Date(fin.getTime() + diasAnticipacion * MS_POR_DIA);
}

/**
 * Rango UTC [inicio, fin] que cubre el día calendario actual en El Salvador.
 * inicio = 00:00:00.000 SV (06:00:00 UTC del mismo día)
 * fin    = 23:59:59.999 SV (05:59:59.999 UTC del día siguiente)
 */
export function rangoDelDiaElSalvador(ahora: Date = new Date()): {
  inicio: Date;
  fin: Date;
} {
  const offsetMs = OFFSET_EL_SALVADOR_MIN * 60 * 1000;
  // El instante actual visto como "hora de pared" de El Salvador.
  const local = new Date(ahora.getTime() + offsetMs);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  const d = local.getUTCDate();
  // Límites del día SV convertidos de vuelta a UTC.
  const inicio = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - offsetMs);
  const fin = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - offsetMs);
  return { inicio, fin };
}
