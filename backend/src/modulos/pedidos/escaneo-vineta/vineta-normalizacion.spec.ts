import { describe, expect, it } from '@jest/globals';
import type { LecturaVineta } from './vineta-lectura.js';
import {
  detectarTipoImagen,
  normalizarLecturaVineta,
  normalizarMonto,
  normalizarTelefono,
  normalizarUrlMapas,
  sinDatosUtiles,
} from './vineta-normalizacion.js';

describe('normalizarTelefono', () => {
  it.each([
    ['70001234', '70001234'],
    ['7000-1234', '70001234'],
    ['7000 1234', '70001234'],
    ['+503 7000-1234', '70001234'],
    ['(503) 2222 3344', '22223344'],
    ['50360001234', '60001234'],
    ['Tel: 7000.1234', '70001234'],
    ['7000-1234 / 7111-2222', '70001234'],
  ])('«%s» → %s', (texto, esperado) => {
    expect(normalizarTelefono(texto)).toBe(esperado);
  });

  it.each([
    [''],
    ['7000-123'], // faltan dígitos
    ['7000-12345'], // sobran dígitos
    ['50001234'], // no empieza por 2, 6 ni 7
    ['+502 5555 1234'], // otro país
    ['sin teléfono'],
  ])('descarta «%s»', (texto) => {
    expect(normalizarTelefono(texto)).toBeNull();
  });
});

describe('normalizarUrlMapas', () => {
  it('acepta el enlace corto con o sin https', () => {
    expect(
      normalizarUrlMapas('https://maps.app.goo.gl/r2UeA6ByeVdYvfH89'),
    ).toBe('https://maps.app.goo.gl/r2UeA6ByeVdYvfH89');
    expect(normalizarUrlMapas('maps.app.goo.gl/Ab_c-9')).toBe(
      'https://maps.app.goo.gl/Ab_c-9',
    );
    expect(normalizarUrlMapas('Ubicación: maps.app.goo.gl/ Ab12')).toBe(
      'https://maps.app.goo.gl/Ab12',
    );
  });

  it('descarta otros enlaces', () => {
    expect(normalizarUrlMapas('')).toBeNull();
    expect(normalizarUrlMapas('https://goo.gl/maps/abc')).toBeNull();
    expect(
      normalizarUrlMapas('https://www.google.com/maps/place/x'),
    ).toBeNull();
    expect(normalizarUrlMapas('waze.com/ul/abc')).toBeNull();
  });
});

describe('normalizarMonto', () => {
  it.each([
    ['25', '25.00'],
    ['$25.00', '25.00'],
    ['$ 25,50', '25.50'],
    ['USD 7.5', '7.50'],
    ['1,250.00', '1250.00'],
    ['1.250,00', '1250.00'],
    ['1,250', '1250.00'],
    ['Cobrar: $12.', '12.00'],
  ])('«%s» → %s', (texto, esperado) => {
    expect(normalizarMonto(texto)).toBe(esperado);
  });

  it.each([[''], ['0'], ['0.00'], ['pagado'], ['1.2.3'], ['100000']])(
    'descarta «%s»',
    (texto) => {
      expect(normalizarMonto(texto)).toBeNull();
    },
  );
});

const lectura = (cambios: Partial<LecturaVineta> = {}): LecturaVineta => ({
  legible: true,
  nombre: { valor: '  Ana   Pérez ', confianza: 'ALTA' },
  telefono: { valor: '+503 7000-1234', confianza: 'ALTA' },
  direccion: { valor: 'Col. Escalón, casa 4', confianza: 'MEDIA' },
  urlMapas: { valor: '', confianza: 'BAJA' },
  montoACobrar: { valor: '$25', confianza: 'ALTA' },
  notas: { valor: '', confianza: 'BAJA' },
  ...cambios,
});

describe('normalizarLecturaVineta', () => {
  it('limpia, normaliza y marca cada campo', () => {
    expect(normalizarLecturaVineta(lectura())).toEqual({
      nombreCliente: { valor: 'Ana Pérez', confianza: 'ALTA', estado: 'OK' },
      telefonoCliente: { valor: '70001234', confianza: 'ALTA', estado: 'OK' },
      direccionDestino: {
        valor: 'Col. Escalón, casa 4',
        confianza: 'MEDIA',
        estado: 'REVISAR',
      },
      urlMapasDestino: { valor: null, confianza: null, estado: 'VACIO' },
      montoContraEntrega: { valor: '25.00', confianza: 'ALTA', estado: 'OK' },
      notasDestino: { valor: null, confianza: null, estado: 'VACIO' },
    });
  });

  it('un teléfono que no cumple el formato queda vacío, con lo leído', () => {
    const campos = normalizarLecturaVineta(
      lectura({ telefono: { valor: '7000-123', confianza: 'ALTA' } }),
    );
    expect(campos.telefonoCliente).toEqual({
      valor: null,
      confianza: null,
      estado: 'VACIO',
      leido: '7000-123',
    });
  });

  it('la confianza BAJA siempre pide revisar', () => {
    const campos = normalizarLecturaVineta(
      lectura({ nombre: { valor: 'Ana Perez', confianza: 'BAJA' } }),
    );
    expect(campos.nombreCliente.estado).toBe('REVISAR');
  });

  it('recorta los textos largos y pide revisarlos', () => {
    const campos = normalizarLecturaVineta(
      lectura({ direccion: { valor: 'x'.repeat(300), confianza: 'ALTA' } }),
    );
    expect(campos.direccionDestino.valor).toHaveLength(240);
    expect(campos.direccionDestino.estado).toBe('REVISAR');
  });

  it('sinDatosUtiles solo cuando no quedó ningún valor', () => {
    const vacio = { valor: '', confianza: 'BAJA' } as const;
    const nada = normalizarLecturaVineta({
      legible: true,
      nombre: vacio,
      telefono: { valor: '123', confianza: 'BAJA' },
      direccion: vacio,
      urlMapas: vacio,
      montoACobrar: vacio,
      notas: vacio,
    });
    expect(sinDatosUtiles(nada)).toBe(true);
    expect(sinDatosUtiles(normalizarLecturaVineta(lectura()))).toBe(false);
  });
});

describe('detectarTipoImagen', () => {
  it('reconoce JPEG, PNG y WebP por sus primeros bytes', () => {
    expect(detectarTipoImagen(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe(
      'image/jpeg',
    );
    expect(
      detectarTipoImagen(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      ),
    ).toBe('image/png');
    expect(
      detectarTipoImagen(
        Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'latin1'),
      ),
    ).toBe('image/webp');
  });

  it('rechaza lo demás', () => {
    expect(detectarTipoImagen(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(detectarTipoImagen(Buffer.from('GIF89a'))).toBeNull();
    expect(detectarTipoImagen(Buffer.alloc(0))).toBeNull();
  });
});
