import {
  BadRequestException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { rangoDelDiaElSalvador } from '../../../comun/utiles/fechas.js';
import { RedisServicio } from '../../../redis/redis.servicio.js';
import {
  ErrorLecturaVineta,
  LectorVinetaServicio,
  type ResultadoLecturaVineta,
} from './lector-vineta.servicio.js';
import {
  detectarTipoImagen,
  normalizarLecturaVineta,
  sinDatosUtiles,
  type CamposVineta,
} from './vineta-normalizacion.js';

/** Topes por vendedor: acotan el costo ante un uso anómalo. */
export const LIMITE_ESCANEOS_POR_MINUTO = 10;
export const LIMITE_ESCANEOS_POR_DIA = 100;
export const TAMANO_MAXIMO_VINETA_BYTES = 8 * 1024 * 1024;

export interface ResultadoEscaneoVineta {
  campos: CamposVineta;
  /** Escaneos que le quedan hoy al vendedor. */
  restantesHoy: number;
}

const MENSAJE_ILEGIBLE =
  'No pudimos leer la viñeta. Acércate y busca buena luz.';

/**
 * «Escanear viñeta»: recibe la foto, la lee con IA y devuelve los datos del
 * pedido ya normalizados, campo por campo, con qué tan fiable es cada uno.
 * No crea ni guarda nada: la app rellena el formulario y la persona decide.
 */
@Injectable()
export class EscaneoVinetaServicio {
  private readonly logger = new Logger(EscaneoVinetaServicio.name);

  constructor(
    private readonly lector: LectorVinetaServicio,
    private readonly redis: RedisServicio,
  ) {}

  async escanear(
    usuarioId: string,
    foto?: { buffer: Buffer },
  ): Promise<ResultadoEscaneoVineta> {
    if (!foto?.buffer?.length) {
      throw new BadRequestException({
        codigo: 'VINETA_FOTO_REQUERIDA',
        mensaje: 'Falta la foto de la viñeta (campo «foto»).',
      });
    }
    const tipo = detectarTipoImagen(foto.buffer);
    if (!tipo) {
      throw new UnsupportedMediaTypeException({
        codigo: 'VINETA_FORMATO_NO_ADMITIDO',
        mensaje: 'La foto debe ser JPEG, PNG o WebP.',
      });
    }
    if (!this.lector.disponible) throw this.noDisponible();

    const cupo = await this.consumirCupo(usuarioId);
    let resultado: ResultadoLecturaVineta;
    try {
      resultado = await this.lector.leer(foto.buffer, tipo);
    } catch (error) {
      if (!(error instanceof ErrorLecturaVineta)) throw error;
      // Lo que falló por el proveedor no le gasta el cupo del día al vendedor.
      if (
        error.motivo === 'NO_DISPONIBLE' ||
        error.motivo === 'TIEMPO_AGOTADO'
      ) {
        await this.devolverCupo(cupo.claveDia);
      }
      throw this.traducir(error);
    }

    this.logger.log(
      `Viñeta leída usuario=${usuarioId} modelo=${resultado.modelo} ms=${resultado.milisegundos} tokensEntrada=${resultado.tokensEntrada} tokensSalida=${resultado.tokensSalida} legible=${resultado.lectura.legible}`,
    );

    const campos = normalizarLecturaVineta(resultado.lectura);
    if (!resultado.lectura.legible || sinDatosUtiles(campos)) {
      throw this.ilegible();
    }
    return { campos, restantesHoy: cupo.restantesHoy };
  }

  /**
   * Cuenta el intento en Redis y rechaza con 429 si pasa de los topes. Sin
   * Redis no se bloquea el escaneo (queda el límite general de peticiones).
   */
  private async consumirCupo(
    usuarioId: string,
  ): Promise<{ claveDia: string | null; restantesHoy: number }> {
    const ahora = new Date();
    const minuto = Math.floor(ahora.getTime() / 60_000);
    const dia = rangoDelDiaElSalvador(ahora);
    const claveMinuto = `vineta:minuto:${usuarioId}:${minuto}`;
    const claveDia = `vineta:dia:${usuarioId}:${dia.inicio.toISOString().slice(0, 10)}`;
    let enElMinuto: number;
    let enElDia: number;
    try {
      enElMinuto = await this.redis.instancia.incr(claveMinuto);
      if (enElMinuto === 1) await this.redis.instancia.expire(claveMinuto, 120);
      if (enElMinuto > LIMITE_ESCANEOS_POR_MINUTO) {
        throw this.limite('MINUTO', new Date((minuto + 1) * 60_000));
      }
      enElDia = await this.redis.instancia.incr(claveDia);
      if (enElDia === 1) await this.redis.instancia.expire(claveDia, 172_800);
      if (enElDia > LIMITE_ESCANEOS_POR_DIA) {
        await this.redis.instancia.decr(claveDia);
        throw this.limite('DIA', new Date(dia.fin.getTime() + 1));
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn('Redis no disponible: escaneo sin control de cupo.');
      return { claveDia: null, restantesHoy: LIMITE_ESCANEOS_POR_DIA };
    }
    return { claveDia, restantesHoy: LIMITE_ESCANEOS_POR_DIA - enElDia };
  }

  private async devolverCupo(claveDia: string | null): Promise<void> {
    if (!claveDia) return;
    try {
      await this.redis.instancia.decr(claveDia);
    } catch {
      /* si Redis falla aquí, el vendedor pierde un escaneo del día */
    }
  }

  private limite(motivo: 'MINUTO' | 'DIA', reintentarEn: Date): HttpException {
    return new HttpException(
      {
        codigo: 'ESCANEO_VINETA_LIMITE',
        mensaje:
          motivo === 'MINUTO'
            ? 'Vas muy rápido. Espera un momento y vuelve a escanear.'
            : 'Alcanzaste el límite de escaneos de hoy. Puedes llenar el pedido a mano.',
        motivo,
        reintentarEn: reintentarEn.toISOString(),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private noDisponible(): HttpException {
    return new ServiceUnavailableException({
      codigo: 'ESCANEO_VINETA_NO_DISPONIBLE',
      mensaje:
        'El escaneo no está disponible en este momento. Puedes llenar el pedido a mano.',
    });
  }

  private ilegible(): HttpException {
    return new UnprocessableEntityException({
      codigo: 'VINETA_ILEGIBLE',
      mensaje: MENSAJE_ILEGIBLE,
    });
  }

  private traducir(error: ErrorLecturaVineta): HttpException {
    switch (error.motivo) {
      case 'TIEMPO_AGOTADO':
        return new GatewayTimeoutException({
          codigo: 'ESCANEO_VINETA_TIEMPO_AGOTADO',
          mensaje:
            'La lectura tardó demasiado. Inténtalo de nuevo o llena el pedido a mano.',
        });
      case 'NO_PROCESABLE':
        return new UnprocessableEntityException({
          codigo: 'VINETA_NO_PROCESABLE',
          mensaje: 'No pudimos procesar esa imagen. Prueba con otra foto.',
        });
      case 'SIN_LECTURA':
        return this.ilegible();
      case 'NO_DISPONIBLE':
        return this.noDisponible();
    }
  }
}
