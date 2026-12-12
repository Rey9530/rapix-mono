import { describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CoordinacionEntregaControlador } from './coordinacion-entrega.controlador.js';
import type { ResultadoInicio } from './coordinacion-entrega.servicio.js';
import { TEXTO_PRUEBA_TELEGRAM } from './telegram/texto-aviso-escalada.js';

function controlador(resultado: ResultadoInicio) {
  const coordinacion = { iniciarParaPedido: () => Promise.resolve(resultado) };
  return new CoordinacionEntregaControlador(
    {} as never,
    coordinacion as never,
    {} as never,
    {} as never,
  );
}

async function errorDe(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    return error as ConflictException;
  }
  throw new Error('se esperaba un error');
}

describe('CoordinacionEntregaControlador.iniciar', () => {
  it('con la coordinación apagada responde 409 COORDINACION_PAUSADA', async () => {
    const error = await errorDe(controlador('PAUSADA').iniciar('p-1'));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual({
      codigo: 'COORDINACION_PAUSADA',
      mensaje: 'La coordinación por WhatsApp está apagada desde Configuración.',
    });
  });

  it('con el vendedor apagado responde 409 VENDEDOR_PAUSADO', async () => {
    const error = await errorDe(controlador('VENDEDOR_PAUSADO').iniciar('p-1'));
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.getResponse()).toEqual({
      codigo: 'VENDEDOR_PAUSADO',
      mensaje: 'La coordinación por WhatsApp está apagada para este vendedor.',
    });
  });

  it('los demás resultados se devuelven como antes', async () => {
    await expect(controlador('INICIADA').iniciar('p-1')).resolves.toEqual({
      resultado: 'INICIADA',
    });
  });
});

describe('CoordinacionEntregaControlador: ajustes', () => {
  const admin = { id: 'admin-1' } as never;

  it('PATCH ajustes sin ningún interruptor responde 400 SIN_CAMBIOS', async () => {
    const actualizarGenerales = jest.fn();
    const c = new CoordinacionEntregaControlador(
      {} as never,
      {} as never,
      { actualizarGenerales } as never,
      {} as never,
    );
    const error = await errorDe(
      Promise.resolve().then(() => c.actualizarAjustes({}, admin)),
    );
    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.getResponse()).toEqual({
      codigo: 'SIN_CAMBIOS',
      mensaje: 'Indica whatsappActivo o telegramActivo.',
    });
    expect(actualizarGenerales).not.toHaveBeenCalled();
  });

  it('PATCH ajustes pasa los cambios y el administrador', async () => {
    const actualizarGenerales = jest.fn<
      (...args: unknown[]) => Promise<object>
    >(() => Promise.resolve({}));
    const c = new CoordinacionEntregaControlador(
      {} as never,
      {} as never,
      { actualizarGenerales } as never,
      {} as never,
    );
    await c.actualizarAjustes({ telegramActivo: false }, admin);
    expect(actualizarGenerales).toHaveBeenCalledWith(
      { telegramActivo: false },
      'admin-1',
    );
  });

  it('la prueba de Telegram envía el texto de prueba', async () => {
    const enviarAlEquipo = jest.fn<(...args: unknown[]) => Promise<object>>(
      () => Promise.resolve({ enviado: false, motivo: 'SIMULADO' }),
    );
    const c = new CoordinacionEntregaControlador(
      {} as never,
      {} as never,
      {} as never,
      { enviarAlEquipo } as never,
    );
    await expect(c.probarTelegram()).resolves.toEqual({
      enviado: false,
      motivo: 'SIMULADO',
    });
    expect(enviarAlEquipo).toHaveBeenCalledWith(
      TEXTO_PRUEBA_TELEGRAM,
      'prueba',
    );
  });

  it('PATCH vendedor pasa el usuario, el valor y el administrador', async () => {
    const actualizarVendedor = jest.fn<(...args: unknown[]) => Promise<object>>(
      () => Promise.resolve({}),
    );
    const c = new CoordinacionEntregaControlador(
      {} as never,
      {} as never,
      { actualizarVendedor } as never,
      {} as never,
    );
    await c.actualizarVendedor('u-1', { activa: false }, admin);
    expect(actualizarVendedor).toHaveBeenCalledWith('u-1', false, 'admin-1');
  });
});
