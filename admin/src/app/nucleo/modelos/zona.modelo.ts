import type { EstadoUsuario } from "./usuario.modelo";

export interface PuntoGeo {
  lat: number;
  lng: number;
}

export interface Zona {
  id: string;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  poligono?: PuntoGeo[];
  latitudCentro: number;
  longitudCentro: number;
  puntoIntercambioId?: string | null;
  activa: boolean;
  creadoEn?: string;
  actualizadoEn?: string;
}

export interface CrearZonaPayload {
  codigo: string;
  nombre: string;
  descripcion?: string;
  poligono: PuntoGeo[];
  latitudCentro: number;
  longitudCentro: number;
  puntoIntercambioId?: string;
}

export interface ActualizarZonaPayload {
  nombre?: string;
  descripcion?: string;
  poligono?: PuntoGeo[];
  latitudCentro?: number;
  longitudCentro?: number;
  puntoIntercambioId?: string;
  activa?: boolean;
}

export interface AsignarRepartidoresPayload {
  // Lista completa: quien no venga aquí se quita de la zona.
  repartidorIds: string[];
  repartidorPrimarioId?: string;
  // Quedan en la zona pero no reciben pedidos por asignación automática.
  repartidorInactivoIds?: string[];
}

export interface RespuestaAsignacionRepartidores {
  asignados: number;
  quitados: number;
  inactivos: number;
}

// ============================================================
// Cobertura de zona con vendedores
// ============================================================

/**
 * Una fila por local activo del vendedor: quien tiene una sucursal aparece
 * dos veces, cada una con la ubicación de su local.
 */
export interface VendedorEnCobertura {
  usuarioId: string;
  perfilVendedorId: string;
  /** `null` solo si el vendedor no tiene ningún local activo. */
  localId: string | null;
  nombreLocal: string | null;
  esPrincipal: boolean;
  nombreCompleto: string;
  email: string;
  telefono: string | null;
  estado: EstadoUsuario;
  nombreNegocio: string;
  direccion: string;
  latitud: number;
  longitud: number;
  dentroDeZona: boolean;
  distanciaAlCentroMetros: number;
}

export interface PuntoIntercambioEnCobertura {
  id: string;
  nombre: string;
  latitud: number;
  longitud: number;
}

export interface CoberturaVendedores {
  zona: Zona;
  vendedores: VendedorEnCobertura[];
  puntoIntercambio: PuntoIntercambioEnCobertura | null;
}
