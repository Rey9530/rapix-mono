import type {
  Notificacion,
  Usuario,
} from '../../../generated/prisma/client.js';

export interface ContextoEnvio {
  notificacion: Notificacion;
  usuario: Usuario | null;
}

/**
 * Contrato común para todos los canales de notificación.
 * Cada implementación debe lanzar excepción si no puede entregar el mensaje;
 * la fachada captura el error y marca la notificación como FALLIDO.
 */
export interface CanalAdaptador {
  enviar(ctx: ContextoEnvio): Promise<void>;
  disponible(): boolean;
}

/**
 * Identificadores internos de una notificación para el log de la compuerta
 * saliente. Deliberadamente sin título, cuerpo ni destino: pueden llevar
 * nombres, teléfonos o correos.
 */
export function referenciaDeNotificacion(
  notificacion: Notificacion,
): Record<string, string | null> {
  const datos = (notificacion.datos ?? {}) as Record<string, unknown>;
  return {
    notificacion: notificacion.id,
    usuario: notificacion.usuarioId,
    plantilla:
      typeof datos.plantillaClave === 'string' ? datos.plantillaClave : null,
    pedido: typeof datos.pedidoId === 'string' ? datos.pedidoId : null,
  };
}

export class CanalNoConfiguradoError extends Error {
  constructor(canal: string) {
    super(`CANAL_NO_CONFIGURADO:${canal}`);
    this.name = 'CanalNoConfiguradoError';
  }
}

/**
 * Token DI del adaptador de email activo. Resuelto en `notificaciones.modulo`
 * con un factory que devuelve `MailgunAdaptador` o `EmailAdaptador` (SMTP)
 * segun la variable `MAIL_DRIVER`.
 */
export const EMAIL_CANAL = 'EMAIL_CANAL';
