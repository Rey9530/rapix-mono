import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EsquemaLecturaVineta,
  INSTRUCCIONES_LECTURA_VINETA,
  PETICION_LECTURA_VINETA,
  type LecturaVineta,
} from './vineta-lectura.js';
import type { TipoImagenVineta } from './vineta-normalizacion.js';

export type MotivoFalloLectura =
  /** Sin clave configurada, proveedor caído, sin red o sin cupo. */
  | 'NO_DISPONIBLE'
  /** El proveedor no respondió dentro del tiempo máximo. */
  | 'TIEMPO_AGOTADO'
  /** El proveedor rechazó la imagen. */
  | 'NO_PROCESABLE'
  /** Respondió, pero sin una lectura utilizable. */
  | 'SIN_LECTURA';

export class ErrorLecturaVineta extends Error {
  constructor(readonly motivo: MotivoFalloLectura) {
    super(`Lectura de viñeta fallida: ${motivo}`);
  }
}

export interface ResultadoLecturaVineta {
  lectura: LecturaVineta;
  modelo: string;
  milisegundos: number;
  tokensEntrada: number;
  tokensSalida: number;
}

/**
 * Lee una viñeta con el modelo de visión de Claude (Anthropic). Es el único
 * punto del backend que habla con ese proveedor: la clave vive solo aquí, en
 * el servidor. La imagen viaja en la petición y no se guarda.
 *
 * Nunca escribe en el log lo que se leyó (son datos personales): solo
 * duración, tokens y el tipo de fallo.
 */
@Injectable()
export class LectorVinetaServicio {
  private readonly logger = new Logger(LectorVinetaServicio.name);
  private readonly cliente: Anthropic | null;
  private readonly modelo: string;
  private readonly tiempoMaximoMs: number;

  constructor(config: ConfigService) {
    const clave = config.get<string>('ANTHROPIC_API_KEY') ?? '';
    const urlBase = config.get<string>('ANTHROPIC_BASE_URL') ?? '';
    this.modelo =
      config.get<string>('ANTHROPIC_MODELO_VINETAS') ?? 'claude-sonnet-5-5';
    this.tiempoMaximoMs =
      config.get<number>('ESCANEO_VINETA_TIEMPO_MAXIMO_MS') ?? 20_000;
    this.cliente = clave
      ? new Anthropic({
          apiKey: clave,
          ...(urlBase ? { baseURL: urlBase } : {}),
          timeout: this.tiempoMaximoMs,
          maxRetries: 1,
        })
      : null;
    if (!this.cliente) {
      this.logger.warn(
        'ANTHROPIC_API_KEY sin configurar: «Escanear viñeta» responderá 503.',
      );
    }
  }

  get disponible(): boolean {
    return this.cliente !== null;
  }

  async leer(
    imagen: Buffer,
    tipo: TipoImagenVineta,
  ): Promise<ResultadoLecturaVineta> {
    if (!this.cliente) throw new ErrorLecturaVineta('NO_DISPONIBLE');

    // Tope para la petición completa, reintento incluido.
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), this.tiempoMaximoMs);
    const inicio = Date.now();
    try {
      const respuesta = await this.cliente.messages.parse(
        {
          model: this.modelo,
          max_tokens: 4000,
          system: INSTRUCCIONES_LECTURA_VINETA,
          output_config: {
            effort: 'low',
            format: zodOutputFormat(EsquemaLecturaVineta),
          },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: tipo,
                    data: imagen.toString('base64'),
                  },
                },
                { type: 'text', text: PETICION_LECTURA_VINETA },
              ],
            },
          ],
        },
        { signal: control.signal },
      );
      const milisegundos = Date.now() - inicio;
      const lectura = respuesta.parsed_output;
      if (!lectura) {
        this.logger.warn(
          `Respuesta sin lectura (stop_reason=${respuesta.stop_reason}) modelo=${this.modelo} ms=${milisegundos}`,
        );
        throw new ErrorLecturaVineta('SIN_LECTURA');
      }
      return {
        lectura,
        modelo: this.modelo,
        milisegundos,
        tokensEntrada: respuesta.usage.input_tokens,
        tokensSalida: respuesta.usage.output_tokens,
      };
    } catch (error) {
      if (error instanceof ErrorLecturaVineta) throw error;
      throw this.traducirError(error, Date.now() - inicio);
    } finally {
      clearTimeout(temporizador);
    }
  }

  private traducirError(error: unknown, ms: number): ErrorLecturaVineta {
    if (
      error instanceof Anthropic.APIUserAbortError ||
      error instanceof Anthropic.APIConnectionTimeoutError
    ) {
      this.logger.warn(`Tiempo agotado leyendo viñeta (ms=${ms})`);
      return new ErrorLecturaVineta('TIEMPO_AGOTADO');
    }
    if (error instanceof Anthropic.BadRequestError) {
      // El mensaje del proveedor describe el problema de la petición; no
      // contiene datos de la viñeta.
      this.logger.warn(`El proveedor rechazó la imagen: ${error.message}`);
      return new ErrorLecturaVineta('NO_PROCESABLE');
    }
    if (error instanceof Anthropic.APIError) {
      const estado: number | string =
        typeof error.status === 'number' ? error.status : 'sin conexión';
      this.logger.error(
        `Fallo del proveedor de IA (estado=${estado}, ms=${ms}): ${error.name}`,
      );
      return new ErrorLecturaVineta('NO_DISPONIBLE');
    }
    if (error instanceof Anthropic.AnthropicError) {
      // El proveedor respondió, pero el SDK no pudo interpretar la respuesta
      // (por ejemplo, un JSON cortado): no hay lectura que mostrar.
      this.logger.warn(`Respuesta de la IA no interpretable (ms=${ms})`);
      return new ErrorLecturaVineta('SIN_LECTURA');
    }
    this.logger.error(
      `Fallo inesperado leyendo viñeta: ${error instanceof Error ? error.name : 'desconocido'}`,
    );
    return new ErrorLecturaVineta('NO_DISPONIBLE');
  }
}
