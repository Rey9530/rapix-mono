import { describe, expect, it } from '@jest/globals';
import {
  entradaDeClasificacion,
  esCortesia,
  extraerEnlaceMapa,
  interpretarBoton,
  interpretarSinIa,
  interpretarTextoSimple,
  pideBaja,
} from './interpretacion.js';

describe('interpretarBoton', () => {
  it('reconoce un botón de respuesta por su identificador', () => {
    expect(interpretarBoton('PUEDE_HOY', 'Sí, puedo')).toEqual({
      tipo: 'PUEDE_HOY',
    });
    expect(interpretarBoton('FRANJA_TARDE', 'Tarde')).toEqual({
      tipo: 'FRANJA',
      franja: 'TARDE',
    });
  });

  it('reconoce un botón de plantilla por su texto, con o sin tildes', () => {
    // Las plantillas devuelven el título como `payload` y como `text`.
    expect(interpretarBoton('Sí, es correcto', 'Sí, es correcto')).toEqual({
      tipo: 'UBICACION_CORRECTA',
    });
    expect(interpretarBoton(null, 'no, es otro lugar')).toEqual({
      tipo: 'UBICACION_INCORRECTA',
    });
    expect(interpretarBoton(null, 'Hablar con una persona')).toEqual({
      tipo: 'PIDE_PERSONA',
    });
  });

  it('devuelve null con un botón desconocido', () => {
    expect(interpretarBoton('OTRO', 'Ver catálogo')).toBeNull();
    expect(interpretarBoton(null, null)).toBeNull();
  });
});

describe('pideBaja', () => {
  it.each([
    'BAJA',
    'baja.',
    ' Baja ',
    'STOP',
    'Quiero darme de baja por favor',
    'ya no me escriban',
    'No quiero recibir mensajes',
  ])('«%s» es una baja', (texto) => {
    expect(pideBaja(texto)).toBe(true);
  });

  it.each([
    'Bajo a recibirlo en 5 minutos',
    'La casa está en la parte baja de la colonia',
    'sí',
    'no puedo hoy',
    '',
  ])('«%s» no es una baja', (texto) => {
    expect(pideBaja(texto)).toBe(false);
  });
});

describe('extraerEnlaceMapa', () => {
  it('encuentra enlaces cortos y largos de Google Maps', () => {
    expect(
      extraerEnlaceMapa('aquí es https://maps.app.goo.gl/AbC123xyz gracias'),
    ).toBe('https://maps.app.goo.gl/AbC123xyz');
    expect(
      extraerEnlaceMapa(
        'https://www.google.com/maps/place/X/@13.69,-89.21,17z.',
      ),
    ).toBe('https://www.google.com/maps/place/X/@13.69,-89.21,17z');
    expect(extraerEnlaceMapa('https://maps.google.com/?q=13.69,-89.21')).toBe(
      'https://maps.google.com/?q=13.69,-89.21',
    );
  });

  it('ignora otros enlaces y el texto sin enlace', () => {
    expect(extraerEnlaceMapa('mira https://example.com/maps')).toBeNull();
    expect(extraerEnlaceMapa('frente al parque')).toBeNull();
  });
});

describe('interpretarTextoSimple', () => {
  it('resuelve sin IA las respuestas cortas', () => {
    expect(interpretarTextoSimple('Sí')).toEqual({ tipo: 'SI' });
    expect(interpretarTextoSimple('si, correcto')).toEqual({ tipo: 'SI' });
    expect(interpretarTextoSimple('No')).toEqual({ tipo: 'NO' });
    expect(interpretarTextoSimple('baja')).toEqual({ tipo: 'BAJA' });
  });

  it('deja para la IA lo que no es inequívoco', () => {
    expect(
      interpretarTextoSimple('no, mejor el jueves por la tarde'),
    ).toBeNull();
    expect(interpretarTextoSimple('mañana')).toBeNull();
    expect(interpretarTextoSimple('quién habla?')).toBeNull();
  });

  it('un mensaje vacío o solo con símbolos no se entiende', () => {
    expect(interpretarTextoSimple('   ')).toEqual({ tipo: 'NO_ENTENDIDO' });
    expect(interpretarTextoSimple('👍')).toEqual({ tipo: 'NO_ENTENDIDO' });
  });
});

describe('interpretarSinIa', () => {
  it('solo distingue sí y no; lo demás no se entiende', () => {
    expect(interpretarSinIa('claro que sí, aquí estaré todo el día')).toEqual({
      tipo: 'SI',
    });
    expect(interpretarSinIa('el jueves por la tarde')).toEqual({
      tipo: 'NO_ENTENDIDO',
    });
  });
});

describe('entradaDeClasificacion', () => {
  const base = { dia: null, franja: null, resumen: null };

  it('traduce cada intención', () => {
    expect(entradaDeClasificacion({ ...base, intencion: 'CONFIRMA' })).toEqual({
      tipo: 'SI',
    });
    expect(entradaDeClasificacion({ ...base, intencion: 'NIEGA' })).toEqual({
      tipo: 'NO',
    });
    expect(
      entradaDeClasificacion({ ...base, intencion: 'PIDE_PERSONA' }),
    ).toEqual({ tipo: 'PIDE_PERSONA' });
    expect(
      entradaDeClasificacion({ ...base, intencion: 'FUERA_DE_CONTEXTO' }),
    ).toEqual({ tipo: 'NO_ENTENDIDO' });
  });

  it('una negativa con fecha es una propuesta', () => {
    expect(
      entradaDeClasificacion({
        intencion: 'NIEGA',
        dia: '2026-12-10',
        franja: 'TARDE',
        resumen: '  Hoy   trabaja hasta tarde. ',
      }),
    ).toEqual({
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-10',
      franja: 'TARDE',
      resumen: 'Hoy trabaja hasta tarde.',
    });
  });

  it('descarta un día mal formado y recorta el resumen', () => {
    const entrada = entradaDeClasificacion({
      intencion: 'PROPONE_FECHA',
      dia: 'el jueves',
      franja: 'MANANA',
      resumen: 'x'.repeat(500),
    });
    expect(entrada).toMatchObject({ tipo: 'PROPONE_FECHA', dia: null });
    expect(entrada.tipo === 'PROPONE_FECHA' ? entrada.resumen?.length : 0).toBe(
      200,
    );
  });
});

describe('esCortesia', () => {
  it.each(['Gracias!', 'ok', 'Muchas gracias 🙏', '👍', 'Listo, gracias'])(
    '«%s» es una cortesía',
    (texto) => {
      expect(esCortesia(texto)).toBe(true);
    },
  );

  it.each(['Gracias, pero ya no voy a estar', '¿a qué hora llega?', 'no'])(
    '«%s» no lo es',
    (texto) => {
      expect(esCortesia(texto)).toBe(false);
    },
  );
});
