import { MetaPaginacion } from "./respuesta-paginada.modelo";

export type EstadoCoordinacion =
  | "SALUDO_ENVIADO"
  | "ESPERANDO_UBICACION"
  | "ESPERANDO_DISPONIBILIDAD"
  | "ESPERANDO_NUEVA_FECHA"
  | "CONFIRMANDO_FECHA"
  | "CONFIRMADA"
  | "REPROGRAMADA"
  | "SIN_RESPUESTA"
  | "NO_CONTACTABLE"
  | "ESCALADA"
  | "BAJA";

export type FranjaEntrega = "MANANA" | "TARDE";

export const ESTADOS_COORDINACION: EstadoCoordinacion[] = [
  "ESCALADA",
  "SALUDO_ENVIADO",
  "ESPERANDO_UBICACION",
  "ESPERANDO_DISPONIBILIDAD",
  "ESPERANDO_NUEVA_FECHA",
  "CONFIRMANDO_FECHA",
  "CONFIRMADA",
  "REPROGRAMADA",
  "SIN_RESPUESTA",
  "NO_CONTACTABLE",
  "BAJA",
];

export const ETIQUETA_ESTADO_COORDINACION: Record<EstadoCoordinacion, string> =
  {
    SALUDO_ENVIADO: "Saludo enviado",
    ESPERANDO_UBICACION: "Esperando ubicación",
    ESPERANDO_DISPONIBILIDAD: "Esperando si puede hoy",
    ESPERANDO_NUEVA_FECHA: "Acordando otra fecha",
    CONFIRMANDO_FECHA: "Confirmando la fecha",
    CONFIRMADA: "Confirmada para hoy",
    REPROGRAMADA: "Reprogramada",
    SIN_RESPUESTA: "Sin respuesta",
    NO_CONTACTABLE: "No contactable",
    ESCALADA: "Requiere atención",
    BAJA: "Pidió la baja",
  };

/** Color de Bootstrap para la etiqueta de cada estado. */
export const COLOR_ESTADO_COORDINACION: Record<EstadoCoordinacion, string> = {
  SALUDO_ENVIADO: "info",
  ESPERANDO_UBICACION: "info",
  ESPERANDO_DISPONIBILIDAD: "info",
  ESPERANDO_NUEVA_FECHA: "info",
  CONFIRMANDO_FECHA: "info",
  CONFIRMADA: "success",
  REPROGRAMADA: "primary",
  SIN_RESPUESTA: "secondary",
  NO_CONTACTABLE: "secondary",
  ESCALADA: "danger",
  BAJA: "dark",
};

export const MOTIVO_ESCALADA: Record<string, string | undefined> = {
  PIDE_PERSONA: "Pidió hablar con una persona",
  NO_ENTENDIDO: "No se entendió su respuesta",
  FUERA_DE_COBERTURA: "Compartió una ubicación fuera de cobertura",
  OTRA_ZONA: "Compartió una ubicación en otra zona",
  UBICACION_NO_LEIDA: "No se pudo leer la ubicación que envió",
  FECHA_NO_VALIDA: "Pidió una fecha en la que no se puede entregar",
  DISTINGUE_PAQUETES: "Dio indicaciones distintas para cada paquete",
  RESPUESTA_TARDIA: "Respondió después de cerrada la coordinación",
  TOMADA_POR_AGENTE: "Un agente tomó la conversación",
  ERROR_INTERNO: "Hubo un error al atender su mensaje",
};

export interface HiloCoordinacion {
  id: string;
  telefono: string;
  nombreDestinatario: string;
  estado: EstadoCoordinacion;
  motivoEscalada: string | null;
  ventanaHasta: string | null;
  ventanaAbierta: boolean;
  cerradoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
  pedidos: { id: string; codigoSeguimiento: string }[];
  ultimoMensaje: {
    direccion: "ENTRANTE" | "SALIENTE";
    texto: string;
    creadoEn: string;
  } | null;
}

