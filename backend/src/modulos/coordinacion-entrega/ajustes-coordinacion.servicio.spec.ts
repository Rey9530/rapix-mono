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
  /** Orden de las operaciones; las hechas con el cliente de la transacción llevan «tx:». */
  operaciones: string[] = [];
  private prefijo = '';

  private anotar(operacion: string) {
    this.operaciones.push(this.prefijo + operacion);
  }

  ajustesCoordinacion = {
    findUnique: () => {
      this.anotar('leer-ajustes');
      return Promise.resolve(this.fila ? { ...this.fila } : null);
    },
    upsert: ({
      create,
      update,
    }: {
      create: Partial<FilaAjustes>;
      update: Partial<FilaAjustes>;
    }) => {
      this.anotar('guardar-ajustes');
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
    findUnique: ({ where }: { where: { usuarioId: string } }) => {
      this.anotar('leer-perfil');
      return Promise.resolve(
        this.perfiles.find((p) => p.usuarioId === where.usuarioId) ?? null,
      );
    },
    update: ({
      where,
      data,
    }: {
      where: { usuarioId: string };
      data: Partial<Perfil>;
    }) => {
      this.anotar('guardar-perfil');
      const perfil = this.perfiles.find((p) => p.usuarioId === where.usuarioId);
      if (!perfil) throw new Error('perfil inexistente');
      Object.assign(perfil, data);
      return Promise.resolve({ ...perfil });
    },
  };

  consultasAuditoria: Record<string, unknown>[] = [];

  registroAuditoria = {
    findFirst: ({
      where,
    }: {
      where: { accion: string; entidadId?: string };
    }) => {
      this.consultasAuditoria.push(where);
      return Promise.resolve(
        this.registros
          .filter(
            (r) =>
              r.accion === where.accion &&
              (where.entidadId === undefined ||
                r.entidadId === where.entidadId),
          )
          .sort((a, b) => b.creadoEn.getTime() - a.creadoEn.getTime())[0] ??
          null,
      );
    },
  };

  /** Lo que recibe el callback de `$transaction`: las mismas tablas, anotadas con «tx:». */
  readonly tx = {
    $queryRaw: (_partes: TemplateStringsArray, ...valores: unknown[]) => {
      this.operaciones.push(`tx:candado:${String(valores[0])}`);
      return Promise.resolve([]);
    },
    ajustesCoordinacion: this.conTx(this.ajustesCoordinacion),
    perfilVendedor: this.conTx(this.perfilVendedor),
    registroAuditoria: this.conTx(this.registroAuditoria),
  };

  $transaction = <T>(fn: (tx: PrismaFalso['tx']) => Promise<T>) => fn(this.tx);

  private conTx<M extends object>(modelo: M): M {
    return Object.fromEntries(
      Object.entries(modelo).map(([nombre, metodo]) => [
        nombre,
        (...args: unknown[]) => {
          this.prefijo = 'tx:';
          try {
            return (metodo as (...a: unknown[]) => unknown)(...args);
          } finally {
            this.prefijo = '';
          }
        },
      ]),
    ) as M;
  }
}

class AuditoriaFalsa {
  llamadas: RegistroAuditoriaInput[] = [];
  /** Cliente con que se escribió cada registro (`undefined`: el de fuera de la transacción). */
  clientes: unknown[] = [];
  registrar(input: RegistroAuditoriaInput, cliente?: unknown) {
    this.llamadas.push(input);
    this.clientes.push(cliente);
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

  it('«Último cambio» filtra por las columnas del índice (tipoEntidad, entidadId)', async () => {
    await servicio.vista();
    await servicio.vendedor('vendedor-1');
    expect(prisma.consultasAuditoria).toEqual([
      {
        accion: 'COORDINACION_WHATSAPP_GENERAL',
        tipoEntidad: 'AjustesCoordinacion',
        entidadId: 'global',
      },
      {
        accion: 'COORDINACION_TELEGRAM_GENERAL',
        tipoEntidad: 'AjustesCoordinacion',
        entidadId: 'global',
      },
      {
        accion: 'COORDINACION_WHATSAPP_VENDEDOR',
        tipoEntidad: 'PerfilVendedor',
        entidadId: 'perfil-1',
      },
    ]);
  });

  it('cambios simultáneos: con el candado tomado lee el valor anterior, guarda y audita en la misma transacción', async () => {
    await servicio.actualizarGenerales({ whatsappActivo: false }, 'admin-1');
    expect(prisma.operaciones.filter((op) => op.startsWith('tx:'))).toEqual([
      'tx:candado:coordinacion-ajustes',
      'tx:leer-ajustes',
      'tx:guardar-ajustes',
    ]);
    expect(auditoria.clientes).toEqual([prisma.tx]);
  });

  it('cambios simultáneos del mismo vendedor: candado por vendedor, lectura, cambio y auditoría en la misma transacción', async () => {
    await servicio.actualizarVendedor('vendedor-1', false, 'admin-1');
    expect(prisma.operaciones.filter((op) => op.startsWith('tx:'))).toEqual([
      'tx:candado:coordinacion-vendedor:vendedor-1',
      'tx:leer-perfil',
      'tx:guardar-perfil',
    ]);
    expect(auditoria.clientes).toEqual([prisma.tx]);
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
