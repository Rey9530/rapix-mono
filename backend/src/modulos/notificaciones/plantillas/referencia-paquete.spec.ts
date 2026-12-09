import { describe, expect, it } from '@jest/globals';
import { renderizarPlantilla } from './es.js';
import {
  detalleNotificacion,
  limpiarTextoNotificacion,
  LONGITUD_MAXIMA_NOMBRE,
  referenciaPaquete,
} from './referencia-paquete.js';

const CODIGO = 'DEL-0000-00001';

describe('referenciaPaquete', () => {
  it('usa el nombre del destinatario cuando existe', () => {
    expect(
      referenciaPaquete({
        nombreCliente: 'Persona Ficticia',
        codigoSeguimiento: CODIGO,
      }),
    ).toBe('para Persona Ficticia');
  });

  it.each([null, undefined, '', '   ', '-', '...', '12345'])(
    'recurre al código de seguimiento si el nombre es %p',
    (nombreCliente) => {
      expect(
        referenciaPaquete({ nombreCliente, codigoSeguimiento: CODIGO }),
      ).toBe(CODIGO);
    },
  );

  it('quita saltos de línea y espacios repetidos del nombre', () => {
    expect(
      referenciaPaquete({
        nombreCliente: '  Persona\n\tFicticia   Dos ',
        codigoSeguimiento: CODIGO,
      }),
    ).toBe('para Persona Ficticia Dos');
  });

  it('recorta los nombres demasiado largos', () => {
    const referencia = referenciaPaquete({
      nombreCliente: 'Nombre '.repeat(20),
      codigoSeguimiento: CODIGO,
    });
    const nombre = referencia.replace('para ', '');
    expect(nombre.length).toBeLessThanOrEqual(LONGITUD_MAXIMA_NOMBRE);
    expect(nombre.endsWith('…')).toBe(true);
  });
});

describe('limpiarTextoNotificacion y detalleNotificacion', () => {
  it('no toca un texto corto y limpio', () => {
    expect(limpiarTextoNotificacion('Nadie en casa', 120)).toBe(
      'Nadie en casa',
    );
  });

  it('usa «sin detalle» cuando no hay motivo', () => {
    expect(detalleNotificacion(null)).toBe('sin detalle');
    expect(detalleNotificacion(' \n ')).toBe('sin detalle');
  });

  it('recorta un motivo largo a 120 caracteres', () => {
    expect(detalleNotificacion('x'.repeat(500)).length).toBe(120);
  });
});

describe('plantillas del vendedor con el nombre del destinatario', () => {
  const conNombre = referenciaPaquete({
    nombreCliente: 'Persona Ficticia',
    codigoSeguimiento: CODIGO,
  });
  const sinNombre = referenciaPaquete({
    nombreCliente: '',
    codigoSeguimiento: CODIGO,
  });

  it('entregado', () => {
    expect(
      renderizarPlantilla('PEDIDO_ENTREGADO_VENDEDOR', [conNombre]),
    ).toEqual({
      titulo: 'Paquete entregado',
      cuerpo: 'Tu paquete para Persona Ficticia ha sido entregado.',
    });
    expect(
      renderizarPlantilla('PEDIDO_ENTREGADO_VENDEDOR', [sinNombre]).cuerpo,
    ).toBe(`Tu paquete ${CODIGO} ha sido entregado.`);
  });

  it('en reparto, reintento, fallido, devuelto y rechazo', () => {
    expect(
      renderizarPlantilla('PEDIDO_EN_REPARTO_VENDEDOR', [conNombre]).cuerpo,
    ).toBe('Tu paquete para Persona Ficticia salió a reparto.');
    expect(
      renderizarPlantilla('PEDIDO_REINTENTANDO_VENDEDOR', [conNombre]).cuerpo,
    ).toBe(
      'Estamos reintentando la entrega de tu paquete para Persona Ficticia.',
    );
    expect(
      renderizarPlantilla('PEDIDO_FALLIDO_VENDEDOR', [
        conNombre,
        'Nadie en casa',
      ]).cuerpo,
    ).toBe(
      'No pudimos entregar tu paquete para Persona Ficticia. Motivo: Nadie en casa.',
    );
    expect(
      renderizarPlantilla('PEDIDO_DEVUELTO_VENDEDOR', [conNombre]).cuerpo,
    ).toBe(
      'Tu paquete para Persona Ficticia fue devuelto. Coordina la recepción con el repartidor.',
    );
    expect(
      renderizarPlantilla('PEDIDO_CLIENTE_RECHAZO_VENDEDOR', [
        conNombre,
        'Está de viaje',
      ]).cuerpo,
    ).toBe(
      'Tu paquete para Persona Ficticia no podrá ser recibido. Motivo: Está de viaje.',
    );
  });
});
