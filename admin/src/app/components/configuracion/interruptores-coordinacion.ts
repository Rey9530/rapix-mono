import { AjustesCoordinacion } from "../../nucleo/modelos/coordinacion-entrega.modelo";

/** Confirmación al apagar la coordinación por WhatsApp. */
export const PREGUNTA_APAGAR_WHATSAPP =
  "Los paquetes recogidos desde ahora no recibirán mensajes y no se enviarán recordatorios. ¿Apagar?";

/**
 * El interruptor de WhatsApp solo tiene efecto si el servidor usa WhatsApp
 * Cloud API; con otro canal se muestra deshabilitado y se explica por qué.
 */
export function estadoWhatsapp(a: AjustesCoordinacion): {
  deshabilitado: boolean;
  aviso: string | null;
} {
  if (a.canalServidor === "cloud-api") {
    return { deshabilitado: false, aviso: null };
  }
  return {
    deshabilitado: true,
    aviso: `El servidor no usa WhatsApp Cloud API (COORDINACION_ENTREGA_CANAL = ${a.canalServidor})`,
  };
}

/** Sin bot configurado en el servidor no se puede enviar el aviso de prueba. */
export function estadoTelegram(a: AjustesCoordinacion): {
  pruebaDeshabilitada: boolean;
  aviso: string | null;
} {
  if (a.telegramConfigurado) return { pruebaDeshabilitada: false, aviso: null };
  return {
    pruebaDeshabilitada: true,
    aviso: "Falta configurar el bot en el servidor",
  };
}
