/**
 * Avisos que el repartidor envía al vendedor antes de recoger en un local:
 * «Voy en camino» y «Ya llegué». Aquí vive la regla contra repeticiones, sin
 * acceso a datos, para poder probarla sola.
 *
 * El límite es por repartidor y parada (vendedor + local):
 * - «Voy en camino»: una vez cada 30 minutos.
 * - «Ya llegué»: mínimo 3 minutos entre avisos y máximo 3 al día.
 */

export const TIPOS_AVISO_RECOGIDA = ['EN_CAMINO', 'LLEGUE'] as const;
export type TipoAvisoRecogida = (typeof TIPOS_AVISO_RECOGIDA)[number];

/** Valor de `TipoEventoPedido` con que cada aviso queda en el historial. */
export const TIPO_EVENTO_DE_AVISO = {
  EN_CAMINO: 'AVISO_EN_CAMINO',
  LLEGUE: 'AVISO_LLEGADA',
} as const satisfies Record<TipoAvisoRecogida, string>;

/** Texto del aviso en el historial del paquete. */
export const NOTA_EVENTO_DE_AVISO: Record<TipoAvisoRecogida, string> = {
  EN_CAMINO: 'El repartidor avisó que va en camino al local.',
  LLEGUE: 'El repartidor avisó que ya llegó al local y espera afuera.',
};

interface LimiteAviso {
  /** Minutos que deben pasar entre dos avisos del mismo tipo. */
  esperaMinutos: number;
  /** Avisos permitidos por día (hora de El Salvador); `null` = sin tope. */
  maximoPorDia: number | null;
}

export const LIMITES_AVISO_RECOGIDA: Record<TipoAvisoRecogida, LimiteAviso> = {
  EN_CAMINO: { esperaMinutos: 30, maximoPorDia: null },
  LLEGUE: { esperaMinutos: 3, maximoPorDia: 3 },
};

export type ResultadoLimiteAviso =
  | {
      permitido: true;
      /** Cuándo podrá repetirse; `null` si ya no quedan avisos hoy. */
      proximoPermitidoEn: Date | null;
      /** Avisos que quedan hoy después de este; `null` si no hay tope. */
      restantesHoy: number | null;
    }
  | {
      permitido: false;
      motivo: 'ESPERA' | 'MAXIMO_DIARIO';
      /** Cuándo podrá intentarse de nuevo; `null` = hasta mañana. */
      reintentarEn: Date | null;
    };

/**
 * Decide si el repartidor puede enviar ahora un aviso de `tipo` a la parada.
 *
 * @param avisosPrevios instantes de los avisos anteriores del mismo tipo, del
 *   mismo repartidor a la misma parada (en cualquier orden).
 * @param inicioDelDia inicio del día en curso en hora de El Salvador.
 */
export function evaluarLimiteAviso(
  tipo: TipoAvisoRecogida,
  avisosPrevios: Date[],
  ahora: Date,
  inicioDelDia: Date,
): ResultadoLimiteAviso {
  const { esperaMinutos, maximoPorDia } = LIMITES_AVISO_RECOGIDA[tipo];
  const esperaMs = esperaMinutos * 60_000;
  const deHoy = avisosPrevios.filter(
    (instante) => instante.getTime() >= inicioDelDia.getTime(),
  ).length;

  if (maximoPorDia !== null && deHoy >= maximoPorDia) {
    return { permitido: false, motivo: 'MAXIMO_DIARIO', reintentarEn: null };
  }

  const ultimo = avisosPrevios.reduce<number | null>(
    (maximo, instante) =>
      maximo === null || instante.getTime() > maximo
        ? instante.getTime()
        : maximo,
    null,
  );
  if (ultimo !== null && ahora.getTime() - ultimo < esperaMs) {
    return {
      permitido: false,
      motivo: 'ESPERA',
      reintentarEn: new Date(ultimo + esperaMs),
    };
  }

  const restantesHoy = maximoPorDia === null ? null : maximoPorDia - deHoy - 1;
  return {
    permitido: true,
    proximoPermitidoEn:
      restantesHoy === 0 ? null : new Date(ahora.getTime() + esperaMs),
    restantesHoy,
  };
}

/** Mensaje para el repartidor cuando el aviso se rechaza por el límite. */
export function mensajeLimiteAviso(
  tipo: TipoAvisoRecogida,
  resultado: Extract<ResultadoLimiteAviso, { permitido: false }>,
  ahora: Date,
): string {
  if (resultado.motivo === 'MAXIMO_DIARIO') {
    const maximo = LIMITES_AVISO_RECOGIDA[tipo].maximoPorDia;
    return `Ya avisaste ${maximo} veces que llegaste a este local hoy. Si el vendedor no sale, llámalo.`;
  }
  const faltanMs = (resultado.reintentarEn?.getTime() ?? 0) - ahora.getTime();
  const minutos = Math.max(1, Math.ceil(faltanMs / 60_000));
  const hecho =
    tipo === 'EN_CAMINO'
      ? 'Ya avisaste que vas en camino'
      : 'Ya avisaste que llegaste';
  return `${hecho}. Podrás repetirlo en ${minutos} min.`;
}

/** «1 paquete» / «3 paquetes». */
export function cantidadDePaquetes(cantidad: number): string {
  return cantidad === 1 ? '1 paquete' : `${cantidad} paquetes`;
}
