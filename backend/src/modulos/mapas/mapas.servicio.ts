import { Injectable, Logger } from '@nestjs/common';
import axios, { AxiosError } from 'axios';
import { createHash } from 'node:crypto';
import { RedisServicio } from '../../redis/redis.servicio.js';
import { OptimizarRutaDto, PuntoRutaDto } from './dto/optimizar-ruta.dto.js';
import {
  RespuestaRutaOptimizadaDto,
  TramoRutaDto,
} from './dto/respuesta-ruta-optimizada.dto.js';
import {
  codificarPolyline,
  decodificarPolyline,
  distanciaHaversineMetros,
  ordenarPorCercania,
  trocearConSolape,
} from './ruta-utiles.js';

const MAPBOX_OPTIMIZACION =
  'https://api.mapbox.com/optimized-trips/v1/mapbox/driving';
const MAPBOX_DIRECCIONES =
  'https://api.mapbox.com/directions/v5/mapbox/driving';

/** Máximo de coordenadas que admite una llamada a Mapbox Optimization v1. */
const MAXIMO_PUNTOS_OPTIMIZACION = 12;
/** Máximo de coordenadas que admite una llamada a Mapbox Directions v5. */
const MAXIMO_PUNTOS_DIRECCIONES = 25;

const TIEMPO_ESPERA_MS = 8000;
const TTL_CACHE_SEGUNDOS = 10 * 60;
const LIMITE_DIARIO_POR_USUARIO_POR_DEFECTO = 300;

/**
 * Para la ruta aproximada (sin Mapbox): las calles alargan la línea recta
 * alrededor de un 40 % y en ciudad se promedian unos 25 km/h.
 */
const FACTOR_CALLES = 1.4;
const VELOCIDAD_URBANA_MPS = 25 / 3.6;

type ApiMapbox = 'optimizacion' | 'direcciones';

interface RutaPorCalles {
  geometriaPolyline: string;
  tramos: TramoRutaDto[];
}

@Injectable()
export class MapasServicio {
  private readonly logger = new Logger(MapasServicio.name);

  constructor(private readonly redis: RedisServicio) {}

  /**
   * Calcula el orden de visita y el trazado por calles de un conjunto de
   * puntos. El primero es el punto de partida (la ubicación del repartidor);
   * el resto son paradas y el final es libre.
   *
   * - Hasta 12 puntos: Mapbox Optimization ordena con tiempos reales de
   *   conducción y devuelve el trazado (una sola llamada).
   * - Más de 12: se ordena por cercanía y el trazado se pide a Mapbox
   *   Directions por bloques de 25 puntos.
   * - Si Mapbox no está disponible, falta el token o el usuario agotó su
   *   límite diario, responde igualmente con el orden por cercanía y un
   *   trazado en línea recta, marcado como `aproximada`.
   */
  async optimizarRuta(
    dto: OptimizarRutaDto,
    usuarioId: string,
  ): Promise<RespuestaRutaOptimizadaDto> {
    const puntos = dto.puntos;
    const claveCache = this.calcularClaveCache(puntos);
    const cacheado = await this.leerCache(claveCache);
    if (cacheado) return cacheado;

    const ordenPorCercania = ordenarPorCercania(puntos);

    const token = process.env.MAPBOX_TOKEN;
    if (!token || token === 'pk.xxxxx') {
      this.logger.warn(
        'MAPBOX_TOKEN no configurado: se responde con una ruta aproximada',
      );
      return this.rutaAproximada(puntos, ordenPorCercania);
    }
    if (!(await this.consumirCupoDiario(usuarioId))) {
      this.logger.warn(
        `Límite diario de cálculos de ruta alcanzado (usuario=${usuarioId}): se responde con una ruta aproximada`,
      );
      return this.rutaAproximada(puntos, ordenPorCercania);
    }

    let resultado: RespuestaRutaOptimizadaDto;
    try {
      resultado =
        puntos.length <= MAXIMO_PUNTOS_OPTIMIZACION
          ? await this.optimizarConMapbox(puntos, ordenPorCercania, token)
          : await this.trazarOrdenPorCercania(puntos, ordenPorCercania, token);
    } catch (error) {
      this.logger.error(
        `Mapbox no respondió una ruta válida (${this.describirError(error)}): se responde con una ruta aproximada`,
      );
      // No se cachea: el siguiente intento vuelve a probar con Mapbox.
      return this.rutaAproximada(puntos, ordenPorCercania);
    }

    await this.escribirCache(claveCache, resultado);
    return resultado;
  }

  // ─── Mapbox ───────────────────────────────────────────────────────

