import { describe, expect, it, jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import type { AjustesCoordinacionServicio } from './ajustes-coordinacion.servicio.js';
import { CoordinacionEntregaServicio } from './coordinacion-entrega.servicio.js';

function crear(opciones: {
  whatsappActivo: boolean;
  vendedor?: {
    coordinacionWhatsappActiva: boolean;
    contactoWhatsappAutorizadoEn: Date | null;
  };
}) {
  const config = {
    get: (clave: string) =>
      clave === 'COORDINACION_ENTREGA_CANAL' ? 'cloud-api' : undefined,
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
  const $transaction = jest.fn();
  const prisma = {
    pedido: { findUnique },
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
