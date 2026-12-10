import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { PerfilRepartidor } from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import {
  limiteRecogidasProgramadas,
  rangoDelDiaElSalvador,
} from '../../comun/utiles/fechas.js';
import {
  CANAL_ANDROID_LLEGADA_REPARTIDOR,
  SONIDO_LLEGADA_REPARTIDOR,
} from '../notificaciones/canales/mensaje-push.js';
import { NotificacionesServicio } from '../notificaciones/notificaciones.servicio.js';
import {
  ClavePlantilla,
  renderizarPlantilla,
} from '../notificaciones/plantillas/es.js';
import { noEntregarHoy } from '../coordinacion-entrega/fechas-entrega.js';
import { conTotalesDeCobro } from '../pedidos/cobros-pedido.js';
import { ActualizarUbicacionDto } from './dto/actualizar-ubicacion.dto.js';
import {
  LIMITES_AVISO_RECOGIDA,
  NOTA_EVENTO_DE_AVISO,
  TIPO_EVENTO_DE_AVISO,
  cantidadDePaquetes,
  evaluarLimiteAviso,
  mensajeLimiteAviso,
} from './avisos-recogida.js';
import { AvisoRecogidaDto } from './dto/aviso-recogida.dto.js';
import { CrearPerfilRepartidorDto } from './dto/crear-perfil-repartidor.dto.js';

export const EVENTO_UBICACION = 'repartidor.ubicacion_actualizada';

export interface EventoUbicacion {
  repartidorId: string;
  lat: number;
  lng: number;
  ts: Date;
}

/**
 * Días de anticipación con que una recogida programada aparece en la lista
 * del repartidor. Con 1, el pedido programado para mañana ya se ve hoy: es
 * como venía operando el negocio (los pedidos creados después de la hora de
 * corte se recogen a menudo la víspera). Con 0 solo se verían los del día.
 */
export const DIAS_ANTICIPACION_RECOGIDA = 1;

type TipoListaRepartidor =
  | 'todos'
  | 'recogidas-pendientes'
  | 'entregas-pendientes'
  | 'activos-en-curso';

@Injectable()
export class RepartidoresServicio {
  constructor(
    private readonly prisma: PrismaServicio,
    private readonly eventos: EventEmitter2,
    private readonly notif: NotificacionesServicio,
  ) {}

  async crearPerfil(
    usuarioId: string,
    dto: CrearPerfilRepartidorDto,
    tx?: any,
  ): Promise<PerfilRepartidor> {
    const client = tx ?? this.prisma;

    if (dto.zonaIds && dto.zonaIds.length > 0) {
      const existentes = await client.zona.findMany({
        where: { id: { in: dto.zonaIds } },
        select: { id: true },
      });
      if (existentes.length !== dto.zonaIds.length) {
        throw new BadRequestException('Alguna zonaId no existe');
      }
      if (dto.zonaPrimariaId && !dto.zonaIds.includes(dto.zonaPrimariaId)) {
        throw new BadRequestException('zonaPrimariaId debe estar en zonaIds');
      }
    }

    const perfil = await client.perfilRepartidor.create({
      data: {
        usuarioId,
        tipoVehiculo: dto.tipoVehiculo,
        placa: dto.placa ?? null,
        documentoIdentidad: dto.documentoIdentidad,
        telefonoEmergencia: dto.telefonoEmergencia ?? null,
      },
    });

    if (dto.zonaIds && dto.zonaIds.length > 0) {
      for (const zonaId of dto.zonaIds) {
        await client.zonaRepartidor.create({
          data: {
            repartidorId: perfil.id,
            zonaId,
            esPrimaria: dto.zonaPrimariaId === zonaId,
          },
        });
      }
    }

    return perfil;
  }

  async listar() {
    const repartidores = await this.prisma.perfilRepartidor.findMany({
      include: {
        usuario: true,
        zonas: {
          include: {
            zona: { select: { id: true, codigo: true, nombre: true } },
          },
        },
      },
      orderBy: { creadoEn: 'desc' },
    });
    return repartidores.map((r) => ({
      id: r.id,
      usuarioId: r.usuarioId,
      nombreCompleto: r.usuario.nombreCompleto,
      email: r.usuario.email,
      estado: r.usuario.estado,
      tipoVehiculo: r.tipoVehiculo,
      placa: r.placa,
      disponible: r.disponible,
      calificacion: r.calificacion,
      totalEntregas: r.totalEntregas,
      ultimaUbicacionEn: r.ultimaUbicacionEn,
      zonas: r.zonas.map((z) => ({
        id: z.zona.id,
        codigo: z.zona.codigo,
        nombre: z.zona.nombre,
        esPrimaria: z.esPrimaria,
        activo: z.activo,
      })),
    }));
  }

