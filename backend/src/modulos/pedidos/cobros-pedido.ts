/**
 * Regla única de cuánto cobra el repartidor en cada momento del pedido.
 *
 * - **Recogida**: el costo de envío, al vendedor, solo si el pedido se factura
 *   `POR_ENVIO` (con paquete recargado no se cobra nada).
 * - **Entrega**: el monto contra entrega, al destinatario, solo si el método
 *   de pago es `CONTRA_ENTREGA`. El envío nunca se cobra al destinatario.
 *
 * La usan el registro de movimientos de caja y las respuestas del API
 * (`totalACobrarRecogida` / `totalACobrarEntrega`), para que las apps muestren
 * exactamente lo que se registra y no calculen por su cuenta.
 */

/** Monto tal como lo entrega Prisma (`Decimal`), o ya convertido. */
type Monto = { toString(): string } | number | string | null | undefined;

export interface DatosCobroPedido {
  metodoPago: string;
  modoFacturacion: string;
  costoEnvio: Monto;
  montoContraEntrega: Monto;
}

function aNumero(monto: Monto): number {
  if (monto === null || monto === undefined) return 0;
  const numero = Number(monto.toString());
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
}

/** Lo que el repartidor cobra al vendedor al recoger (0 si no cobra nada). */
export function totalACobrarRecogida(pedido: DatosCobroPedido): number {
  return pedido.modoFacturacion === 'POR_ENVIO'
    ? aNumero(pedido.costoEnvio)
    : 0;
}

/** Lo que el repartidor cobra al destinatario al entregar (0 si nada). */
export function totalACobrarEntrega(pedido: DatosCobroPedido): number {
  return pedido.metodoPago === 'CONTRA_ENTREGA'
    ? aNumero(pedido.montoContraEntrega)
    : 0;
}

export interface TotalesDeCobro {
  /** Monto con dos decimales, p. ej. `"3.00"`; `"0.00"` si no se cobra. */
  totalACobrarRecogida: string;
  /** Monto con dos decimales, p. ej. `"19.00"`; `"0.00"` si no se cobra. */
  totalACobrarEntrega: string;
}

/** Añade al pedido los totales que el repartidor debe cobrar. */
export function conTotalesDeCobro<T extends DatosCobroPedido>(
  pedido: T,
): T & TotalesDeCobro {
  return {
    ...pedido,
    totalACobrarRecogida: totalACobrarRecogida(pedido).toFixed(2),
    totalACobrarEntrega: totalACobrarEntrega(pedido).toFixed(2),
  };
}
