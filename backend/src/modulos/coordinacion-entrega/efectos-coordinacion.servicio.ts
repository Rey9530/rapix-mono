import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventosDominio } from '../../eventos/eventos-dominio.js';
import { PedidoActualizadoEvento } from '../../eventos/pedido-actualizado.evento.js';
import type { EstadoPedido } from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { NotificacionesServicio } from '../notificaciones/notificaciones.servicio.js';
import {
  renderizarPlantilla,
  type ClavePlantilla,
} from '../notificaciones/plantillas/es.js';
import {
  detalleNotificacion,
  limpiarTextoNotificacion,
  LONGITUD_MAXIMA_NOMBRE,
} from '../notificaciones/plantillas/referencia-paquete.js';
import { GeoServicio } from '../zonas/geo.servicio.js';
import { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import {
  describirEntrega,
  diaAFechaBd,
  type Franja,
} from './fechas-entrega.js';
import { TelegramServicio } from './telegram/telegram.servicio.js';
import { textoAvisoEscalada } from './telegram/texto-aviso-escalada.js';

/** Notas que ve el repartidor en el detalle del pedido. */
export const NOTA_RIDER = {
  CONFIRMADA: 'Confirmó por WhatsApp que puede recibir hoy',
  SIN_RESPUESTA: 'No se logró confirmar; llama antes de ir',
  NO_CONTACTABLE: 'No se le pudo escribir por WhatsApp; llama antes de ir',
  ESCALADA: 'Coordinación pendiente con un agente; llama antes de ir',
  BAJA: 'Pidió no recibir mensajes de WhatsApp; llama antes de ir',
} as const;

/** Motivo de la escalada, en palabras, para el aviso al administrador. */
export const MOTIVO_ESCALADA_LEGIBLE: Record<string, string> = {
  PIDE_PERSONA: 'pidió hablar con una persona',
  NO_ENTENDIDO: 'no se entendió su respuesta',
  FUERA_DE_COBERTURA: 'compartió una ubicación fuera de cobertura',
  OTRA_ZONA: 'compartió una ubicación en otra zona',
  UBICACION_NO_LEIDA: 'no se pudo leer la ubicación que envió',
  FECHA_NO_VALIDA: 'pidió una fecha en la que no se puede entregar',
  DISTINGUE_PAQUETES: 'dio indicaciones distintas para cada paquete',
  RESPUESTA_TARDIA: 'respondió después de cerrada la coordinación',
  TOMADA_POR_AGENTE: 'un agente tomó la conversación',
  ERROR_INTERNO: 'hubo un error al atender su mensaje',
};

/** Estados en los que el pedido ya no espera entrega: no se tocan. */
const ESTADOS_SIN_ENTREGA_PENDIENTE: EstadoPedido[] = [
  'ENTREGADO',
  'CANCELADO',
  'FALLIDO',
  'DEVUELTO',
];

const PEDIDO_PENDIENTE = { estado: { notIn: ESTADOS_SIN_ENTREGA_PENDIENTE } };

/**
 * Lo que la coordinación cambia en los pedidos y a quién avisa. El bot nunca
 * cambia el estado de un pedido ni lo marca como fallido.
 */
@Injectable()
export class EfectosCoordinacionServicio {
  private readonly logger = new Logger(EfectosCoordinacionServicio.name);

  constructor(
    private readonly prisma: PrismaServicio,
    private readonly geo: GeoServicio,
    private readonly notificaciones: NotificacionesServicio,
    private readonly eventos: EventEmitter2,
    private readonly config: ConfigService,
    private readonly telegram: TelegramServicio,
    private readonly ajustes: AjustesCoordinacionServicio,
  ) {}

  /** Guarda la ubicación que compartió el destinatario. */
  async actualizarUbicacion(
    pedidoIds: string[],
    latitud: number,
    longitud: number,
  ): Promise<void> {
    const zona = await this.geo.resolverZona(latitud, longitud);
    await this.prisma.pedido.updateMany({
      where: { id: { in: pedidoIds }, ...PEDIDO_PENDIENTE },
      data: { latitudDestino: latitud, longitudDestino: longitud },
    });
    if (zona) {
      await this.prisma.pedido.updateMany({
        where: {
          id: { in: pedidoIds },
          zonaDestinoId: null,
          ...PEDIDO_PENDIENTE,
        },
        data: { zonaDestinoId: zona.id },
      });
    }
    for (const pedidoId of pedidoIds) {
      this.eventos.emit(
        EventosDominio.PedidoActualizado,
        new PedidoActualizadoEvento(pedidoId, ['ubicación de entrega'], null),
      );
    }
  }

  /** El destinatario puede recibir hoy: se avisa al vendedor. */
  async confirmar(pedidoIds: string[]): Promise<void> {
    const pedidos = await this.pendientes(pedidoIds);
    await this.prisma.pedido.updateMany({
      where: { id: { in: pedidos.map((p) => p.id) } },
      data: { entregaConfirmada: true, notaRider: NOTA_RIDER.CONFIRMADA },
    });
    for (const pedido of pedidos) {
      await this.avisar(
        'PEDIDO_DESTINATARIO_CONFIRMO_VENDEDOR',
        pedido.vendedor.usuario.id,
        [nombreOCodigo(pedido)],
        pedido,
      );
    }
  }

  /**
   * Deja la entrega para otro día. El paquete sale de la ruta de hoy y el
   * repartidor de entrega, si ya lo tiene asignado, recibe el aviso.
   */
  async reprogramar(
    pedidoIds: string[],
    dia: string,
    franja: Franja,
    resumen: string | null,
    actorId: string | null,
  ): Promise<void> {
    const pedidos = await this.pendientes(pedidoIds);
    const cuando = describirEntrega(dia, franja);
    for (const pedido of pedidos) {
      await this.prisma.$transaction([
        this.prisma.pedido.update({
          where: { id: pedido.id },
          data: {
            entregaReprogramadaPara: diaAFechaBd(dia),
            franjaEntrega: franja,
            notasCambioEntrega: resumen,
            entregaConfirmada: true,
            notaRider: `Entrega acordada para el ${cuando}`,
          },
        }),
        this.prisma.eventoPedido.create({
          data: {
            pedidoId: pedido.id,
            estado: pedido.estado,
            tipo: 'ENTREGA_REPROGRAMADA',
            actorId,
            notas: resumen
              ? `Entrega reprogramada para el ${cuando}. ${resumen}`
              : `Entrega reprogramada para el ${cuando}.`,
          },
        }),
      ]);
      await this.avisar(
        'PEDIDO_ENTREGA_REPROGRAMADA_REPARTIDOR',
        pedido.repartidorEntrega?.usuario.id ?? null,
        [pedido.codigoSeguimiento, cuando],
        pedido,
      );
    }
  }

  /** Quita la reprogramación: el paquete vuelve a la ruta normal. */
  async quitarReprogramacion(pedidoId: string, actorId: string): Promise<void> {
    const [pedido] = await this.pendientes([pedidoId]);
    if (!pedido) return;
    await this.prisma.$transaction([
      this.prisma.pedido.update({
        where: { id: pedidoId },
        data: {
          entregaReprogramadaPara: null,
          franjaEntrega: null,
          notasCambioEntrega: null,
          notaRider: null,
          entregaConfirmada: null,
        },
      }),
      this.prisma.eventoPedido.create({
        data: {
          pedidoId,
          estado: pedido.estado,
          tipo: 'ENTREGA_REPROGRAMADA',
          actorId,
          notas: 'Se quitó la reprogramación de la entrega.',
        },
      }),
    ]);
  }

  /**
   * Deja la nota para el repartidor cuando no se logró coordinar. Por defecto
   * respeta lo que ya esté resuelto (un pedido confirmado sigue confirmado).
   */
  async marcarSinConfirmar(
    pedidoIds: string[],
    nota: string,
    opciones: { forzar?: boolean } = {},
  ): Promise<void> {
    await this.prisma.pedido.updateMany({
      where: {
        id: { in: pedidoIds },
        ...PEDIDO_PENDIENTE,
        ...(opciones.forzar
          ? {}
          : {
              OR: [{ entregaConfirmada: null }, { entregaConfirmada: false }],
            }),
      },
      data: { entregaConfirmada: false, notaRider: nota },
    });
  }

  /**
   * Avisa a los administradores de que un hilo necesita a una persona: push a
   * cada uno y, si está encendido, un mensaje al grupo de Telegram del equipo.
   */
  async avisarEscalada(
    hiloId: string,
    pedidoIds: string[],
    motivo: string,
  ): Promise<void> {
    const primero = await this.prisma.pedido.findFirst({
      where: { id: { in: pedidoIds } },
      select: { id: true, codigoSeguimiento: true },
      orderBy: { creadoEn: 'asc' },
    });
    const admins = await this.prisma.usuario.findMany({
      where: { rol: 'ADMIN', estado: 'ACTIVO' },
      select: { id: true },
    });
    const { titulo, cuerpo } = renderizarPlantilla(
      'COORDINACION_ESCALADA_ADMIN',
      [
        primero?.codigoSeguimiento ?? 'sin código',
        detalleNotificacion(MOTIVO_ESCALADA_LEGIBLE[motivo] ?? motivo),
      ],
    );
    for (const admin of admins) {
      await this.enviarPush(admin.id, titulo, cuerpo, {
        plantillaClave: 'COORDINACION_ESCALADA_ADMIN',
        hiloId,
        pedidoId: primero?.id ?? null,
        codigoSeguimiento: primero?.codigoSeguimiento ?? null,
      });
    }
    // Sin esperar: un Telegram lento (hasta 5 s) no debe retrasar la respuesta
    // del bot al destinatario. `avisarPorTelegram` nunca lanza.
    void this.avisarPorTelegram(
      hiloId,
      primero?.codigoSeguimiento ?? 'sin código',
      motivo,
    );
  }

  /**
   * Aviso al grupo de Telegram. No se envía cuando un agente toma la
   * conversación (ya hay alguien atendiendo) ni con los avisos apagados desde
   * el panel. Un fallo se registra y no afecta a la escalada.
   */
  private async avisarPorTelegram(
    hiloId: string,
    codigoSeguimiento: string,
    motivo: string,
  ): Promise<void> {
    if (motivo === 'TOMADA_POR_AGENTE') return;
    try {
      if (!(await this.ajustes.generales()).telegramActivo) return;
      const texto = textoAvisoEscalada({
        codigoSeguimiento,
        motivo: MOTIVO_ESCALADA_LEGIBLE[motivo] ?? motivo,
        urlPanel: this.config.get<string>('URL_PANEL_ADMIN') ?? '',
        hiloId,
      });
      await this.telegram.enviarAlEquipo(texto, 'escalada', { hiloId });
    } catch (error) {
      this.logger.error(
        `No se pudo avisar por Telegram de la escalada del hilo ${hiloId}: ${(error as Error).message}`,
      );
    }
  }

  private pendientes(pedidoIds: string[]) {
    return this.prisma.pedido.findMany({
      where: { id: { in: pedidoIds }, ...PEDIDO_PENDIENTE },
      select: {
        id: true,
        codigoSeguimiento: true,
        nombreCliente: true,
        estado: true,
        vendedor: { select: { usuario: { select: { id: true } } } },
        repartidorEntrega: { select: { usuario: { select: { id: true } } } },
      },
    });
  }

  private async avisar(
    clave: ClavePlantilla,
    usuarioId: string | null,
    parametros: string[],
    pedido: { id: string; codigoSeguimiento: string },
  ): Promise<void> {
    if (!usuarioId) return;
    const { titulo, cuerpo } = renderizarPlantilla(clave, parametros);
    await this.enviarPush(usuarioId, titulo, cuerpo, {
      plantillaClave: clave,
      pedidoId: pedido.id,
      codigoSeguimiento: pedido.codigoSeguimiento,
    });
  }

  /** Un aviso que falla no debe tumbar la coordinación. */
  private async enviarPush(
    usuarioId: string,
    titulo: string,
    cuerpo: string,
    datos: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.notificaciones.enviar({
        usuarioId,
        canal: 'PUSH',
        titulo,
        cuerpo,
        datos,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo registrar el aviso ${String(datos.plantillaClave)}: ${(error as Error).message}`,
      );
    }
  }
}

/** «María López» o, si el pedido no tiene nombre, su código de seguimiento. */
function nombreOCodigo(pedido: {
  nombreCliente: string | null;
  codigoSeguimiento: string;
}): string {
  return (
    limpiarTextoNotificacion(pedido.nombreCliente, LONGITUD_MAXIMA_NOMBRE) ||
    pedido.codigoSeguimiento
  );
}
