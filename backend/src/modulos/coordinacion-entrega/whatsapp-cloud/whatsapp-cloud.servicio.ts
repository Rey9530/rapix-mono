import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { CompuertaSalienteServicio } from '../../../comun/compuerta-saliente/compuerta-saliente.servicio.js';
import {
  IDIOMA_PLANTILLAS,
  type MensajeGuion,
  type NombrePlantilla,
  type ParametrosPlantilla,
} from '../guion.js';

export type MensajeCloud =
  | {
      tipo: 'PLANTILLA';
      plantilla: NombrePlantilla;
      parametros: ParametrosPlantilla;
    }
  | MensajeGuion;

export interface ResultadoEnvioCloud {
  /**
   * SIMULADO: no salió (modo `dry-run` o destinatario fuera de la lista
   * blanca). ENVIADO: Meta lo aceptó. FALLIDO: Meta lo rechazó o no hubo
   * conexión.
   */
  estado: 'SIMULADO' | 'ENVIADO' | 'FALLIDO';
  waId: string | null;
  /** Código de error de Meta o motivo interno. Nunca datos del destinatario. */
  error: string | null;
}

const TIEMPO_MAXIMO_MS = 10_000;

/**
 * Único punto del backend que habla con WhatsApp Cloud API.
 *
 * Tres barreras antes de tocar la red:
 *  1. `CompuertaSalienteServicio`: con `MODO_SALIENTE=dry-run` nada sale.
 *  2. Lista blanca (`WHATSAPP_LISTA_BLANCA`): si tiene teléfonos, solo se envía
 *     a esos. Fuera de producción es obligatoria: vacía equivale a no enviar.
 *  3. Credenciales: sin identificador de número o sin token, el envío falla.
 *
 * El log lleva identificadores internos y el nombre de la plantilla; nunca el
 * teléfono ni el texto.
 */
@Injectable()
export class WhatsappCloudServicio {
  private readonly logger = new Logger(WhatsappCloudServicio.name);
  private readonly urlBase: string;
  private readonly version: string;
  private readonly idNumero: string;
  private readonly token: string;
  private readonly listaBlanca: ReadonlySet<string>;
  private readonly esProduccion: boolean;

  constructor(
    config: ConfigService,
    private readonly compuerta: CompuertaSalienteServicio,
  ) {
    this.urlBase = (
      config.get<string>('WHATSAPP_CLOUD_URL_BASE') ??
      'https://graph.facebook.com'
    ).replace(/\/+$/, '');
    this.version = config.get<string>('WHATSAPP_API_VERSION') ?? 'v20.0';
    this.idNumero = config.get<string>('WHATSAPP_PHONE_NUMBER_ID') ?? '';
    this.token = config.get<string>('WHATSAPP_ACCESS_TOKEN') ?? '';
    this.listaBlanca = new Set(
      (config.get<string>('WHATSAPP_LISTA_BLANCA') ?? '')
        .split(',')
        .map((telefono) => telefono.replace(/\D/g, ''))
        .filter(Boolean),
    );
    this.esProduccion = config.get<string>('NODE_ENV') === 'production';
  }

  /** Identificador del número del negocio, para filtrar los webhooks. */
  get idNumeroNegocio(): string {
    return this.idNumero;
  }