  async obtenerPorIdAdmin(id: string) {
    const r = await this.prisma.perfilRepartidor.findUnique({
      where: { id },
      include: {
        usuario: true,
        zonas: {
          include: {
            zona: { select: { id: true, codigo: true, nombre: true } },
          },
        },
      },
    });
    if (!r) throw new NotFoundException('Repartidor no encontrado');
    return r;
  }

  async desempeno(id: string) {
    const r = await this.obtenerPorIdAdmin(id);
    // Fase 3 — tasaExito real a partir de pedidos finalizados (no cancelados)
    // que el rider participó (recogida o entrega).
    const [entregados, fallidosODevueltos, activos] = await Promise.all([
      this.prisma.pedido.count({
        where: {
          estado: 'ENTREGADO',
          OR: [{ repartidorRecogidaId: id }, { repartidorEntregaId: id }],
        },
      }),
      this.prisma.pedido.count({
        where: {
          estado: { in: ['FALLIDO', 'DEVUELTO'] },
          OR: [{ repartidorRecogidaId: id }, { repartidorEntregaId: id }],
        },
      }),
      this.prisma.pedido.count({
        where: {
          estado: {
            in: [
              'ASIGNADO',
              'RECOGIDO',
              'EN_TRANSITO',
              'EN_PUNTO_INTERCAMBIO',
              'EN_REPARTO',
            ],
          },
          OR: [{ repartidorRecogidaId: id }, { repartidorEntregaId: id }],
        },
      }),
    ]);
    const finalizados = entregados + fallidosODevueltos;
    const tasaExito =
      finalizados === 0 ? null : Number((entregados / finalizados).toFixed(4));
    return {
      id: r.id,
      nombreCompleto: r.usuario.nombreCompleto,
      totalEntregas: r.totalEntregas,
      calificacion: r.calificacion,
      entregados,
      fallidosODevueltos,
      activos,
      tasaExito,
      disponible: r.disponible,
    };
  }

  async ubicacion(id: string) {
    const r = await this.prisma.perfilRepartidor.findUnique({
      where: { id },
      select: {
        id: true,
        latitudActual: true,
        longitudActual: true,
        ultimaUbicacionEn: true,
      },
    });
    if (!r) throw new NotFoundException('Repartidor no encontrado');
    return r;
  }

  private async perfilDeUsuario(usuarioId: string): Promise<PerfilRepartidor> {
    const perfil = await this.prisma.perfilRepartidor.findUnique({
      where: { usuarioId },
    });
    if (!perfil) {
      throw new NotFoundException(
        'El usuario autenticado no tiene PerfilRepartidor',
      );
    }
    return perfil;
  }

  async obtenerYo(usuarioId: string) {
    const perfil = await this.perfilDeUsuario(usuarioId);
    const zonas = await this.prisma.zonaRepartidor.findMany({
      where: { repartidorId: perfil.id },
      include: { zona: { select: { id: true, codigo: true, nombre: true } } },
    });
    return {
      ...perfil,
      zonas: zonas.map((z) => ({ ...z.zona, esPrimaria: z.esPrimaria })),
    };
  }

  async cambiarDisponibilidad(usuarioId: string, disponible: boolean) {
    const perfil = await this.perfilDeUsuario(usuarioId);
    return this.prisma.perfilRepartidor.update({
      where: { id: perfil.id },
      data: { disponible },
    });
  }

  /**
   * Pedidos del repartidor, cada uno con `totalACobrarRecogida` y
   * `totalACobrarEntrega`: la app muestra esos montos y no calcula. También
   * con `noEntregarHoy`: `true` si el destinatario pidió recibirlo otro día
   * (el paquete no entra en la ruta de hoy).
   */
  async pedidosDeRepartidor(usuarioId: string, tipo: TipoListaRepartidor) {
    const pedidos = await this.consultarPedidosDeRepartidor(usuarioId, tipo);
    return pedidos.map((pedido) => ({
      ...conTotalesDeCobro(pedido),
      noEntregarHoy: noEntregarHoy(pedido.entregaReprogramadaPara),
    }));
  }

