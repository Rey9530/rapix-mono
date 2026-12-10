// Plantillas de notificaciones en español. Soporte de interpolación
// vía marcadores `{{1}}`, `{{2}}`, ... — se aplican en orden con
// `renderizarPlantilla(clave, params)`.
//
// Para añadir un idioma: replicar este archivo (`en.ts`, etc.) y
// re-exportar desde `plantillas/index.ts`.
//
// En las plantillas `PEDIDO_*_VENDEDOR` de proceso, `{{1}}` NO es el código
// de seguimiento sino la referencia del paquete que devuelve
// `referenciaPaquete()` («para María López» o, sin nombre, el código).

export interface Plantilla {
  titulo: string;
  cuerpo: string;
}

export const PLANTILLAS_ES = {
  // ── Pedidos ────────────────────────────────────────────
  PEDIDO_CREADO_VENDEDOR: {
    titulo: 'Pedido {{1}} creado',
    cuerpo: 'Tu pedido {{1}} fue creado y está pendiente de asignación.',
  },
  PEDIDO_CREADO_CLIENTE: {
    titulo: 'Tu pedido fue creado',
    cuerpo:
      'Hemos recibido tu pedido {{1}}. Te avisaremos cuando esté en camino.',
  },
  // Avisos del repartidor antes de recoger. {{1}}: nombre del repartidor ·
  // {{2}}: «tu local», o «tu local "Nombre"» si el vendedor tiene varios ·
  // {{3}}: «1 paquete» / «3 paquetes».
  PEDIDO_RIDER_EN_CAMINO_VENDEDOR: {
    titulo: 'Tu repartidor va en camino',
    cuerpo: '{{1}} va en camino a {{2}} por {{3}}.',
  },
  // Este es el que suena como alarma en la app del vendedor.
  PEDIDO_RIDER_EN_TIENDA_VENDEDOR: {
    titulo: 'Tu repartidor ya llegó',
    cuerpo: '{{1}} ya llegó a {{2}} y te espera afuera por {{3}}.',
  },
  PEDIDO_ASIGNADO_REPARTIDOR: {
    titulo: 'Nuevo pedido para recoger',
    cuerpo: 'Tienes un nuevo pedido asignado: {{1}}.',
  },
  PEDIDO_CLIENTE_RECHAZO_VENDEDOR: {
    titulo: 'El cliente no podrá recibir',
    cuerpo: 'Tu paquete {{1}} no podrá ser recibido. Motivo: {{2}}.',
  },
  // Coordinación de entrega por WhatsApp. {{1}}: nombre del destinatario (o
  // el código de seguimiento si no hay nombre).
  PEDIDO_DESTINATARIO_CONFIRMO_VENDEDOR: {
    titulo: 'Tu cliente confirmó la entrega',
    cuerpo: '{{1}} nos confirmó que puede recibir el paquete.',
  },
  // {{1}}: código de seguimiento · {{2}}: «jueves 11 de diciembre por la tarde».
  PEDIDO_ENTREGA_REPROGRAMADA_REPARTIDOR: {
    titulo: 'No entregar hoy: {{1}}',
    cuerpo:
      'El destinatario pidió recibir el paquete {{1}} el {{2}}. No lo entregues hoy.',
  },
  // {{1}}: código de seguimiento · {{2}}: motivo.
  COORDINACION_ESCALADA_ADMIN: {
    titulo: 'Coordinación de entrega: requiere atención',
    cuerpo:
      'El destinatario del paquete {{1}} necesita que una persona le escriba. Motivo: {{2}}.',
  },
  PEDIDO_EN_TRANSITO_CLIENTE: {
    titulo: 'Pedido {{1}} en tránsito',
    cuerpo: 'Tu pedido {{1}} va camino al punto de intercambio.',
  },
  PEDIDO_EN_REPARTO_VENDEDOR: {
    titulo: 'Paquete en reparto',
    cuerpo: 'Tu paquete {{1}} salió a reparto.',
  },
  PEDIDO_EN_REPARTO_CLIENTE: {
    titulo: 'Pedido {{1}} en reparto',
    cuerpo: 'El repartidor está en camino con tu pedido {{1}}.',
  },
  PEDIDO_ENTREGADO_VENDEDOR: {
    titulo: 'Paquete entregado',
    cuerpo: 'Tu paquete {{1}} ha sido entregado.',
  },
  PEDIDO_ENTREGADO_CLIENTE: {
    titulo: 'Pedido {{1}} entregado',
    cuerpo: 'Tu paquete fue entregado. ¡Gracias por tu compra!',
  },
  PEDIDO_FALLIDO_VENDEDOR: {
    titulo: 'Entrega fallida',
    cuerpo: 'No pudimos entregar tu paquete {{1}}. Motivo: {{2}}.',
  },
  PEDIDO_FALLIDO_CLIENTE: {
    titulo: 'No pudimos entregar tu pedido',
    cuerpo:
      'No pudimos entregar el pedido {{1}}. Te contactaremos para reagendar.',
  },
  PEDIDO_FALLIDO_ADMIN: {
    titulo: 'Entrega fallida: {{1}}',
    cuerpo: 'El pedido {{1}} falló. Motivo: {{2}}.',
  },
  PEDIDO_CANCELADO_REPARTIDOR: {
    titulo: 'Pedido {{1}} cancelado',
    cuerpo: 'El pedido {{1}} fue cancelado; ya no es necesario continuar.',
  },
  PEDIDO_CANCELADO_CLIENTE: {
    titulo: 'Pedido {{1}} cancelado',
    cuerpo: 'Tu pedido {{1}} fue cancelado.',
  },
  PEDIDO_ACTUALIZADO_REPARTIDOR: {
    titulo: 'Pedido {{1}} modificado',
    cuerpo: 'El vendedor actualizó datos del pedido {{1}}: {{2}}.',
  },
  PEDIDO_REPARTO_ASIGNADO_REPARTIDOR: {
    titulo: 'Nuevo pedido para entregar',
    cuerpo: 'Tienes un nuevo pedido para entregar: {{1}}.',
  },
  PEDIDO_DESASIGNADO_REPARTIDOR: {
    titulo: 'Pedido {{1}} reasignado',
    cuerpo: 'El pedido {{1}} fue reasignado a otro repartidor.',
  },
  PEDIDO_EN_INTERCAMBIO_CLIENTE: {
    titulo: 'Pedido {{1}} en punto de intercambio',
    cuerpo:
      'Tu pedido {{1}} llegó al punto de intercambio y será reenviado pronto.',
  },
  PEDIDO_DEVUELTO_VENDEDOR: {
    titulo: 'Paquete devuelto',
    cuerpo:
      'Tu paquete {{1}} fue devuelto. Coordina la recepción con el repartidor.',
  },
  PEDIDO_REINTENTANDO_VENDEDOR: {
    titulo: 'Reintentando entrega',
    cuerpo: 'Estamos reintentando la entrega de tu paquete {{1}}.',
  },
  PEDIDO_REINTENTANDO_CLIENTE: {
    titulo: 'Reintentando tu entrega',
    cuerpo: 'Estamos reintentando entregar tu pedido {{1}}.',
  },

  // ── Cierres financieros ────────────────────────────────
  CIERRE_ENVIADO_ADMIN: {
    titulo: 'Cierre pendiente de revisión',
    cuerpo: 'El repartidor envió un cierre {{1}}{{2}}.',
  },
  CIERRE_APROBADO_REPARTIDOR: {
    titulo: 'Cierre aprobado',
    cuerpo: 'Tu cierre del {{1}} fue aprobado.',
  },
  CIERRE_RECHAZADO_REPARTIDOR: {
    titulo: 'Cierre rechazado',
    cuerpo: 'Tu cierre del {{1}} fue rechazado. Motivo: {{2}}.',
  },

  // ── Paquetes prepago ───────────────────────────────────
  PAQUETE_COMPRADO_VENDEDOR: {
    titulo: 'Paquete comprado',
    cuerpo: 'Compraste un paquete de {{1}} envíos por ${{2}}.',
  },
  PAQUETE_SALDO_BAJO_VENDEDOR: {
    titulo: 'Saldo bajo en paquete',
    cuerpo:
      'Quedan solo {{1}} envíos en tu paquete activo. Considera recargar.',
  },
  PAQUETE_AGOTADO_VENDEDOR: {
    titulo: 'Paquete agotado',
    cuerpo:
      'Se agotaron los envíos de tu paquete prepago. Recarga para seguir enviando.',
  },
  PAQUETE_AUTORIZADO_VENDEDOR: {
    titulo: 'Pago de paquete autorizado',
    cuerpo:
      'El admin confirmó tu pago. Tu paquete de {{1}} envíos por ${{2}} ya está activo.',
  },
  PAQUETE_RECHAZADO_VENDEDOR: {
    titulo: 'Pago de paquete rechazado',
    cuerpo:
      'El admin no aprobó el comprobante de tu paquete por ${{1}}. Motivo: {{2}}.',
  },

  // ── Depósitos a vendedores ─────────────────────────────
  DEPOSITO_REGISTRADO_VENDEDOR: {
    titulo: 'Depósito registrado',
    cuerpo:
      'Se te depositó ${{1}} por {{2}} paquete(s). Revisa el comprobante en la app.',
  },
} as const satisfies Record<string, Plantilla>;

export type ClavePlantilla = keyof typeof PLANTILLAS_ES;

/**
 * Renderiza una plantilla aplicando los parámetros posicionalmente.
 * Los marcadores son `{{1}}`, `{{2}}`, etc.
 */
export function renderizarPlantilla(
  clave: ClavePlantilla,
  params: Array<string | number> = [],
): Plantilla {
  const base = PLANTILLAS_ES[clave];
  return {
    titulo: aplicar(base.titulo, params),
    cuerpo: aplicar(base.cuerpo, params),
  };
}

function aplicar(texto: string, params: Array<string | number>): string {
  return texto.replace(/\{\{(\d+)\}\}/g, (_, n) => {
    const idx = Number(n) - 1;
    return idx >= 0 && idx < params.length ? String(params[idx]) : '';
  });
}
