import { describe, expect, it } from '@jest/globals';
import {
  cantidadDePaquetes,
  evaluarLimiteAviso,
  mensajeLimiteAviso,
} from './avisos-recogida.js';

// 9 dic 2026, 10:00 en El Salvador (UTC-6).
const AHORA = new Date('2026-12-09T16:00:00.000Z');
const INICIO_DEL_DIA = new Date('2026-12-09T06:00:00.000Z');
const haceMinutos = (minutos: number) =>
  new Date(AHORA.getTime() - minutos * 60_000);

describe('evaluarLimiteAviso · «Voy en camino»', () => {
  it('sin avisos previos: se permite y podrá repetirse en 30 min', () => {
    const resultado = evaluarLimiteAviso(
      'EN_CAMINO',
      [],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toEqual({
      permitido: true,
      proximoPermitidoEn: new Date('2026-12-09T16:30:00.000Z'),
      restantesHoy: null,
    });
  });

  it('a los 29 min del anterior: se rechaza y dice cuándo reintentar', () => {
    const resultado = evaluarLimiteAviso(
      'EN_CAMINO',
      [haceMinutos(29)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toEqual({
      permitido: false,
      motivo: 'ESPERA',
      reintentarEn: new Date('2026-12-09T16:01:00.000Z'),
    });
  });

  it('a los 30 min exactos: se permite', () => {
    const resultado = evaluarLimiteAviso(
      'EN_CAMINO',
      [haceMinutos(30)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado.permitido).toBe(true);
  });

  it('no tiene tope diario', () => {
    const previos = [40, 80, 120, 160, 200].map(haceMinutos);
    const resultado = evaluarLimiteAviso(
      'EN_CAMINO',
      previos,
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado.permitido).toBe(true);
  });

  it('usa el aviso más reciente aunque la lista venga desordenada', () => {
    const resultado = evaluarLimiteAviso(
      'EN_CAMINO',
      [haceMinutos(90), haceMinutos(10), haceMinutos(50)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toMatchObject({ permitido: false, motivo: 'ESPERA' });
  });
});

describe('evaluarLimiteAviso · «Ya llegué»', () => {
  it('primer aviso: quedan 2 y podrá repetirse en 3 min', () => {
    const resultado = evaluarLimiteAviso('LLEGUE', [], AHORA, INICIO_DEL_DIA);
    expect(resultado).toEqual({
      permitido: true,
      proximoPermitidoEn: new Date('2026-12-09T16:03:00.000Z'),
      restantesHoy: 2,
    });
  });

  it('a los 2 min del anterior: se rechaza por espera', () => {
    const resultado = evaluarLimiteAviso(
      'LLEGUE',
      [haceMinutos(2)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toEqual({
      permitido: false,
      motivo: 'ESPERA',
      reintentarEn: new Date('2026-12-09T16:01:00.000Z'),
    });
  });

  it('tercer aviso del día: se permite y ya no queda ninguno', () => {
    const resultado = evaluarLimiteAviso(
      'LLEGUE',
      [haceMinutos(20), haceMinutos(10)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toEqual({
      permitido: true,
      proximoPermitidoEn: null,
      restantesHoy: 0,
    });
  });

  it('cuarto aviso del día: se rechaza hasta mañana', () => {
    const resultado = evaluarLimiteAviso(
      'LLEGUE',
      [haceMinutos(60), haceMinutos(40), haceMinutos(20)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toEqual({
      permitido: false,
      motivo: 'MAXIMO_DIARIO',
      reintentarEn: null,
    });
  });

  it('los avisos de ayer no cuentan para el tope de hoy', () => {
    // 11 h antes = 23:00 de ayer en El Salvador.
    const ayer = [haceMinutos(11 * 60), haceMinutos(11 * 60 + 5)];
    const resultado = evaluarLimiteAviso(
      'LLEGUE',
      [...ayer, haceMinutos(30)],
      AHORA,
      INICIO_DEL_DIA,
    );
    expect(resultado).toMatchObject({ permitido: true, restantesHoy: 1 });
  });
});

describe('mensajeLimiteAviso', () => {
  it('espera: dice cuántos minutos faltan, redondeando hacia arriba', () => {
    expect(
      mensajeLimiteAviso(
        'EN_CAMINO',
        {
          permitido: false,
          motivo: 'ESPERA',
          reintentarEn: new Date(AHORA.getTime() + 11.2 * 60_000),
        },
        AHORA,
      ),
    ).toBe('Ya avisaste que vas en camino. Podrás repetirlo en 12 min.');
    expect(
      mensajeLimiteAviso(
        'LLEGUE',
        {
          permitido: false,
          motivo: 'ESPERA',
          reintentarEn: new Date(AHORA.getTime() + 20_000),
        },
        AHORA,
      ),
    ).toBe('Ya avisaste que llegaste. Podrás repetirlo en 1 min.');
  });

  it('tope diario: sugiere llamar al vendedor', () => {
    expect(
      mensajeLimiteAviso(
        'LLEGUE',
        { permitido: false, motivo: 'MAXIMO_DIARIO', reintentarEn: null },
        AHORA,
      ),
    ).toBe(
      'Ya avisaste 3 veces que llegaste a este local hoy. Si el vendedor no sale, llámalo.',
    );
  });
});

describe('cantidadDePaquetes', () => {
  it('singular y plural', () => {
    expect(cantidadDePaquetes(1)).toBe('1 paquete');
    expect(cantidadDePaquetes(4)).toBe('4 paquetes');
  });
});
