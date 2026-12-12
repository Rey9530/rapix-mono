import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { AuditoriaServicio } from '../auditoria/auditoria.servicio.js';
import { TelegramServicio } from './telegram/telegram.servicio.js';

/** Acciones con que se registran en auditoría los cambios de interruptor. */
export const ACCION_AUDITORIA = {
  WHATSAPP_GENERAL: 'COORDINACION_WHATSAPP_GENERAL',
  TELEGRAM_GENERAL: 'COORDINACION_TELEGRAM_GENERAL',
  WHATSAPP_VENDEDOR: 'COORDINACION_WHATSAPP_VENDEDOR',
} as const;

const ID_AJUSTES = 'global';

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

  async generales(): Promise<AjustesGenerales> {
    const fila = await this.prisma.ajustesCoordinacion.findUnique({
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
      this.ultimoCambio(ACCION_AUDITORIA.WHATSAPP_GENERAL),
      this.ultimoCambio(ACCION_AUDITORIA.TELEGRAM_GENERAL),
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
    const antes = await this.generales();
    const data: Partial<AjustesGenerales> = {};
    if (cambios.whatsappActivo !== undefined)
      data.whatsappActivo = cambios.whatsappActivo;
    if (cambios.telegramActivo !== undefined)
      data.telegramActivo = cambios.telegramActivo;
    await this.prisma.ajustesCoordinacion.upsert({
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
      await this.auditoria.registrar({
        usuarioId: adminId,
        accion,
        tipoEntidad: 'AjustesCoordinacion',
        entidadId: ID_AJUSTES,
        metadatos: { activo: valor },
      });
    }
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
        perfil.id,
      ),
    };
  }

  async actualizarVendedor(
    usuarioId: string,
    activa: boolean,
    adminId: string,
  ): Promise<AjustesVendedor> {
    const perfil = await this.perfil(usuarioId);
    if (perfil.coordinacionWhatsappActiva !== activa) {
      await this.prisma.perfilVendedor.update({
        where: { usuarioId },
        data: { coordinacionWhatsappActiva: activa },
      });
      await this.auditoria.registrar({
        usuarioId: adminId,
        accion: ACCION_AUDITORIA.WHATSAPP_VENDEDOR,
        tipoEntidad: 'PerfilVendedor',
        entidadId: perfil.id,
        metadatos: { activo: activa },
      });
    }
    return this.vendedor(usuarioId);
  }

  private async perfil(usuarioId: string) {
    const perfil = await this.prisma.perfilVendedor.findUnique({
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
    entidadId?: string,
  ): Promise<UltimoCambio | null> {
    const registro = await this.prisma.registroAuditoria.findFirst({
      where: { accion, ...(entidadId === undefined ? {} : { entidadId }) },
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
