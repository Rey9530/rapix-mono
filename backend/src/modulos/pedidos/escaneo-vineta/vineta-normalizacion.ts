import type { ConfianzaVineta, LecturaVineta } from './vineta-lectura.js';

/**
 * Normalización de lo que la IA leyó en una viñeta. Se hace en código, no en
 * el modelo, con las mismas reglas que valida `CrearPedidoDto`: lo que no las
 * cumple se descarta y el campo queda vacío para que la persona lo escriba.
 */

/** `OK`: listo. `REVISAR`: hay valor, pero dudoso. `VACIO`: no hay valor. */
export type EstadoCampoVineta = 'OK' | 'REVISAR' | 'VACIO';

export interface CampoVineta {
  valor: string | null;
  confianza: ConfianzaVineta | null;
  estado: EstadoCampoVineta;
  /** Lo que se leyó, cuando se descartó por no cumplir el formato. */
  leido?: string;
}

/** Con los mismos nombres que usa el formulario de crear pedido. */
export interface CamposVineta {
  nombreCliente: CampoVineta;
  telefonoCliente: CampoVineta;
  direccionDestino: CampoVineta;
  urlMapasDestino: CampoVineta;
  montoContraEntrega: CampoVineta;
  notasDestino: CampoVineta;
}

const LARGO_MAXIMO_NOMBRE = 120;
const LARGO_MAXIMO_TEXTO = 240;
const LARGO_MAXIMO_LEIDO = 60;
const MONTO_MAXIMO = 99_999.99;

// 8 dígitos que empiezan por 2, 6 o 7, con o sin +503 delante y con o sin
// separadores. No coincide dentro de una cifra más larga.
const PATRON_TELEFONO =
  /(?<!\d)(?:\+?\s*503[\s.-]*)?([267]\d{3})[\s.-]*(\d{4})(?!\d)/;

const PATRON_URL_MAPAS =
  /(?:https?:\/\/)?maps\.app\.goo\.gl\/([A-Za-z0-9_-]+)/i;

function limpiar(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

/** Teléfono de El Salvador en 8 dígitos, o `null` si no hay uno válido. */
export function normalizarTelefono(texto: string): string | null {
  const coincidencia = PATRON_TELEFONO.exec(texto.replace(/[()]/g, ' '));
  return coincidencia ? `${coincidencia[1]}${coincidencia[2]}` : null;
}

/** Enlace corto de Google Maps, el único formato que admite el formulario. */
export function normalizarUrlMapas(texto: string): string | null {
  const coincidencia = PATRON_URL_MAPAS.exec(texto.replace(/\s+/g, ''));
  return coincidencia ? `https://maps.app.goo.gl/${coincidencia[1]}` : null;
}

/** Monto mayor que 0 con dos decimales, o `null`. */
export function normalizarMonto(texto: string): string | null {
  let cifra = texto.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  if (!/\d/.test(cifra)) return null;
  const ultimaComa = cifra.lastIndexOf(',');
  const ultimoPunto = cifra.lastIndexOf('.');
  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    // Con ambos signos, el último es el decimal y el otro separa miles.
    const decimal = ultimaComa > ultimoPunto ? ',' : '.';
    const miles = decimal === ',' ? '.' : ',';
    cifra = cifra.split(miles).join('').replace(decimal, '.');
  } else if (ultimaComa >= 0) {
    // Solo comas: decimal si deja 1 o 2 cifras al final («25,50»).
    cifra = /^\d+,\d{1,2}$/.test(cifra)
      ? cifra.replace(',', '.')
      : cifra.split(',').join('');
  } else if ((cifra.match(/\./g) ?? []).length > 1) {
    return null;
  }
  const monto = Number(cifra);
  if (!Number.isFinite(monto) || monto <= 0 || monto > MONTO_MAXIMO) {
    return null;
  }
  return monto.toFixed(2);
}

type CampoLeido = LecturaVineta['nombre'];

function campoVacio(leido: string): CampoVineta {
  const texto = limpiar(leido);
  return {
    valor: null,
    confianza: null,
    estado: 'VACIO',
    ...(texto ? { leido: texto.slice(0, LARGO_MAXIMO_LEIDO) } : {}),
  };
}

function campoDeTexto(campo: CampoLeido, largoMaximo: number): CampoVineta {
  const texto = limpiar(campo.valor);
  if (!texto) return campoVacio('');
  const recortado = texto.length > largoMaximo;
  return {
    valor: recortado ? texto.slice(0, largoMaximo).trimEnd() : texto,
    confianza: campo.confianza,
    estado: campo.confianza === 'ALTA' && !recortado ? 'OK' : 'REVISAR',
  };
}

function campoConFormato(
  campo: CampoLeido,
  normalizar: (texto: string) => string | null,
): CampoVineta {
  const valor = normalizar(campo.valor);
  if (valor === null) return campoVacio(campo.valor);
  return {
    valor,
    confianza: campo.confianza,
    estado: campo.confianza === 'ALTA' ? 'OK' : 'REVISAR',
  };
}

export function normalizarLecturaVineta(lectura: LecturaVineta): CamposVineta {
  return {
    nombreCliente: campoDeTexto(lectura.nombre, LARGO_MAXIMO_NOMBRE),
    telefonoCliente: campoConFormato(lectura.telefono, normalizarTelefono),
    direccionDestino: campoDeTexto(lectura.direccion, LARGO_MAXIMO_TEXTO),
    urlMapasDestino: campoConFormato(lectura.urlMapas, normalizarUrlMapas),
    montoContraEntrega: campoConFormato(lectura.montoACobrar, normalizarMonto),
    notasDestino: campoDeTexto(lectura.notas, LARGO_MAXIMO_TEXTO),
  };
}

/** `true` si de la viñeta no salió ni un solo dato utilizable. */
export function sinDatosUtiles(campos: CamposVineta): boolean {
  return Object.values(campos).every(
    (campo: CampoVineta) => campo.valor === null,
  );
}

const FIRMAS_IMAGEN = [
  { tipo: 'image/jpeg', firma: [0xff, 0xd8, 0xff] },
  {
    tipo: 'image/png',
    firma: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
] as const;

export type TipoImagenVineta = 'image/jpeg' | 'image/png' | 'image/webp';

/**
 * Tipo real de la imagen según sus primeros bytes (no se confía en el
 * `mimetype` que declara quien la sube). `null` si no es JPEG, PNG ni WebP.
 */
export function detectarTipoImagen(datos: Buffer): TipoImagenVineta | null {
  for (const { tipo, firma } of FIRMAS_IMAGEN) {
    if (firma.every((byte, i) => datos[i] === byte)) return tipo;
  }
  if (
    datos.length >= 12 &&
    datos.toString('latin1', 0, 4) === 'RIFF' &&
    datos.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}
