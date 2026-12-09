import { beforeEach, describe, expect, it } from '@jest/globals';
import { HttpException } from '@nestjs/common';
import type { RedisServicio } from '../../../redis/redis.servicio.js';
import {
  EscaneoVinetaServicio,
  LIMITE_ESCANEOS_POR_DIA,
  LIMITE_ESCANEOS_POR_MINUTO,
} from './escaneo-vineta.servicio.js';
import {
  ErrorLecturaVineta,
  type LectorVinetaServicio,
  type MotivoFalloLectura,
} from './lector-vineta.servicio.js';
import type { LecturaVineta } from './vineta-lectura.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

const LECTURA: LecturaVineta = {
  legible: true,
  nombre: { valor: 'Ana Pérez', confianza: 'ALTA' },
  telefono: { valor: '7000-1234', confianza: 'MEDIA' },
  direccion: { valor: 'Col. Escalón, casa 4', confianza: 'ALTA' },
  urlMapas: { valor: '', confianza: 'BAJA' },
  montoACobrar: { valor: '$25', confianza: 'ALTA' },
  notas: { valor: '', confianza: 'BAJA' },
};

class RedisFalso {
  readonly valores = new Map<string, number>();
  caido = false;
  readonly instancia = {
    incr: (clave: string) => this.sumar(clave, 1),
    decr: (clave: string) => this.sumar(clave, -1),
    expire: () => Promise.resolve(1),
  };
  private sumar(clave: string, paso: number): Promise<number> {
    if (this.caido) return Promise.reject(new Error('redis caído'));
    const valor = (this.valores.get(clave) ?? 0) + paso;
    this.valores.set(clave, valor);
    return Promise.resolve(valor);
  }
  delDia(): number {
    const clave = [...this.valores.keys()].find((c) => c.includes(':dia:'));
    return clave ? (this.valores.get(clave) ?? 0) : 0;
  }
  fijar(fragmento: string, valor: number): void {
    for (const clave of this.valores.keys()) {
      if (clave.includes(fragmento)) this.valores.set(clave, valor);
    }
  }
}

class LectorFalso {
  disponible = true;
  llamadas = 0;
  fallo: MotivoFalloLectura | null = null;
  lectura: LecturaVineta = LECTURA;
  leer() {
    this.llamadas += 1;
    if (this.fallo) return Promise.reject(new ErrorLecturaVineta(this.fallo));
    return Promise.resolve({
      lectura: this.lectura,
      modelo: 'modelo-de-prueba',
      milisegundos: 5,
      tokensEntrada: 10,
      tokensSalida: 20,
    });
  }
}

async function fallo(promesa: Promise<unknown>) {
  try {
    await promesa;
  } catch (error) {
    if (error instanceof HttpException) {
      return {
        estado: error.getStatus(),
        ...(error.getResponse() as { codigo: string; motivo?: string }),
      };
    }
    throw error;
  }
  throw new Error('Se esperaba un error HTTP');
}