  /**
   * Mapbox Optimization solo resuelve recorridos abiertos si se le fija el
   * punto final. Como el final de la ruta del repartidor es libre, se toma
   * como final la última parada del orden por cercanía y Mapbox reordena las
   * intermedias con tiempos reales de conducción.
   */
  private async optimizarConMapbox(
    puntos: PuntoRutaDto[],
    ordenPorCercania: number[],
    token: string,
  ): Promise<RespuestaRutaOptimizadaDto> {
    // `enviados[k]` es el índice original del punto enviado en la posición k.
    const enviados = ordenPorCercania;
    const datos = await this.llamarMapbox(
      'optimizacion',
      `${MAPBOX_OPTIMIZACION}/${this.aCoordenadas(enviados.map((i) => puntos[i]))}`,
      {
        access_token: token,
        geometries: 'polyline',
        overview: 'full',
        source: 'first',
        destination: 'last',
        roundtrip: false,
      },
    );

    const viaje = Array.isArray(datos?.trips) ? datos.trips[0] : undefined;
    const paradas: { waypoint_index?: number }[] = datos?.waypoints ?? [];
    if (datos?.code !== 'Ok' || !viaje || paradas.length !== enviados.length) {
      throw new Error(`respuesta de Optimization: ${datos?.code ?? 'vacía'}`);
    }

    const ordenWaypoints = paradas
      .map((parada, posicionEnviada) => ({
        original: enviados[posicionEnviada],
        turno: parada.waypoint_index ?? posicionEnviada,
      }))
      .sort((a, b) => a.turno - b.turno)
      .map((parada) => parada.original);

    return {
      geometriaPolyline: String(viaje.geometry ?? ''),
      distanciaMetros: Number(viaje.distance ?? 0),
      duracionSegundos: Number(viaje.duration ?? 0),
      ordenWaypoints,
      tramos: this.leerTramos(viaje.legs),
      aproximada: false,
      metodoOrden: 'MAPBOX',
    };
  }

  /** Más de 12 puntos: orden por cercanía y trazado real con Directions. */
  private async trazarOrdenPorCercania(
    puntos: PuntoRutaDto[],
    ordenPorCercania: number[],
    token: string,
  ): Promise<RespuestaRutaOptimizadaDto> {
    const ruta = await this.trazarPorCalles(
      ordenPorCercania.map((i) => puntos[i]),
      token,
    );
    return {
      geometriaPolyline: ruta.geometriaPolyline,
      distanciaMetros: this.sumar(ruta.tramos, (t) => t.distanciaMetros),
      duracionSegundos: this.sumar(ruta.tramos, (t) => t.duracionSegundos),
      ordenWaypoints: ordenPorCercania,
      tramos: ruta.tramos,
      aproximada: false,
      metodoOrden: 'CERCANIA',
    };
  }

  /** Trazado por calles de una secuencia ya ordenada, por bloques de 25. */
  private async trazarPorCalles(
    ordenados: PuntoRutaDto[],
    token: string,
  ): Promise<RutaPorCalles> {
    const bloques = trocearConSolape(ordenados, MAXIMO_PUNTOS_DIRECCIONES);
    const geometrias: string[] = [];
    const tramos: TramoRutaDto[] = [];

    for (const bloque of bloques) {
      const datos = await this.llamarMapbox(
        'direcciones',
        `${MAPBOX_DIRECCIONES}/${this.aCoordenadas(bloque)}`,
        { access_token: token, geometries: 'polyline', overview: 'full' },
      );
      const ruta = Array.isArray(datos?.routes) ? datos.routes[0] : undefined;
      if (datos?.code !== 'Ok' || !ruta) {
        throw new Error(`respuesta de Directions: ${datos?.code ?? 'vacía'}`);
      }
      geometrias.push(String(ruta.geometry ?? ''));
      tramos.push(...this.leerTramos(ruta.legs));
    }

    if (geometrias.length === 1) {
      return { geometriaPolyline: geometrias[0], tramos };
    }
    // Une los bloques sin repetir el punto en que se solapan.
    const coordenadas = geometrias.flatMap((geometria, indice) => {
      const parte = decodificarPolyline(geometria);
      return indice === 0 ? parte : parte.slice(1);
    });
    return { geometriaPolyline: codificarPolyline(coordenadas), tramos };
  }

  private async llamarMapbox(
    api: ApiMapbox,
    url: string,
    params: Record<string, string | boolean>,
  ): Promise<any> {
    await this.contarLlamada(api);
    const respuesta = await axios.get(url, {
      timeout: TIEMPO_ESPERA_MS,
      params,
    });
    return respuesta.data;
  }

  private leerTramos(legs: unknown): TramoRutaDto[] {
    if (!Array.isArray(legs)) return [];
    return legs.map((leg: { distance?: number; duration?: number }) => ({
      distanciaMetros: Number(leg?.distance ?? 0),
      duracionSegundos: Number(leg?.duration ?? 0),
    }));
  }

  private aCoordenadas(puntos: PuntoRutaDto[]): string {
    return puntos.map((p) => `${p.longitud},${p.latitud}`).join(';');
  }