  /**
   * Envía un mensaje al teléfono indicado (solo dígitos, con código de país).
   * Nunca lanza: el resultado dice si salió, se simuló o falló.
   */
  async enviar(
    telefono: string,
    mensaje: MensajeCloud,
    referencia: { hiloId: string },
  ): Promise<ResultadoEnvioCloud> {
    const accion =
      mensaje.tipo === 'PLANTILLA'
        ? `cloud-plantilla:${mensaje.plantilla}`
        : `cloud-${mensaje.tipo.toLowerCase()}`;

    if (!this.compuerta.permitir({ canal: 'WHATSAPP', accion, referencia })) {
      return { estado: 'SIMULADO', waId: null, error: null };
    }
    if (!this.enListaBlanca(telefono)) {
      this.logger.warn(
        `[LISTA BLANCA] accion=${accion} hiloId=${referencia.hiloId} — destinatario fuera de WHATSAPP_LISTA_BLANCA, NO enviado`,
      );
      return { estado: 'SIMULADO', waId: null, error: null };
    }
    if (!this.idNumero || !this.token) {
      this.logger.error(
        `WhatsApp Cloud API sin configurar (faltan WHATSAPP_PHONE_NUMBER_ID o WHATSAPP_ACCESS_TOKEN); accion=${accion}`,
      );
      return { estado: 'FALLIDO', waId: null, error: 'SIN_CONFIGURAR' };
    }

    try {
      const respuesta = await axios.post<{ messages?: { id?: string }[] }>(
        `${this.urlBase}/${this.version}/${this.idNumero}/messages`,
        construirCuerpo(telefono, mensaje),
        {
          headers: { Authorization: `Bearer ${this.token}` },
          timeout: TIEMPO_MAXIMO_MS,
        },
      );
      const waId = respuesta.data.messages?.[0]?.id ?? null;
      if (!waId) {
        this.logger.error(`Meta respondió sin id de mensaje; accion=${accion}`);
        return { estado: 'FALLIDO', waId: null, error: 'SIN_ID' };
      }
      return { estado: 'ENVIADO', waId, error: null };
    } catch (error) {
      const codigo = codigoDeError(error);
      this.logger.error(
        `Fallo enviando por WhatsApp Cloud API: accion=${accion} hiloId=${referencia.hiloId} error=${codigo}`,
      );
      return { estado: 'FALLIDO', waId: null, error: codigo };
    }
  }

  private enListaBlanca(telefono: string): boolean {
    if (this.listaBlanca.size === 0) return this.esProduccion;
    return this.listaBlanca.has(telefono.replace(/\D/g, ''));
  }
}

/** Cuerpo de `POST /{id-numero}/messages` para cada tipo de mensaje. */
export function construirCuerpo(
  telefono: string,
  mensaje: MensajeCloud,
): Record<string, unknown> {
  const base = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: telefono,
  };
  switch (mensaje.tipo) {
    case 'PLANTILLA':
      return {
        ...base,
        type: 'template',
        template: {
          name: mensaje.plantilla,
          language: { code: IDIOMA_PLANTILLAS },
          components: [
            {
              type: 'body',
              parameters: Object.entries(mensaje.parametros).map(
                ([nombre, valor]) => ({
                  type: 'text',
                  parameter_name: nombre,
                  text: valor,
                }),
              ),
            },
            // Los botones de respuesta rápida no llevan parámetros: al tocarlos
            // WhatsApp devuelve su título, que es como se reconocen
            // (`interpretarBoton`).
          ],
        },
      };
    case 'TEXTO':
      return {
        ...base,
        type: 'text',
        text: { body: mensaje.texto, preview_url: false },
      };
    case 'BOTONES':
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: mensaje.texto },
          action: {
            buttons: mensaje.botones.map((boton) => ({
              type: 'reply',
              reply: { id: boton.id, title: boton.titulo },
            })),
          },
        },
      };
    case 'SOLICITUD_UBICACION':
      return {
        ...base,
        type: 'interactive',
        interactive: {
          type: 'location_request_message',
          body: { text: mensaje.texto },
          action: { name: 'send_location' },
        },
      };
  }
}

function codigoDeError(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const datos = error.response?.data as
      | { error?: { code?: number; error_subcode?: number } }
      | undefined;
    if (datos?.error?.code != null) {
      return datos.error.error_subcode != null
        ? `META_${datos.error.code}_${datos.error.error_subcode}`
        : `META_${datos.error.code}`;
    }
    if (error.response) return `HTTP_${error.response.status}`;
    return error.code ?? 'SIN_CONEXION';
  }
  return 'DESCONOCIDO';
}
