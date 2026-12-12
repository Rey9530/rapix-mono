import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AutorMensajeCoordinacion,
  CoordinacionEntregaMensaje,
  EstadoCoordinacionEntrega,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { GoogleMapsServicio } from '../pedidos/google-maps.servicio.js';
import { GeoServicio } from '../zonas/geo.servicio.js';
import { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import {
  EfectosCoordinacionServicio,
  NOTA_RIDER,
} from './efectos-coordinacion.servicio.js';
import { diaAFechaBd, diaElSalvador, fechaBdADia } from './fechas-entrega.js';
import {
  enlaceMapa,
  GUION,
  limpiarParametro,
  PLANTILLA,
  renderizarPlantilla,
} from './guion.js';
import {
  entradaDeClasificacion,
  esCortesia,
  extraerEnlaceMapa,
  interpretarBoton,
  interpretarSinIa,
  interpretarTextoSimple,
  pideBaja,
} from './interpretacion.js';
import { InterpreteCoordinacionServicio } from './interprete-coordinacion.servicio.js';
import {
  decidir,
  esEstadoAbierto,
  ESTADOS_ABIERTOS,
  preguntaPendiente,
  type Cobertura,
  type ContextoHilo,
  type Decision,
  type Efecto,
  type Entrada,
  type EstadoAbierto,
} from './maquina-coordinacion.js';
import { telefonoWhatsapp } from './telefono-whatsapp.js';
import {
  interpretarWebhook,
  type EstadoSaliente,
  type MensajeEntrante,
} from './whatsapp-cloud/webhook-whatsapp.js';
import {
  WhatsappCloudServicio,
  type MensajeCloud,
  type ResultadoEnvioCloud,
} from './whatsapp-cloud/whatsapp-cloud.servicio.js';

const INCLUIR_PAQUETES = {
  paquetes: {
    orderBy: { creadoEn: 'asc' },
    select: {
      pedidoId: true,
      pedido: {
        select: {
          id: true,
          codigoSeguimiento: true,
          estado: true,
          latitudDestino: true,
          longitudDestino: true,
          zonaDestinoId: true,
          vendedor: { select: { nombreNegocio: true } },
        },
      },
    },
  },
} satisfies Prisma.CoordinacionEntregaHiloInclude;

export type HiloConPaquetes = Prisma.CoordinacionEntregaHiloGetPayload<{
  include: typeof INCLUIR_PAQUETES;
}>;

export type ResultadoInicio =
  | 'INICIADA'
  | 'AGREGADO_A_HILO'
  | 'CANAL_APAGADO'
  | 'PAUSADA'
  | 'VENDEDOR_PAUSADO'
  | 'PEDIDO_NO_EXISTE'
  | 'YA_INICIADA'
  | 'SIN_CONSENTIMIENTO'
  | 'TELEFONO_INVALIDO'
  | 'DESTINATARIO_DE_BAJA';

/** Estado final con que se cierra un hilo. */
type EstadoDeCierre = Exclude<EstadoCoordinacionEntrega, EstadoAbierto>;

const MS_MINUTO = 60_000;
const MS_VENTANA = 24 * 60 * MS_MINUTO;
/** Cuánto dura el candado de un hilo si el proceso que lo tomó se cae. */
const MS_CANDADO = 2 * MS_MINUTO;
/** Días durante los que una respuesta tardía aún se asocia a su hilo cerrado. */
const DIAS_RESPUESTA_TARDIA = 7;
const LOTE = 50;

const ORDEN_ESTADO_ENVIO = {
  SIMULADO: 0,
  ENVIADO: 1,
  ENTREGADO: 2,
  LEIDO: 3,
  FALLIDO: 4,
} as const;

/**
 * Conversación con el destinatario por WhatsApp Cloud API: abre el hilo cuando
 * el paquete pasa a RECOGIDO, atiende lo que responde y vigila los tiempos.
 *
 * El hilo es por teléfono: si llega otro paquete para la misma persona mientras
 * hay uno abierto, se suma a ese hilo. Las decisiones las toma la máquina de
 * estados (`maquina-coordinacion.ts`); aquí solo se lee, se guarda y se envía.
 */
@Injectable()
export class CoordinacionEntregaServicio {
  private readonly logger = new Logger(CoordinacionEntregaServicio.name);
  private readonly canal: string;
  private readonly msRecordatorio: number;
  private readonly msCierre: number;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaServicio,
    private readonly cloud: WhatsappCloudServicio,
    private readonly interprete: InterpreteCoordinacionServicio,
    private readonly efectos: EfectosCoordinacionServicio,
    private readonly geo: GeoServicio,
    private readonly mapas: GoogleMapsServicio,
    private readonly ajustes: AjustesCoordinacionServicio,
  ) {
    this.canal = config.get<string>('COORDINACION_ENTREGA_CANAL') ?? 'baileys';
    this.msRecordatorio =
      Number(config.get('COORDINACION_ENTREGA_RECORDATORIO_MINUTOS') ?? 30) *
      MS_MINUTO;
    this.msCierre =
      Number(config.get('COORDINACION_ENTREGA_CIERRE_MINUTOS') ?? 60) *
      MS_MINUTO;
  }

  /** `true` si la coordinación por Cloud API es el canal elegido. */
  get activo(): boolean {
    return this.canal === 'cloud-api';
  }

  // ── Inicio ────────────────────────────────────────────────────────────────

  /**
   * Abre la coordinación de un pedido recién recogido. No hace nada si la
   * coordinación está apagada desde el panel (en general o para el vendedor),
   * si el vendedor no declaró que tiene permiso de sus clientes, si el
   * teléfono no sirve para WhatsApp o si el destinatario pidió la baja.
   */
  async iniciarParaPedido(pedidoId: string): Promise<ResultadoInicio> {
    if (!this.activo) return 'CANAL_APAGADO';
    if (!(await this.ajustes.generales()).whatsappActivo) return 'PAUSADA';
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: {
        id: true,
        nombreCliente: true,
        telefonoCliente: true,
        latitudDestino: true,
        longitudDestino: true,
        coordinacionEntrega: { select: { id: true } },
        vendedor: {
          select: {
            nombreNegocio: true,
            coordinacionWhatsappActiva: true,
            contactoWhatsappAutorizadoEn: true,
          },
        },
      },
    });
    if (!pedido) return 'PEDIDO_NO_EXISTE';
    if (pedido.coordinacionEntrega) return 'YA_INICIADA';
    if (!pedido.vendedor.coordinacionWhatsappActiva) return 'VENDEDOR_PAUSADO';
    if (!pedido.vendedor.contactoWhatsappAutorizadoEn)
      return 'SIN_CONSENTIMIENTO';
    const telefono = telefonoWhatsapp(pedido.telefonoCliente);
    if (!telefono) return 'TELEFONO_INVALIDO';
    if (await this.estaDeBaja(telefono)) {
      await this.efectos.marcarSinConfirmar([pedidoId], NOTA_RIDER.BAJA);
      return 'DESTINATARIO_DE_BAJA';
    }

    const ahora = new Date();
    let hilo: { id: string; telefono: string; estado: string };
    let nuevo: boolean;
    let ventanaAbierta = false;
    try {
      [hilo, nuevo, ventanaAbierta] = await this.prisma.$transaction(
        async (tx) => {
          // Dos paquetes para el mismo teléfono recogidos a la vez no deben
          // abrir dos hilos.
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${telefono}))::text`;
          const abierto = await tx.coordinacionEntregaHilo.findFirst({
            where: { telefono, cerradoEn: null },
            orderBy: { creadoEn: 'desc' },
          });
          if (abierto) {
            await tx.coordinacionEntregaPaquete.create({
              data: { hiloId: abierto.id, pedidoId, estado: abierto.estado },
            });
            return [
              abierto,
              false,
              abierto.ventanaHasta !== null && abierto.ventanaHasta > ahora,
            ] as const;
          }
          const creado = await tx.coordinacionEntregaHilo.create({
            data: {
              telefono,
              nombreDestinatario: pedido.nombreCliente,
              estado: 'SALUDO_ENVIADO',
              recordatorioEn: new Date(ahora.getTime() + this.msRecordatorio),
              cierreEn: new Date(ahora.getTime() + this.msCierre),
              paquetes: { create: { pedidoId, estado: 'SALUDO_ENVIADO' } },
            },
          });
          return [creado, true, false] as const;
        },
      );
    } catch (error) {
      if (esDuplicado(error)) return 'YA_INICIADA';
      throw error;
    }

    const negocio = limpiarParametro(pedido.vendedor.nombreNegocio);
    if (!nuevo) {
      if (hilo.estado === 'ESCALADA') {
        await this.efectos.marcarSinConfirmar([pedidoId], NOTA_RIDER.ESCALADA);
      } else if (esEstadoAbierto(hilo.estado) && ventanaAbierta) {
        await this.enviarMensaje(
          hilo,
          GUION.otroPaquete(negocio),
          `otro:${pedidoId}`,
        );
      }
      return 'AGREGADO_A_HILO';
    }

    const tieneUbicacion =
      pedido.latitudDestino !== null && pedido.longitudDestino !== null;
    const resultado = await this.enviarMensaje(
      hilo,
      {
        tipo: 'PLANTILLA',
        plantilla: tieneUbicacion
          ? PLANTILLA.CON_UBICACION
          : PLANTILLA.SIN_UBICACION,
        parametros: {
          nombre: limpiarParametro(pedido.nombreCliente),
          negocio,
          ...(tieneUbicacion
            ? {
                enlace_mapa: enlaceMapa(
                  pedido.latitudDestino!,
                  pedido.longitudDestino!,
                ),
              }
            : {}),
        },
      },
      `saludo:${pedidoId}`,
    );
    if (resultado?.estado === 'FALLIDO') {
      await this.cerrar(hilo.id, 'NO_CONTACTABLE', NOTA_RIDER.NO_CONTACTABLE);
    }
    return 'INICIADA';
  }

  // ── Webhook ───────────────────────────────────────────────────────────────

  /**
   * Recibe un webhook ya validado. Guarda lo que trae y responde enseguida;
   * los mensajes se atienden después, sin hacer esperar a Meta. Si algo falla
   * al guardar se propaga: Meta reintenta y los duplicados se descartan.
   */
  async recibirWebhook(
    cuerpo: unknown,
  ): Promise<{ mensajes: number; estados: number }> {
    const { mensajes, estados } = interpretarWebhook(
      cuerpo,
      this.cloud.idNumeroNegocio || undefined,
    );
    for (const estado of estados) await this.aplicarEstadoDeEnvio(estado);
    const hilos = new Set<string>();
    for (const mensaje of mensajes) {
      const hiloId = await this.guardarEntrante(mensaje);
      if (hiloId) hilos.add(hiloId);
    }
    for (const hiloId of hilos) {
      setImmediate(() => void this.procesarHilo(hiloId));
    }
    return { mensajes: mensajes.length, estados: estados.length };
  }

  private async guardarEntrante(
    mensaje: MensajeEntrante,
  ): Promise<string | null> {
    const hilo = await this.hiloDeEntrante(mensaje);
    if (!hilo) {
      this.logger.debug(
        `Mensaje entrante ${mensaje.waId} sin coordinación asociada: se ignora.`,
      );
      return null;
    }
    const contenido = mensaje.contenido;
    const datos =
      contenido.tipo === 'TEXTO'
        ? { tipo: 'TEXTO' as const, texto: contenido.texto.slice(0, 4000) }
        : contenido.tipo === 'BOTON'
          ? {
              tipo: 'BOTONES' as const,
              // El título basta para reconocer el botón (`interpretarBoton`).
              texto: contenido.titulo ?? contenido.id ?? '',
            }
          : contenido.tipo === 'UBICACION'
            ? {
                tipo: 'UBICACION' as const,
                texto: contenido.descripcion ?? 'Ubicación compartida',
                latitud: contenido.latitud,
                longitud: contenido.longitud,
              }
            : { tipo: 'OTRO' as const, texto: `[${contenido.original}]` };
    try {
      await this.prisma.coordinacionEntregaMensaje.create({
        data: {
          hiloId: hilo.id,
          direccion: 'ENTRANTE',
          autor: 'DESTINATARIO',
          waId: mensaje.waId,
          ...datos,
        },
      });
    } catch (error) {
      // Meta reintenta los webhooks: el mismo mensaje no se atiende dos veces.
      if (esDuplicado(error)) return null;
      throw error;
    }
    const ahora = Date.now();
    await this.prisma.coordinacionEntregaHilo.update({
      where: { id: hilo.id },
      data: {
        ventanaHasta: new Date(
          Math.min(mensaje.instante.getTime(), ahora) + MS_VENTANA,
        ),
        ...(mensaje.idUsuario && !hilo.idUsuarioWa
          ? { idUsuarioWa: mensaje.idUsuario }
          : {}),
      },
    });
    return hilo.id;
  }

  /**
   * Hilo al que pertenece un mensaje entrante: el del mensaje al que responde,
   * el hilo abierto de ese teléfono o, si no hay, el último que se cerró.
   */
  private async hiloDeEntrante(mensaje: MensajeEntrante) {
    let cerrado: { id: string; idUsuarioWa: string | null } | null = null;
    if (mensaje.respondeA) {
      const previo = await this.prisma.coordinacionEntregaMensaje.findUnique({
        where: { waId: mensaje.respondeA },
        select: { hilo: true },
      });
      if (previo?.hilo.cerradoEn === null) return previo.hilo;
      cerrado = previo?.hilo ?? null;
    }
    const identidad: Prisma.CoordinacionEntregaHiloWhereInput[] = [];
    if (mensaje.telefono) identidad.push({ telefono: mensaje.telefono });
    if (mensaje.idUsuario) identidad.push({ idUsuarioWa: mensaje.idUsuario });
    if (identidad.length === 0) return cerrado;

    const abierto = await this.prisma.coordinacionEntregaHilo.findFirst({
      where: { OR: identidad, cerradoEn: null },
      orderBy: { creadoEn: 'desc' },
    });
    if (abierto || cerrado) return abierto ?? cerrado;
    return this.prisma.coordinacionEntregaHilo.findFirst({
      where: {
        OR: identidad,
        cerradoEn: {
          gte: new Date(
            Date.now() - DIAS_RESPUESTA_TARDIA * 24 * 60 * MS_MINUTO,
          ),
        },
      },
      orderBy: { creadoEn: 'desc' },
    });
  }

  private async aplicarEstadoDeEnvio(estado: EstadoSaliente): Promise<void> {
    const mensaje = await this.prisma.coordinacionEntregaMensaje.findUnique({
      where: { waId: estado.waId },
      select: {
        id: true,
        direccion: true,
        estadoEnvio: true,
        claveIdempotencia: true,
        hilo: { select: { id: true, estado: true, idUsuarioWa: true } },
      },
    });
    if (!mensaje || mensaje.direccion !== 'SALIENTE') return;
    const actual = ORDEN_ESTADO_ENVIO[mensaje.estadoEnvio ?? 'SIMULADO'];
    if (ORDEN_ESTADO_ENVIO[estado.estado] <= actual) return;

    await this.prisma.coordinacionEntregaMensaje.update({
      where: { id: mensaje.id },
      data: {
        estadoEnvio: estado.estado,
        errorEnvio:
          estado.estado === 'FALLIDO'
            ? `META_${estado.codigoError ?? 'SIN_CODIGO'}`
            : null,
      },
    });
    if (estado.idUsuario && !mensaje.hilo.idUsuarioWa) {
      await this.prisma.coordinacionEntregaHilo.update({
        where: { id: mensaje.hilo.id },
        data: { idUsuarioWa: estado.idUsuario },
      });
    }
    // Si el saludo no llegó, la persona nunca supo de nosotros.
    if (
      estado.estado === 'FALLIDO' &&
      mensaje.claveIdempotencia?.startsWith('saludo:') &&
      mensaje.hilo.estado === 'SALUDO_ENVIADO'
    ) {
      await this.conCandado(mensaje.hilo.id, async () => {
        const hilo = await this.cargar(mensaje.hilo.id);
        if (hilo.estado === 'SALUDO_ENVIADO') {
          await this.cerrar(
            hilo.id,
            'NO_CONTACTABLE',
            NOTA_RIDER.NO_CONTACTABLE,
          );
        }
      });
    }
  }

  // ── Atención de los mensajes del destinatario ─────────────────────────────

  /** Atiende, en orden, los mensajes entrantes pendientes de un hilo. */
  async procesarHilo(hiloId: string): Promise<void> {
    // Segunda vuelta: un mensaje pudo llegar justo al soltar el candado.
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const tomado = await this.conCandado(hiloId, async () => {
        for (;;) {
          const pendiente =
            await this.prisma.coordinacionEntregaMensaje.findFirst({
              where: { hiloId, direccion: 'ENTRANTE', procesadoEn: null },
              orderBy: { creadoEn: 'asc' },
            });
          if (!pendiente) return;
          let intencion: string;
          try {
            intencion = await this.atender(hiloId, pendiente);
          } catch (error) {
            this.logger.error(
              `Fallo atendiendo el mensaje ${pendiente.id} del hilo ${hiloId}: ${(error as Error).message}`,
            );
            intencion = 'ERROR';
            await this.escalarPorError(hiloId);
          }
          await this.prisma.coordinacionEntregaMensaje.update({
            where: { id: pendiente.id },
            data: { procesadoEn: new Date(), intencion },
          });
        }
      });
      if (!tomado) return;
      const quedan = await this.prisma.coordinacionEntregaMensaje.count({
        where: { hiloId, direccion: 'ENTRANTE', procesadoEn: null },
      });
      if (quedan === 0) return;
    }
  }

  private async atender(
    hiloId: string,
    mensaje: CoordinacionEntregaMensaje,
  ): Promise<string> {
    const hilo = await this.cargar(hiloId);
    if (!esEstadoAbierto(hilo.estado)) {
      return this.atenderFueraDeGuion(hilo, mensaje);
    }
    const ahora = new Date();
    const contexto = this.contextoDe(hilo, hilo.estado, ahora);
    const entrada = await this.interpretar(hilo, contexto, mensaje);
    const decision = decidir(contexto, entrada);
    await this.aplicar(hilo, decision, `respuesta:${mensaje.id}`, ahora);
    return entrada.tipo;
  }

  /** El bot ya no lleva la conversación: el hilo cerró o lo tiene un agente. */
  private async atenderFueraDeGuion(
    hilo: HiloConPaquetes,
    mensaje: CoordinacionEntregaMensaje,
  ): Promise<string> {
    const esTexto = mensaje.tipo === 'TEXTO';
    if (esTexto && pideBaja(mensaje.texto)) {
      if (hilo.estado === 'BAJA') return 'BAJA';
      await this.registrarBaja(hilo);
      await this.enviarMensaje(
        hilo,
        GUION.bajaConfirmada(),
        `respuesta:${mensaje.id}:0`,
        { ignorarBaja: true },
      );
      if (hilo.estado === 'ESCALADA') await this.cerrar(hilo.id, 'BAJA');
      return 'BAJA';
    }
    if (hilo.estado === 'ESCALADA') return 'PARA_AGENTE';
    if (hilo.estado === 'BAJA') return 'IGNORADO';
    const coordinado =
      hilo.estado === 'CONFIRMADA' || hilo.estado === 'REPROGRAMADA';
    if (coordinado && esTexto && esCortesia(mensaje.texto)) return 'CORTESIA';

    // Respondió después del cierre: lo ve una persona.
    await this.prisma.coordinacionEntregaHilo.update({
      where: { id: hilo.id },
      data: {
        estado: 'ESCALADA',
        motivoEscalada: 'RESPUESTA_TARDIA',
        cerradoEn: null,
      },
    });
    await this.efectos.avisarEscalada(
      hilo.id,
      pedidosDe(hilo),
      'RESPUESTA_TARDIA',
    );
    await this.enviarMensaje(
      hilo,
      GUION.pasaAPersona(),
      `respuesta:${mensaje.id}:0`,
    );
    return 'RESPUESTA_TARDIA';
  }

  private async interpretar(
    hilo: HiloConPaquetes,
    contexto: ContextoHilo,
    mensaje: CoordinacionEntregaMensaje,
  ): Promise<Entrada> {
    switch (mensaje.tipo) {
      case 'BOTONES':
        return (
          interpretarBoton(mensaje.texto, mensaje.texto) ?? {
            tipo: 'NO_ENTENDIDO',
          }
        );
      case 'UBICACION':
        return mensaje.latitud !== null && mensaje.longitud !== null
          ? this.entradaDeUbicacion(hilo, mensaje.latitud, mensaje.longitud)
          : { tipo: 'NO_ENTENDIDO' };
      case 'TEXTO': {
        if (pideBaja(mensaje.texto)) return { tipo: 'BAJA' };
        const enlace = extraerEnlaceMapa(mensaje.texto);
        if (enlace) {
          const punto = await this.coordenadasDeEnlace(enlace);
          return punto
            ? this.entradaDeUbicacion(hilo, punto.lat, punto.lng)
            : { tipo: 'ENLACE_NO_LEIDO' };
        }
        const simple = interpretarTextoSimple(mensaje.texto);
        if (simple) return simple;
        const clasificacion = await this.interprete.clasificar({
          pregunta: preguntaPendiente(contexto).texto,
          hoy: contexto.hoy,
          cantidadPaquetes: contexto.cantidadPaquetes,
          texto: mensaje.texto,
        });
        return clasificacion
          ? entradaDeClasificacion(clasificacion)
          : interpretarSinIa(mensaje.texto);
      }
      default:
        // Audios, fotos, stickers: el bot no los interpreta.
        return { tipo: 'NO_ENTENDIDO' };
    }
  }

  private async entradaDeUbicacion(
    hilo: HiloConPaquetes,
    latitud: number,
    longitud: number,
  ): Promise<Entrada> {
    const zona = await this.geo.resolverZona(latitud, longitud);
    let cobertura: Cobertura = 'MISMA_ZONA';
    if (!zona) cobertura = 'FUERA';
    else if (
      hilo.paquetes.some(
        ({ pedido }) =>
          pedido.zonaDestinoId !== null && pedido.zonaDestinoId !== zona.id,
      )
    )
      cobertura = 'OTRA_ZONA';
    return { tipo: 'UBICACION', latitud, longitud, cobertura };
  }

  /**
   * Coordenadas de un enlace de Maps. Si el enlace ya las trae escritas no se
   * hace ninguna petición; los cortos hay que expandirlos.
   */
  private async coordenadasDeEnlace(
    enlace: string,
  ): Promise<{ lat: number; lng: number } | null> {
    const escritas = this.mapas.extraerCoordenadas(enlace);
    if (escritas) return escritas;
    try {
      return await this.mapas.resolverCoordenadas(enlace);
    } catch {
      return null;
    }
  }

  private contextoDe(
    hilo: HiloConPaquetes,
    estado: EstadoAbierto,
    ahora: Date,
  ): ContextoHilo {
    return {
      estado,
      tieneUbicacion:
        hilo.paquetes.length > 0 &&
        hilo.paquetes.every(
          ({ pedido }) =>
            pedido.latitudDestino !== null && pedido.longitudDestino !== null,
        ),
      disponibilidadConfirmada: hilo.disponibilidadConfirmada,
      repreguntas: hilo.repreguntas,
      diaPropuesto: hilo.fechaPropuesta
        ? fechaBdADia(hilo.fechaPropuesta)
        : null,
      franjaPropuesta: hilo.franjaPropuesta,
      resumenCambio: hilo.resumenCambio,
      cantidadPaquetes: hilo.paquetes.length,
      hoy: diaElSalvador(ahora),
    };
  }

  /** Guarda la decisión de la máquina, ejecuta sus efectos y responde. */
  private async aplicar(
    hilo: HiloConPaquetes,
    decision: Decision,
    clave: string,
    ahora: Date,
  ): Promise<void> {
    const sigueElBot = esEstadoAbierto(decision.estado);
    const escalada = decision.efectos.find((e) => e.tipo === 'ESCALAR');
    const cambios = decision.hilo;
    await this.prisma.$transaction([
      this.prisma.coordinacionEntregaHilo.update({
        where: { id: hilo.id },
        data: {
          estado: decision.estado,
          disponibilidadConfirmada: cambios.disponibilidadConfirmada,
          repreguntas: cambios.repreguntas,
          ...('diaPropuesto' in cambios
            ? {
                fechaPropuesta: cambios.diaPropuesto
                  ? diaAFechaBd(cambios.diaPropuesto)
                  : null,
              }
            : {}),
          ...('franjaPropuesta' in cambios
            ? { franjaPropuesta: cambios.franjaPropuesta ?? null }
            : {}),
          ...('resumenCambio' in cambios
            ? { resumenCambio: cambios.resumenCambio ?? null }
            : {}),
          ...(escalada ? { motivoEscalada: escalada.motivo } : {}),
          // Un hilo escalado sigue abierto: lo cierra el agente.
          cerradoEn:
            sigueElBot || decision.estado === 'ESCALADA' ? null : ahora,
          // El recordatorio se envía una sola vez por hilo.
          recordatorioEn:
            sigueElBot && !hilo.recordatorioEnviadoEn
              ? new Date(ahora.getTime() + this.msRecordatorio)
              : null,
          cierreEn: sigueElBot
            ? new Date(ahora.getTime() + this.msCierre)
            : null,
        },
      }),
      this.prisma.coordinacionEntregaPaquete.updateMany({
        where: { hiloId: hilo.id },
        data: { estado: decision.estado },
      }),
    ]);
    for (const efecto of decision.efectos) await this.ejecutar(hilo, efecto);
    for (const [indice, mensaje] of decision.mensajes.entries()) {
      await this.enviarMensaje(hilo, mensaje, `${clave}:${indice}`, {
        ignorarBaja: decision.estado === 'BAJA',
      });
    }
  }

  private async ejecutar(hilo: HiloConPaquetes, efecto: Efecto): Promise<void> {
    const pedidos = pedidosDe(hilo);
    switch (efecto.tipo) {
      case 'ACTUALIZAR_UBICACION':
        return this.efectos.actualizarUbicacion(
          pedidos,
          efecto.latitud,
          efecto.longitud,
        );
      case 'CONFIRMAR_ENTREGA':
        return this.efectos.confirmar(pedidos);
      case 'REPROGRAMAR':
        return this.efectos.reprogramar(
          pedidos,
          efecto.dia,
          efecto.franja,
          efecto.resumen,
          null,
        );
      case 'ESCALAR':
        await this.efectos.marcarSinConfirmar(pedidos, NOTA_RIDER.ESCALADA);
        return this.efectos.avisarEscalada(hilo.id, pedidos, efecto.motivo);
      case 'REGISTRAR_BAJA':
        return this.registrarBaja(hilo);
    }
  }

  private async registrarBaja(hilo: HiloConPaquetes): Promise<void> {
    await this.prisma.bajaWhatsapp.upsert({
      where: { telefono: hilo.telefono },
      create: { telefono: hilo.telefono },
      update: {
        activa: true,
        registradaEn: new Date(),
        revertidaEn: null,
        revertidaPorId: null,
      },
    });
    await this.efectos.marcarSinConfirmar(pedidosDe(hilo), NOTA_RIDER.BAJA);
  }

  private async escalarPorError(hiloId: string): Promise<void> {
    try {
      const hilo = await this.cargar(hiloId);
      if (!esEstadoAbierto(hilo.estado)) return;
      await this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: {
          estado: 'ESCALADA',
          motivoEscalada: 'ERROR_INTERNO',
          recordatorioEn: null,
          cierreEn: null,
        },
      });
      await this.prisma.coordinacionEntregaPaquete.updateMany({
        where: { hiloId },
        data: { estado: 'ESCALADA' },
      });
      await this.efectos.marcarSinConfirmar(
        pedidosDe(hilo),
        NOTA_RIDER.ESCALADA,
      );
      await this.efectos.avisarEscalada(
        hiloId,
        pedidosDe(hilo),
        'ERROR_INTERNO',
      );
    } catch (error) {
      this.logger.error(
        `No se pudo escalar el hilo ${hiloId}: ${(error as Error).message}`,
      );
    }
  }

  // ── Tiempos ───────────────────────────────────────────────────────────────

  /**
   * Envía los recordatorios que tocan, cierra como «sin respuesta» los hilos
   * vencidos y retoma mensajes que hayan quedado sin atender.
   */
  async procesarVencimientos(
    ahora: Date = new Date(),
  ): Promise<{ recordatorios: number; cerrados: number; retomados: number }> {
    const abiertos = { cerradoEn: null, estado: { in: [...ESTADOS_ABIERTOS] } };
    let cerrados = 0;
    let recordatorios = 0;

    const vencidos = await this.prisma.coordinacionEntregaHilo.findMany({
      where: { ...abiertos, cierreEn: { lte: ahora } },
      select: { id: true },
      take: LOTE,
    });
    for (const { id } of vencidos) {
      await this.conCandado(id, async () => {
        const hilo = await this.cargar(id);
        if (!esEstadoAbierto(hilo.estado) || !vencio(hilo.cierreEn, ahora))
          return;
        if (await this.tienePendientes(id)) return;
        await this.cerrar(id, 'SIN_RESPUESTA', NOTA_RIDER.SIN_RESPUESTA);
        cerrados++;
      });
    }

    const porRecordar = await this.prisma.coordinacionEntregaHilo.findMany({
      where: {
        ...abiertos,
        recordatorioEnviadoEn: null,
        recordatorioEn: { lte: ahora },
        cierreEn: { gt: ahora },
      },
      select: { id: true },
      take: LOTE,
    });
    for (const { id } of porRecordar) {
      await this.conCandado(id, async () => {
        if (await this.recordar(id, ahora)) recordatorios++;
      });
    }

    const rezagados = await this.prisma.coordinacionEntregaMensaje.findMany({
      where: {
        direccion: 'ENTRANTE',
        procesadoEn: null,
        creadoEn: { lte: new Date(ahora.getTime() - MS_MINUTO / 2) },
      },
      distinct: ['hiloId'],
      select: { hiloId: true },
      take: LOTE,
    });
    for (const { hiloId } of rezagados) await this.procesarHilo(hiloId);

    return { recordatorios, cerrados, retomados: rezagados.length };
  }

  /**
   * Recordatorio único del hilo. Con la ventana de 24 h abierta se repite la
   * pregunta pendiente; si la persona nunca escribió, solo se puede usar la
   * plantilla, que pregunta directamente si puede recibir hoy.
   */
  private async recordar(hiloId: string, ahora: Date): Promise<boolean> {
    const hilo = await this.cargar(hiloId);
    if (
      !esEstadoAbierto(hilo.estado) ||
      hilo.recordatorioEnviadoEn ||
      !vencio(hilo.recordatorioEn, ahora) ||
      (await this.tienePendientes(hiloId))
    )
      return false;

    const marcar = { recordatorioEnviadoEn: ahora, recordatorioEn: null };
    if (!(await this.ajustes.generales()).whatsappActivo) {
      // Coordinación apagada desde el panel: el recordatorio cuenta como hecho
      // para que no salga tarde al volver a encenderla.
      await this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: marcar,
      });
      return false;
    }

    const conEntregaPendiente = hilo.paquetes.filter(
      ({ pedido }) =>
        !['ENTREGADO', 'CANCELADO', 'FALLIDO', 'DEVUELTO'].includes(
          pedido.estado,
        ),
    );
    if (conEntregaPendiente.length === 0) {
      // Ya no hay nada que coordinar: no se le insiste.
      await this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: marcar,
      });
      return false;
    }

    const ventanaAbierta =
      hilo.ventanaHasta !== null && hilo.ventanaHasta > ahora;
    if (ventanaAbierta) {
      await this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: marcar,
      });
      await this.enviarMensaje(
        hilo,
        preguntaPendiente(this.contextoDe(hilo, hilo.estado, ahora)),
        `recordatorio:${hiloId}`,
      );
      return true;
    }
    await this.prisma.$transaction([
      this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: { ...marcar, estado: 'ESPERANDO_DISPONIBILIDAD', repreguntas: 0 },
      }),
      this.prisma.coordinacionEntregaPaquete.updateMany({
        where: { hiloId },
        data: { estado: 'ESPERANDO_DISPONIBILIDAD' },
      }),
    ]);
    await this.enviarMensaje(
      hilo,
      {
        tipo: 'PLANTILLA',
        plantilla: PLANTILLA.RECORDATORIO,
        parametros: {
          nombre: limpiarParametro(hilo.nombreDestinatario),
          negocio: limpiarParametro(
            conEntregaPendiente[0].pedido.vendedor.nombreNegocio,
          ),
        },
      },
      `recordatorio:${hiloId}`,
    );
    return true;
  }

  // ── Piezas compartidas con las operaciones del administrador ──────────────

  async cargar(hiloId: string): Promise<HiloConPaquetes> {
    return this.prisma.coordinacionEntregaHilo.findUniqueOrThrow({
      where: { id: hiloId },
      include: INCLUIR_PAQUETES,
    });
  }

  estaDeBaja(telefono: string): Promise<boolean> {
    return this.prisma.bajaWhatsapp
      .count({ where: { telefono, activa: true } })
      .then((total) => total > 0);
  }

  /**
   * Cierra el hilo con un estado final. Si se indica una nota, queda en los
   * pedidos que no llegaron a confirmarse.
   */
  async cerrar(
    hiloId: string,
    estado: EstadoDeCierre,
    notaRider?: string,
  ): Promise<void> {
    const [hilo] = await this.prisma.$transaction([
      this.prisma.coordinacionEntregaHilo.update({
        where: { id: hiloId },
        data: {
          estado,
          cerradoEn: new Date(),
          recordatorioEn: null,
          cierreEn: null,
        },
        include: INCLUIR_PAQUETES,
      }),
      this.prisma.coordinacionEntregaPaquete.updateMany({
        where: { hiloId },
        data: { estado },
      }),
    ]);
    if (notaRider) {
      await this.efectos.marcarSinConfirmar(pedidosDe(hilo), notaRider);
    }
  }

  /**
   * Guarda el mensaje y lo envía. La clave evita enviarlo dos veces si el
   * mismo paso se repite (reintento de un webhook, dos procesos a la vez).
   * Devuelve `null` si no se envió: ya existía o el destinatario está de baja.
   */
  async enviarMensaje(
    hilo: { id: string; telefono: string },
    mensaje: MensajeCloud,
    clave: string,
    opciones: {
      autor?: AutorMensajeCoordinacion;
      agenteId?: string;
      /** Solo para confirmar la baja a quien acaba de pedirla. */
      ignorarBaja?: boolean;
    } = {},
  ): Promise<ResultadoEnvioCloud | null> {
    if (!opciones.ignorarBaja && (await this.estaDeBaja(hilo.telefono))) {
      this.logger.warn(
        `Hilo ${hilo.id}: destinatario de baja, no se le escribe (clave=${clave}).`,
      );
      return null;
    }
    let fila: { id: string };
    try {
      fila = await this.prisma.coordinacionEntregaMensaje.create({
        data: {
          hiloId: hilo.id,
          direccion: 'SALIENTE',
          autor: opciones.autor ?? 'BOT',
          agenteId: opciones.agenteId ?? null,
          tipo: mensaje.tipo,
          texto: textoVisible(mensaje),
          plantilla: mensaje.tipo === 'PLANTILLA' ? mensaje.plantilla : null,
          claveIdempotencia: clave,
        },
        select: { id: true },
      });
    } catch (error) {
      if (esDuplicado(error)) return null;
      throw error;
    }
    const resultado = await this.cloud.enviar(hilo.telefono, mensaje, {
      hiloId: hilo.id,
    });
    await this.prisma.coordinacionEntregaMensaje.update({
      where: { id: fila.id },
      data: {
        estadoEnvio: resultado.estado,
        errorEnvio: resultado.error,
        // En simulación se inventa un identificador para poder probar los
        // avisos de entrega y de fallo que Meta enviaría después.
        waId:
          resultado.waId ??
          (resultado.estado === 'SIMULADO' ? `simulado.${fila.id}` : null),
      },
    });
    return resultado;
  }

  /**
   * Ejecuta `tarea` con el hilo reservado, para que dos procesos no lo
   * atiendan a la vez. Devuelve `false` si otro lo tiene.
   */
  async conCandado(
    hiloId: string,
    tarea: () => Promise<void>,
  ): Promise<boolean> {
    const ahora = new Date();
    const { count } = await this.prisma.coordinacionEntregaHilo.updateMany({
      where: {
        id: hiloId,
        OR: [{ bloqueadoHasta: null }, { bloqueadoHasta: { lt: ahora } }],
      },
      data: { bloqueadoHasta: new Date(ahora.getTime() + MS_CANDADO) },
    });
    if (count === 0) return false;
    try {
      await tarea();
    } finally {
      await this.prisma.coordinacionEntregaHilo.updateMany({
        where: { id: hiloId },
        data: { bloqueadoHasta: null },
      });
    }
    return true;
  }

  private tienePendientes(hiloId: string): Promise<boolean> {
    return this.prisma.coordinacionEntregaMensaje
      .count({ where: { hiloId, direccion: 'ENTRANTE', procesadoEn: null } })
      .then((total) => total > 0);
  }
}

function pedidosDe(hilo: HiloConPaquetes): string[] {
  return hilo.paquetes.map((paquete) => paquete.pedidoId);
}

function vencio(limite: Date | null, ahora: Date): boolean {
  return limite !== null && limite <= ahora;
}

/** Violación de una restricción única de Prisma. */
function esDuplicado(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'P2002'
  );
}

/** Texto que queda en la conversación, tal como lo vio el destinatario. */
function textoVisible(mensaje: MensajeCloud): string {
  switch (mensaje.tipo) {
    case 'PLANTILLA':
      return renderizarPlantilla(mensaje.plantilla, mensaje.parametros);
    case 'BOTONES':
      return `${mensaje.texto}\n${mensaje.botones.map((b) => `[${b.titulo}]`).join(' ')}`;
    default:
      return mensaje.texto;
  }
}
