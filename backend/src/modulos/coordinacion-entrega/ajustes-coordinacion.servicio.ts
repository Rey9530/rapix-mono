import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { AuditoriaServicio } from '../auditoria/auditoria.servicio.js';
import { TelegramServicio } from './telegram/telegram.servicio.js';

/** Acciones con que se registran en auditoría los cambios de interruptor. */
export const ACCION_AUDITORIA = {
  WHATSAPP_GENERAL: 'COORDINACION_WHATSAPP_GENERAL',
  TELEGRAM_GENERAL: 'COORDINACION_TELEGRAM_GENERAL',
  WHATSAPP_VENDEDOR: 'COORDINACION_WHATSAPP_VENDEDOR',
} as const;

/**
 * `tipoEntidad` de esos registros. La consulta de «Último cambio» filtra por
 * tipo y entidad para usar el índice `(tipoEntidad, entidadId)` de la tabla.
 */
const TIPO_ENTIDAD = {
  AJUSTES: 'AjustesCoordinacion',
  PERFIL_VENDEDOR: 'PerfilVendedor',
} as const;

const ID_AJUSTES = 'global';

/**
 * Candados de transacción (`pg_advisory_xact_lock`): los cambios de un mismo
 * interruptor se aplican de uno en uno. Así cada cambio lee el valor que dejó
 * el anterior y el último registro de auditoría coincide con el valor
 * guardado aunque dos administradores lo cambien a la vez.
 */
const CANDADO_AJUSTES = 'coordinacion-ajustes';
const candadoVendedor = (usuarioId: string) =>
  `coordinacion-vendedor:${usuarioId}`;

export interface AjustesGenerales {
  whatsappActivo: boolean;
  telegramActivo: boolean;
}

export interface UltimoCambio {
  usuario: string | null;
  fecha: Date;
}

export interface VistaAjustes extends AjustesGenerales {
  /** Valor de `COORDINACION_ENTREGA_CANAL` en el servidor. */
  canalServidor: string;
  telegramConfigurado: boolean;
  ultimoCambio: {
    whatsappActivo: UltimoCambio | null;
    telegramActivo: UltimoCambio | null;
  };
}

export interface AjustesVendedor {
  activa: boolean;
  consentimiento: { autorizado: boolean; autorizadoEn: Date | null };
  ultimoCambio: UltimoCambio | null;
}

/**
 * Interruptores de la coordinación de entrega: WhatsApp a destinatarios y
 * avisos por Telegram (generales) y WhatsApp por vendedor. Se leen de la base
 * en cada uso, sin caché, para que un cambio en el panel aplique al instante
 * en todas las instancias. Sin la fila `global`, todo está encendido.
 */
@Injectable()
export class AjustesCoordinacionServicio {
  private readonly canalServidor: string;

  constructor(
    private readonly prisma: PrismaServicio,
    private readonly auditoria: AuditoriaServicio,
    config: ConfigService,
    private readonly telegram: TelegramServicio,
  ) {
    this.canalServidor =
      config.get<string>('COORDINACION_ENTREGA_CANAL') ?? 'baileys';
  }

  async generales(
    cliente: Prisma.TransactionClient = this.prisma,
  ): Promise<AjustesGenerales> {
    const fila = await cliente.ajustesCoordinacion.findUnique({
      where: { id: ID_AJUSTES },
    });
    return {
      whatsappActivo: fila?.whatsappActivo ?? true,
      telegramActivo: fila?.telegramActivo ?? true,
    };
  }

  async vista(): Promise<VistaAjustes> {
    const [generales, whatsapp, telegram] = await Promise.all([
      this.generales(),
      this.ultimoCambio(
        ACCION_AUDITORIA.WHATSAPP_GENERAL,
        TIPO_ENTIDAD.AJUSTES,
        ID_AJUSTES,
      ),
      this.ultimoCambio(
        ACCION_AUDITORIA.TELEGRAM_GENERAL,
        TIPO_ENTIDAD.AJUSTES,
        ID_AJUSTES,
      ),
    ]);
    return {
      ...generales,
      canalServidor: this.canalServidor,
      telegramConfigurado: this.telegram.configurado,
      ultimoCambio: { whatsappActivo: whatsapp, telegramActivo: telegram },
    };
  }

