import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import axios from 'axios';
import type { RedisServicio } from '../../redis/redis.servicio.js';
import { MapasServicio } from './mapas.servicio.js';
import { codificarPolyline } from './ruta-utiles.js';

/** Redis en memoria con lo mínimo que usa el servicio. */
function redisFalso() {
  const datos = new Map<string, string>();
  const instancia = {
    get: (clave: string) => Promise.resolve(datos.get(clave) ?? null),
    set: (clave: string, valor: string) => {
      datos.set(clave, valor);
      return Promise.resolve('OK');
    },
    incr: (clave: string) => {
      const valor = Number(datos.get(clave) ?? 0) + 1;
      datos.set(clave, String(valor));
      return Promise.resolve(valor);
    },
    expire: () => Promise.resolve(1),
  };
  return { datos, servicio: { instancia } as unknown as RedisServicio };
}

const puntos = (cantidad: number) =>
  Array.from({ length: cantidad }, (_, i) => ({
    latitud: 13.7 + ((i * 7) % 5) * 0.004,
    longitud: -89.24 + i * 0.003,
  }));

const tramo = { distance: 1000, duration: 120 };

describe('MapasServicio.optimizarRuta', () => {
  const tokenPrevio = process.env.MAPBOX_TOKEN;
  const limitePrevio = process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO;
  let llamada: jest.Spied<typeof axios.get>;

  beforeEach(() => {
    process.env.MAPBOX_TOKEN = 'pk.prueba';
    delete process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO;
    llamada = jest.spyOn(axios, 'get');
  });

  afterEach(() => {
    llamada.mockRestore();
    process.env.MAPBOX_TOKEN = tokenPrevio;
    if (limitePrevio === undefined) {
      delete process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO;
    } else {
      process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO = limitePrevio;
    }
  });

  it('con hasta 12 puntos usa Optimization y traduce el orden a los índices originales', async () => {
    const entrada = puntos(4);
    llamada.mockImplementation((url) => {
      // Mapbox devuelve, para cada punto enviado, su turno en el viaje:
      // aquí intercambia las dos paradas intermedias.
      expect(String(url)).toContain('optimized-trips');
      return Promise.resolve({
        data: {
          code: 'Ok',
          waypoints: [0, 2, 1, 3].map((waypoint_index) => ({ waypoint_index })),
          trips: [
            { geometry: 'abc', distance: 3000, duration: 360, legs: [tramo, tramo, tramo] },
          ],
        },
      });
    });
    const { servicio } = redisFalso();

    const ruta = await new MapasServicio(servicio).optimizarRuta(
      { puntos: entrada },
      'usuario-1',
    );

    const parametros = llamada.mock.calls[0][1]?.params as Record<string, unknown>;
    expect(parametros).toMatchObject({
      source: 'first',
      destination: 'last',
      roundtrip: false,
    });
    expect(ruta.metodoOrden).toBe('MAPBOX');
    expect(ruta.aproximada).toBe(false);
    expect(ruta.ordenWaypoints[0]).toBe(0);
    expect([...ruta.ordenWaypoints].sort()).toEqual([0, 1, 2, 3]);
    expect(ruta.tramos).toHaveLength(3);
    expect(ruta.geometriaPolyline).toBe('abc');
  });

  it('con más de 12 puntos ordena por cercanía y pide el trazado a Directions por bloques', async () => {
    const entrada = puntos(30);
    llamada.mockImplementation((url) => {
      expect(String(url)).toContain('directions');
      const cantidad = String(url).split('/').pop()!.split(';').length;
      return Promise.resolve({
        data: {
          code: 'Ok',
          routes: [
            {
              geometry: codificarPolyline([
                { latitud: 13.7, longitud: -89.2 },
                { latitud: 13.71, longitud: -89.21 },
              ]),
              legs: Array.from({ length: cantidad - 1 }, () => tramo),
            },
          ],
        },
      });
    });
    const { servicio } = redisFalso();

    const ruta = await new MapasServicio(servicio).optimizarRuta(
      { puntos: entrada },
      'usuario-1',
    );

    expect(llamada).toHaveBeenCalledTimes(2); // 30 puntos: bloques de 25 y 6
    expect(ruta.metodoOrden).toBe('CERCANIA');
    expect(ruta.aproximada).toBe(false);
    expect(ruta.ordenWaypoints).toHaveLength(30);
    expect(ruta.tramos).toHaveLength(29);
    expect(ruta.distanciaMetros).toBe(29_000);
  });

  it('si Mapbox falla responde una ruta aproximada y no la deja en caché', async () => {
    llamada.mockRejectedValue(new Error('sin red'));
    const { servicio, datos } = redisFalso();
    const mapas = new MapasServicio(servicio);

    const ruta = await mapas.optimizarRuta({ puntos: puntos(5) }, 'usuario-1');

    expect(ruta.aproximada).toBe(true);
    expect(ruta.metodoOrden).toBe('CERCANIA');
    expect(ruta.ordenWaypoints[0]).toBe(0);
    expect(ruta.tramos).toHaveLength(4);
    expect([...datos.keys()].some((clave) => clave.startsWith('mapas:ruta:'))).toBe(false);
  });

  it('una respuesta sin viaje válido también cae en la ruta aproximada', async () => {
    llamada.mockResolvedValue({ data: { code: 'NoRoute', trips: [] } });
    const { servicio } = redisFalso();

    const ruta = await new MapasServicio(servicio).optimizarRuta(
      { puntos: puntos(5) },
      'usuario-1',
    );

    expect(ruta.aproximada).toBe(true);
  });

  it('sin token no llama a Mapbox', async () => {
    process.env.MAPBOX_TOKEN = '';
    const { servicio } = redisFalso();

    const ruta = await new MapasServicio(servicio).optimizarRuta(
      { puntos: puntos(5) },
      'usuario-1',
    );

    expect(llamada).not.toHaveBeenCalled();
    expect(ruta.aproximada).toBe(true);
  });

  it('al superar el límite diario del usuario deja de llamar a Mapbox', async () => {
    process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO = '1';
    llamada.mockResolvedValue({
      data: {
        code: 'Ok',
        waypoints: [0, 1, 2].map((waypoint_index) => ({ waypoint_index })),
        trips: [{ geometry: 'abc', distance: 1, duration: 1, legs: [tramo, tramo] }],
      },
    });
    const { servicio } = redisFalso();
    const mapas = new MapasServicio(servicio);

    const primera = await mapas.optimizarRuta({ puntos: puntos(3) }, 'usuario-1');
    const segunda = await mapas.optimizarRuta(
      { puntos: puntos(3).map((p) => ({ ...p, latitud: p.latitud + 0.01 })) },
      'usuario-1',
    );
    const otroUsuario = await mapas.optimizarRuta(
      { puntos: puntos(3).map((p) => ({ ...p, latitud: p.latitud + 0.02 })) },
      'usuario-2',
    );

    expect(primera.aproximada).toBe(false);
    expect(segunda.aproximada).toBe(true);
    expect(otroUsuario.aproximada).toBe(false);
    expect(llamada).toHaveBeenCalledTimes(2);
  });

  it('la misma consulta se sirve de la caché sin volver a llamar a Mapbox', async () => {
    llamada.mockResolvedValue({
      data: {
        code: 'Ok',
        waypoints: [0, 1, 2].map((waypoint_index) => ({ waypoint_index })),
        trips: [{ geometry: 'abc', distance: 1, duration: 1, legs: [tramo, tramo] }],
      },
    });
    const { servicio } = redisFalso();
    const mapas = new MapasServicio(servicio);

    await mapas.optimizarRuta({ puntos: puntos(3) }, 'usuario-1');
    // El punto de partida se mueve unos 3 m: debe reutilizar la ruta.
    const cerca = puntos(3);
    cerca[0] = { ...cerca[0], latitud: cerca[0].latitud + 0.00003 };
    const repetida = await mapas.optimizarRuta({ puntos: cerca }, 'usuario-1');

    expect(llamada).toHaveBeenCalledTimes(1);
    expect(repetida.geometriaPolyline).toBe('abc');
  });
});
