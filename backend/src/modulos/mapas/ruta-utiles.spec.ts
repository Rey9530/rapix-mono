import { describe, expect, it } from '@jest/globals';
import {
  codificarPolyline,
  decodificarPolyline,
  distanciaHaversineMetros,
  longitudRecorridoMetros,
  ordenarPorCercania,
  trocearConSolape,
  type Coordenada,
} from './ruta-utiles.js';

const punto = (latitud: number, longitud: number): Coordenada => ({
  latitud,
  longitud,
});

describe('distanciaHaversineMetros', () => {
  it('mide cerca de 111 km por grado de latitud', () => {
    const d = distanciaHaversineMetros(punto(13, -89), punto(14, -89));
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });

  it('es cero entre un punto y sí mismo', () => {
    expect(distanciaHaversineMetros(punto(13.7, -89.2), punto(13.7, -89.2))).toBe(0);
  });
});

describe('ordenarPorCercania', () => {
  it('empieza siempre en el punto de partida y visita todo una vez', () => {
    const puntos = [
      punto(13.7, -89.2),
      punto(13.75, -89.25),
      punto(13.71, -89.21),
      punto(13.68, -89.19),
      punto(13.72, -89.23),
    ];
    const orden = ordenarPorCercania(puntos);
    expect(orden[0]).toBe(0);
    expect([...orden].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4]);
  });

  it('recorre en orden las paradas alineadas, sin ir y volver', () => {
    // Paradas sobre una misma avenida, dadas en desorden.
    const puntos = [
      punto(13.7, -89.2),
      punto(13.7, -89.14),
      punto(13.7, -89.19),
      punto(13.7, -89.16),
      punto(13.7, -89.18),
    ];
    expect(ordenarPorCercania(puntos)).toEqual([0, 2, 4, 3, 1]);
  });

  it('deshace los cruces que deja «más cercano primero»', () => {
    // El vecino más cercano salta entre dos filas; 2-opt debe acortarlo.
    const puntos = [
      punto(13.7, -89.2),
      punto(13.701, -89.19),
      punto(13.699, -89.185),
      punto(13.701, -89.18),
      punto(13.699, -89.175),
      punto(13.72, -89.2),
      punto(13.72, -89.175),
    ];
    const orden = ordenarPorCercania(puntos);
    const soloVecino = [0, 1, 2, 3, 4, 6, 5];
    expect(longitudRecorridoMetros(puntos, orden)).toBeLessThanOrEqual(
      longitudRecorridoMetros(puntos, soloVecino),
    );
  });

  it('con uno o dos puntos devuelve el orden recibido', () => {
    expect(ordenarPorCercania([punto(1, 1)])).toEqual([0]);
    expect(ordenarPorCercania([punto(1, 1), punto(2, 2)])).toEqual([0, 1]);
  });
});

describe('polyline', () => {
  it('decodifica el ejemplo de referencia del formato', () => {
    expect(decodificarPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      punto(38.5, -120.2),
      punto(40.7, -120.95),
      punto(43.252, -126.453),
    ]);
  });

  it('codifica el ejemplo de referencia del formato', () => {
    expect(
      codificarPolyline([
        punto(38.5, -120.2),
        punto(40.7, -120.95),
        punto(43.252, -126.453),
      ]),
    ).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  });

  it('codificar y decodificar conserva las coordenadas a 5 decimales', () => {
    const coordenadas = [
      punto(13.69294, -89.21819),
      punto(13.70301, -89.23602),
      punto(13.68001, -89.20499),
    ];
    expect(decodificarPolyline(codificarPolyline(coordenadas))).toEqual(coordenadas);
  });
});

describe('trocearConSolape', () => {
  it('deja un solo bloque si cabe', () => {
    expect(trocearConSolape([1, 2, 3], 25)).toEqual([[1, 2, 3]]);
  });

  it('solapa un elemento entre bloques consecutivos', () => {
    expect(trocearConSolape([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([
      [1, 2, 3],
      [3, 4, 5],
      [5, 6, 7],
    ]);
  });

  it('no deja un bloque final de un solo elemento', () => {
    const bloques = trocearConSolape(
      Array.from({ length: 49 }, (_, i) => i),
      25,
    );
    expect(bloques.map((b) => b.length)).toEqual([25, 25]);
    expect(bloques.every((b) => b.length >= 2)).toBe(true);
  });
});
