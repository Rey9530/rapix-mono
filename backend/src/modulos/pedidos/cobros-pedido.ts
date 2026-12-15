/**
 * Regla única de cuánto cobra el repartidor en cada momento del pedido.
 *
 * - **Recogida**: el costo de envío, al vendedor, solo si el pedido se factura
 *   `POR_ENVIO` (con paquete recargado no se cobra nada).
 * - **Entrega**: el monto contra entrega, al destinatario, solo si el método
 *   de pago es `CONTRA_ENTREGA`. El envío no se suma aparte en este paso.
 *
 * Cuando el vendedor da el **valor del paquete** (`valorPaquete`), el monto
 * contra entrega se guarda como paquete + envío cobrado al recoger: el cliente
 * paga el total, el vendedor paga el envío al recoger y se le devuelve en el
 * depósito (que suma `montoContraEntrega`). Ejemplo: 7 + 3 = 10.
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
export function totalACobrarRecogida(
  pedido: Pick<DatosCobroPedido, 'modoFacturacion' | 'costoEnvio'>,
): number {
  return pedido.modoFacturacion === 'POR_ENVIO'
    ? aNumero(pedido.costoEnvio)
    : 0;
}

/**
 * Monto contra entrega a partir del valor del paquete: el paquete más el envío
 * que el vendedor paga al recoger (0 con paquete recargado). Se suma en
 * centavos y se devuelve con dos decimales, p. ej. `"10.00"`.
 */
export function montoContraEntregaDesdeValorPaquete(
  valorPaquete: number,
  pedido: Pick<DatosCobroPedido, 'modoFacturacion' | 'costoEnvio'>,
): string {
  const centavos =
    Math.round(valorPaquete * 100) +
    Math.round(totalACobrarRecogida(pedido) * 100);
  return (centavos / 100).toFixed(2);
}

export interface ErrorDeMonto {
  codigo: string;
  mensaje: string;
}

/**
 * Reglas de `valorPaquete` al crear o editar un pedido: solo con pago contra
 * entrega y nunca junto con `montoContraEntrega`. Devuelve `null` si no hay
 * error (o si no llegó `valorPaquete`).
 */
export function errorDeValorPaquete(entrada: {
  metodoPago: string;
  valorPaquete?: number | null;
  montoContraEntrega?: number | null;
}): ErrorDeMonto | null {
  if (entrada.valorPaquete == null) return null;
  if (entrada.montoContraEntrega != null) {
    return {
      codigo: 'PEDIDO_MONTO_DUPLICADO',
      mensaje: 'Envía valorPaquete o montoContraEntrega, no los dos',
    };
  }
  if (entrada.metodoPago !== 'CONTRA_ENTREGA') {
    return {
      codigo: 'PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA',
      mensaje: 'valorPaquete solo aplica cuando metodoPago=CONTRA_ENTREGA',
    };
  }
  return null;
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
