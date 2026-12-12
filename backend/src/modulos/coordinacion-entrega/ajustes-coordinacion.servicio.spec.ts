import { beforeEach, describe, expect, it } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import type {
  AuditoriaServicio,
  RegistroAuditoriaInput,
} from '../auditoria/auditoria.servicio.js';
import { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import type { TelegramServicio } from './telegram/telegram.servicio.js';

interface FilaAjustes {
  id: string;
  whatsappActivo: boolean;
  telegramActivo: boolean;
}
interface Perfil {
  id: string;
  usuarioId: string;
  coordinacionWhatsappActiva: boolean;
  contactoWhatsappAutorizadoEn: Date | null;
}
interface Registro {
  accion: string;
  entidadId: string | null;
  creadoEn: Date;
  usuario: { nombreCompleto: string } | null;
}

/** Prisma en memoria con lo justo para `AjustesCoordinacionServicio`. */
class PrismaFalso {
  fila: FilaAjustes | null = null;
  perfiles: Perfil[] = [];
  registros: Registro[] = [];

  ajustesCoordinacion = {
    findUnique: () => Promise.resolve(this.fila ? { ...this.fila } : null),
    upsert: ({
      create,
      update,
    }: {
      create: Partial<FilaAjustes>;
      update: Partial<FilaAjustes>;
    }) => {
      this.fila = this.fila
        ? { ...this.fila, ...update }
        : {
            id: 'global',
            whatsappActivo: true,
            telegramActivo: true,
            ...create,
          };
      return Promise.resolve({ ...this.fila });
    },
  };

  perfilVendedor = {
    findUnique: ({ where }: { where: { usuarioId: string } }) =>
      Promise.resolve(
        this.perfiles.find((p) => p.usuarioId === where.usuarioId) ?? null,
      ),
    update: ({
      where,
      data,
    }: {
      where: { usuarioId: string };
      data: Partial<Perfil>;
    }) => {
      const perfil = this.perfiles.find((p) => p.usuarioId === where.usuarioId);
      if (!perfil) throw new Error('perfil inexistente');
      Object.assign(perfil, data);
      return Promise.resolve({ ...perfil });
    },
  };

  registroAuditoria = {
    findFirst: ({ where }: { where: { accion: string; entidadId?: string } }) =>
      Promise.resolve(
        this.registros
          .filter(
            (r) =>
              r.accion === where.accion &&
              (where.entidadId === undefined ||
                r.entidadId === where.entidadId),
          )
          .sort((a, b) => b.creadoEn.getTime() - a.creadoEn.getTime())[0] ??
          null,
      ),
  };
}

class AuditoriaFalsa {
  llamadas: RegistroAuditoriaInput[] = [];
  registrar(input: RegistroAuditoriaInput) {
    this.llamadas.push(input);
    return Promise.resolve({} as never);
  }
}

describe('AjustesCoordinacionServicio', () => {
  let prisma: PrismaFalso;
  let auditoria: AuditoriaFalsa;
  let servicio: AjustesCoordinacionServicio;

  beforeEach(() => {
    prisma = new PrismaFalso();
    auditoria = new AuditoriaFalsa();
    const config = {
      get: (clave: string) =>
        clave === 'COORDINACION_ENTREGA_CANAL' ? 'cloud-api' : undefined,
    } as unknown as ConfigService;
    const telegram = { configurado: false } as TelegramServicio;
    servicio = new AjustesCoordinacionServicio(
      prisma as unknown as PrismaServicio,
      auditoria as unknown as AuditoriaServicio,
      config,
      telegram,
    );
    prisma.perfiles.push({
      id: 'perfil-1',
      usuarioId: 'vendedor-1',
      coordinacionWhatsappActiva: true,
      contactoWhatsappAutorizadoEn: new Date('2026-12-05T15:00:00Z'),
    });
  });

  it('sin fila global, todo encendido', async () => {
    await expect(servicio.generales()).resolves.toEqual({
      whatsappActivo: true,
      telegramActivo: true,
    });
  });

  it('actualizar sin fila global la crea', async () => {
    await servicio.actualizarGenerales({ whatsappActivo: false }, 'admin-1');
    expect(prisma.fila).toMatchObject({
      id: 'global',
      whatsappActivo: false,
      telegramActivo: true,
    });
  });

  it('audita solo lo que cambia', async () => {
    prisma.fila = { id: 'global', whatsappActivo: true, telegramActivo: true };
    await servicio.actualizarGenerales(
      { whatsappActivo: true, telegramActivo: false },
      'admin-1',
    );
    expect(auditoria.llamadas).toEqual([
      {
        usuarioId: 'admin-1',
        accion: 'COORDINACION_TELEGRAM_GENERAL',
        tipoEntidad: 'AjustesCoordinacion',
        entidadId: 'global',
        metadatos: { activo: false },
      },
    ]);
  });

  it('vista trae el último cambio con el nombre', async () => {
    const fecha = new Date('2026-12-11T21:30:00Z');
    prisma.registros.push(
      {
        accion: 'COORDINACION_WHATSAPP_GENERAL',
        entidadId: 'global',
        creadoEn: new Date('2026-12-10T10:00:00Z'),
        usuario: { nombreCompleto: 'Otro Admin' },
      },
      {
        accion: 'COORDINACION_WHATSAPP_GENERAL',
        entidadId: 'global',
        creadoEn: fecha,
        usuario: { nombreCompleto: 'Ana Prueba' },
      },
    );
    const vista = await servicio.vista();
    expect(vista.ultimoCambio.whatsappActivo).toEqual({
      usuario: 'Ana Prueba',
      fecha,
    });
    expect(vista.ultimoCambio.telegramActivo).toBeNull();
    expect(vista.canalServidor).toBe('cloud-api');
    expect(vista.telegramConfigurado).toBe(false);
  });

  it('vendedor inexistente → 404', async () => {
    await expect(servicio.vendedor('no-existe')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('apagar un vendedor no toca su consentimiento', async () => {
    const resultado = await servicio.actualizarVendedor(
      'vendedor-1',
      false,
      'admin-1',
    );
    expect(resultado.activa).toBe(false);
    expect(resultado.consentimiento).toEqual({
      autorizado: true,
      autorizadoEn: new Date('2026-12-05T15:00:00Z'),
    });
    expect(auditoria.llamadas).toEqual([
      {
        usuarioId: 'admin-1',
        accion: 'COORDINACION_WHATSAPP_VENDEDOR',
        tipoEntidad: 'PerfilVendedor',
        entidadId: 'perfil-1',
        metadatos: { activo: false },
      },
    ]);
  });

  it('repetir el mismo valor no audita', async () => {
    await servicio.actualizarVendedor('vendedor-1', true, 'admin-1');
    expect(auditoria.llamadas).toHaveLength(0);
  });
});
