import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Lectura de los webhooks `messages` de WhatsApp Cloud API. Funciones puras:
 * validan la firma y convierten el cuerpo de Meta en mensajes entrantes y
 * estados de envío con la forma que usa el resto del módulo.
 */

/**
 * Valida la cabecera `X-Hub-Signature-256` (`sha256=<hmac>` del cuerpo crudo
 * con el *app secret*). Sin secreto configurado nunca es válida.
 */
export function firmaValida(
  cuerpoCrudo: Buffer | undefined,
  cabecera: string | undefined,
  secreto: string,
): boolean {
  if (!secreto || !cuerpoCrudo || !cabecera?.startsWith('sha256='))
    return false;
  const recibida = Buffer.from(cabecera.slice('sha256='.length), 'hex');
  const esperada = createHmac('sha256', secreto).update(cuerpoCrudo).digest();
  return (
    recibida.length === esperada.length && timingSafeEqual(recibida, esperada)
  );
}

export type ContenidoEntrante =
  | { tipo: 'TEXTO'; texto: string }
  | { tipo: 'BOTON'; id: string | null; titulo: string | null }
  | {
      tipo: 'UBICACION';
      latitud: number;
      longitud: number;
      descripcion: string | null;
    }
  /** Audio, imagen, sticker, reacción… No se interpreta. */
  | { tipo: 'OTRO'; original: string };

export interface MensajeEntrante {
  /** Identificador del mensaje en WhatsApp (`wamid…`). */
  waId: string;
  /** Solo dígitos. Puede faltar si la persona usa nombre de usuario. */
  telefono: string | null;
  /** Identificador de usuario de WhatsApp para el negocio (BSUID). */
  idUsuario: string | null;
  /** Mensaje nuestro al que responde, si WhatsApp lo indica. */
  respondeA: string | null;
  instante: Date;
  contenido: ContenidoEntrante;
}

export type EstadoEnvio = 'ENVIADO' | 'ENTREGADO' | 'LEIDO' | 'FALLIDO';

export interface EstadoSaliente {
  waId: string;
  estado: EstadoEnvio;
  idUsuario: string | null;
  /** Código de error de Meta cuando `estado` es FALLIDO. */
  codigoError: number | null;
}

export interface WebhookInterpretado {
  mensajes: MensajeEntrante[];
  estados: EstadoSaliente[];
}

/**
 * Código con que Meta informa que el mensaje no se pudo entregar, entre otras
 * razones porque el número no tiene WhatsApp.
 */
export const ERROR_NO_ENTREGABLE = 131026;

const ESTADO_POR_NOMBRE: Record<string, EstadoEnvio> = {
  sent: 'ENVIADO',
  delivered: 'ENTREGADO',
  read: 'LEIDO',
  failed: 'FALLIDO',
};

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor);
const lista = (valor: unknown): Objeto[] =>
  Array.isArray(valor) ? valor.filter(esObjeto) : [];
const texto = (valor: unknown): string | null =>
  typeof valor === 'string' && valor.length > 0 ? valor : null;
const soloDigitos = (valor: unknown): string | null => {
  const limpio = typeof valor === 'string' ? valor.replace(/\D/g, '') : '';
  return limpio.length > 0 ? limpio : null;
};

/**
 * Convierte el cuerpo de un webhook en mensajes y estados. Ignora lo que no
 * sea de WhatsApp o, si se indica `idNumero`, lo que vaya dirigido a otro
 * número del negocio. Nunca lanza: lo que no reconoce se descarta.
 */
export function interpretarWebhook(
  cuerpo: unknown,
  idNumero?: string,
): WebhookInterpretado {
  const resultado: WebhookInterpretado = { mensajes: [], estados: [] };
  if (!esObjeto(cuerpo) || cuerpo.object !== 'whatsapp_business_account')
    return resultado;

  for (const entrada of lista(cuerpo.entry)) {
    for (const cambio of lista(entrada.changes)) {
      if (cambio.field !== 'messages' || !esObjeto(cambio.value)) continue;
      const valor = cambio.value;
      const destino = esObjeto(valor.metadata)
        ? texto(valor.metadata.phone_number_id)
        : null;
      if (idNumero && destino !== idNumero) continue;

      for (const mensaje of lista(valor.messages)) {
        const leido = leerMensaje(mensaje);
        if (leido) resultado.mensajes.push(leido);
      }
      for (const estado of lista(valor.statuses)) {
        const leido = leerEstado(estado);
        if (leido) resultado.estados.push(leido);
      }
    }
  }
  return resultado;
}

function leerMensaje(mensaje: Objeto): MensajeEntrante | null {
  const waId = texto(mensaje.id);
  const telefono = soloDigitos(mensaje.from);
  const idUsuario = texto(mensaje.from_user_id);
  if (!waId || (!telefono && !idUsuario)) return null;

  const segundos = Number(mensaje.timestamp);
  return {
    waId,
    telefono,
    idUsuario,
    respondeA: esObjeto(mensaje.context) ? texto(mensaje.context.id) : null,
    instante: Number.isFinite(segundos)
      ? new Date(segundos * 1000)
      : new Date(),
    contenido: leerContenido(mensaje),
  };
}

function leerContenido(mensaje: Objeto): ContenidoEntrante {
  const tipo = texto(mensaje.type) ?? 'desconocido';

  if (tipo === 'text' && esObjeto(mensaje.text)) {
    const cuerpo = texto(mensaje.text.body);
    if (cuerpo) return { tipo: 'TEXTO', texto: cuerpo };
  }
  // Botón de respuesta de un mensaje interactivo.
  if (tipo === 'interactive' && esObjeto(mensaje.interactive)) {
    const respuesta = mensaje.interactive.button_reply;
    if (esObjeto(respuesta)) {
      return {
        tipo: 'BOTON',
        id: texto(respuesta.id),
        titulo: texto(respuesta.title),
      };
    }
  }
  // Botón de respuesta rápida de una plantilla.
  if (tipo === 'button' && esObjeto(mensaje.button)) {
    return {
      tipo: 'BOTON',
      id: texto(mensaje.button.payload),
      titulo: texto(mensaje.button.text),
    };
  }
  if (tipo === 'location' && esObjeto(mensaje.location)) {
    const latitud = Number(mensaje.location.latitude);
    const longitud = Number(mensaje.location.longitude);
    if (
      Number.isFinite(latitud) &&
      Number.isFinite(longitud) &&
      Math.abs(latitud) <= 90 &&
      Math.abs(longitud) <= 180
    ) {
      const partes = [
        texto(mensaje.location.name),
        texto(mensaje.location.address),
      ].filter(Boolean);
      return {
        tipo: 'UBICACION',
        latitud,
        longitud,
        descripcion: partes.length > 0 ? partes.join(', ') : null,
      };
    }
  }
  return { tipo: 'OTRO', original: tipo };
}

function leerEstado(estado: Objeto): EstadoSaliente | null {
  const waId = texto(estado.id);
  const nombre = texto(estado.status);
  const traducido = nombre ? ESTADO_POR_NOMBRE[nombre] : undefined;
  if (!waId || !traducido) return null;
  const primerError = lista(estado.errors)[0];
  const codigo = primerError ? Number(primerError.code) : NaN;
  return {
    waId,
    estado: traducido,
    idUsuario: texto(estado.recipient_user_id),
    codigoError: Number.isFinite(codigo) ? codigo : null,
  };
}