  /** Describe un error sin incluir la URL, que lleva el token de Mapbox. */
  private describirError(error: unknown): string {
    if (error instanceof AxiosError) {
      return `HTTP ${error.response?.status ?? 'sin respuesta'}: ${error.code ?? 'error de red'}`;
    }
    return error instanceof Error ? error.message : 'error desconocido';
  }

  // ─── Ruta aproximada (respaldo) ───────────────────────────────────

  private rutaAproximada(
    puntos: PuntoRutaDto[],
    orden: number[],
  ): RespuestaRutaOptimizadaDto {
    const ordenados = orden.map((i) => puntos[i]);
    const tramos: TramoRutaDto[] = [];
    for (let i = 1; i < ordenados.length; i++) {
      const distanciaMetros =
        distanciaHaversineMetros(ordenados[i - 1], ordenados[i]) * FACTOR_CALLES;
      tramos.push({
        distanciaMetros: Math.round(distanciaMetros),
        duracionSegundos: Math.round(distanciaMetros / VELOCIDAD_URBANA_MPS),
      });
    }
    return {
      geometriaPolyline: codificarPolyline(ordenados),
      distanciaMetros: this.sumar(tramos, (t) => t.distanciaMetros),
      duracionSegundos: this.sumar(tramos, (t) => t.duracionSegundos),
      ordenWaypoints: orden,
      tramos,
      aproximada: true,
      metodoOrden: 'CERCANIA',
    };
  }

  private sumar<T>(elementos: T[], valor: (elemento: T) => number): number {
    return elementos.reduce((total, elemento) => total + valor(elemento), 0);
  }

  // ─── Límite diario y medición de uso ──────────────────────────────

  /** Fecha del negocio (El Salvador, UTC-6) en formato AAAA-MM-DD. */
  private fechaNegocio(): string {
    return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  private limiteDiarioPorUsuario(): number {
    const valor = Number(process.env.MAPAS_LIMITE_DIARIO_POR_USUARIO);
    return Number.isFinite(valor) && valor >= 0
      ? valor
      : LIMITE_DIARIO_POR_USUARIO_POR_DEFECTO;
  }

  /**
   * Cuenta un cálculo con Mapbox para el usuario y dice si sigue dentro de su
   * límite diario. Si Redis falla no se bloquea al repartidor.
   */
  private async consumirCupoDiario(usuarioId: string): Promise<boolean> {
    try {
      const clave = `mapas:uso:${this.fechaNegocio()}:${usuarioId}`;
      const usados = await this.redis.instancia.incr(clave);
      if (usados === 1) await this.redis.instancia.expire(clave, 2 * 24 * 3600);
      return usados <= this.limiteDiarioPorUsuario();
    } catch (error) {
      this.logger.warn(
        `No se pudo contar el uso de rutas: ${(error as Error).message}`,
      );
      return true;
    }
  }

  /** Contador diario de llamadas reales a cada API de Mapbox (para el costo). */
  private async contarLlamada(api: ApiMapbox): Promise<void> {
    try {
      const clave = `mapas:llamadas:${this.fechaNegocio()}:${api}`;
      const total = await this.redis.instancia.incr(clave);
      if (total === 1) await this.redis.instancia.expire(clave, 40 * 24 * 3600);
    } catch {
      // La medición no debe impedir el cálculo de la ruta.
    }
  }

  // ─── Caché ────────────────────────────────────────────────────────

  /**
   * La clave depende del conjunto de paradas y del punto de partida
   * redondeado a unos 11 m, para que pequeños movimientos del repartidor
   * reutilicen la misma ruta.
   */
  private calcularClaveCache(puntos: PuntoRutaDto[]): string {
    const normalizado = puntos
      .map((p, indice) => {
        const decimales = indice === 0 ? 4 : 5;
        return `${p.latitud.toFixed(decimales)},${p.longitud.toFixed(decimales)}`;
      })
      .join('|');
    const hash = createHash('sha256')
      .update(normalizado)
      .digest('hex')
      .slice(0, 16);
    return `mapas:ruta:${hash}`;
  }

  private async leerCache(
    clave: string,
  ): Promise<RespuestaRutaOptimizadaDto | null> {
    try {
      const valor = await this.redis.instancia.get(clave);
      if (!valor) return null;
      return JSON.parse(valor) as RespuestaRutaOptimizadaDto;
    } catch (error) {
      this.logger.warn(
        `No se pudo leer cache de rutas: ${(error as Error).message}`,
      );
      return null;
    }
  }

  private async escribirCache(
    clave: string,
    valor: RespuestaRutaOptimizadaDto,
  ): Promise<void> {
    try {
      await this.redis.instancia.set(
        clave,
        JSON.stringify(valor),
        'EX',
        TTL_CACHE_SEGUNDOS,
      );
    } catch (error) {
      this.logger.warn(
        `No se pudo escribir cache de rutas: ${(error as Error).message}`,
      );
    }
  }
}
