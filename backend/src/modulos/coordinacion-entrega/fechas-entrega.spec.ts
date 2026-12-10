import { describe, expect, it } from '@jest/globals';
import {
  describirDia,
  describirEntrega,
  diaAFechaBd,
  diaElSalvador,
  fechaBdADia,
  motivoFechaInvalida,
  noEntregarHoy,
  sumarDias,
} from './fechas-entrega.js';

describe('diaElSalvador', () => {
  it('usa el día de El Salvador, no el de UTC', () => {
    // 03:00 UTC del 10 son las 21:00 del 9 en El Salvador.
    expect(diaElSalvador(new Date('2026-12-10T03:00:00Z'))).toBe('2026-12-09');
    expect(diaElSalvador(new Date('2026-12-10T06:00:00Z'))).toBe('2026-12-10');
  });
});

describe('motivoFechaInvalida', () => {
  const hoy = '2026-12-09'; // miércoles

  it('acepta desde mañana hasta siete días después, de lunes a sábado', () => {
    expect(motivoFechaInvalida('2026-12-10', hoy)).toBeNull();
    expect(motivoFechaInvalida('2026-12-12', hoy)).toBeNull(); // sábado
    expect(motivoFechaInvalida('2026-12-16', hoy)).toBeNull(); // día 7
  });

  it('rechaza hoy y los días pasados', () => {
    expect(motivoFechaInvalida('2026-12-09', hoy)).toBe('NO_FUTURA');
    expect(motivoFechaInvalida('2026-12-01', hoy)).toBe('NO_FUTURA');
  });

  it('rechaza más de siete días', () => {
    expect(motivoFechaInvalida('2026-12-17', hoy)).toBe('LEJANA');
  });

  it('rechaza los domingos', () => {
    expect(motivoFechaInvalida('2026-12-13', hoy)).toBe('DOMINGO');
  });

  it('rechaza lo que no es una fecha real', () => {
    expect(motivoFechaInvalida('jueves', hoy)).toBe('FORMATO');
    expect(motivoFechaInvalida('2026-02-31', hoy)).toBe('FORMATO');
    expect(motivoFechaInvalida('2026-13-01', hoy)).toBe('FORMATO');
  });

  it('funciona al cruzar de año', () => {
    expect(motivoFechaInvalida('2027-01-02', '2026-12-29')).toBeNull();
    expect(motivoFechaInvalida('2027-01-06', '2026-12-29')).toBe('LEJANA');
  });
});

describe('textos de fecha', () => {
  it('describe el día en español', () => {
    expect(describirDia('2026-12-10')).toBe('jueves 10 de diciembre');
    expect(describirDia('2026-12-12')).toBe('sábado 12 de diciembre');
  });

  it('añade la franja si la hay', () => {
    expect(describirEntrega('2026-12-10', 'TARDE')).toBe(
      'jueves 10 de diciembre por la tarde',
    );
    expect(describirEntrega('2026-12-10', 'MANANA')).toBe(
      'jueves 10 de diciembre por la mañana',
    );
    expect(describirEntrega('2026-12-10', null)).toBe('jueves 10 de diciembre');
  });
});

describe('conversión con la base', () => {
  it('ida y vuelta sin cambiar de día', () => {
    expect(fechaBdADia(diaAFechaBd('2026-12-10'))).toBe('2026-12-10');
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
  });
});

describe('noEntregarHoy', () => {
  // 20:00 del 9 de diciembre en El Salvador.
  const ahora = new Date('2026-12-10T02:00:00Z');

  it('es falso sin reprogramación', () => {
    expect(noEntregarHoy(null, ahora)).toBe(false);
    expect(noEntregarHoy(undefined, ahora)).toBe(false);
  });

  it('es verdadero solo si la fecha es posterior a hoy en El Salvador', () => {
    expect(noEntregarHoy(diaAFechaBd('2026-12-10'), ahora)).toBe(true);
    expect(noEntregarHoy(diaAFechaBd('2026-12-09'), ahora)).toBe(false);
    expect(noEntregarHoy(diaAFechaBd('2026-12-08'), ahora)).toBe(false);
  });
});
