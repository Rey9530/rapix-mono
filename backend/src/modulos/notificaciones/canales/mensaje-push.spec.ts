import { describe, expect, it } from '@jest/globals';
import {
  CANAL_ANDROID_LLEGADA_REPARTIDOR,
  SONIDO_LLEGADA_REPARTIDOR,
  aplanarDatos,
  construirMensajePush,
} from './mensaje-push.js';

describe('construirMensajePush', () => {
  it('notificación normal: sin canal ni sonido propios', () => {
    const mensaje = construirMensajePush({
      titulo: 'Tu paquete va en camino',
      cuerpo: 'Tu paquete para Persona Ficticia salió a reparto.',
      datos: { pedidoId: 'p1', intento: 2 },
    });
    expect(mensaje).toEqual({
      notification: {
        title: 'Tu paquete va en camino',
        body: 'Tu paquete para Persona Ficticia salió a reparto.',
      },
      data: { pedidoId: 'p1', intento: '2' },
      android: { priority: 'high' },
      apns: { headers: { 'apns-priority': '10' } },
    });
  });

  it('aviso de llegada: canal de alarma y sonido propio', () => {
    const mensaje = construirMensajePush({
      titulo: 'Tu repartidor ya llegó',
      cuerpo: 'Rider Ficticio ya llegó a tu local y te espera afuera.',
      datos: {
        tipo: 'RIDER_EN_TIENDA',
        canalAndroid: CANAL_ANDROID_LLEGADA_REPARTIDOR,
        sonido: SONIDO_LLEGADA_REPARTIDOR,
      },
    });
    expect(mensaje.android).toEqual({
      priority: 'high',
      notification: {
        channelId: 'rapix_llegada_repartidor',
        sound: 'llegada_repartidor',
      },
    });
    expect(mensaje.apns.payload).toEqual({
      aps: {
        sound: 'llegada_repartidor.caf',
        'interruption-level': 'time-sensitive',
      },
    });
    // Los datos siguen viajando para que la app abra la alerta.
    expect(mensaje.data.tipo).toBe('RIDER_EN_TIENDA');
  });

  it('con canal pero sin sonido (o al revés) se trata como normal', () => {
    const mensaje = construirMensajePush({
      titulo: 't',
      cuerpo: 'c',
      datos: { canalAndroid: CANAL_ANDROID_LLEGADA_REPARTIDOR },
    });
    expect(mensaje.android).toEqual({ priority: 'high' });
    expect(mensaje.apns.payload).toBeUndefined();
  });
});

describe('aplanarDatos', () => {
  it('deja las cadenas y serializa lo demás', () => {
    expect(aplanarDatos({ a: 'x', b: 3, c: true, d: { e: 1 } })).toEqual({
      a: 'x',
      b: '3',
      c: 'true',
      d: '{"e":1}',
    });
  });

  it('sin datos devuelve un objeto vacío', () => {
    expect(aplanarDatos(null)).toEqual({});
    expect(aplanarDatos(undefined)).toEqual({});
    expect(aplanarDatos('texto')).toEqual({});
  });
});