  private async consultarPedidosDeRepartidor(
    usuarioId: string,
    tipo: TipoListaRepartidor,
  ) {
    const perfil = await this.perfilDeUsuario(usuarioId);
    if (tipo === 'recogidas-pendientes') {
      // Día en curso, anteriores y los programados hasta
      // DIAS_ANTICIPACION_RECOGIDA días después: el resto queda oculto.
      const fin = limiteRecogidasProgramadas(DIAS_ANTICIPACION_RECOGIDA);
      return this.prisma.pedido.findMany({
        where: {
          repartidorRecogidaId: perfil.id,
          estado: 'ASIGNADO',
          programadoPara: { lte: fin },
        },
        include: {
          vendedor: { select: { id: true, nombreNegocio: true } },
          local: { select: { id: true, nombre: true } },
        },
        orderBy: [
          { vendedorId: 'asc' },
          { localId: 'asc' },
          { creadoEn: 'asc' },
        ],
      });
    }
    if (tipo === 'entregas-pendientes') {
      return this.prisma.pedido.findMany({
        where: { repartidorEntregaId: perfil.id, estado: 'EN_REPARTO' },
        orderBy: { creadoEn: 'asc' },
      });
    }
    if (tipo === 'activos-en-curso') {
      return this.prisma.pedido.findMany({
        where: {
          repartidorRecogidaId: perfil.id,
          estado: { in: ['RECOGIDO', 'EN_TRANSITO', 'EN_PUNTO_INTERCAMBIO'] },
        },
        include: {
          vendedor: { select: { id: true, nombreNegocio: true } },
          local: { select: { id: true, nombre: true } },
        },
        orderBy: [{ vendedorId: 'asc' }, { recogidoEn: 'asc' }],
      });
    }
    return this.prisma.pedido.findMany({
      where: {
        OR: [
          { repartidorRecogidaId: perfil.id },
          { repartidorEntregaId: perfil.id },
        ],
      },
      orderBy: { creadoEn: 'desc' },
      take: 50,
    });
  }

  async actualizarUbicacion(usuarioId: string, dto: ActualizarUbicacionDto) {
    const perfil = await this.perfilDeUsuario(usuarioId);
    const actualizado = await this.prisma.perfilRepartidor.update({
      where: { id: perfil.id },
      data: {
        latitudActual: dto.latitud,
        longitudActual: dto.longitud,
        ultimaUbicacionEn: new Date(),
      },
    });

    const evento: EventoUbicacion = {
      repartidorId: perfil.id,
      lat: dto.latitud,
      lng: dto.longitud,
      ts: actualizado.ultimaUbicacionEn ?? new Date(),
    };
    this.eventos.emit(EVENTO_UBICACION, evento);

    return {
      id: actualizado.id,
      latitud: actualizado.latitudActual,
      longitud: actualizado.longitudActual,
      ultimaUbicacionEn: actualizado.ultimaUbicacionEn,
    };
  }

