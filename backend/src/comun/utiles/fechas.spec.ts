import { describe, expect, it } from '@jest/globals';
import {
  interpretarFechaNegocio,
  limiteRecogidasProgramadas,
  rangoDelDiaElSalvador,
} from './fechas.js';

describe('interpretarFechaNegocio', () => {
  it('interpreta una fecha sin zona como hora de El Salvador', () => {
    // Lo que envían las apps: medianoche del día elegido, sin zona.
    expect(
      interpretarFechaNegocio('2026-11-16T00:00:00.000').toISOString(),
    ).toBe('2026-11-16T06:00:00.000Z');
  });

  it('interpreta una fecha sin hora como medianoche de El Salvador', () => {
    expect(interpretarFechaNegocio('2026-11-16').toISOString()).toBe(
      '2026-11-16T06:00:00.000Z',
    );
  });

  it('respeta la zona cuando el texto la trae', () => {
    expect(
      interpretarFechaNegocio('2026-11-16T00:00:00.000Z').toISOString(),
    ).toBe('2026-11-16T00:00:00.000Z');
    expect(
      interpretarFechaNegocio('2026-11-16T00:00:00-06:00').toISOString(),
    ).toBe('2026-11-16T06:00:00.000Z');
    expect(
      interpretarFechaNegocio('2026-11-16T08:30:00+02:00').toISOString(),
    ).toBe('2026-11-16T06:30:00.000Z');
  });

  it('no depende de la zona horaria del servidor', () => {
    const zonaOriginal = process.env.TZ;
    try {
      for (const zona of ['UTC', 'America/El_Salvador', 'Asia/Tokyo']) {
        process.env.TZ = zona;
        expect(
          interpretarFechaNegocio('2026-11-16T00:00:00.000').toISOString(),
        ).toBe('2026-11-16T06:00:00.000Z');
      }
    } finally {
      if (zonaOriginal === undefined) delete process.env.TZ;
      else process.env.TZ = zonaOriginal;
    }
  });
});

describe('limiteRecogidasProgramadas', () => {
  // 15 de noviembre, 20:00 en El Salvador (ya es día 16 en UTC).
  const ahora = new Date('2026-11-16T02:00:00.000Z');

  it('sin anticipación coincide con el fin del día de El Salvador', () => {
    expect(limiteRecogidasProgramadas(0, ahora)).toEqual(
      rangoDelDiaElSalvador(ahora).fin,
    );
  });

  it('con un día de anticipación incluye lo programado para mañana y no más', () => {
    const limite = limiteRecogidasProgramadas(1, ahora).getTime();
    const programado = (dia: string) =>
      interpretarFechaNegocio(`${dia}T00:00:00.000`).getTime();
    expect(programado('2026-11-15')).toBeLessThanOrEqual(limite); // hoy
    expect(programado('2026-11-16')).toBeLessThanOrEqual(limite); // mañana
    expect(programado('2026-11-17')).toBeGreaterThan(limite); // pasado mañana
  });
});
