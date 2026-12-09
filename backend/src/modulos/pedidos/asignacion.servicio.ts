import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EventosDominio } from '../../eventos/eventos-dominio.js';
import { PedidoEstadoCambiadoEvento } from '../../eventos/pedido-estado-cambiado.evento.js';
import { PedidoRepartidorReasignadoEvento } from '../../eventos/pedido-repartidor-reasignado.evento.js';
import type { Usuario } from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { AsignarMultipleEntregaDto } from './dto/asignar-multiple-entrega.dto.js';
import { AsignarMultiplePedidosDto } from './dto/asignar-multiple-pedidos.dto.js';
import { AsignarPedidoDto } from './dto/asignar-pedido.dto.js';
import { PedidoMaquinaEstados } from './maquina-estados/pedido-maquina-estados.js';

const CAPACIDAD_MAX = 15;
const ESTADOS_ACTIVOS: Array<
  | 'ASIGNADO'
  | 'RECOGIDO'
  | 'EN_TRANSITO'
  | 'EN_PUNTO_INTERCAMBIO'
  | 'EN_REPARTO'
> = [
  'ASIGNADO',
  'RECOGIDO',
  'EN_TRANSITO',
  'EN_PUNTO_INTERCAMBIO',
  'EN_REPARTO',
];

@Injectable()
export class AsignacionServicio {
  constructor(
    private readonly prisma: PrismaServicio,
    private readonly eventos: EventEmitter2,
  ) {}

  /**
   * Selecciona el mejor repartidor de la zona origen:
   *   - habilitado en la zona, con usuario activo y `disponible = true`
   *   - carga activa < 15 pedidos
   *   - menor carga primero, desempate por calificación descendente
   */
  async asignar(
    pedidoId: string,
    actorId: string,
    silencioso: boolean = false,
  ) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    if (pedido.estado !== 'PENDIENTE_ASIGNACION') {
      return {
        asignado: false,
        motivo: 'Pedido no está en PENDIENTE_ASIGNACION',
      };
    }
    if (!pedido.zonaOrigenId) {
      return { asignado: false, motivo: 'Pedido sin zona de origen' };
    }

    // Mejor repartidor de la zona origen (disponible, con capacidad).
    const elegido = await this.mejorRiderDisponible(pedido.zonaOrigenId);
    if (!elegido) {
      return { asignado: false, motivo: 'Sin repartidores con capacidad' };
    }

    PedidoMaquinaEstados.validarTransicion(pedido.estado, 'ASIGNADO');

    const actualizado = await this.prisma.$transaction(async (tx) => {
      const p = await tx.pedido.update({
        where: { id: pedidoId },
        data: { estado: 'ASIGNADO', repartidorRecogidaId: elegido.id },
      });
      await tx.eventoPedido.create({
        data: {
          pedidoId,
          estado: 'ASIGNADO',
          actorId,
          notas: `Asignado automáticamente (carga=${elegido.carga})`,
        },
      });
      return p;
    });

    this.eventos.emit(
      EventosDominio.PedidoEstadoCambiado,
      new PedidoEstadoCambiadoEvento(
        pedidoId,
        'PENDIENTE_ASIGNACION',
        'ASIGNADO',
        actorId,
        new Date(),
        silencioso,
      ),
    );

