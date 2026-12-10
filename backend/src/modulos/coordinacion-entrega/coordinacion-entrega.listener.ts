import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventosDominio } from '../../eventos/eventos-dominio.js';
import { PedidoEstadoCambiadoEvento } from '../../eventos/pedido-estado-cambiado.evento.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';

@Injectable()
export class CoordinacionEntregaListener {
  private readonly logger = new Logger(CoordinacionEntregaListener.name);

  constructor(private readonly servicio: CoordinacionEntregaServicio) {}

  /** Al recoger el paquete se escribe al destinatario. */
  @OnEvent(EventosDominio.PedidoEstadoCambiado, { async: true })
  async alCambiarEstadoPedido(
    evento: PedidoEstadoCambiadoEvento,
  ): Promise<void> {
    if (evento.hacia !== 'RECOGIDO' || !this.servicio.activo) return;
    try {
      const resultado = await this.servicio.iniciarParaPedido(evento.pedidoId);
      this.logger.log(
        `Coordinación del pedido ${evento.pedidoId}: ${resultado}.`,
      );
    } catch (error) {
      this.logger.error(
        `Fallo iniciando la coordinación del pedido ${evento.pedidoId}: ${(error as Error).message}`,
      );
    }
  }
}