  async actualizarGenerales(
    cambios: Partial<AjustesGenerales>,
    adminId: string,
  ): Promise<VistaAjustes> {
    const data: Partial<AjustesGenerales> = {};
    if (cambios.whatsappActivo !== undefined)
      data.whatsappActivo = cambios.whatsappActivo;
    if (cambios.telegramActivo !== undefined)
      data.telegramActivo = cambios.telegramActivo;

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${CANDADO_AJUSTES}))::text`;
      const antes = await this.generales(tx);
      await tx.ajustesCoordinacion.upsert({
        where: { id: ID_AJUSTES },
        create: { id: ID_AJUSTES, ...data },
        update: data,
      });

      const auditables: [keyof AjustesGenerales, string][] = [
        ['whatsappActivo', ACCION_AUDITORIA.WHATSAPP_GENERAL],
        ['telegramActivo', ACCION_AUDITORIA.TELEGRAM_GENERAL],
      ];
      for (const [clave, accion] of auditables) {
        const valor = data[clave];
        if (valor === undefined || valor === antes[clave]) continue;
        await this.auditoria.registrar(
          {
            usuarioId: adminId,
            accion,
            tipoEntidad: TIPO_ENTIDAD.AJUSTES,
            entidadId: ID_AJUSTES,
            metadatos: { activo: valor },
          },
          tx,
        );
      }
    });
    return this.vista();
  }

  async vendedor(usuarioId: string): Promise<AjustesVendedor> {
    const perfil = await this.perfil(usuarioId);
    return {
      activa: perfil.coordinacionWhatsappActiva,
      consentimiento: {
        autorizado: perfil.contactoWhatsappAutorizadoEn !== null,
        autorizadoEn: perfil.contactoWhatsappAutorizadoEn,
      },
      ultimoCambio: await this.ultimoCambio(
        ACCION_AUDITORIA.WHATSAPP_VENDEDOR,
        TIPO_ENTIDAD.PERFIL_VENDEDOR,
        perfil.id,
      ),
    };
  }

  async actualizarVendedor(
    usuarioId: string,
    activa: boolean,
    adminId: string,
  ): Promise<AjustesVendedor> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${candadoVendedor(usuarioId)}))::text`;
      const perfil = await this.perfil(usuarioId, tx);
      if (perfil.coordinacionWhatsappActiva === activa) return;
      await tx.perfilVendedor.update({
        where: { usuarioId },
        data: { coordinacionWhatsappActiva: activa },
      });
      await this.auditoria.registrar(
        {
          usuarioId: adminId,
          accion: ACCION_AUDITORIA.WHATSAPP_VENDEDOR,
          tipoEntidad: TIPO_ENTIDAD.PERFIL_VENDEDOR,
          entidadId: perfil.id,
          metadatos: { activo: activa },
        },
        tx,
      );
    });
    return this.vendedor(usuarioId);
  }

  private async perfil(
    usuarioId: string,
    cliente: Prisma.TransactionClient = this.prisma,
  ) {
    const perfil = await cliente.perfilVendedor.findUnique({
      where: { usuarioId },
      select: {
        id: true,
        coordinacionWhatsappActiva: true,
        contactoWhatsappAutorizadoEn: true,
      },
    });
    if (!perfil)
      throw new NotFoundException({ codigo: 'PERFIL_VENDEDOR_NO_ENCONTRADO' });
    return perfil;
  }

  private async ultimoCambio(
    accion: string,
    tipoEntidad: string,
    entidadId: string,
  ): Promise<UltimoCambio | null> {
    const registro = await this.prisma.registroAuditoria.findFirst({
      where: { accion, tipoEntidad, entidadId },
      orderBy: { creadoEn: 'desc' },
      select: { creadoEn: true, usuario: { select: { nombreCompleto: true } } },
    });
    if (!registro) return null;
    return {
      usuario: registro.usuario?.nombreCompleto ?? null,
      fecha: registro.creadoEn,
    };
  }
}
