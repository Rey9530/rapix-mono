import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import {
  CompuertaSalienteServicio,
  resolverModoSaliente,
} from './compuerta-saliente.servicio.js';

describe('resolverModoSaliente', () => {
  it('respeta el valor explícito', () => {
    expect(resolverModoSaliente({ MODO_SALIENTE: 'real' })).toBe('real');
    expect(resolverModoSaliente({ MODO_SALIENTE: 'dry-run' })).toBe('dry-run');
    expect(
      resolverModoSaliente({
        MODO_SALIENTE: 'dry-run',
        NODE_ENV: 'production',
      }),
    ).toBe('dry-run');
  });

  it('sin valor, solo producción envía de verdad', () => {
    expect(resolverModoSaliente({ NODE_ENV: 'production' })).toBe('real');
    expect(resolverModoSaliente({ NODE_ENV: 'development' })).toBe('dry-run');
    expect(resolverModoSaliente({ NODE_ENV: 'test' })).toBe('dry-run');
    expect(resolverModoSaliente({})).toBe('dry-run');
  });

  it('un valor desconocido no habilita envíos fuera de producción', () => {
    expect(
      resolverModoSaliente({ MODO_SALIENTE: 'si', NODE_ENV: 'development' }),
    ).toBe('dry-run');
  });
});

describe('CompuertaSalienteServicio', () => {
  const entornoOriginal = { ...process.env };
  let aviso: jest.Spied<typeof Logger.prototype.warn>;

  beforeEach(() => {
    aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...entornoOriginal };
    aviso.mockRestore();
  });

  it('en dry-run no permite el envío y lo deja en el log', () => {
    process.env.MODO_SALIENTE = 'dry-run';
    const compuerta = new CompuertaSalienteServicio();

    const permitido = compuerta.permitir({
      canal: 'PUSH',
      accion: 'notificacion',
      referencia: { usuario: 'u1', plantilla: 'PEDIDO_ENTREGADO_VENDEDOR' },
    });

    expect(permitido).toBe(false);
    expect(compuerta.esSimulado()).toBe(true);
    expect(aviso).toHaveBeenCalledWith(
      '[DRY-RUN] canal=PUSH accion=notificacion usuario=u1 plantilla=PEDIDO_ENTREGADO_VENDEDOR — NO enviado',
    );
  });

  it('omite del log las referencias vacías', () => {
    process.env.MODO_SALIENTE = 'dry-run';
    const compuerta = new CompuertaSalienteServicio();

    compuerta.permitir({
      canal: 'EMAIL',
      accion: 'notificacion-smtp',
      referencia: { usuario: null, plantilla: undefined, pedido: 'p1' },
    });

    expect(aviso).toHaveBeenCalledWith(
      '[DRY-RUN] canal=EMAIL accion=notificacion-smtp pedido=p1 — NO enviado',
    );
  });

  it('en real permite el envío sin registrar nada', () => {
    process.env.MODO_SALIENTE = 'real';
    const compuerta = new CompuertaSalienteServicio();

    expect(compuerta.permitir({ canal: 'WHATSAPP', accion: 'texto' })).toBe(
      true,
    );
    expect(compuerta.esSimulado()).toBe(false);
    expect(aviso).not.toHaveBeenCalled();
  });
});
