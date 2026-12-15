import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RespuestaPaginada } from '../../comun/dto/respuesta-paginada.js';
import { interpretarFechaNegocio } from '../../comun/utiles/fechas.js';
import { EventosDominio } from '../../eventos/eventos-dominio.js';
import { PaqueteAgotadoEvento } from '../../eventos/paquete-agotado.evento.js';
import { PedidoActualizadoEvento } from '../../eventos/pedido-actualizado.evento.js';
import { PedidoCreadoEvento } from '../../eventos/pedido-creado.evento.js';
import { PedidoEstadoCambiadoEvento } from '../../eventos/pedido-estado-cambiado.evento.js';
import type {
  EstadoPedido,
  Pedido,
  PerfilRepartidor,
  Prisma,
  Usuario,
} from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { ArchivosServicio } from '../archivos/archivos.servicio.js';
import { BilleteraServicio } from '../billetera/billetera.servicio.js';
import { PaqueteAgotadoException } from '../paquetes-recargados/excepciones/paquete-agotado.excepcion.js';
import { FacturacionServicio } from '../paquetes-recargados/facturacion.servicio.js';
import { GeoServicio } from '../zonas/geo.servicio.js';
import { AsignacionServicio } from './asignacion.servicio.js';
import { CodigoSeguimientoServicio } from './codigo-seguimiento.servicio.js';
import { GoogleMapsServicio } from './google-maps.servicio.js';
import { noEntregarHoy } from '../coordinacion-entrega/fechas-entrega.js';
import {
  conTotalesDeCobro,
  errorDeValorPaquete,
  montoContraEntregaDesdeValorPaquete,
  totalACobrarEntrega,
  totalACobrarRecogida,
} from './cobros-pedido.js';
import {
  filtroListadoPedidos,
  type AlcanceListadoPedidos,
} from './filtro-listado-pedidos.js';
import { ActualizarPedidoDto } from './dto/actualizar-pedido.dto.js';
import { CancelarPedidoDto } from './dto/cancelar-pedido.dto.js';
import { LocalesServicio } from '../locales/locales.servicio.js';
import { ContextoVendedorDto } from './dto/contexto-vendedor.dto.js';
import { CrearPedidoDto } from './dto/crear-pedido.dto.js';
import { FiltrosPedidoDto } from './dto/filtros-pedido.dto.js';
import {
  DevolverPedidoDto,
  EnTransitoPedidoDto,
  EntregarPedidoDto,
  FallarPedidoDto,
  LlegarIntercambioPedidoDto,
  RecogerPedidoDto,
  ReintentarPedidoDto,
  TomarEntregaPedidoDto,
} from './dto/transiciones-rider.dto.js';
import { PedidoMaquinaEstados } from './maquina-estados/pedido-maquina-estados.js';

// Re-exports retro-compatibles. La verdad vive en `src/eventos/`.
export const EVENTO_PEDIDO_CREADO = EventosDominio.PedidoCreado;
export const EVENTO_PEDIDO_ESTADO_CAMBIADO =
  EventosDominio.PedidoEstadoCambiado;

@Injectable()
export class PedidosServicio {
  private readonly logger = new Logger(PedidosServicio.name);

  constructor(
    private readonly prisma: PrismaServicio,
    private readonly geo: GeoServicio,
    private readonly codigoSvc: CodigoSeguimientoServicio,
    private readonly archivos: ArchivosServicio,
    private readonly facturacion: FacturacionServicio,
    private readonly eventos: EventEmitter2,
    private readonly googleMaps: GoogleMapsServicio,
    private readonly billetera: BilleteraServicio,
    private readonly asignacion: AsignacionServicio,
    private readonly locales: LocalesServicio,
  ) {}

  // ──────────────────────────────────────────────────
  // Preview de facturación
  // ──────────────────────────────────────────────────