describe('EscaneoVinetaServicio', () => {
  let redis: RedisFalso;
  let lector: LectorFalso;
  let servicio: EscaneoVinetaServicio;

  beforeEach(() => {
    redis = new RedisFalso();
    lector = new LectorFalso();
    servicio = new EscaneoVinetaServicio(
      lector as unknown as LectorVinetaServicio,
      redis as unknown as RedisServicio,
    );
  });

  it('devuelve los campos normalizados y lo que queda del día', async () => {
    const resultado = await servicio.escanear('u1', { buffer: JPEG });
    expect(resultado.restantesHoy).toBe(LIMITE_ESCANEOS_POR_DIA - 1);
    expect(resultado.campos.telefonoCliente).toEqual({
      valor: '70001234',
      confianza: 'MEDIA',
      estado: 'REVISAR',
    });
    expect(resultado.campos.montoContraEntrega.valor).toBe('25.00');
    expect(resultado.campos.urlMapasDestino.estado).toBe('VACIO');
  });

  it('rechaza sin foto y con un archivo que no es imagen, sin llamar a la IA', async () => {
    expect(await fallo(servicio.escanear('u1', undefined))).toMatchObject({
      estado: 400,
      codigo: 'VINETA_FOTO_REQUERIDA',
    });
    expect(
      await fallo(servicio.escanear('u1', { buffer: Buffer.from('%PDF-1.7') })),
    ).toMatchObject({ estado: 415, codigo: 'VINETA_FORMATO_NO_ADMITIDO' });
    expect(lector.llamadas).toBe(0);
    expect(redis.valores.size).toBe(0);
  });

  it('sin clave configurada responde 503 sin gastar cupo', async () => {
    lector.disponible = false;
    expect(
      await fallo(servicio.escanear('u1', { buffer: JPEG })),
    ).toMatchObject({ estado: 503, codigo: 'ESCANEO_VINETA_NO_DISPONIBLE' });
    expect(redis.valores.size).toBe(0);
  });

  it('una viñeta ilegible o sin datos responde 422 y sí cuenta', async () => {
    lector.lectura = { ...LECTURA, legible: false };
    expect(
      await fallo(servicio.escanear('u1', { buffer: JPEG })),
    ).toMatchObject({ estado: 422, codigo: 'VINETA_ILEGIBLE' });
    const vacio = { valor: '', confianza: 'BAJA' } as const;
    lector.lectura = {
      legible: true,
      nombre: vacio,
      telefono: vacio,
      direccion: vacio,
      urlMapas: vacio,
      montoACobrar: vacio,
      notas: vacio,
    };
    expect(
      await fallo(servicio.escanear('u1', { buffer: JPEG })),
    ).toMatchObject({ estado: 422, codigo: 'VINETA_ILEGIBLE' });
    expect(redis.delDia()).toBe(2);
  });

  it.each([
    ['NO_DISPONIBLE', 503, 'ESCANEO_VINETA_NO_DISPONIBLE', 0],
    ['TIEMPO_AGOTADO', 504, 'ESCANEO_VINETA_TIEMPO_AGOTADO', 0],
    ['NO_PROCESABLE', 422, 'VINETA_NO_PROCESABLE', 1],
    ['SIN_LECTURA', 422, 'VINETA_ILEGIBLE', 1],
  ] as const)(
    'fallo %s del lector → %i %s',
    async (motivo, estado, codigo, cupoGastado) => {
      lector.fallo = motivo;
      expect(
        await fallo(servicio.escanear('u1', { buffer: JPEG })),
      ).toMatchObject({ estado, codigo });
      // Los fallos del proveedor no le gastan el día al vendedor.
      expect(redis.delDia()).toBe(cupoGastado);
    },
  );

  it('corta al pasar del tope por minuto, sin llamar a la IA', async () => {
    for (let i = 0; i < LIMITE_ESCANEOS_POR_MINUTO; i += 1) {
      await servicio.escanear('u1', { buffer: JPEG });
    }
    expect(
      await fallo(servicio.escanear('u1', { buffer: JPEG })),
    ).toMatchObject({
      estado: 429,
      codigo: 'ESCANEO_VINETA_LIMITE',
      motivo: 'MINUTO',
    });
    expect(lector.llamadas).toBe(LIMITE_ESCANEOS_POR_MINUTO);
    // El tope es por vendedor.
    await expect(
      servicio.escanear('u2', { buffer: JPEG }),
    ).resolves.toBeDefined();
  });

  it('corta al pasar del tope diario y no deja el contador por encima', async () => {
    await servicio.escanear('u1', { buffer: JPEG });
    redis.fijar(':dia:', LIMITE_ESCANEOS_POR_DIA);
    redis.fijar(':minuto:', 0);
    expect(
      await fallo(servicio.escanear('u1', { buffer: JPEG })),
    ).toMatchObject({
      estado: 429,
      codigo: 'ESCANEO_VINETA_LIMITE',
      motivo: 'DIA',
    });
    expect(redis.delDia()).toBe(LIMITE_ESCANEOS_POR_DIA);
    expect(lector.llamadas).toBe(1);
  });

  it('si Redis está caído, el escaneo sigue funcionando', async () => {
    redis.caido = true;
    const resultado = await servicio.escanear('u1', { buffer: JPEG });
    expect(resultado.campos.nombreCliente.valor).toBe('Ana Pérez');
  });
});
