import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RespuestaPaginada } from '../../comun/dto/respuesta-paginada.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';
import type {
  FiltrosCoordinacionDto,
  ReprogramarEntregaDto,
  ResolverCoordinacionDto,
} from './dto/coordinacion-entrega.dto.js';
import {
  EfectosCoordinacionServicio,
  NOTA_RIDER,
} from './efectos-coordinacion.servicio.js';
import { diaElSalvador, motivoFechaInvalida } from './fechas-entrega.js';
import { esEstadoAbierto } from './maquina-coordinacion.js';

const PEDIDO_DE_PAQUETE = {
  id: true,
  codigoSeguimiento: true,
  nombreCliente: true,
  estado: true,
  direccionDestino: true,
  entregaConfirmada: true,
  notaRider: true,
  entregaReprogramadaPara: true,
  franjaEntrega: true,
  notasCambioEntrega: true,
  vendedor: { select: { nombreNegocio: true } },
} satisfies Prisma.PedidoSelect;

/** Lo que el administrador ve y hace sobre las coordinaciones. */
@Injectable()
export class CoordinacionEntregaAdminServicio {
  constructor(
    private readonly prisma: PrismaServicio,
    private readonly coordinacion: CoordinacionEntregaServicio,
    private readonly efectos: EfectosCoordinacionServicio,
  ) {}