export interface ListaCoordinacion {
  datos: HiloCoordinacion[];
  meta: MetaPaginacion;
  totalesPorEstado: Partial<Record<EstadoCoordinacion, number>>;
}

export interface MensajeCoordinacion {
  id: string;
  direccion: "ENTRANTE" | "SALIENTE";
  autor: "BOT" | "DESTINATARIO" | "AGENTE";
  tipo:
    | "PLANTILLA"
    | "TEXTO"
    | "BOTONES"
    | "SOLICITUD_UBICACION"
    | "UBICACION"
    | "OTRO";
  texto: string;
  plantilla: string | null;
  latitud: number | null;
  longitud: number | null;
  estadoEnvio:
    | "SIMULADO"
    | "ENVIADO"
    | "ENTREGADO"
    | "LEIDO"
    | "FALLIDO"
    | null;
  errorEnvio: string | null;
  intencion: string | null;
  creadoEn: string;
}

export interface PedidoDeCoordinacion {
  id: string;
  codigoSeguimiento: string;
  nombreCliente: string;
  estado: string;
  direccionDestino: string;
  entregaConfirmada: boolean | null;
  notaRider: string | null;
  entregaReprogramadaPara: string | null;
  franjaEntrega: FranjaEntrega | null;
  notasCambioEntrega: string | null;
  vendedor: { nombreNegocio: string };
  estadoCoordinacion: EstadoCoordinacion;
}

export interface DetalleCoordinacion {
  id: string;
  telefono: string;
  nombreDestinatario: string;
  estado: EstadoCoordinacion;
  motivoEscalada: string | null;
  ventanaHasta: string | null;
  ventanaAbierta: boolean;
  destinatarioDeBaja: boolean;
  cerradoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
  pedidos: PedidoDeCoordinacion[];
  mensajes: MensajeCoordinacion[];
}

export interface BajaWhatsapp {
  id: string;
  telefono: string;
  registradaEn: string;
}

export type ResultadoResolucion =
  | "CONFIRMADA"
  | "REPROGRAMADA"
  | "SIN_RESPUESTA";

export interface ReprogramacionPayload {
  dia: string;
  franja: FranjaEntrega;
  notas?: string;
}

const DIAS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/**
 * «jueves 11 de diciembre por la tarde». `fecha` es un día de calendario
 * (`AAAA-MM-DD`, con o sin hora detrás): no se convierte a hora local.
 */
export function describirEntrega(
  fecha: string | null | undefined,
  franja: FranjaEntrega | null | undefined,
): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha ?? "");
  if (!partes) return "";
  const [anio, mes, dia] = [partes[1], partes[2], partes[3]].map(Number);
  const semana = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
  const texto = `${DIAS[semana]} ${dia} de ${MESES[mes - 1]}`;
  if (!franja) return texto;
  return `${texto} por la ${franja === "MANANA" ? "mañana" : "tarde"}`;
}

// ── Interruptores (W2) ─────────────────────────────────────────────────────

/** Quién cambió un interruptor y cuándo (ISO). */
export interface UltimoCambio {
  usuario: string | null;
  fecha: string;
}

/** `GET /coordinacion-entrega/ajustes`. */
export interface AjustesCoordinacion {
  whatsappActivo: boolean;
  telegramActivo: boolean;
  /** Valor de COORDINACION_ENTREGA_CANAL en el servidor. */
  canalServidor: string;
  telegramConfigurado: boolean;
  ultimoCambio: {
    whatsappActivo: UltimoCambio | null;
    telegramActivo: UltimoCambio | null;
  };
}

/** `GET /coordinacion-entrega/vendedores/:usuarioId`. */
export interface CoordinacionVendedor {
  activa: boolean;
  consentimiento: { autorizado: boolean; autorizadoEn: string | null };
  ultimoCambio: UltimoCambio | null;
}

export type ResultadoPruebaTelegram =
  | { enviado: true }
  | { enviado: false; motivo: "SIN_CONFIGURAR" | "SIMULADO" | "ERROR" };
