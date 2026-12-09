import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { PedidoEstadoCambiadoEvento } from '../../../eventos/pedido-estado-cambiado.evento.js';
import type { EstadoPedido } from '../../../generated/prisma/client.js';
import type { PrismaServicio } from '../../../prisma/prisma.servicio.js';
import type { NotificacionesServicio } from '../notificaciones.servicio.js';

// El servicio real arrastra los adaptadores de envío (Firebase, correo…).
// Aquí solo interesa qué avisos decide enviar el manejador, así que se
// sustituye por una clase vacía antes de cargarlo.
jest.unstable_mockModule('../notificaciones.servicio.js', () => ({
  NotificacionesServicio: class {},
}));
const { PedidoEventosManejador } =
  await import('./pedido-eventos.manejador.js');

const VENDEDOR = 'usuario-vendedor';
const RIDER_RECOGIDA = 'usuario-rider-recogida';
const RIDER_ENTREGA = 'usuario-rider-entrega';
const ADMIN = 'usuario-admin';

interface Envio {
  usuarioId: string | null;
  canales: string[];
  plantilla: string;
}

describe('PedidoEventosManejador: avisos por cambio de estado', () => {
  let envios: Envio[];
  let manejador: InstanceType<typeof PedidoEventosManejador>;

  beforeEach(() => {
    envios = [];
    const notif = {
      enviarMulticanal: (
        usuarioId: string | null,
        canales: string[],
        _titulo: string,
        _cuerpo: string,
        datos: { plantillaClave: string },
      ) => {
        envios.push({ usuarioId, canales, plantilla: datos.plantillaClave });
        return Promise.resolve();
      },
    } as unknown as NotificacionesServicio;
    const prisma = {
      pedido: {
        findUnique: () =>
          Promise.resolve({
            id: 'pedido-1',
            codigoSeguimiento: 'DEL-0000-00001',
            estado: 'ASIGNADO',
            motivoFallo: 'Nadie en casa',
            motivoCancelado: null,
            vendedor: { usuario: { id: VENDEDOR } },
            repartidorRecogida: { usuario: { id: RIDER_RECOGIDA } },
            repartidorEntrega: { usuario: { id: RIDER_ENTREGA } },
          }),
      },
      usuario: { findMany: () => Promise.resolve([{ id: ADMIN }]) },
    } as unknown as PrismaServicio;
    manejador = new PedidoEventosManejador(notif, prisma);
  });

  const cambiar = (desde: EstadoPedido, hacia: EstadoPedido) =>
    manejador.alCambiarEstado(
      new PedidoEstadoCambiadoEvento(
        'pedido-1',
        desde,
        hacia,
        'actor',
        new Date(),
      ),
    );
  const alVendedor = () => envios.filter((e) => e.usuarioId === VENDEDOR);

  it.each<[EstadoPedido, EstadoPedido]>([
    ['PENDIENTE_ASIGNACION', 'ASIGNADO'],
    ['ASIGNADO', 'RECOGIDO'],
    ['RECOGIDO', 'EN_TRANSITO'],
    ['EN_TRANSITO', 'EN_PUNTO_INTERCAMBIO'],
    ['ASIGNADO', 'CANCELADO'],
  ])('no avisa al vendedor al pasar de %s a %s', async (desde, hacia) => {
    await cambiar(desde, hacia);
    expect(alVendedor()).toEqual([]);
  });

  it.each<[EstadoPedido, EstadoPedido, string, string[]]>([
    [
      'EN_PUNTO_INTERCAMBIO',
      'EN_REPARTO',
      'PEDIDO_EN_REPARTO_VENDEDOR',
      ['PUSH'],
    ],
    ['FALLIDO', 'EN_REPARTO', 'PEDIDO_REINTENTANDO_VENDEDOR', ['PUSH']],
    ['EN_REPARTO', 'ENTREGADO', 'PEDIDO_ENTREGADO_VENDEDOR', ['PUSH', 'EMAIL']],
    ['EN_REPARTO', 'FALLIDO', 'PEDIDO_FALLIDO_VENDEDOR', ['PUSH']],
    ['FALLIDO', 'DEVUELTO', 'PEDIDO_DEVUELTO_VENDEDOR', ['PUSH', 'EMAIL']],
  ])(
    'avisa al vendedor al pasar de %s a %s con %s',
    async (desde, hacia, plantilla, canales) => {
      await cambiar(desde, hacia);
      expect(alVendedor()).toEqual([
        { usuarioId: VENDEDOR, canales, plantilla },
      ]);
    },
  );

  it('sigue avisando al repartidor cuando se le asigna o se cancela un pedido', async () => {
    await cambiar('PENDIENTE_ASIGNACION', 'ASIGNADO');
    await cambiar('ASIGNADO', 'CANCELADO');
    expect(envios).toEqual([
      {
        usuarioId: RIDER_RECOGIDA,
        canales: ['PUSH'],
        plantilla: 'PEDIDO_ASIGNADO_REPARTIDOR',
      },
      {
        usuarioId: RIDER_RECOGIDA,
        canales: ['PUSH'],
        plantilla: 'PEDIDO_CANCELADO_REPARTIDOR',
      },
    ]);
  });

  it('sigue avisando a los administradores de una entrega fallida', async () => {
    await cambiar('EN_REPARTO', 'FALLIDO');
    expect(envios.filter((e) => e.usuarioId === ADMIN)).toEqual([
      {
        usuarioId: ADMIN,
        canales: ['PUSH'],
        plantilla: 'PEDIDO_FALLIDO_ADMIN',
      },
    ]);
  });

  it('un cambio silencioso no avisa a nadie', async () => {
    await manejador.alCambiarEstado(
      new PedidoEstadoCambiadoEvento(
        'pedido-1',
        'EN_REPARTO',
        'ENTREGADO',
        'actor',
        new Date(),
        true,
      ),
    );
    expect(envios).toEqual([]);
  });
});
