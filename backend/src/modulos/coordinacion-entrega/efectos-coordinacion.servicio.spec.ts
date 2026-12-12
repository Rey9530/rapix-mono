import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import type { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import { EfectosCoordinacionServicio } from './efectos-coordinacion.servicio.js';
import type { TelegramServicio } from './telegram/telegram.servicio.js';
import { textoAvisoEscalada } from './telegram/texto-aviso-escalada.js';

function crear(opciones: { telegramActivo: boolean; telegramFalla?: boolean }) {
  const prisma = {
    pedido: {
      findFirst: () =>
        Promise.resolve({ id: 'p-1', codigoSeguimiento: 'RPX-0001' }),
    },
    usuario: {
      findMany: () => Promise.resolve([{ id: 'admin-1' }, { id: 'admin-2' }]),
    },
  } as unknown as PrismaServicio;
  const enviarNotificacion = jest.fn(() => Promise.resolve({}));
  const enviarAlEquipo = jest.fn<(...args: unknown[]) => Promise<object>>(() =>
    opciones.telegramFalla
      ? Promise.reject(new Error('caído'))
      : Promise.resolve({ enviado: true }),
  );
  const config = {
    get: (clave: string) =>
      clave === 'URL_PANEL_ADMIN' ? 'https://admin.rapix.test' : undefined,
  } as unknown as ConfigService;
  const ajustes = {
    generales: () =>
      Promise.resolve({
        whatsappActivo: true,
        telegramActivo: opciones.telegramActivo,
      }),
  } as unknown as AjustesCoordinacionServicio;
  const servicio = new EfectosCoordinacionServicio(
    prisma,
    {} as never,
    { enviar: enviarNotificacion } as never,
    {} as never,
    config,
    { enviarAlEquipo } as unknown as TelegramServicio,
    ajustes,
  );
  return { servicio, enviarNotificacion, enviarAlEquipo };
}

describe('EfectosCoordinacionServicio.avisarEscalada', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('avisa al grupo con el enlace y sin datos personales', async () => {
    const { servicio, enviarNotificacion, enviarAlEquipo } = crear({
      telegramActivo: true,
    });
    await servicio.avisarEscalada('h-1', ['p-1'], 'PIDE_PERSONA');
    expect(enviarAlEquipo).toHaveBeenCalledTimes(1);
    expect(enviarAlEquipo).toHaveBeenCalledWith(
      textoAvisoEscalada({
        codigoSeguimiento: 'RPX-0001',
        motivo: 'pidió hablar con una persona',
        urlPanel: 'https://admin.rapix.test',
        hiloId: 'h-1',
      }),
      'escalada',
      { hiloId: 'h-1' },
    );
    expect(enviarNotificacion).toHaveBeenCalledTimes(2);
  });

  it('con Telegram apagado solo hay push', async () => {
    const { servicio, enviarNotificacion, enviarAlEquipo } = crear({
      telegramActivo: false,
    });
    await servicio.avisarEscalada('h-1', ['p-1'], 'PIDE_PERSONA');
    expect(enviarAlEquipo).not.toHaveBeenCalled();
    expect(enviarNotificacion).toHaveBeenCalledTimes(2);
  });

  it('no avisa cuando un agente toma la conversación', async () => {
    const { servicio, enviarAlEquipo } = crear({ telegramActivo: true });
    await servicio.avisarEscalada('h-1', ['p-1'], 'TOMADA_POR_AGENTE');
    expect(enviarAlEquipo).not.toHaveBeenCalled();
  });

  it('un fallo de Telegram no rompe la escalada', async () => {
    const { servicio, enviarNotificacion } = crear({
      telegramActivo: true,
      telegramFalla: true,
    });
    await expect(
      servicio.avisarEscalada('h-1', ['p-1'], 'NO_ENTENDIDO'),
    ).resolves.toBeUndefined();
    expect(enviarNotificacion).toHaveBeenCalledTimes(2);
  });
});