  async previewCostoEnvio(usuario: Usuario) {
    const perfil = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId: usuario.id },
      select: { id: true },
    });
    if (!perfil) {
      throw new BadRequestException({
        codigo: 'USUARIO_SIN_PERFIL',
        mensaje: 'El usuario autenticado no tiene PerfilVendedor.',
      });
    }
    return this.facturacion.previewParaVendedor(perfil.id);
  }

  // ──────────────────────────────────────────────────
  // Contexto de tienda del vendedor
  // ──────────────────────────────────────────────────
  //
  // El frontend de crear pedido usa este endpoint para no depender de
  // cache local (flutter_secure_storage) que puede estar stale tras un
  // cold start o registro reciente. Devuelve 200 siempre; si el usuario
  // VENDEDOR no tiene PerfilVendedor, `tieneUbicacion=false` indica al
  // cliente que debe pedir al usuario actualizar su perfil — esto es
  // intencionalmente distinto del 400 que lanza `previewCostoEnvio`.

  async obtenerContextoVendedor(
    usuario: Usuario,
  ): Promise<ContextoVendedorDto> {
    const perfil = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId: usuario.id },
    });
    if (!perfil) {
      return {
        tieneUbicacion: false,
        vendedorId: null,
        nombreNegocio: null,
        direccion: null,
        latitud: null,
        longitud: null,
        urlLogo: null,
        locales: [],
      };
    }
    // `direccion/latitud/longitud` siguen siendo las del local principal
    // (compatibilidad); la lista completa va en `locales`.
    const locales = await this.locales.listarDePerfil(perfil);
    return {
      tieneUbicacion: true,
      vendedorId: perfil.id,
      nombreNegocio: perfil.nombreNegocio,
      direccion: perfil.direccion,
      latitud: perfil.latitud,
      longitud: perfil.longitud,
      urlLogo: perfil.urlLogo,
      locales,
    };
  }

  // ──────────────────────────────────────────────────
  // Creación / CRUD ligero
  // ──────────────────────────────────────────────────

  async crear(
    usuario: Usuario,
    dto: CrearPedidoDto,
    foto?: { buffer: Buffer; mimetype: string; originalname: string },
  ): Promise<Pedido> {
    const perfilVendedor = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId: usuario.id },
    });
    if (!perfilVendedor) {
      throw new BadRequestException(
        'El usuario autenticado no tiene PerfilVendedor; un admin debe crearlo.',
      );
    }

    // El origen es siempre un local del vendedor: no se confía en la
    // dirección ni en las coordenadas que envíe el cliente.
    const local = await this.locales.resolverLocalDePedido(
      perfilVendedor,
      dto.localId,
    );

    // 3.4 — resolución automática de zonas
    const zonaOrigen = await this.geo.resolverZona(
      local.latitud,
      local.longitud,
    );
    if (!zonaOrigen) {
      throw new BadRequestException({
        codigo: 'PEDIDO_ZONA_INVALIDA_ORIGEN',
        mensaje: `El local «${local.nombre}» no está dentro de ninguna zona activa`,
      });
    }

    // Coordenadas de destino: prioridad lat/lng directos > urlMapasDestino > null.
    // Si el cliente solo tiene la dirección escrita, el pedido se crea sin
    // coordenadas y el admin/repartidor las asigna después.
    let latitudDestino: number | null = null;
    let longitudDestino: number | null = null;
    if (dto.latitudDestino != null && dto.longitudDestino != null) {
      latitudDestino = dto.latitudDestino;
      longitudDestino = dto.longitudDestino;
    } else if (dto.urlMapasDestino) {
      const coords = await this.googleMaps.resolverCoordenadas(
        dto.urlMapasDestino,
      );
      latitudDestino = coords.lat;
      longitudDestino = coords.lng;
    }

    let zonaDestinoId: string | null = null;
    if (latitudDestino != null && longitudDestino != null) {
      const zonaDestino = await this.geo.resolverZona(
        latitudDestino,
        longitudDestino,
      );
      if (!zonaDestino) {
        throw new BadRequestException({
          codigo: 'PEDIDO_ZONA_INVALIDA_DESTINO',
          mensaje: 'El destino no está dentro de ninguna zona activa',
        });
      }
      zonaDestinoId = zonaDestino.id;
    }

    const errorValor = errorDeValorPaquete(dto);
    if (errorValor) throw new BadRequestException(errorValor);
    if (
      dto.metodoPago === 'CONTRA_ENTREGA' &&
      dto.montoContraEntrega == null &&
      dto.valorPaquete == null
    ) {
      throw new BadRequestException(
        'montoContraEntrega o valorPaquete es requerido cuando metodoPago=CONTRA_ENTREGA',
      );
    }

    // Validar la foto ANTES de crear el pedido para no dejar registros huérfanos.
    if (foto) {
      this.archivos.validar(foto.buffer, foto.mimetype);
    }

    const codigoSeguimiento = await this.codigoSvc.generar();

    const resultado = await this.prisma.$transaction(async (tx) => {
      // 4.3 + 4.4 — resolver facturación y descontar paquete dentro de la transacción.
      const billing = await this.facturacion.resolveBilling(
        perfilVendedor.id,
        tx,
      );

      let agotado = false;
      if (billing.paqueteRecargadoId) {
        // updateMany condicional = lock atómico de fila vía UPDATE en PostgreSQL.
        const { count } = await tx.paqueteRecargado.updateMany({
          where: {
            id: billing.paqueteRecargadoId,
            enviosRestantes: { gt: 0 },
            estado: 'ACTIVO',
          },
          data: { enviosRestantes: { decrement: 1 } },
        });
        if (count === 0) throw new PaqueteAgotadoException();

        const tras = await tx.paqueteRecargado.findUnique({
          where: { id: billing.paqueteRecargadoId },
          select: { enviosRestantes: true },
        });
        if (tras?.enviosRestantes === 0) {
          await tx.paqueteRecargado.update({
            where: { id: billing.paqueteRecargadoId },
            data: { estado: 'AGOTADO' },
          });
          agotado = true;
        }
      }

      const creado = await tx.pedido.create({
        data: {
          codigoSeguimiento,
          vendedorId: perfilVendedor.id,
          nombreCliente: dto.nombreCliente,
          telefonoCliente: `+503${dto.telefonoCliente}`,
          emailCliente: dto.emailCliente ?? null,
          localId: local.id,
          direccionOrigen: local.direccion,
          latitudOrigen: local.latitud,
          longitudOrigen: local.longitud,
          zonaOrigenId: zonaOrigen.id,
          notasOrigen: dto.notasOrigen ?? null,
          direccionDestino: dto.direccionDestino,
          latitudDestino,
          longitudDestino,
          zonaDestinoId,
          notasDestino: dto.notasDestino ?? null,
          descripcionPaquete: dto.descripcionPaquete ?? null,
          pesoPaqueteKg: dto.pesoPaqueteKg ?? null,
          valorDeclarado: dto.valorDeclarado ?? null,
          metodoPago: dto.metodoPago,
          modoFacturacion: billing.modoFacturacion,
          costoEnvio: billing.costoEnvio,
          paqueteRecargadoId: billing.paqueteRecargadoId,
          // Con el valor del paquete, el cliente paga paquete + envío y el
          // vendedor recupera en el depósito el envío que pagó al recoger.
          // Se suma con la facturación real, resuelta en esta transacción.
          montoContraEntrega:
            dto.valorPaquete != null
              ? montoContraEntregaDesdeValorPaquete(dto.valorPaquete, billing)
              : (dto.montoContraEntrega ?? null),
          programadoPara: interpretarFechaNegocio(dto.programadoPara),
        },
      });

      await tx.eventoPedido.create({
        data: {
          pedidoId: creado.id,
          estado: creado.estado,
          actorId: usuario.id,
          notas: 'Pedido creado',
        },
      });

      return {
        pedido: creado,
        paqueteAgotadoId: agotado ? billing.paqueteRecargadoId : null,
      };
    });

    this.eventos.emit(
      EventosDominio.PedidoCreado,
      new PedidoCreadoEvento(
        resultado.pedido.id,
        resultado.pedido.codigoSeguimiento,
        resultado.pedido.vendedorId,
      ),
    );

    if (resultado.paqueteAgotadoId) {
      this.eventos.emit(
        EventosDominio.PaqueteAgotado,
        new PaqueteAgotadoEvento(
          resultado.paqueteAgotadoId,
          resultado.pedido.vendedorId,
        ),
      );
    }

    // Subir foto del paquete a MinIO (si fue enviada). Hacemos esto FUERA de la
    // transacción porque la subida puede tomar tiempo y MinIO está fuera del
    // contexto transaccional. Si la subida falla, el pedido ya está creado;
    // logueamos el error y devolvemos el pedido sin URL — la foto es opcional.
    if (foto) {
      try {
        const ext = mimeExt(foto.mimetype);
        const key = ArchivosServicio.armarKeyPaquete(resultado.pedido.id, ext);
        const { url } = await this.archivos.subir(
          foto.buffer,
          key,
          foto.mimetype,
        );
        await this.prisma.pedido.update({
          where: { id: resultado.pedido.id },
          data: { urlFotoPaquete: url },
        });
      } catch (error) {
        this.logger.warn(
          `Pedido ${resultado.pedido.id} creado pero la foto no pudo subirse: ${(error as Error).message}`,
        );
      }
    }

    // Auto-asignación al crear (best-effort: nunca debe romper la creación).
    // Recogida: rider de la zona ORIGEN -> transiciona a ASIGNADO. La
    // transición se emite como silenciosa para no enviar PUSH al vendedor ni
    // al rider en el alta del pedido (decisión de producto: el primer
    // contacto automático es en RECOGIDO / EN_REPARTO).
    // Entrega: si hay zona DESTINO, pre-asigna en silencio el rider de esa
    // zona (sin notificar a nadie). Si no hay rider con capacidad en alguna
    // zona, el pedido queda en PENDIENTE_ASIGNACION para asignación posterior.
    try {
      await this.asignacion.asignar(resultado.pedido.id, usuario.id, true);
      if (resultado.pedido.zonaDestinoId) {
        await this.asignacion.asignarEntregaAuto(resultado.pedido.id);
      }
    } catch (error) {
      this.logger.warn(
        `Auto-asignación falló para pedido ${resultado.pedido.id}: ${(error as Error).message}`,
      );
    }

    // Relectura para devolver estado y repartidores ya actualizados.
    const final = await this.prisma.pedido.findUnique({
      where: { id: resultado.pedido.id },
    });
    return final ?? resultado.pedido;
  }

  async listar(
    usuario: Usuario,
    filtros: FiltrosPedidoDto,
  ): Promise<RespuestaPaginada<Pedido>> {
    const alcance = await this.alcanceListado(usuario);
    if (!alcance)
      return RespuestaPaginada.de([], 0, filtros.pagina, filtros.limite);
    const where = filtroListadoPedidos(alcance, filtros);

    const skip = (filtros.pagina - 1) * filtros.limite;
    const [filas, total] = await Promise.all([
      this.prisma.pedido.findMany({
        where,
        skip,
        take: filtros.limite,
        orderBy: { creadoEn: 'desc' },
      }),
      this.prisma.pedido.count({ where }),
    ]);

    return RespuestaPaginada.de(filas, total, filtros.pagina, filtros.limite);
  }

  async obtenerPorId(usuario: Usuario, id: string) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id },
      include: {
        // Orden cronológico; el `id` desempata eventos del mismo instante para
        // que admin y apps muestren siempre la misma secuencia.
        eventos: { orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }] },
        comprobantes: true,
        local: { select: { id: true, nombre: true } },
        zonaOrigen: { select: { id: true, codigo: true, nombre: true } },
        zonaDestino: { select: { id: true, codigo: true, nombre: true } },
        repartidorRecogida: {
          select: { id: true, usuario: { select: { nombreCompleto: true } } },
        },
        repartidorEntrega: {
          select: { id: true, usuario: { select: { nombreCompleto: true } } },
        },
      },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    await this.garantizarVisibilidad(usuario, pedido);
    return {
      ...conTotalesDeCobro(pedido),
      noEntregarHoy: noEntregarHoy(pedido.entregaReprogramadaPara),
    };
  }

  async listarEventos(usuario: Usuario, id: string) {
    const pedido = await this.prisma.pedido.findUnique({ where: { id } });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    await this.garantizarVisibilidad(usuario, pedido);
    return this.prisma.eventoPedido.findMany({
      where: { pedidoId: id },
      orderBy: { creadoEn: 'asc' },
    });
  }

  async actualizar(usuario: Usuario, id: string, dto: ActualizarPedidoDto) {
    const pedido = await this.prisma.pedido.findUnique({ where: { id } });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const esAdmin = usuario.rol === 'ADMIN';
    // El ADMIN puede editar pedidos en estado terminal (corrección retroactiva);
    // el resto (VENDEDOR) sigue bloqueado.
    if (!esAdmin && PedidoMaquinaEstados.esTerminal(pedido.estado)) {
      throw new ConflictException({
        codigo: 'PEDIDO_NO_EDITABLE',
        mensaje: `Pedido en estado terminal no es editable (estado actual: ${pedido.estado})`,
      });
    }
    await this.garantizarEdicionVendedor(usuario, pedido);

    // Campos sensibles: solo ADMIN puede editarlos.
    const camposAdmin = [
      'estado',
      'repartidorRecogidaId',
      'repartidorEntregaId',
      'costoEnvio',
      'modoFacturacion',
    ] as const;
    if (!esAdmin && camposAdmin.some((c) => dto[c] !== undefined)) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_CAMPO_SOLO_ADMIN',
        mensaje:
          'Solo un ADMIN puede editar estado, repartidores, costoEnvio o modoFacturacion',
      });
    }

    // Validación cruzada metodoPago/montoContraEntrega — replica la regla de crear().
    const metodoEfectivo = dto.metodoPago ?? pedido.metodoPago;
    const errorValor = errorDeValorPaquete({
      metodoPago: metodoEfectivo,
      valorPaquete: dto.valorPaquete,
      montoContraEntrega: dto.montoContraEntrega,
    });
    if (errorValor) throw new BadRequestException(errorValor);
    // El valor del paquete se traduce aquí al monto contra entrega (paquete +
    // envío que el vendedor paga al recoger, según la facturación guardada en
    // el pedido); desde aquí el método trabaja solo con montoContraEntrega.
    if (dto.valorPaquete != null) {
      dto.montoContraEntrega = Number(
        montoContraEntregaDesdeValorPaquete(dto.valorPaquete, pedido),
      );
    }
    delete dto.valorPaquete;
    if (metodoEfectivo === 'CONTRA_ENTREGA') {
      const montoEfectivo = dto.montoContraEntrega ?? pedido.montoContraEntrega;
      if (montoEfectivo == null) {
        throw new BadRequestException({
          codigo: 'PEDIDO_MONTO_CONTRA_ENTREGA_REQUERIDO',
          mensaje:
            'montoContraEntrega es requerido cuando metodoPago=CONTRA_ENTREGA',
        });
      }
    }

    const cambios = this.detectarCambiosPedido(dto, pedido);
    if (cambios.length === 0) return pedido;

    // Las FKs escalares de repartidor no existen en PedidoUpdateInput: se manejan
    // aparte con connect/disconnect.
    const { repartidorRecogidaId, repartidorEntregaId, ...resto } = dto;
    const datos: Prisma.PedidoUpdateInput = { ...resto };
    if (dto.telefonoCliente !== undefined) {
      datos.telefonoCliente = `+503${dto.telefonoCliente}`;
    }
    // Si cambian coordenadas, re-resolver zonas.
    if (dto.latitudOrigen !== undefined && dto.longitudOrigen !== undefined) {
      const z = await this.geo.resolverZona(
        dto.latitudOrigen,
        dto.longitudOrigen,
      );
      if (!z)
        throw new BadRequestException({
          codigo: 'PEDIDO_ZONA_INVALIDA_ORIGEN',
        });
      datos.zonaOrigen = { connect: { id: z.id } };
    }
    if (dto.latitudDestino !== undefined && dto.longitudDestino !== undefined) {
      const z = await this.geo.resolverZona(
        dto.latitudDestino,
        dto.longitudDestino,
      );
      if (!z)
        throw new BadRequestException({
          codigo: 'PEDIDO_ZONA_INVALIDA_DESTINO',
        });
      datos.zonaDestino = { connect: { id: z.id } };
    }
    if (dto.programadoPara)
      datos.programadoPara = interpretarFechaNegocio(dto.programadoPara);

    // Si el método pasa a no-CONTRA_ENTREGA, limpiar el monto para evitar inconsistencias.
    if (dto.metodoPago != null && dto.metodoPago !== 'CONTRA_ENTREGA') {
      datos.montoContraEntrega = null;
    }

    // Reasignación de repartidores (ADMIN): UUID = connect; null = disconnect.
    if (repartidorRecogidaId !== undefined) {
      if (repartidorRecogidaId === null) {
        datos.repartidorRecogida = { disconnect: true };
      } else {
        await this.requerirRepartidorExiste(repartidorRecogidaId);
        datos.repartidorRecogida = { connect: { id: repartidorRecogidaId } };
      }
    }
    if (repartidorEntregaId !== undefined) {
      if (repartidorEntregaId === null) {
        datos.repartidorEntrega = { disconnect: true };
      } else {
        await this.requerirRepartidorExiste(repartidorEntregaId);
        datos.repartidorEntrega = { connect: { id: repartidorEntregaId } };
      }
    }

    // Override de estado (ADMIN): salta la máquina de estados. Setea el timestamp
    // de la transición si aún está vacío. NO ejecuta efectos financieros.
    const cambiaEstado = dto.estado != null && dto.estado !== pedido.estado;
    if (cambiaEstado) {
      const ahora = new Date();
      if (dto.estado === 'RECOGIDO' && !pedido.recogidoEn)
        datos.recogidoEn = ahora;
      if (dto.estado === 'EN_PUNTO_INTERCAMBIO' && !pedido.enIntercambioEn)
        datos.enIntercambioEn = ahora;
      if (dto.estado === 'ENTREGADO' && !pedido.entregadoEn)
        datos.entregadoEn = ahora;
      if (dto.estado === 'CANCELADO' && !pedido.canceladoEn)
        datos.canceladoEn = ahora;
    }

    const estadoEvento = dto.estado ?? pedido.estado;
    const actualizado = await this.prisma.$transaction(async (tx) => {
      const p = await tx.pedido.update({ where: { id }, data: datos });
      await tx.eventoPedido.create({
        data: {
          pedidoId: id,
          estado: estadoEvento,
          actorId: usuario.id,
          notas: `Pedido actualizado: ${cambios.join(', ')}`,
        },
      });
      return p;
    });

    this.eventos.emit(
      EventosDominio.PedidoActualizado,
      new PedidoActualizadoEvento(id, cambios, usuario.id),
    );
    if (cambiaEstado) {
      this.emitirCambio(id, pedido.estado, actualizado.estado, usuario.id);
    }

    return actualizado;
  }

  private async requerirRepartidorExiste(repartidorId: string) {
    const existe = await this.prisma.perfilRepartidor.findUnique({
      where: { id: repartidorId },
      select: { id: true },
    });
    if (!existe) {
      throw new BadRequestException({
        codigo: 'PEDIDO_REPARTIDOR_INEXISTENTE',
        mensaje: `No existe un repartidor con id ${repartidorId}`,
      });
    }
  }

  // Detecta qué campos del DTO difieren del pedido actual.
  // Devuelve las etiquetas en español listas para incluir en `notas` del EventoPedido.
  private detectarCambiosPedido(
    dto: ActualizarPedidoDto,
    pedido: Pedido,
  ): string[] {
    const cambios = new Set<string>();
    const camposSimples: Array<[keyof ActualizarPedidoDto, string]> = [
      ['nombreCliente', 'nombre'],
      ['telefonoCliente', 'teléfono'],
      ['emailCliente', 'email'],
      ['direccionOrigen', 'dirección origen'],
      ['notasOrigen', 'notas origen'],
      ['direccionDestino', 'dirección destino'],
      ['notasDestino', 'notas destino'],
      ['descripcionPaquete', 'descripción paquete'],
      ['pesoPaqueteKg', 'peso paquete'],
      ['valorDeclarado', 'valor declarado'],
      ['montoContraEntrega', 'monto contra entrega'],
      ['metodoPago', 'método de pago'],
      ['estado', 'estado'],
      ['costoEnvio', 'costo envío'],
      ['modoFacturacion', 'modo facturación'],
      ['repartidorRecogidaId', 'repartidor recogida'],
      ['repartidorEntregaId', 'repartidor entrega'],
    ];
    for (const [campo, label] of camposSimples) {
      const nuevo = dto[campo];
      if (nuevo === undefined) continue;
      const actual = (pedido as unknown as Record<string, unknown>)[campo];
      if (!this.valoresIguales(actual, nuevo)) cambios.add(label);
    }
    const cambioOrigen =
      (dto.latitudOrigen !== undefined &&
        !this.valoresIguales(pedido.latitudOrigen, dto.latitudOrigen)) ||
      (dto.longitudOrigen !== undefined &&
        !this.valoresIguales(pedido.longitudOrigen, dto.longitudOrigen));
    if (cambioOrigen) cambios.add('coordenadas origen');
    const cambioDestino =
      (dto.latitudDestino !== undefined &&
        !this.valoresIguales(pedido.latitudDestino, dto.latitudDestino)) ||
      (dto.longitudDestino !== undefined &&
        !this.valoresIguales(pedido.longitudDestino, dto.longitudDestino));
    if (cambioDestino) cambios.add('coordenadas destino');
    if (dto.programadoPara !== undefined) {
      const actual = pedido.programadoPara?.getTime() ?? null;
      const nuevo = interpretarFechaNegocio(dto.programadoPara).getTime();
      if (actual !== nuevo) cambios.add('fecha programada');
    }
    return [...cambios];
  }

  private valoresIguales(a: unknown, b: unknown): boolean {
    if (a == null && b == null) return true;
    if (a == null || b == null) return false;
    const numA = Number(a);
    const numB = Number(b);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA === numB)
      return true;
    return String(a) === String(b);
  }

  async cancelar(usuario: Usuario, id: string, dto: CancelarPedidoDto) {
    const pedido = await this.prisma.pedido.findUnique({ where: { id } });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    await this.garantizarEdicionVendedor(usuario, pedido);

    PedidoMaquinaEstados.validarTransicion(pedido.estado, 'CANCELADO');

    // Si ya hubo cobro de recogida, advertir explícitamente en el evento
    // y en motivoCancelado. No se reversa automáticamente (decisión de negocio).
    const cobroPrevio = await this.prisma.movimientoCajaRepartidor.findFirst({
      where: { pedidoId: id, tipo: 'COBRO_RECOGIDA' },
    });
    const motivoOriginal = dto.motivo ?? '';
    const notasFinales = cobroPrevio
      ? `[ATENCIÓN: cobro de $${cobroPrevio.monto.toString()} al vendedor no reversado] ${motivoOriginal}`.trim()
      : motivoOriginal || null;

    return this.transicionar({
      pedidoId: id,
      hacia: 'CANCELADO',
      actorId: usuario.id,
      notas: notasFinales ?? undefined,
      extrasUpdate: { canceladoEn: new Date(), motivoCancelado: notasFinales },
    });
  }

  // ──────────────────────────────────────────────────
  // Rider lifecycle (Tarea 3.6)
  // ──────────────────────────────────────────────────

  async recoger(usuario: Usuario, id: string, dto: RecogerPedidoDto) {
    return this.transicionarRider(
      usuario,
      id,
      'RECOGIDO',
      'recogida',
      dto,
      { recogidoEn: new Date() },
      async (tx, pedido, perfilRider) => {
        if (totalACobrarRecogida(pedido) > 0) {
          await this.billetera.registrarMovimientoEnTx(tx, {
            repartidorId: perfilRider.id,
            pedidoId: pedido.id,
            tipo: 'COBRO_RECOGIDA',
            monto: pedido.costoEnvio,
            descripcion: `Cobro de envío al vendedor (pedido ${pedido.codigoSeguimiento})`,
          });
        }
      },
    );
  }

  async enTransito(usuario: Usuario, id: string, dto: EnTransitoPedidoDto) {
    return this.transicionarRider(usuario, id, 'EN_TRANSITO', 'recogida', dto);
  }

  async llegarIntercambio(
    usuario: Usuario,
    id: string,
    dto: LlegarIntercambioPedidoDto,
  ) {
    return this.transicionarRider(
      usuario,
      id,
      'EN_PUNTO_INTERCAMBIO',
      'recogida',
      dto,
      {
        enIntercambioEn: new Date(),
      },
    );
  }

  /**
   * Al "tomar entrega" se asigna automáticamente el rider autenticado como
   * `repartidorEntregaId` (si aún no hay uno) — este es el único flujo que
   * crea esa relación según el plan.
   */
  async tomarEntrega(usuario: Usuario, id: string, dto: TomarEntregaPedidoDto) {
    const pedido = await this.prisma.pedido.findUnique({ where: { id } });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const perfil = await this.requerirPerfilRepartidor(usuario);
    if (
      pedido.repartidorEntregaId &&
      pedido.repartidorEntregaId !== perfil.id
    ) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_REPARTIDOR_NO_AUTORIZADO',
        mensaje: 'El pedido ya fue tomado por otro repartidor',
      });
    }

    PedidoMaquinaEstados.validarTransicion(pedido.estado, 'EN_REPARTO');

    return this.transicionar({
      pedidoId: id,
      hacia: 'EN_REPARTO',
      actorId: usuario.id,
      latitud: dto.latitud,
      longitud: dto.longitud,
      notas: dto.notas,
      extrasUpdate: { repartidorEntregaId: perfil.id },
    });
  }

  async entregar(
    usuario: Usuario,
    id: string,
    dto: EntregarPedidoDto,
    archivos: {
      foto: { buffer: Buffer; mimetype: string; originalname?: string };
      firma?: { buffer: Buffer; mimetype: string; originalname?: string };
    },
  ) {
    const pedido = await this.prisma.pedido.findUnique({ where: { id } });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const perfil = await this.requerirPerfilRepartidor(usuario);
    if (pedido.repartidorEntregaId !== perfil.id) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_REPARTIDOR_NO_AUTORIZADO',
      });
    }

    PedidoMaquinaEstados.validarTransicion(pedido.estado, 'ENTREGADO');

    // Subir foto (obligatoria) y firma (opcional) a MinIO
    const keyFoto = ArchivosServicio.armarKeyEntrega(
      id,
      'foto',
      mimeExt(archivos.foto.mimetype),
    );
    const resultadoFoto = await this.archivos.subir(
      archivos.foto.buffer,
      keyFoto,
      archivos.foto.mimetype,
    );

    let urlFirma: string | null = null;
    if (archivos.firma) {
      const keyFirma = ArchivosServicio.armarKeyEntrega(
        id,
        'firma',
        mimeExt(archivos.firma.mimetype),
      );
      const resultadoFirma = await this.archivos.subir(
        archivos.firma.buffer,
        keyFirma,
        archivos.firma.mimetype,
      );
      urlFirma = resultadoFirma.url;
    }

    const pedidoActualizado = await this.prisma.$transaction(async (tx) => {
      const p = await tx.pedido.update({
        where: { id },
        data: { estado: 'ENTREGADO', entregadoEn: new Date() },
      });
      await tx.eventoPedido.create({
        data: {
          pedidoId: id,
          estado: 'ENTREGADO',
          actorId: usuario.id,
          latitud: dto.latitud ?? null,
          longitud: dto.longitud ?? null,
          notas: dto.notas ?? null,
        },
      });
      await tx.comprobanteEntrega.create({
        data: {
          pedidoId: id,
          urlFoto: resultadoFoto.url,
          urlFirma,
          recibidoPor: dto.recibidoPor ?? null,
          notas: dto.notas ?? null,
          latitud: dto.latitud ?? null,
          longitud: dto.longitud ?? null,
        },
      });
      await tx.perfilRepartidor.update({
        where: { id: perfil.id },
        data: { totalEntregas: { increment: 1 } },
      });
      if (totalACobrarEntrega(pedido) > 0) {
        await this.billetera.registrarMovimientoEnTx(tx, {
          repartidorId: perfil.id,
          pedidoId: id,
          tipo: 'COBRO_ENTREGA',
          monto: pedido.montoContraEntrega!,
          descripcion: `Cobro contra entrega al cliente (pedido ${pedido.codigoSeguimiento})`,
        });
      }
      return p;
    });

    this.emitirCambio(id, pedido.estado, 'ENTREGADO', usuario.id);
    return pedidoActualizado;
  }

  async fallar(usuario: Usuario, id: string, dto: FallarPedidoDto) {
    return this.transicionarRider(usuario, id, 'FALLIDO', 'entrega', dto, {
      motivoFallo: dto.motivo,
    });
  }

  /**
   * Marca un pedido como FALLIDO desde un actor del sistema (ej. el bot de
   * ConfirmacionEntrega), sin requerir contexto de usuario ni asignacion de
   * repartidor. Valida la transicion contra la maquina de estados.
   */
  async marcarFallidoPorSistema(pedidoId: string, motivo: string) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });
    if (pedido.estado === 'FALLIDO') return pedido;
    PedidoMaquinaEstados.validarTransicion(pedido.estado, 'FALLIDO');
    return this.transicionar({
      pedidoId,
      hacia: 'FALLIDO',
      actorId: null,
      notas: motivo,
      extrasUpdate: { motivoFallo: motivo },
    });
  }

  async reintentar(usuario: Usuario, id: string, dto: ReintentarPedidoDto) {
    return this.transicionarRider(usuario, id, 'EN_REPARTO', 'entrega', dto);
  }

  async devolver(usuario: Usuario, id: string, dto: DevolverPedidoDto) {
    return this.transicionarRider(usuario, id, 'DEVUELTO', 'entrega', dto);
  }

  // ──────────────────────────────────────────────────
  // Tracking público (Tarea 3.8)
  // ──────────────────────────────────────────────────

  async obtenerPorCodigo(codigo: string) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { codigoSeguimiento: codigo },
      include: {
        eventos: {
          // Solo cambios de estado: los avisos del repartidor al vendedor
          // (`tipo` no nulo) no son asunto del destinatario.
          where: { tipo: null },
          orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
          select: { estado: true, creadoEn: true },
        },
        zonaOrigen: { select: { nombre: true } },
        zonaDestino: { select: { nombre: true } },
        repartidorEntrega: {
          select: {
            latitudActual: true,
            longitudActual: true,
            ultimaUbicacionEn: true,
            disponible: true,
          },
        },
      },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const siguientePaso = this.siguientePaso(pedido.estado);
    const enRuta =
      pedido.estado === 'EN_TRANSITO' || pedido.estado === 'EN_REPARTO';

    return {
      codigoSeguimiento: pedido.codigoSeguimiento,
      estado: pedido.estado,
      cliente: { nombre: pedido.nombreCliente },
      origen: {
        direccion: pedido.direccionOrigen,
        zona: pedido.zonaOrigen?.nombre ?? null,
      },
      destino: {
        direccion: pedido.direccionDestino,
        zona: pedido.zonaDestino?.nombre ?? null,
      },
      ubicacionRepartidor:
        enRuta && pedido.repartidorEntrega?.latitudActual != null
          ? {
              lat: pedido.repartidorEntrega.latitudActual,
              lng: pedido.repartidorEntrega.longitudActual,
              actualizadoEn: pedido.repartidorEntrega.ultimaUbicacionEn,
            }
          : null,
      eventos: pedido.eventos,
      siguientePaso,
    };
  }

  // ──────────────────────────────────────────────────
  // Helpers internos
  // ──────────────────────────────────────────────────

  private async garantizarVisibilidad(usuario: Usuario, pedido: Pedido) {
    if (usuario.rol === 'ADMIN') return;
    if (usuario.rol === 'VENDEDOR') {
      const v = await this.prisma.perfilVendedor.findUnique({
        where: { usuarioId: usuario.id },
      });
      if (!v || v.id !== pedido.vendedorId) {
        throw new ForbiddenException({ codigo: 'PEDIDO_NO_AUTORIZADO' });
      }
      return;
    }
    if (usuario.rol === 'REPARTIDOR') {
      const r = await this.prisma.perfilRepartidor.findUnique({
        where: { usuarioId: usuario.id },
      });
      if (
        !r ||
        (r.id !== pedido.repartidorRecogidaId &&
          r.id !== pedido.repartidorEntregaId)
      ) {
        throw new ForbiddenException({ codigo: 'PEDIDO_NO_AUTORIZADO' });
      }
      return;
    }
    // Cualquier otro rol (p. ej. CLIENTE, que se registra solo) no tiene
    // pedidos propios: se niega por defecto.
    throw new ForbiddenException({ codigo: 'PEDIDO_NO_AUTORIZADO' });
  }

  /**
   * Resuelve qué pedidos puede listar el usuario. `null` significa ninguno:
   * un vendedor o repartidor sin perfil, o un rol sin pedidos propios.
   */
  private async alcanceListado(
    usuario: Usuario,
  ): Promise<AlcanceListadoPedidos | null> {
    if (usuario.rol === 'ADMIN') return { rol: 'ADMIN' };
    if (usuario.rol === 'VENDEDOR') {
      const v = await this.prisma.perfilVendedor.findUnique({
        where: { usuarioId: usuario.id },
      });
      return v ? { rol: 'VENDEDOR', vendedorId: v.id } : null;
    }
    if (usuario.rol === 'REPARTIDOR') {
      const r = await this.prisma.perfilRepartidor.findUnique({
        where: { usuarioId: usuario.id },
      });
      return r ? { rol: 'REPARTIDOR', repartidorId: r.id } : null;
    }
    return null;
  }

  private async garantizarEdicionVendedor(usuario: Usuario, pedido: Pedido) {
    if (usuario.rol === 'ADMIN') return;
    if (usuario.rol !== 'VENDEDOR') {
      throw new ForbiddenException({ codigo: 'PEDIDO_NO_AUTORIZADO' });
    }
    const v = await this.prisma.perfilVendedor.findUnique({
      where: { usuarioId: usuario.id },
    });
    if (!v || v.id !== pedido.vendedorId) {
      throw new ForbiddenException({ codigo: 'PEDIDO_NO_AUTORIZADO' });
    }
  }

  private async requerirPerfilRepartidor(usuario: Usuario) {
    const perfil = await this.prisma.perfilRepartidor.findUnique({
      where: { usuarioId: usuario.id },
    });
    if (!perfil) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_REPARTIDOR_NO_AUTORIZADO',
        mensaje: 'Usuario no tiene PerfilRepartidor',
      });
    }
    return perfil;
  }

  private async transicionarRider(
    usuario: Usuario,
    pedidoId: string,
    hacia: EstadoPedido,
    lado: 'recogida' | 'entrega',
    dto: { latitud?: number; longitud?: number; notas?: string },
    extrasUpdate: Record<string, unknown> = {},
    dentroDeTx?: (
      tx: Prisma.TransactionClient,
      pedido: Pedido,
      perfilRider: PerfilRepartidor,
    ) => Promise<void>,
  ) {
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
    });
    if (!pedido)
      throw new NotFoundException({ codigo: 'PEDIDO_NO_ENCONTRADO' });

    const perfil = await this.requerirPerfilRepartidor(usuario);
    const asignadoLado =
      lado === 'recogida'
        ? pedido.repartidorRecogidaId
        : pedido.repartidorEntregaId;
    if (asignadoLado !== perfil.id) {
      throw new ForbiddenException({
        codigo: 'PEDIDO_REPARTIDOR_NO_AUTORIZADO',
        mensaje: `No es el repartidor asignado de ${lado} de este pedido`,
      });
    }

    PedidoMaquinaEstados.validarTransicion(pedido.estado, hacia);

    return this.transicionar({
      pedidoId,
      hacia,
      actorId: usuario.id,
      latitud: dto.latitud,
      longitud: dto.longitud,
      notas: dto.notas,
      extrasUpdate,
      dentroDeTx: dentroDeTx
        ? (tx, pedidoActualizado) => dentroDeTx(tx, pedidoActualizado, perfil)
        : undefined,
    });
  }

  private async transicionar(params: {
    pedidoId: string;
    hacia: EstadoPedido;
    actorId: string | null;
    latitud?: number;
    longitud?: number;
    notas?: string;
    extrasUpdate?: Record<string, unknown>;
    dentroDeTx?: (
      tx: Prisma.TransactionClient,
      pedido: Pedido,
    ) => Promise<void>;
  }) {
    const {
      pedidoId,
      hacia,
      actorId,
      latitud,
      longitud,
      notas,
      extrasUpdate,
      dentroDeTx,
    } = params;
    let desde: EstadoPedido = hacia;
    const actualizado = await this.prisma.$transaction(async (tx) => {
      // Estado ANTERIOR al cambio: los manejadores lo necesitan (p. ej. para
      // distinguir un reintento, FALLIDO -> EN_REPARTO). Antes se emitía el
      // estado ya actualizado y `desde` siempre era igual a `hacia`.
      const previo = await tx.pedido.findUnique({
        where: { id: pedidoId },
        select: { estado: true },
      });
      if (previo) desde = previo.estado;
      const p = await tx.pedido.update({
        where: { id: pedidoId },
        data: { estado: hacia, ...(extrasUpdate ?? {}) },
      });
      await tx.eventoPedido.create({
        data: {
          pedidoId,
          estado: hacia,
          actorId,
          latitud: latitud ?? null,
          longitud: longitud ?? null,
          notas: notas ?? null,
        },
      });
      if (dentroDeTx) await dentroDeTx(tx, p);
      return p;
    });
    this.emitirCambio(pedidoId, desde, hacia, actorId);
    return actualizado;
  }

  private emitirCambio(
    pedidoId: string,
    desde: EstadoPedido,
    hacia: EstadoPedido,
    actorId: string | null,
    silencioso: boolean = false,
  ) {
    this.eventos.emit(
      EventosDominio.PedidoEstadoCambiado,
      new PedidoEstadoCambiadoEvento(
        pedidoId,
        desde,
        hacia,
        actorId,
        new Date(),
        silencioso,
      ),
    );
  }

  private siguientePaso(estado: EstadoPedido): string {
    switch (estado) {
      case 'PENDIENTE_ASIGNACION':
        return 'Esperando asignación de repartidor';
      case 'ASIGNADO':
        return 'El repartidor irá por tu paquete';
      case 'RECOGIDO':
        return 'Paquete recogido; en camino al punto de intercambio';
      case 'EN_TRANSITO':
        return 'En camino al punto de intercambio';
      case 'EN_PUNTO_INTERCAMBIO':
        return 'En el punto de intercambio, esperando reparto final';
      case 'EN_REPARTO':
        return 'Salió para entrega';
      case 'ENTREGADO':
        return 'Entregado';
      case 'FALLIDO':
        return 'Entrega fallida — en revisión';
      case 'CANCELADO':
        return 'Pedido cancelado';
      case 'DEVUELTO':
        return 'Devuelto al vendedor';
      default:
        return '';
    }
  }
}

function mimeExt(mime: string): string {
  const parte = mime.split('/')[1] ?? 'bin';
  return parte === 'jpeg' ? 'jpg' : parte;
}
