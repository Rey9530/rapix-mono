import { createHmac } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { firmaValida, interpretarWebhook } from './webhook-whatsapp.js';

const ID_NUMERO = '106540352242922';

/** Envoltura de un webhook `messages` tal como la documenta Meta. */
const webhook = (valor: Record<string, unknown>, idNumero = ID_NUMERO) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: '102290129340398',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: {
              display_phone_number: '15550783881',
              phone_number_id: idNumero,
            },
            ...valor,
          },
        },
      ],
    },
  ],
});

const mensaje = (extra: Record<string, unknown>) => ({
  from: '50320000001',
  from_user_id: 'SV.1234567890',
  id: 'wamid.ENTRANTE1',
  timestamp: '1765300000',
  ...extra,
});

describe('firmaValida', () => {
  const secreto = 'secreto-de-prueba';
  const cuerpo = Buffer.from('{"object":"whatsapp_business_account"}');
  const firma =
    'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex');

  it('acepta la firma correcta', () => {
    expect(firmaValida(cuerpo, firma, secreto)).toBe(true);
  });

  it('rechaza si cambia el cuerpo, el secreto o la firma', () => {
    expect(firmaValida(Buffer.from('{}'), firma, secreto)).toBe(false);
    expect(firmaValida(cuerpo, firma, 'otro')).toBe(false);
    expect(firmaValida(cuerpo, 'sha256=00ff', secreto)).toBe(false);
    expect(firmaValida(cuerpo, 'sha1=abc', secreto)).toBe(false);
  });

  it('rechaza si falta algo', () => {
    expect(firmaValida(cuerpo, undefined, secreto)).toBe(false);
    expect(firmaValida(undefined, firma, secreto)).toBe(false);
    // Sin secreto configurado no se acepta nada, ni la firma «correcta».
    const firmaVacia =
      'sha256=' + createHmac('sha256', '').update(cuerpo).digest('hex');
    expect(firmaValida(cuerpo, firmaVacia, '')).toBe(false);
  });
});

describe('interpretarWebhook: mensajes entrantes', () => {
  it('texto', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          mensaje({ type: 'text', text: { body: 'Sí, aquí estaré' } }),
        ],
      }),
      ID_NUMERO,
    );
    expect(mensajes).toEqual([
      {
        waId: 'wamid.ENTRANTE1',
        telefono: '50320000001',
        idUsuario: 'SV.1234567890',
        respondeA: null,
        instante: new Date(1765300000 * 1000),
        contenido: { tipo: 'TEXTO', texto: 'Sí, aquí estaré' },
      },
    ]);
  });

  it('botón de respuesta de un mensaje interactivo', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          mensaje({
            type: 'interactive',
            context: { from: '15550783881', id: 'wamid.NUESTRO' },
            interactive: {
              type: 'button_reply',
              button_reply: { id: 'PUEDE_HOY', title: 'Sí, puedo' },
            },
          }),
        ],
      }),
    );
    expect(mensajes[0].contenido).toEqual({
      tipo: 'BOTON',
      id: 'PUEDE_HOY',
      titulo: 'Sí, puedo',
    });
    expect(mensajes[0].respondeA).toBe('wamid.NUESTRO');
  });

  it('botón de respuesta rápida de una plantilla', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          mensaje({
            type: 'button',
            button: { payload: 'Sí, es correcto', text: 'Sí, es correcto' },
          }),
        ],
      }),
    );
    expect(mensajes[0].contenido).toEqual({
      tipo: 'BOTON',
      id: 'Sí, es correcto',
      titulo: 'Sí, es correcto',
    });
  });

  it('ubicación nativa', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          mensaje({
            type: 'location',
            location: {
              latitude: 13.6929,
              longitude: -89.2182,
              name: 'Casa',
              address: 'Calle Ficticia 123',
            },
          }),
        ],
      }),
    );
    expect(mensajes[0].contenido).toEqual({
      tipo: 'UBICACION',
      latitud: 13.6929,
      longitud: -89.2182,
      descripcion: 'Casa, Calle Ficticia 123',
    });
  });

  it('una ubicación con coordenadas imposibles no se toma como ubicación', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          mensaje({
            type: 'location',
            location: { latitude: 913, longitude: -89 },
          }),
        ],
      }),
    );
    expect(mensajes[0].contenido).toEqual({
      tipo: 'OTRO',
      original: 'location',
    });
  });

  it('audio, imagen y demás quedan como «otro»', () => {
    const { mensajes } = interpretarWebhook(
      webhook({ messages: [mensaje({ type: 'audio', audio: { id: 'x' } })] }),
    );
    expect(mensajes[0].contenido).toEqual({ tipo: 'OTRO', original: 'audio' });
  });

  it('persona con nombre de usuario: llega sin teléfono, con su identificador', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          {
            from_user_id: 'SV.1234567890',
            id: 'wamid.SINTEL',
            timestamp: '1765300000',
            type: 'text',
            text: { body: 'hola' },
          },
        ],
      }),
    );
    expect(mensajes[0]).toMatchObject({
      telefono: null,
      idUsuario: 'SV.1234567890',
    });
  });

  it('descarta mensajes sin identificador o sin remitente', () => {
    const { mensajes } = interpretarWebhook(
      webhook({
        messages: [
          { from: '50320000001', type: 'text', text: { body: 'a' } },
          { id: 'wamid.X', type: 'text', text: { body: 'a' } },
        ],
      }),
    );
    expect(mensajes).toEqual([]);
  });
});