  /**
   * Hilos con el total por estado. Primero los que esperan a un agente, luego
   * los que siguen abiertos y al final los cerrados; dentro de cada grupo, el
   * más reciente arriba.
   */
  async listar(filtros: FiltrosCoordinacionDto) {
    const estado = filtros.estado ?? null;
    const where: Prisma.CoordinacionEntregaHiloWhereInput = estado
      ? { estado }
      : {};
    const orden = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM coordinacion_entrega_hilos
      WHERE (${estado}::text IS NULL OR estado::text = ${estado})
      ORDER BY (estado = 'ESCALADA') DESC, ("cerradoEn" IS NULL) DESC,
               "actualizadoEn" DESC, id
      LIMIT ${filtros.limite} OFFSET ${(filtros.pagina - 1) * filtros.limite}`;
    const posicion = new Map(orden.map((fila, indice) => [fila.id, indice]));
    const [sinOrden, total, porEstado] = await this.prisma.$transaction([
      this.prisma.coordinacionEntregaHilo.findMany({
        where: { id: { in: [...posicion.keys()] } },
        select: {
          id: true,
          telefono: true,
          nombreDestinatario: true,
          estado: true,
          motivoEscalada: true,
          ventanaHasta: true,
          cerradoEn: true,
          creadoEn: true,
          actualizadoEn: true,
          paquetes: {
            orderBy: { creadoEn: 'asc' },
            select: {
              pedido: { select: { id: true, codigoSeguimiento: true } },
            },
          },
          mensajes: {
            orderBy: { creadoEn: 'desc' },
            take: 1,
            select: { direccion: true, texto: true, creadoEn: true },
          },
        },
      }),
      this.prisma.coordinacionEntregaHilo.count({ where }),
      this.prisma.coordinacionEntregaHilo.groupBy({
        by: ['estado'],
        orderBy: { estado: 'asc' },
        _count: { _all: true },
      }),
    ]);
    const hilos = sinOrden.sort(
      (a, b) => posicion.get(a.id)! - posicion.get(b.id)!,
    );
    const ahora = new Date();
    const pagina = RespuestaPaginada.de(
      hilos.map(({ mensajes, paquetes, ...hilo }) => ({
        ...hilo,
        ventanaAbierta: ventanaAbierta(hilo.ventanaHasta, ahora),
        pedidos: paquetes.map((paquete) => paquete.pedido),
        ultimoMensaje: mensajes[0]
          ? { ...mensajes[0], texto: mensajes[0].texto.slice(0, 140) }
          : null,
      })),
      total,
      filtros.pagina,
      filtros.limite,
    );
    return {
      ...pagina,
      totalesPorEstado: Object.fromEntries(
        porEstado.map((fila) => [
          fila.estado,
          typeof fila._count === 'object' ? (fila._count._all ?? 0) : 0,
        ]),
      ),
    };
  }

  async detalle(hiloId: string) {
    const hilo = await this.prisma.coordinacionEntregaHilo.findUnique({
      where: { id: hiloId },
      select: {
        id: true,
        telefono: true,
        nombreDestinatario: true,
        estado: true,
        motivoEscalada: true,
        ventanaHasta: true,
        recordatorioEn: true,
        recordatorioEnviadoEn: true,
        cierreEn: true,
        cerradoEn: true,
        fechaPropuesta: true,
        franjaPropuesta: true,
        resumenCambio: true,
        creadoEn: true,
        actualizadoEn: true,
        paquetes: {
          orderBy: { creadoEn: 'asc' },
          select: { estado: true, pedido: { select: PEDIDO_DE_PAQUETE } },
        },
        mensajes: {
          orderBy: { creadoEn: 'asc' },
          select: {
            id: true,
            direccion: true,
            autor: true,
            tipo: true,
            texto: true,
            plantilla: true,
            latitud: true,
            longitud: true,
            waId: true,
            estadoEnvio: true,
            errorEnvio: true,
            intencion: true,
            agenteId: true,
            creadoEn: true,
          },
        },
      },
    });
    if (!hilo) throw new NotFoundException({ codigo: 'HILO_NO_ENCONTRADO' });
    const { paquetes, ...resto } = hilo;
    return {
      ...resto,
      ventanaAbierta: ventanaAbierta(hilo.ventanaHasta, new Date()),
      destinatarioDeBaja: await this.coordinacion.estaDeBaja(hilo.telefono),
      pedidos: paquetes.map(({ estado, pedido }) => ({
        ...pedido,
        estadoCoordinacion: estado,
      })),
    };
  }

  /** La conversación de un pedido, para verla desde su detalle. */
  async porPedido(pedidoId: string) {
    const paquete = await this.prisma.coordinacionEntregaPaquete.findUnique({
      where: { pedidoId },
      select: { hiloId: true },
    });
    if (!paquete)
      throw new NotFoundException({ codigo: 'PEDIDO_SIN_COORDINACION' });
    return this.detalle(paquete.hiloId);
  }

  /**
   * El agente escribe al destinatario. WhatsApp solo admite texto libre
   * dentro de las 24 horas siguientes al último mensaje de la persona. Si el
   * bot aún llevaba la conversación, el agente la toma.
   */
  async responder(hiloId: string, texto: string, agenteId: string) {
    const hilo = await this.prisma.coordinacionEntregaHilo.findUnique({
      where: { id: hiloId },
      select: { id: true, telefono: true, estado: true, ventanaHasta: true },
    });
    if (!hilo) throw new NotFoundException({ codigo: 'HILO_NO_ENCONTRADO' });
    if (!ventanaAbierta(hilo.ventanaHasta, new Date())) {
      throw new ConflictException({
        codigo: 'VENTANA_CERRADA',
        mensaje:
          'Solo se puede escribir dentro de las 24 horas siguientes al último mensaje del destinatario.',
      });
    }
    if (await this.coordinacion.estaDeBaja(hilo.telefono)) {
      throw new ConflictException({
        codigo: 'DESTINATARIO_DE_BAJA',
        mensaje: 'El destinatario pidió no recibir mensajes.',
      });
    }
    const clave = `agente:${randomUUID()}`;
    await this.coordinacion.enviarMensaje(
      hilo,
      { tipo: 'TEXTO', texto },
      clave,
      { autor: 'AGENTE', agenteId },
    );
    if (esEstadoAbierto(hilo.estado)) {
      const cargado = await this.coordinacion.cargar(hiloId);
      await this.prisma.$transaction([
        this.prisma.coordinacionEntregaHilo.update({
          where: { id: hiloId },
          data: {
            estado: 'ESCALADA',
            motivoEscalada: 'TOMADA_POR_AGENTE',
            recordatorioEn: null,
            cierreEn: null,
          },
        }),
        this.prisma.coordinacionEntregaPaquete.updateMany({
          where: { hiloId },
          data: { estado: 'ESCALADA' },
        }),
      ]);
      await this.efectos.marcarSinConfirmar(
        cargado.paquetes.map((paquete) => paquete.pedidoId),
        NOTA_RIDER.ESCALADA,
      );
    }
    return this.prisma.coordinacionEntregaMensaje.findUniqueOrThrow({
      where: { claveIdempotencia: clave },
      select: {
        id: true,
        autor: true,
        tipo: true,
        texto: true,
        estadoEnvio: true,
        errorEnvio: true,
        creadoEn: true,
      },
    });
  }

  /** El agente da por terminada una coordinación que sigue abierta. */
  async resolver(
    hiloId: string,
    dto: ResolverCoordinacionDto,
    agenteId: string,
  ) {
    const existe = await this.prisma.coordinacionEntregaHilo.findUnique({
      where: { id: hiloId },
      select: { cerradoEn: true },
    });
    if (!existe) throw new NotFoundException({ codigo: 'HILO_NO_ENCONTRADO' });
    if (existe.cerradoEn)
      throw new ConflictException({ codigo: 'HILO_YA_CERRADO' });
    if (dto.resultado === 'REPROGRAMADA') validarDia(dto.dia!);

    const tomado = await this.coordinacion.conCandado(hiloId, async () => {
      const hilo = await this.coordinacion.cargar(hiloId);
      if (hilo.cerradoEn)
        throw new ConflictException({ codigo: 'HILO_YA_CERRADO' });
      const pedidos = hilo.paquetes.map((paquete) => paquete.pedidoId);
      if (dto.resultado === 'CONFIRMADA') {
        await this.efectos.confirmar(pedidos);
      } else if (dto.resultado === 'REPROGRAMADA') {
        await this.efectos.reprogramar(
          pedidos,
          dto.dia!,
          dto.franja!,
          dto.notas || null,
          agenteId,
        );
      } else {
        await this.efectos.marcarSinConfirmar(
          pedidos,
          NOTA_RIDER.SIN_RESPUESTA,
          { forzar: true },
        );
      }
      await this.coordinacion.cerrar(hiloId, dto.resultado);
    });
    if (!tomado) {
      throw new ConflictException({
        codigo: 'HILO_OCUPADO',
        mensaje:
          'El hilo se está atendiendo en este momento. Intenta de nuevo.',
      });
    }
    return this.detalle(hiloId);
  }

  /** Reprogramación manual de un pedido, con o sin conversación. */
  async reprogramarPedido(
    pedidoId: string,
    dto: ReprogramarEntregaDto,
    actorId: string,
  ) {
    await this.exigirPedidoPorEntregar(pedidoId);
    validarDia(dto.dia);
    await this.efectos.reprogramar(
      [pedidoId],
      dto.dia,
      dto.franja,
      dto.notas || null,
      actorId,
    );
    return this.reprogramacionDe(pedidoId);
  }

  async quitarReprogramacion(pedidoId: string, actorId: string) {
    const pedido = await this.exigirPedidoPorEntregar(pedidoId);
    if (!pedido.entregaReprogramadaPara)
      throw new ConflictException({ codigo: 'PEDIDO_SIN_REPROGRAMACION' });
    await this.efectos.quitarReprogramacion(pedidoId, actorId);
    return this.reprogramacionDe(pedidoId);
  }

  private async exigirPedidoPorEntregar(pedidoId: string) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: { estado: true, entregaReprogramadaPara: true },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    if (
      ['ENTREGADO', 'CANCELADO', 'FALLIDO', 'DEVUELTO'].includes(pedido.estado)
    )
      throw new ConflictException({
        codigo: 'PEDIDO_SIN_ENTREGA_PENDIENTE',
        mensaje: 'El pedido ya no tiene una entrega pendiente.',
      });
    return pedido;
  }

  private reprogramacionDe(pedidoId: string) {
    return this.prisma.pedido.findUniqueOrThrow({
      where: { id: pedidoId },
      select: {
        id: true,
        codigoSeguimiento: true,
        entregaReprogramadaPara: true,
        franjaEntrega: true,
        notasCambioEntrega: true,
        entregaConfirmada: true,
        notaRider: true,
      },
    });
  }

  // ── Bajas ─────────────────────────────────────────────────────────────────

  listarBajas() {
    return this.prisma.bajaWhatsapp.findMany({
      where: { activa: true },
      orderBy: { registradaEn: 'desc' },
      take: 500,
      select: { id: true, telefono: true, registradaEn: true },
    });
  }

  /** Solo cuando la persona pide expresamente volver a recibir mensajes. */
  async revertirBaja(bajaId: string, adminId: string) {
    const { count } = await this.prisma.bajaWhatsapp.updateMany({
      where: { id: bajaId, activa: true },
      data: { activa: false, revertidaEn: new Date(), revertidaPorId: adminId },
    });
    if (count === 0)
      throw new NotFoundException({ codigo: 'BAJA_NO_ENCONTRADA' });
    return { id: bajaId, activa: false };
  }

  // ── Consentimiento del vendedor ───────────────────────────────────────────

  async consentimientoDeVendedor(usuarioId: string) {
    const perfil = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId },
      select: { contactoWhatsappAutorizadoEn: true },
    });
    if (!perfil)
      throw new NotFoundException({ codigo: 'PERFIL_VENDEDOR_NO_ENCONTRADO' });
    return {
      autorizado: perfil.contactoWhatsappAutorizadoEn !== null,
      autorizadoEn: perfil.contactoWhatsappAutorizadoEn,
    };
  }

  async declararConsentimiento(usuarioId: string, autorizado: boolean) {
    const actual = await this.consentimientoDeVendedor(usuarioId);
    // Repetir la declaración no cambia la fecha en que se hizo.
    if (actual.autorizado === autorizado) return actual;
    await this.prisma.perfilVendedor.update({
      where: { usuarioId },
      data: { contactoWhatsappAutorizadoEn: autorizado ? new Date() : null },
    });
    return this.consentimientoDeVendedor(usuarioId);
  }
}

function ventanaAbierta(ventanaHasta: Date | null, ahora: Date): boolean {
  return ventanaHasta !== null && ventanaHasta > ahora;
}

/**
 * El administrador puede acordar una fecha más lejana que el bot, pero no
 * una pasada ni un domingo.
 */
function validarDia(dia: string): void {
  const motivo = motivoFechaInvalida(dia, diaElSalvador());
  if (motivo && motivo !== 'LEJANA') {
    throw new BadRequestException({
      codigo: 'FECHA_NO_VALIDA',
      motivo,
      mensaje: {
        FORMATO: 'La fecha no existe.',
        NO_FUTURA: 'La fecha debe ser posterior a hoy.',
        DOMINGO: 'Los domingos no se hacen entregas.',
      }[motivo],
    });
  }
}