    return {
      asignado: true,
      repartidorId: elegido.id,
      carga: Number(elegido.carga),
      pedido: actualizado,
    };
  }

  /**
   * Mejor repartidor de la zona dada: menor carga activa (< CAPACIDAD_MAX),
   * desempate por calificación descendente. Devuelve el candidato elegido o
   * null si ninguno tiene capacidad.
   *
   * Solo son candidatos los repartidores que cumplen TODO esto:
   *   - están vinculados a la zona y habilitados en ella (`zr.activo`);
   *   - su usuario está `ACTIVO` (no inactivo ni suspendido);
   *   - se marcaron como `disponible`.
   */
  private async mejorRiderDisponible(
    zonaId: string,
  ): Promise<{ id: string; calificacion: number; carga: bigint } | null> {
    const candidatos = await this.prisma.$queryRawUnsafe<
      Array<{ id: string; calificacion: number; carga: bigint }>
    >(
      `SELECT pr.id, pr.calificacion,
              (SELECT COUNT(*)
                 FROM pedidos p
                 WHERE (p."repartidorRecogidaId" = pr.id OR p."repartidorEntregaId" = pr.id)
                   AND p.estado IN ('ASIGNADO','RECOGIDO','EN_TRANSITO','EN_PUNTO_INTERCAMBIO','EN_REPARTO')
              ) AS carga
       FROM perfiles_repartidor pr
       INNER JOIN zonas_repartidor zr ON zr."repartidorId" = pr.id
       INNER JOIN usuarios u ON u.id = pr."usuarioId"
       WHERE zr."zonaId" = $1
         AND zr.activo = true
         AND u.estado = 'ACTIVO'
         AND pr.disponible = true
       ORDER BY carga ASC, pr.calificacion DESC
       LIMIT 10`,
      zonaId,
    );
    return candidatos.find((c) => Number(c.carga) < CAPACIDAD_MAX) ?? null;
  }

  /**
   * Pre-asigna el rider de ENTREGA al crear el pedido, usando la zona de
   * destino. Silencioso: NO transiciona estado ni emite eventos/notificaciones
   * (decisión de producto). Best-effort: devuelve { asignado:false } si no hay
   * zona de destino, ya tiene rider de entrega, o no hay rider con capacidad.
   */
  async asignarEntregaAuto(pedidoId: string) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
    });
    if (!pedido) return { asignado: false, motivo: 'Pedido no encontrado' };
    if (!pedido.zonaDestinoId) {
      return { asignado: false, motivo: 'Pedido sin zona de destino' };
    }
    if (pedido.repartidorEntregaId) {
      return { asignado: false, motivo: 'Ya tiene rider de entrega' };
    }

    const elegido = await this.mejorRiderDisponible(pedido.zonaDestinoId);
    if (!elegido) {
      return {
        asignado: false,
        motivo: 'Sin repartidores de entrega con capacidad',
      };
    }

    await this.prisma.pedido.update({
      where: { id: pedidoId },
      data: { repartidorEntregaId: elegido.id },
    });
    return { asignado: true, repartidorId: elegido.id };
  }

  async asignarManual(
    usuario: Usuario,
    pedidoId: string,
    dto: AsignarPedidoDto,
  ) {
    if (!dto.repartidorRecogidaId && !dto.repartidorEntregaId) {
      throw new BadRequestException(
        'Debe indicar repartidorRecogidaId o repartidorEntregaId',
      );
    }
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const ids = [
      ...new Set(
        [dto.repartidorRecogidaId, dto.repartidorEntregaId].filter(
          Boolean,
        ) as string[],
      ),
    ];
    const existentes = await this.prisma.perfilRepartidor.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    if (existentes.length !== ids.length) {
      throw new BadRequestException('Algún repartidor no existe');
    }

    let transicionar = false;
    const datos: Record<string, unknown> = {};
    if (dto.repartidorRecogidaId)
      datos.repartidorRecogidaId = dto.repartidorRecogidaId;
    if (dto.repartidorEntregaId)
      datos.repartidorEntregaId = dto.repartidorEntregaId;

    if (pedido.estado === 'PENDIENTE_ASIGNACION' && dto.repartidorRecogidaId) {
      PedidoMaquinaEstados.validarTransicion(pedido.estado, 'ASIGNADO');
      datos.estado = 'ASIGNADO';
      transicionar = true;
    }

    // Capturamos los repartidores anteriores ANTES del update para poder
    // detectar y notificar reasignaciones (cambio sin transitar el estado).
    const anteriorRecogidaId = pedido.repartidorRecogidaId;
    const anteriorEntregaId = pedido.repartidorEntregaId;

    const actualizado = await this.prisma.$transaction(async (tx) => {
      const p = await tx.pedido.update({
        where: { id: pedidoId },
        data: datos,
      });
      if (transicionar) {
        await tx.eventoPedido.create({
          data: {
            pedidoId,
            estado: 'ASIGNADO',
            actorId: usuario.id,
            notas: `Asignado manualmente por admin`,
          },
        });
      }
      return p;
    });

    if (transicionar) {
      // La transicion PENDIENTE_ASIGNACION -> ASIGNADO ya cubre la notificacion
      // al rider de recogida via PedidoEstadoCambiado, no emitimos reasignacion
      // para evitar doble push.
      this.eventos.emit(
        EventosDominio.PedidoEstadoCambiado,
        new PedidoEstadoCambiadoEvento(
          pedidoId,
          'PENDIENTE_ASIGNACION',
          'ASIGNADO',
          usuario.id,
          new Date(),
        ),
      );
    } else {
      // Reasignacion sin cambio de estado: notificar al rider nuevo y al
      // anterior (si lo habia) por cada lado donde haya cambio efectivo.
      if (
        dto.repartidorRecogidaId &&
        dto.repartidorRecogidaId !== anteriorRecogidaId
      ) {
        this.eventos.emit(
          EventosDominio.PedidoRepartidorReasignado,
          new PedidoRepartidorReasignadoEvento(
            pedidoId,
            'recogida',
            anteriorRecogidaId,
            dto.repartidorRecogidaId,
            usuario.id,
          ),
        );
      }
      if (
        dto.repartidorEntregaId &&
        dto.repartidorEntregaId !== anteriorEntregaId
      ) {
        this.eventos.emit(
          EventosDominio.PedidoRepartidorReasignado,
          new PedidoRepartidorReasignadoEvento(
            pedidoId,
            'entrega',
            anteriorEntregaId,
            dto.repartidorEntregaId,
            usuario.id,
          ),
        );
      }
    }
    return actualizado;
  }

  async asignarMultiple(usuario: Usuario, dto: AsignarMultiplePedidosDto) {
    let asignados = 0;
    const fallidos: Array<{ pedidoId: string; motivo: string }> = [];
    for (const pedidoId of dto.pedidoIds) {
      try {
        await this.asignarManual(usuario, pedidoId, {
          repartidorRecogidaId: dto.repartidorRecogidaId,
          repartidorEntregaId: dto.repartidorEntregaId,
        });
        asignados++;
      } catch (e) {
        const motivo =
          e instanceof Error ? e.message : 'Error desconocido al asignar';
        fallidos.push({ pedidoId, motivo });
      }
    }
    return { asignados, fallidos };
  }

  /**
   * Asigna en lote el rider de entrega a pedidos en EN_PUNTO_INTERCAMBIO.
   * Valida que el rider pertenezca a la zona de destino de cada pedido.
   * Permite reasignación silenciosa: si el pedido ya tenía repartidorEntregaId,
   * emite PedidoRepartidorReasignado para notificar al anterior y al nuevo.
   * No transiciona el estado: el pedido sigue EN_PUNTO_INTERCAMBIO hasta que
   * el rider asignado ejecute tomarEntrega.
   */
  async asignarMultipleEntrega(
    usuario: Usuario,
    dto: AsignarMultipleEntregaDto,
  ) {
    const rider = await this.prisma.perfilRepartidor.findUnique({
      where: { id: dto.repartidorEntregaId },
      select: { id: true },
    });
    if (!rider) {
      throw new BadRequestException('Repartidor de entrega no existe');
    }

    const zonasDelRider = await this.prisma.zonaRepartidor.findMany({
      where: { repartidorId: dto.repartidorEntregaId },
      select: { zonaId: true },
    });
    const zonasIds = new Set(zonasDelRider.map((z) => z.zonaId));

    let asignados = 0;
    const fallidos: Array<{ pedidoId: string; motivo: string }> = [];

    for (const pedidoId of dto.pedidoIds) {
      try {
        const pedido = await this.prisma.pedido.findUnique({
          where: { id: pedidoId },
        });
        if (!pedido) {
          throw new Error('Pedido no encontrado');
        }
        if (pedido.estado !== 'EN_PUNTO_INTERCAMBIO') {
          throw new Error(
            `Pedido no está en EN_PUNTO_INTERCAMBIO (estado actual: ${pedido.estado})`,
          );
        }
        if (!pedido.zonaDestinoId) {
          throw new Error('Pedido sin zona de destino');
        }
        if (!zonasIds.has(pedido.zonaDestinoId)) {
          throw new Error(
            'Repartidor no pertenece a la zona de destino del pedido',
          );
        }

        const anteriorEntregaId = pedido.repartidorEntregaId;
        if (anteriorEntregaId === dto.repartidorEntregaId) {
          asignados++;
          continue;
        }

        await this.prisma.pedido.update({
          where: { id: pedidoId },
          data: { repartidorEntregaId: dto.repartidorEntregaId },
        });

        this.eventos.emit(
          EventosDominio.PedidoRepartidorReasignado,
          new PedidoRepartidorReasignadoEvento(
            pedidoId,
            'entrega',
            anteriorEntregaId,
            dto.repartidorEntregaId,
            usuario.id,
          ),
        );

        asignados++;
      } catch (e) {
        const motivo =
          e instanceof Error ? e.message : 'Error desconocido al asignar';
        fallidos.push({ pedidoId, motivo });
      }
    }

    return { asignados, fallidos };
  }

  async asignarAutomaticoBatch(actorId: string) {
    const pendientes = await this.prisma.pedido.findMany({
      where: { estado: 'PENDIENTE_ASIGNACION' },
      select: { id: true },
    });
    let asignados = 0;
    const pendientesFinales: string[] = [];
    for (const p of pendientes) {
      const resultado = await this.asignar(p.id, actorId);
      if (resultado.asignado) asignados++;
      else pendientesFinales.push(p.id);
    }
    return {
      procesados: pendientes.length,
      asignados,
      pendientes: pendientesFinales.length,
    };
  }
}
