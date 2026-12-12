import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import axios from 'axios';
import type { CompuertaSalienteServicio } from '../../../comun/compuerta-saliente/compuerta-saliente.servicio.js';
import { TelegramServicio } from './telegram.servicio.js';

const TOKEN = '123456:token-secreto-de-prueba';

function crear(valores: Record<string, string>, permitido: boolean) {
  const config = {
    get: (clave: string) => valores[clave],
  } as unknown as ConfigService;
  const permitir = jest.fn<CompuertaSalienteServicio['permitir']>(
    () => permitido,
  );
  const compuerta = { permitir } as unknown as CompuertaSalienteServicio;
  return { servicio: new TelegramServicio(config, compuerta), permitir };
}

describe('TelegramServicio', () => {
  let post: jest.Spied<typeof axios.post>;
  let errorLog: jest.Spied<typeof Logger.prototype.error>;
  let warnLog: jest.Spied<typeof Logger.prototype.warn>;

  beforeEach(() => {
    post = jest.spyOn(axios, 'post');
    errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    warnLog = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    post.mockRestore();
    errorLog.mockRestore();
    warnLog.mockRestore();
  });

  it('en dry-run no llama a Telegram', async () => {
    const { servicio, permitir } = crear(
      { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '-100' },
      false,
    );
    await expect(servicio.enviarAlEquipo('hola', 'escalada')).resolves.toEqual({
      enviado: false,
      motivo: 'SIMULADO',
    });
    expect(post).not.toHaveBeenCalled();
    expect(permitir).toHaveBeenCalledWith(
      expect.objectContaining({ canal: 'TELEGRAM', accion: 'escalada' }),
    );
  });

  it('sin token o sin chat no envía', async () => {
    const sinChat = crear({ TELEGRAM_BOT_TOKEN: TOKEN }, true).servicio;
    const sinToken = crear({ TELEGRAM_CHAT_ID: '-100' }, true).servicio;
    expect(sinChat.configurado).toBe(false);
    expect(sinToken.configurado).toBe(false);
    await expect(sinChat.enviarAlEquipo('hola', 'escalada')).resolves.toEqual({
      enviado: false,
      motivo: 'SIN_CONFIGURAR',
    });
    await expect(sinToken.enviarAlEquipo('hola', 'escalada')).resolves.toEqual({
      enviado: false,
      motivo: 'SIN_CONFIGURAR',
    });
    expect(post).not.toHaveBeenCalled();
  });

  it('envía al chat del equipo', async () => {
    post.mockResolvedValue({ data: { ok: true } });
    const { servicio } = crear(
      { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '-100' },
      true,
    );
    expect(servicio.configurado).toBe(true);
    await expect(servicio.enviarAlEquipo('hola', 'escalada')).resolves.toEqual({
      enviado: true,
    });
    expect(post).toHaveBeenCalledWith(
      `https://api.telegram.org/bot${TOKEN}/sendMessage`,
      {
        chat_id: '-100',
        text: 'hola',
        link_preview_options: { is_disabled: true },
      },
      { timeout: 5000 },
    );
  });

  it('no registra el token cuando falla', async () => {
    const error = Object.assign(
      new Error(
        `connect ECONNREFUSED https://api.telegram.org/bot${TOKEN}/sendMessage`,
      ),
      {
        code: 'ECONNREFUSED',
        config: { url: `https://api.telegram.org/bot${TOKEN}` },
      },
    );
    post.mockRejectedValue(error);
    const { servicio } = crear(
      { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '-100' },
      true,
    );
    await expect(servicio.enviarAlEquipo('hola', 'escalada')).resolves.toEqual({
      enviado: false,
      motivo: 'ERROR',
    });
    const registrado = [...errorLog.mock.calls, ...warnLog.mock.calls]
      .flat()
      .map((parte) =>
        typeof parte === 'string' ? parte : JSON.stringify(parte),
      )
      .join('\n');
    expect(registrado).toContain('ECONNREFUSED');
    expect(registrado).not.toContain('token-secreto-de-prueba');
  });
});
