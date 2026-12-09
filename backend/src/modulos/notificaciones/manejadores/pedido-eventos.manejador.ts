import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventosDominio } from '../../../eventos/eventos-dominio.js';
import { PedidoActualizadoEvento } from '../../../eventos/pedido-actualizado.evento.js';
import { PedidoEstadoCambiadoEvento } from '../../../eventos/pedido-estado-cambiado.evento.js';
import { PedidoRepartidorReasignadoEvento } from '../../../eventos/pedido-repartidor-reasignado.evento.js';
import { PrismaServicio } from '../../../prisma/prisma.servicio.js';
import { NotificacionesServicio } from '../notificaciones.servicio.js';
import { ClavePlantilla, renderizarPlantilla } from '../plantillas/es.js';
import {
  detalleNotificacion,
  referenciaPaquete,
} from '../plantillas/referencia-paquete.js';

interface PedidoConDestinatarios {
  id: string;
  codigoSeguimiento: string;
  nombreCliente: string;
  estado: string;
  motivoFallo: string | null;
  motivoCancelado: string | null;
  vendedor: { usuario: { id: string } };
  repartidorRecogida: { usuario: { id: string } } | null;
  repartidorEntrega: { usuario: { id: string } } | null;
}

@Injectable()
export class PedidoEventosManejador {
  private readonly logger = new Logger(PedidoEventosManejador.name);

  constructor(
    private readonly notif: NotificacionesServicio,
    private readonly prisma: PrismaServicio,
  ) {}

  // Avisos de proceso al VENDEDOR. Solo recibe los que le exigen saber o
  // hacer algo:
  //   · EN_REPARTO (y su variante «reintentando» si viene de FALLIDO)
  //   · ENTREGADO
  //   · FALLIDO
  //   · DEVUELTO
  // No se le avisa al crear, asignar, recoger, llegar al punto de
  // intercambio ni cancelar (la cancelación la hace él mismo o el admin).
  // Los avisos a repartidores y administradores no cambian.

  @OnEvent(EventosDominio.PedidoEstadoCambiado, { async: true })
  async alCambiarEstado(evento: PedidoEstadoCambiadoEvento): Promise<void> {
    if (evento.silencioso) {
      this.logger.debug(
        `Cambio de estado silencioso ${evento.desde} -> ${evento.hacia} para pedido ${evento.pedidoId} (sin notificaciones)`,
      );
      return;
    }
    const pedido = await this.cargarPedido(evento.pedidoId);
    if (!pedido) return;
    const cs = pedido.codigoSeguimiento;
    const datosPedido = { pedidoId: pedido.id, codigoSeguimiento: cs };
    // Al vendedor se le nombra el paquete por su destinatario («para María
    // López»); el código queda como respaldo. Repartidores y admins siguen
    // viendo el código, que es su identificador operativo.
    const paquete = referenciaPaquete(pedido);
    const motivoFallo = detalleNotificacion(pedido.motivoFallo);

    // Nota: las notificaciones al CLIENTE FINAL por cambios de estado se
    // eliminaron deliberadamente. El unico contacto automatico al cliente es
    // la conversacion de ConfirmacionEntregaModulo, que arranca al pasar a
    // RECOGIDO. Aqui solo notificamos a vendedor, repartidor y admin.
    switch (evento.hacia) {
      case 'ASIGNADO':
        // Sin aviso al vendedor.
        if (pedido.repartidorRecogida) {
          await this.enviarPlantilla(
            'PEDIDO_ASIGNADO_REPARTIDOR',
            pedido.repartidorRecogida.usuario.id,
            ['PUSH'],
            [cs],
            datosPedido,
          );
        }
        break;

      case 'RECOGIDO':
        // Sin aviso al vendedor. El contacto al cliente en RECOGIDO lo maneja
        // ConfirmacionEntregaModulo.
        break;

      case 'EN_TRANSITO':
        // Sin notificacion al cliente.
        break;

      case 'EN_REPARTO': {
        const esReintento = evento.desde === 'FALLIDO';
        const claveVendedor: ClavePlantilla = esReintento
          ? 'PEDIDO_REINTENTANDO_VENDEDOR'
          : 'PEDIDO_EN_REPARTO_VENDEDOR';
        await this.enviarPlantilla(
          claveVendedor,
          pedido.vendedor.usuario.id,
          ['PUSH'],
          [paquete],
          datosPedido,
        );
        break;
      }

      case 'ENTREGADO':
        await this.enviarPlantilla(
          'PEDIDO_ENTREGADO_VENDEDOR',
          pedido.vendedor.usuario.id,
          ['PUSH', 'EMAIL'],
          [paquete],
          datosPedido,
        );
        // Sin notificacion al cliente (ni WhatsApp ni email).
        break;

      case 'FALLIDO':
        await this.enviarPlantilla(
          'PEDIDO_FALLIDO_VENDEDOR',
          pedido.vendedor.usuario.id,
          ['PUSH'],
          [paquete, motivoFallo],
          datosPedido,
        );
        await this.enviarAdmins(
          'PEDIDO_FALLIDO_ADMIN',
          ['PUSH'],
          [cs, motivoFallo],
          datosPedido,
        );
        break;

      case 'CANCELADO':
        // Sin aviso al vendedor.
        if (pedido.repartidorRecogida) {
          await this.enviarPlantilla(
            'PEDIDO_CANCELADO_REPARTIDOR',
            pedido.repartidorRecogida.usuario.id,
            ['PUSH'],
            [cs],
            datosPedido,
          );
        }
        break;

      case 'EN_PUNTO_INTERCAMBIO':
        // Sin aviso al vendedor.
        break;

      case 'DEVUELTO':
        await this.enviarPlantilla(
          'PEDIDO_DEVUELTO_VENDEDOR',
          pedido.vendedor.usuario.id,
          ['PUSH', 'EMAIL'],
          [paquete],
          datosPedido,
        );
        break;

      default:
        break;
    }
  }

