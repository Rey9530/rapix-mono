/**
 * Utilidades puras para ordenar paradas y manipular geometrías de ruta.
 * No dependen de red ni de Nest: se pueden probar de forma aislada.
 */

export interface Coordenada {
  latitud: number;
  longitud: number;
}

const RADIO_TIERRA_METROS = 6_371_000;

/** Distancia en línea recta (haversine) entre dos coordenadas, en metros. */
export function distanciaHaversineMetros(a: Coordenada, b: Coordenada): number {
  const rad = (grados: number) => (grados * Math.PI) / 180;
  const dLat = rad(b.latitud - a.latitud);
  const dLng = rad(b.longitud - a.longitud);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_METROS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Longitud en línea recta del recorrido que visita `puntos` en el `orden` dado. */
export function longitudRecorridoMetros(
  puntos: Coordenada[],
  orden: number[],
): number {
  let total = 0;
  for (let i = 1; i < orden.length; i++) {
    total += distanciaHaversineMetros(puntos[orden[i - 1]], puntos[orden[i]]);
  }
  return total;
}

/**
 * Orden de visita por cercanía, con final libre.
 *
 * Parte siempre del punto 0 (la ubicación del repartidor), elige en cada paso
 * la parada más cercana a la anterior («más cercano primero») y después mejora
 * el resultado deshaciendo cruces (2-opt). Devuelve los índices de `puntos` en
 * orden de visita; el primero es siempre 0.
 */
export function ordenarPorCercania(puntos: Coordenada[]): number[] {
  const n = puntos.length;
  if (n <= 2) return puntos.map((_, i) => i);

  const pendientes = new Set<number>(puntos.map((_, i) => i).slice(1));
  const orden = [0];
  let actual = 0;
  while (pendientes.size > 0) {
    let mejor = -1;
    let mejorDistancia = Infinity;
    for (const candidato of pendientes) {
      const d = distanciaHaversineMetros(puntos[actual], puntos[candidato]);
      if (d < mejorDistancia) {
        mejorDistancia = d;
        mejor = candidato;
      }
    }
    orden.push(mejor);
    pendientes.delete(mejor);
    actual = mejor;
  }

  return mejorarConDosOpt(puntos, orden);
}

/**
 * Mejora 2-opt de un recorrido abierto con inicio fijo: invierte tramos
 * mientras eso acorte el recorrido. El número de pasadas está acotado para
 * que el costo sea predecible aun con muchas paradas.
 */
function mejorarConDosOpt(puntos: Coordenada[], ordenInicial: number[]): number[] {
  const orden = [...ordenInicial];
  const n = orden.length;
  const d = (i: number, j: number) =>
    distanciaHaversineMetros(puntos[orden[i]], puntos[orden[j]]);

  for (let pasada = 0; pasada < 50; pasada++) {
    let mejoro = false;
    for (let i = 1; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        // Invertir orden[i..j] cambia la arista (i-1,i) por (i-1,j) y, si j
        // no es el final, la arista (j,j+1) por (i,j+1).
        const antes = d(i - 1, i) + (j + 1 < n ? d(j, j + 1) : 0);
        const despues = d(i - 1, j) + (j + 1 < n ? d(i, j + 1) : 0);
        if (despues < antes - 0.5) {
          let izquierda = i;
          let derecha = j;
          while (izquierda < derecha) {
            [orden[izquierda], orden[derecha]] = [orden[derecha], orden[izquierda]];
            izquierda++;
            derecha--;
          }
          mejoro = true;
        }
      }
    }
    if (!mejoro) break;
  }
  return orden;
}

/** Decodifica un polyline de Google/Mapbox (precisión 5) a coordenadas. */
export function decodificarPolyline(codificado: string): Coordenada[] {
  const coordenadas: Coordenada[] = [];
  let indice = 0;
  let latitud = 0;
  let longitud = 0;

  const leerValor = (): number => {
    let resultado = 0;
    let desplazamiento = 0;
    let byte: number;
    do {
      byte = codificado.charCodeAt(indice++) - 63;
      resultado |= (byte & 0x1f) << desplazamiento;
      desplazamiento += 5;
    } while (byte >= 0x20 && indice < codificado.length);
    return resultado & 1 ? ~(resultado >> 1) : resultado >> 1;
  };

  while (indice < codificado.length) {
    latitud += leerValor();
    longitud += leerValor();
    coordenadas.push({ latitud: latitud / 1e5, longitud: longitud / 1e5 });
  }
  return coordenadas;
}

/** Codifica coordenadas como polyline de Google/Mapbox (precisión 5). */
export function codificarPolyline(coordenadas: Coordenada[]): string {
  let salida = '';
  let latitudPrevia = 0;
  let longitudPrevia = 0;

  const escribirValor = (valor: number) => {
    let v = valor < 0 ? ~(valor << 1) : valor << 1;
    while (v >= 0x20) {
      salida += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    salida += String.fromCharCode(v + 63);
  };

  for (const c of coordenadas) {
    const latitud = Math.round(c.latitud * 1e5);
    const longitud = Math.round(c.longitud * 1e5);
    escribirValor(latitud - latitudPrevia);
    escribirValor(longitud - longitudPrevia);
    latitudPrevia = latitud;
    longitudPrevia = longitud;
  }
  return salida;
}

/**
 * Parte una lista en bloques de hasta `tamano` elementos que se solapan en un
 * elemento (el último de un bloque es el primero del siguiente), para pedir
 * por partes una ruta más larga de lo que admite una sola llamada.
 */
export function trocearConSolape<T>(elementos: T[], tamano: number): T[][] {
  if (tamano < 2) throw new Error('El tamaño del bloque debe ser al menos 2');
  if (elementos.length <= tamano) return [elementos];
  const bloques: T[][] = [];
  let inicio = 0;
  while (inicio < elementos.length - 1) {
    bloques.push(elementos.slice(inicio, inicio + tamano));
    inicio += tamano - 1;
  }
  return bloques;
}
