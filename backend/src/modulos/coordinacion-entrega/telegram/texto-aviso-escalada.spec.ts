import { describe, expect, it } from '@jest/globals';
import {
  TEXTO_PRUEBA_TELEGRAM,
  textoAvisoEscalada,
} from './texto-aviso-escalada.js';

describe('textoAvisoEscalada', () => {
  it('arma el aviso con enlace', () => {
    expect(
      textoAvisoEscalada({
        codigoSeguimiento: 'RPX-0001',
        motivo: 'pidió hablar con una persona',
        urlPanel: 'https://admin.rapix.test',
        hiloId: 'h-1',
      }),
    ).toBe(
      '🔔 Coordinación de entrega: requiere atención\n' +
        'Paquete RPX-0001 · Motivo: pidió hablar con una persona\n' +
        'Abrir conversación: https://admin.rapix.test/coordinacion-entregas?hilo=h-1',
    );
  });

  it('omite la línea del enlace sin URL_PANEL_ADMIN', () => {
    expect(
      textoAvisoEscalada({
        codigoSeguimiento: 'RPX-0001',
        motivo: 'm',
        urlPanel: '',
        hiloId: 'h-1',
      }),
    ).toBe(
      '🔔 Coordinación de entrega: requiere atención\nPaquete RPX-0001 · Motivo: m',
    );
  });

  it('no duplica la barra si la URL termina en /', () => {
    expect(
      textoAvisoEscalada({
        codigoSeguimiento: 'X',
        motivo: 'm',
        urlPanel: 'https://a.test/',
        hiloId: 'h',
      }),
    ).toContain(
      'Abrir conversación: https://a.test/coordinacion-entregas?hilo=h',
    );
  });

  it('el texto de prueba es el del diseño', () => {
    expect(TEXTO_PRUEBA_TELEGRAM).toBe(
      '✅ Prueba de avisos de Rapix: el bot y el grupo están bien configurados.',
    );
  });
});