  /**
   * Aviso del repartidor al vendedor antes de recoger en un local: «Voy en
   * camino» (`EN_CAMINO`) o «Ya llegué» (`LLEGUE`, que suena como alarma en la
   * app del vendedor). No cambia el estado de ningún pedido.
   *
   * Vale para toda la **parada**: los pedidos por recoger de ese repartidor
   * en el mismo vendedor y local. Envía una sola notificación y deja un evento
   * en el historial de cada paquete. El límite contra repeticiones se aplica
   * aquí, por repartidor y parada (regla en `avisos-recogida.ts`).
   */
  async avisarRecogida(usuarioId: string, dto: AvisoRecogidaDto) {
    const perfil = await this.perfilDeUsuario(usuarioId);
    const [pedido, perfilConUsuario] = await Promise.all([
      this.prisma.pedido.findUnique({
        where: { id: dto.pedidoId },
        select: {
          id: true,
          codigoSeguimiento: true,
          estado: true,
          repartidorRecogidaId: true,
          vendedorId: true,
          localId: true,
          local: { select: { id: true, nombre: true } },
          vendedor: {
            select: {
              id: true,
              usuario: { select: { id: true } },
              _count: { select: { locales: { where: { activo: true } } } },
            },
          },
        },
      }),
      this.prisma.perfilRepartidor.findUnique({
        where: { id: perfil.id },
        select: { usuario: { select: { nombreCompleto: true } } },
      }),
    ]);
    if (!pedido) {
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    }
    if (pedido.repartidorRecogidaId !== perfil.id) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_NO_ASIGNADO_A_ESTE_RIDER',
      });
    }
    if (pedido.estado !== 'ASIGNADO') {
      throw new ConflictException({
        codigo: 'PEDIDO_ESTADO_INVALIDO',
        mensaje: `El pedido debe estar en estado ASIGNADO (actual: ${pedido.estado}).`,
      });
    }

    const ahora = new Date();
    const { inicio: inicioDelDia } = rangoDelDiaElSalvador(ahora);
    const esperaMs = LIMITES_AVISO_RECOGIDA[dto.tipo].esperaMinutos * 60_000;
    // Hacen falta los avisos de hoy (tope diario) y los de la última ventana
    // de espera, aunque sean de ayer (aviso cerca de la medianoche).
    const desde = new Date(
      Math.min(inicioDelDia.getTime(), ahora.getTime() - esperaMs),
    );
    const tipoEvento = TIPO_EVENTO_DE_AVISO[dto.tipo];
    const parada = { vendedorId: pedido.vendedorId, localId: pedido.localId };
    const finVentana = limiteRecogidasProgramadas(DIAS_ANTICIPACION_RECOGIDA);
    const notas = dto.notas
      ? `${NOTA_EVENTO_DE_AVISO[dto.tipo]} Nota: ${dto.notas}`
      : NOTA_EVENTO_DE_AVISO[dto.tipo];

    const { cantidad, limite } = await this.prisma.$transaction(async (tx) => {
      // Serializa los avisos de un repartidor a una misma parada: dos toques
      // simultáneos no pueden saltarse el límite.
      const candado = `aviso-recogida:${perfil.id}:${parada.vendedorId}:${parada.localId ?? '-'}:${dto.tipo}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candado}))`;

      // Un aviso deja un evento por paquete, todos con el mismo instante:
      // los instantes distintos son los avisos enviados.
      const previos = await tx.eventoPedido.findMany({
        where: {
          tipo: tipoEvento,
          actorId: usuarioId,
          creadoEn: { gte: desde },
          pedido: parada,
        },
        select: { creadoEn: true },
        distinct: ['creadoEn'],
      });
      const limite = evaluarLimiteAviso(
        dto.tipo,
        previos.map((evento) => evento.creadoEn),
        ahora,
        inicioDelDia,
      );
      if (!limite.permitido) {
        throw new HttpException(
          {
            codigo: 'AVISO_RECOGIDA_LIMITE',
            mensaje: mensajeLimiteAviso(dto.tipo, limite, ahora),
            tipo: dto.tipo,
            motivo: limite.motivo,
            reintentarEn: limite.reintentarEn,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      // La parada: lo que el repartidor ve agrupado en su lista de recogidas.
      const pedidosDeLaParada = await tx.pedido.findMany({
        where: {
          repartidorRecogidaId: perfil.id,
          estado: 'ASIGNADO',
          ...parada,
          OR: [{ programadoPara: { lte: finVentana } }, { id: pedido.id }],
        },
        select: { id: true },
      });
      await tx.eventoPedido.createMany({
        data: pedidosDeLaParada.map((p) => ({
          pedidoId: p.id,
          estado: 'ASIGNADO' as const,
          tipo: tipoEvento,
          actorId: usuarioId,
          latitud: dto.latitud ?? null,
          longitud: dto.longitud ?? null,
          notas,
          creadoEn: ahora,
        })),
      });
      return { cantidad: pedidosDeLaParada.length, limite };
    });

    const esLlegada = dto.tipo === 'LLEGUE';
    const nombreRider =
      perfilConUsuario?.usuario.nombreCompleto ?? 'Tu repartidor';
    const clave: ClavePlantilla = esLlegada
      ? 'PEDIDO_RIDER_EN_TIENDA_VENDEDOR'
      : 'PEDIDO_RIDER_EN_CAMINO_VENDEDOR';
    // Con varios locales el vendedor necesita saber de cuál se trata.
    const lugar =
      pedido.local && pedido.vendedor._count.locales > 1
        ? `tu local «${pedido.local.nombre}»`
        : 'tu local';
    const { titulo, cuerpo } = renderizarPlantilla(clave, [
      nombreRider,
      lugar,
      cantidadDePaquetes(cantidad),
    ]);
    const notificacion = await this.notif.enviar({
      usuarioId: pedido.vendedor.usuario.id,
      canal: 'PUSH',
      titulo,
      cuerpo,
      // Ya tiene su propio límite: la alarma no debe perderse por la cuota.
      omitirCuota: true,
      datos: {
        plantillaClave: clave,
        pedidoId: pedido.id,
        codigoSeguimiento: pedido.codigoSeguimiento,
        tipo: esLlegada ? 'RIDER_EN_TIENDA' : 'RIDER_EN_CAMINO',
        cantidadPaquetes: cantidad,
        repartidorId: perfil.id,
        repartidorNombre: nombreRider,
        ...(pedido.local
          ? { localId: pedido.local.id, nombreLocal: pedido.local.nombre }
          : {}),
        ...(dto.latitud != null ? { latitud: dto.latitud } : {}),
        ...(dto.longitud != null ? { longitud: dto.longitud } : {}),
        ...(dto.notas ? { notas: dto.notas } : {}),
        // «Ya llegué» suena como alarma: canal de Android y sonido propios.
        ...(esLlegada
          ? {
              canalAndroid: CANAL_ANDROID_LLEGADA_REPARTIDOR,
              sonido: SONIDO_LLEGADA_REPARTIDOR,
            }
          : {}),
      },
    });

    return {
      tipo: dto.tipo,
      pedidoId: pedido.id,
      vendedorId: pedido.vendedor.id,
      pedidos: cantidad,
      notificacionId: notificacion.id,
      estadoNotificacion: notificacion.estado,
      proximoPermitidoEn: limite.proximoPermitidoEn,
      restantesHoy: limite.restantesHoy,
    };
  }
}
