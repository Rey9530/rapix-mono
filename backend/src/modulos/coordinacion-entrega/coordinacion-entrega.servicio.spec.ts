import { describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import type { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';

function crear(opciones: {
  /** `COORDINACION_ENTREGA_CANAL`; por defecto `cloud-api`. */
  canal?: string;
  whatsappActivo: boolean;
  vendedor?: {
    coordinacionWhatsappActiva: boolean;
    contactoWhatsappAutorizadoEn: Date | null;
  };
}) {
  const config = {
    get: (clave: string) =>
      clave === 'COORDINACION_ENTREGA_CANAL'
        ? (opciones.canal ?? 'cloud-api')
        : undefined,
  } as unknown as ConfigService;
  const findUnique = jest.fn(() =>
    Promise.resolve({
      id: 'pedido-1',
      nombreCliente: 'Destinatario',
      telefonoCliente: '+50320000101',
      latitudDestino: null,
      longitudDestino: null,
      coordinacionEntrega: null,
      vendedor: {
        nombreNegocio: 'Negocio',
        coordinacionWhatsappActiva: true,
        contactoWhatsappAutorizadoEn: new Date(),
        ...opciones.vendedor,
      },
    }),
  );
  // Pasar la compuerta lleva a abrir la conversación en una transacción: aquí
  // falla con un error reconocible, que las pruebas usan como señal.
  const $transaction = jest.fn(() =>
    Promise.reject(new Error(ABRE_LA_CONVERSACION)),
  );
  const prisma = {
    pedido: { findUnique },
    bajaWhatsapp: { count: () => Promise.resolve(0) },
    $transaction,
  } as unknown as PrismaServicio;
  const ajustes = {
    generales: () =>
      Promise.resolve({
        whatsappActivo: opciones.whatsappActivo,
        telegramActivo: true,
      }),
  } as unknown as AjustesCoordinacionServicio;
  const servicio = new CoordinacionEntregaServicio(
    config,
    prisma,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    ajustes,
  );
  return { servicio, findUnique, $transaction };
}

const ABRE_LA_CONVERSACION = 'abre la conversación';

describe('CoordinacionEntregaServicio.iniciarParaPedido: las cuatro condiciones para escribir', () => {
  // canal · WhatsApp general · vendedor · consentimiento → resultado. Se
  // escribe solo con las cuatro; si no, gana la primera que falte en ese orden.
  it.each([
    ['cloud-api', true, true, true, ABRE_LA_CONVERSACION],
    ['cloud-api', true, true, false, 'SIN_CONSENTIMIENTO'],
    ['cloud-api', true, false, true, 'VENDEDOR_PAUSADO'],
    ['cloud-api', true, false, false, 'VENDEDOR_PAUSADO'],
    ['cloud-api', false, true, true, 'PAUSADA'],
    ['cloud-api', false, true, false, 'PAUSADA'],
    ['cloud-api', false, false, true, 'PAUSADA'],
    ['cloud-api', false, false, false, 'PAUSADA'],
    ['baileys', true, true, true, 'CANAL_APAGADO'],
    ['baileys', true, true, false, 'CANAL_APAGADO'],
    ['baileys', true, false, true, 'CANAL_APAGADO'],
    ['baileys', true, false, false, 'CANAL_APAGADO'],
    ['baileys', false, true, true, 'CANAL_APAGADO'],
    ['baileys', false, true, false, 'CANAL_APAGADO'],
    ['baileys', false, false, true, 'CANAL_APAGADO'],
    ['baileys', false, false, false, 'CANAL_APAGADO'],
  ] as const)(
    'canal=%s, general=%s, vendedor=%s, consentimiento=%s → %s',
    async (canal, general, vendedor, consentimiento, esperado) => {
      const { servicio, $transaction } = crear({
        canal,
        whatsappActivo: general,
        vendedor: {
          coordinacionWhatsappActiva: vendedor,
          contactoWhatsappAutorizadoEn: consentimiento ? new Date() : null,
        },
      });
      const inicio = servicio.iniciarParaPedido('pedido-1');
      if (esperado === ABRE_LA_CONVERSACION) {
        await expect(inicio).rejects.toThrow(ABRE_LA_CONVERSACION);
        expect($transaction).toHaveBeenCalledTimes(1);
      } else {
        await expect(inicio).resolves.toBe(esperado);
        expect($transaction).not.toHaveBeenCalled();
      }
    },
  );
});

describe('CoordinacionEntregaServicio.iniciarParaPedido con interruptores', () => {
  it('con WhatsApp general apagado no inicia', async () => {
    const { servicio, findUnique } = crear({ whatsappActivo: false });
    await expect(servicio.iniciarParaPedido('pedido-1')).resolves.toBe(
      'PAUSADA',
    );
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('con el vendedor apagado no inicia', async () => {
    const { servicio, $transaction } = crear({
      whatsappActivo: true,
      vendedor: {
        coordinacionWhatsappActiva: false,
        contactoWhatsappAutorizadoEn: new Date(),
      },
    });
    await expect(servicio.iniciarParaPedido('pedido-1')).resolves.toBe(
      'VENDEDOR_PAUSADO',
    );
    expect($transaction).not.toHaveBeenCalled();
  });

  it('sin consentimiento sigue igual', async () => {
    const { servicio } = crear({
      whatsappActivo: true,
      vendedor: {
        coordinacionWhatsappActiva: true,
        contactoWhatsappAutorizadoEn: null,
      },
    });
    await expect(servicio.iniciarParaPedido('pedido-1')).resolves.toBe(
      'SIN_CONSENTIMIENTO',
    );
  });
});

describe('CoordinacionEntregaServicio.procesarVencimientos con WhatsApp general apagado', () => {
  it('el recordatorio se marca hecho sin enviarse', async () => {
    const ahora = new Date('2026-12-11T18:00:00Z');
    const hilo = {
      id: 'hilo-1',
      telefono: '50320000101',
      nombreDestinatario: 'Destinatario',
      estado: 'SALUDO_ENVIADO',
      recordatorioEnviadoEn: null,
      recordatorioEn: new Date(ahora.getTime() - 60_000),
      cierreEn: new Date(ahora.getTime() + 30 * 60_000),
      ventanaHasta: null,
      paquetes: [
        {
          pedidoId: 'pedido-1',
          pedido: {
            estado: 'RECOGIDO',
            vendedor: { nombreNegocio: 'Negocio' },
          },
        },
      ],
    };
    const update = jest.fn<(...args: unknown[]) => Promise<object>>(() =>
      Promise.resolve({}),
    );
    const $transaction = jest.fn(() => Promise.resolve([]));
    const enviar = jest.fn();
    const prisma = {
      coordinacionEntregaHilo: {
        findMany: ({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(
            'recordatorioEnviadoEn' in where ? [{ id: hilo.id }] : [],
          ),
        updateMany: () => Promise.resolve({ count: 1 }),
        findUniqueOrThrow: () => Promise.resolve(hilo),
        update,
      },
      coordinacionEntregaMensaje: {
        count: () => Promise.resolve(0),
        findMany: () => Promise.resolve([]),
        create: jest.fn(() => Promise.resolve({ id: 'm-1' })),
      },
      $transaction,
    } as unknown as PrismaServicio;
    const config = {
      get: (clave: string) =>
        clave === 'COORDINACION_ENTREGA_CANAL' ? 'cloud-api' : undefined,
    } as unknown as ConfigService;
    const ajustes = {
      generales: () =>
        Promise.resolve({ whatsappActivo: false, telegramActivo: true }),
    } as unknown as AjustesCoordinacionServicio;
    const servicio = new CoordinacionEntregaServicio(
      config,
      prisma,
      { enviar } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      ajustes,
    );

    const resultado = await servicio.procesarVencimientos(ahora);

    expect(resultado.recordatorios).toBe(0);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'hilo-1' },
      data: { recordatorioEnviadoEn: ahora, recordatorioEn: null },
    });
    expect($transaction).not.toHaveBeenCalled();
    expect(enviar).not.toHaveBeenCalled();
  });
});
