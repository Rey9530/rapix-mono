// Cómo se nombra un paquete en una notificación al vendedor.
//
// El vendedor reconoce sus envíos por la persona a la que van, no por el
// código de seguimiento. Las plantillas dicen «Tu paquete {{1}} …» y este
// ayudante resuelve `{{1}}`:
//   · con nombre de destinatario → «para María López»
//   · sin nombre utilizable      → el código de seguimiento («DEL-2026-00010»)

/** Longitud máxima del nombre dentro de una notificación. */
export const LONGITUD_MAXIMA_NOMBRE = 40;

/** Longitud máxima de un texto libre (p. ej. el motivo de un fallo). */
export const LONGITUD_MAXIMA_DETALLE = 120;

/**
 * Deja un texto libre apto para una notificación: sin saltos de línea ni
 * caracteres de control, con espacios simples y recortado a `maximo`
 * caracteres (añade «…» si se recorta).
 */
export function limpiarTextoNotificacion(
  texto: string | null | undefined,
  maximo: number,
): string {
  const limpio = (texto ?? '')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (limpio.length <= maximo) return limpio;
  return `${limpio.slice(0, maximo - 1).trimEnd()}…`;
}

/**
 * Referencia del paquete para las plantillas del vendedor: el nombre del
 * destinatario si existe y, si no, el código de seguimiento.
 */
export function referenciaPaquete(pedido: {
  nombreCliente?: string | null;
  codigoSeguimiento: string;
}): string {
  const nombre = limpiarTextoNotificacion(
    pedido.nombreCliente,
    LONGITUD_MAXIMA_NOMBRE,
  );
  // Un nombre sin ninguna letra («-», «…», «123») no identifica a nadie.
  if (!/\p{L}/u.test(nombre)) return pedido.codigoSeguimiento;
  return `para ${nombre}`;
}

/** Motivo o detalle libre, limpio; «sin detalle» si viene vacío. */
export function detalleNotificacion(texto: string | null | undefined): string {
  return (
    limpiarTextoNotificacion(texto, LONGITUD_MAXIMA_DETALLE) || 'sin detalle'
  );
}
