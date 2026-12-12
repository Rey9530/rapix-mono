import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { CompuertaSalienteServicio } from '../../../comun/compuerta-saliente/compuerta-saliente.servicio.js';

const TIEMPO_MAXIMO_MS = 5000;

export type ResultadoTelegram =
  | { enviado: true }
  | { enviado: false; motivo: 'SIN_CONFIGURAR' | 'SIMULADO' | 'ERROR' };

/**
 * Envía textos al grupo de Telegram del equipo (`TELEGRAM_CHAT_ID`) con el bot
 * de `TELEGRAM_BOT_TOKEN`. Nunca lanza: un fallo de Telegram no debe afectar a
 * quien lo llama, y no se reintenta.
 *
 * El token va en la URL de la API, así que de un error solo se registra el
 * código o el estado HTTP, nunca el mensaje ni la configuración de axios.
 */
@Injectable()
export class TelegramServicio implements OnModuleInit {
  private readonly logger = new Logger(TelegramServicio.name);
  private readonly token: string;
  private readonly chatId: string;

  constructor(
    config: ConfigService,
    private readonly compuerta: CompuertaSalienteServicio,
  ) {
    this.token = (config.get<string>('TELEGRAM_BOT_TOKEN') ?? '').trim();
    this.chatId = (config.get<string>('TELEGRAM_CHAT_ID') ?? '').trim();
  }

  /** `true` si hay bot y grupo configurados. */
  get configurado(): boolean {
    return this.token !== '' && this.chatId !== '';
  }

  onModuleInit(): void {
    if (!this.configurado) {
      this.logger.warn(
        'Avisos por Telegram sin configurar (faltan TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID): no se enviarán.',
      );
    }
  }

  async enviarAlEquipo(
    texto: string,
    accion: string,
    referencia?: Record<string, string | null>,
  ): Promise<ResultadoTelegram> {
    // La compuerta va primero: en local, sin bot, el log muestra igualmente
    // qué se habría enviado.
    if (!this.compuerta.permitir({ canal: 'TELEGRAM', accion, referencia })) {
      return { enviado: false, motivo: 'SIMULADO' };
    }
    if (!this.configurado) return { enviado: false, motivo: 'SIN_CONFIGURAR' };
    try {
      await axios.post(
        `https://api.telegram.org/bot${this.token}/sendMessage`,
        {
          chat_id: this.chatId,
          text: texto,
          link_preview_options: { is_disabled: true },
        },
        { timeout: TIEMPO_MAXIMO_MS },
      );
      return { enviado: true };
    } catch (error) {
      this.logger.error(
        `Fallo enviando aviso por Telegram: accion=${accion} error=${codigoDeError(error)}`,
      );
      return { enviado: false, motivo: 'ERROR' };
    }
  }
}

function codigoDeError(error: unknown): string {
  const { response, code } = (error ?? {}) as {
    response?: { status?: number };
    code?: string;
  };
  return String(response?.status ?? code ?? 'DESCONOCIDO');
}