describe('interpretarWebhook: estados de envío', () => {
  it('traduce entregado y leído', () => {
    const { estados } = interpretarWebhook(
      webhook({
        statuses: [
          {
            id: 'wamid.SALIENTE1',
            status: 'delivered',
            recipient_id: '50320000001',
            recipient_user_id: 'SV.1234567890',
          },
          {
            id: 'wamid.SALIENTE1',
            status: 'read',
            recipient_id: '50320000001',
          },
        ],
      }),
    );
    expect(estados).toEqual([
      {
        waId: 'wamid.SALIENTE1',
        estado: 'ENTREGADO',
        idUsuario: 'SV.1234567890',
        codigoError: null,
      },
      {
        waId: 'wamid.SALIENTE1',
        estado: 'LEIDO',
        idUsuario: null,
        codigoError: null,
      },
    ]);
  });

  it('un fallo trae el código de error de Meta', () => {
    const { estados } = interpretarWebhook(
      webhook({
        statuses: [
          {
            id: 'wamid.SALIENTE2',
            status: 'failed',
            recipient_id: '50320000002',
            errors: [{ code: 131026, title: 'Message undeliverable' }],
          },
        ],
      }),
    );
    expect(estados).toEqual([
      {
        waId: 'wamid.SALIENTE2',
        estado: 'FALLIDO',
        idUsuario: null,
        codigoError: 131026,
      },
    ]);
  });
});

describe('interpretarWebhook: lo que se ignora', () => {
  it('otro número del negocio', () => {
    const cuerpo = webhook(
      { messages: [mensaje({ type: 'text', text: { body: 'hola' } })] },
      '999',
    );
    expect(interpretarWebhook(cuerpo, ID_NUMERO).mensajes).toEqual([]);
    // Sin número configurado se acepta cualquiera.
    expect(interpretarWebhook(cuerpo).mensajes).toHaveLength(1);
  });

  it('cuerpos que no son de WhatsApp o están mal formados', () => {
    for (const cuerpo of [
      null,
      'texto',
      [],
      {},
      { object: 'page', entry: [] },
      { object: 'whatsapp_business_account', entry: 'x' },
      { object: 'whatsapp_business_account', entry: [{ changes: [{}] }] },
      webhook({ messages: 'no-es-lista', statuses: [null, 5] }),
    ]) {
      expect(interpretarWebhook(cuerpo)).toEqual({ mensajes: [], estados: [] });
    }
  });

  it('otros campos del webhook (plantillas, cuenta)', () => {
    const cuerpo = webhook({});
    cuerpo.entry[0].changes[0].field = 'message_template_status_update';
    expect(interpretarWebhook(cuerpo)).toEqual({ mensajes: [], estados: [] });
  });
});