  @OnEvent(EventosDominio.PedidoActualizado, { async: true })
  async alActualizar(evento: PedidoActualizadoEvento): Promise<void> {
    if (evento.cambios.length === 0) return;
    const pedido = await this.cargarPedido(evento.pedidoId);
    if (!pedido) return;

    const cs = pedido.codigoSeguimiento;
    const cambiosStr = evento.cambios.join(', ');
    const datos = {
      pedidoId: pedido.id,
      codigoSeguimiento: cs,
      cambios: cambiosStr,
    };

    const usuariosNotificados = new Set<string>();

    if (pedido.repartidorRecogida) {
      await this.enviarPlantilla(
        'PEDIDO_ACTUALIZADO_REPARTIDOR',
        pedido.repartidorRecogida.usuario.id,
        ['PUSH'],
        [cs, cambiosStr],
        datos,
      );
      usuariosNotificados.add(pedido.repartidorRecogida.usuario.id);
    }
    if (
      pedido.repartidorEntrega &&
      !usuariosNotificados.has(pedido.repartidorEntrega.usuario.id)
    ) {
      await this.enviarPlantilla(
        'PEDIDO_ACTUALIZADO_REPARTIDOR',
        pedido.repartidorEntrega.usuario.id,
        ['PUSH'],
        [cs, cambiosStr],
        datos,
      );
    }
  }

  @OnEvent(EventosDominio.PedidoRepartidorReasignado, { async: true })
  async alReasignarRepartidor(
    evento: PedidoRepartidorReasignadoEvento,
  ): Promise<void> {
    const pedido = await this.cargarPedido(evento.pedidoId);
    if (!pedido) return;
    const cs = pedido.codigoSeguimiento;
    const datos = { pedidoId: pedido.id, codigoSeguimiento: cs };

    const nuevo = await this.prisma.perfilRepartidor.findUnique({
      where: { id: evento.nuevoRepartidorId },
      select: { usuario: { select: { id: true } } },
    });
    if (nuevo) {
      const clave: ClavePlantilla =
        evento.lado === 'recogida'
          ? 'PEDIDO_ASIGNADO_REPARTIDOR'
          : 'PEDIDO_REPARTO_ASIGNADO_REPARTIDOR';
      await this.enviarPlantilla(
        clave,
        nuevo.usuario.id,
        ['PUSH'],
        [cs],
        datos,
      );
    }

    if (evento.anteriorRepartidorId) {
      const anterior = await this.prisma.perfilRepartidor.findUnique({
        where: { id: evento.anteriorRepartidorId },
        select: { usuario: { select: { id: true } } },
      });
      if (anterior) {
        await this.enviarPlantilla(
          'PEDIDO_DESASIGNADO_REPARTIDOR',
          anterior.usuario.id,
          ['PUSH'],
          [cs],
          datos,
        );
      }
    }
  }

  // ──────────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────────

  private async cargarPedido(
    pedidoId: string,
  ): Promise<PedidoConDestinatarios | null> {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: {
        id: true,
        codigoSeguimiento: true,
        nombreCliente: true,
        estado: true,
        motivoFallo: true,
        motivoCancelado: true,
        vendedor: { select: { usuario: { select: { id: true } } } },
        repartidorRecogida: { select: { usuario: { select: { id: true } } } },
        repartidorEntrega: { select: { usuario: { select: { id: true } } } },
      },
    });
    return pedido;
  }

  private async enviarPlantilla(
    clave: ClavePlantilla,
    usuarioId: string | null,
    canales: ('PUSH' | 'WHATSAPP' | 'EMAIL')[],
    params: Array<string | number>,
    datosExtra: Record<string, unknown> = {},
  ): Promise<void> {
    const { titulo, cuerpo } = renderizarPlantilla(clave, params);
    await this.notif.enviarMulticanal(usuarioId, canales, titulo, cuerpo, {
      plantillaClave: clave,
      ...datosExtra,
    });
  }

  private async enviarAdmins(
    clave: ClavePlantilla,
    canales: ('PUSH' | 'WHATSAPP' | 'EMAIL')[],
    params: Array<string | number>,
    datosExtra: Record<string, unknown> = {},
  ): Promise<void> {
    const admins = await this.prisma.usuario.findMany({
      where: { rol: 'ADMIN', estado: 'ACTIVO' },
      select: { id: true },
    });
    for (const admin of admins) {
      await this.enviarPlantilla(clave, admin.id, canales, params, datosExtra);
    }
  }
}
