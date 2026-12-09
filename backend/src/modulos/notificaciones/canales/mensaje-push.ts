/**
 * Construye el contenido de un push de FCM a partir de una notificación, sin
 * depender de `firebase-admin` (así se puede probar sin cargar el SDK).
 *
 * Una notificación puede pedir un **canal de Android propio** (con su sonido)
 * poniendo en `datos` las claves `canalAndroid` y `sonido`. Se usa para el
 * aviso «Ya llegué» del repartidor, que debe sonar como alarma. Si la app
 * instalada no conoce ese canal (versión anterior), Android usa el canal por
 * defecto y el aviso llega como una notificación normal.
 */

/** Canal de Android del aviso «el repartidor ya llegó» (app del vendedor). */
export const CANAL_ANDROID_LLEGADA_REPARTIDOR = 'rapix_llegada_repartidor';
/** Recurso de sonido (`res/raw`) de ese canal, sin extensión. */
export const SONIDO_LLEGADA_REPARTIDOR = 'llegada_repartidor';

export interface MensajePush {
  notification: { title: string; body: string };
  data: Record<string, string>;
  android: {
    priority: 'high';
    notification?: { channelId: string; sound: string };
  };
  apns: {
    headers: Record<string, string>;
    payload?: { aps: Record<string, unknown> };
  };
}

interface NotificacionParaPush {
  titulo: string;
  cuerpo: string;
  datos: unknown;
}

export function construirMensajePush(
  notificacion: NotificacionParaPush,
): MensajePush {
  const data = aplanarDatos(notificacion.datos);
  const mensaje: MensajePush = {
    notification: { title: notificacion.titulo, body: notificacion.cuerpo },
    data,
    android: { priority: 'high' },
    apns: { headers: { 'apns-priority': '10' } },
  };

  const canal = data.canalAndroid;
  const sonido = data.sonido;
  if (canal && sonido) {
    mensaje.android.notification = { channelId: canal, sound: sonido };
    // iOS: sonido propio y nivel «time-sensitive» (atraviesa Concentración si
    // el usuario lo permite). Sin el archivo en la app, iOS usa su sonido.
    mensaje.apns.payload = {
      aps: {
        sound: `${sonido}.caf`,
        'interruption-level': 'time-sensitive',
      },
    };
  }
  return mensaje;
}

/** FCM solo acepta cadenas en `data`: lo demás se serializa como JSON. */
export function aplanarDatos(datos: unknown): Record<string, string> {
  if (datos === null || datos === undefined || typeof datos !== 'object')
    return {};
  const salida: Record<string, string> = {};
  for (const [clave, valor] of Object.entries(
    datos as Record<string, unknown>,
  )) {
    salida[clave] = typeof valor === 'string' ? valor : JSON.stringify(valor);
  }
  return salida;
}
