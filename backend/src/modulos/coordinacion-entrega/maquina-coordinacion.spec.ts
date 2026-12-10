import { describe, expect, it } from '@jest/globals';
import {
  decidir,
  preguntaPendiente,
  type ContextoHilo,
  type Entrada,
} from './maquina-coordinacion.js';

const HOY = '2026-12-09'; // miércoles

const contexto = (extra: Partial<ContextoHilo> = {}): ContextoHilo => ({
  estado: 'SALUDO_ENVIADO',
  tieneUbicacion: true,
  disponibilidadConfirmada: false,
  repreguntas: 0,
  diaPropuesto: null,
  franjaPropuesta: null,
  resumenCambio: null,
  cantidadPaquetes: 1,
  hoy: HOY,
  ...extra,
});

/** Aplica la decisión al contexto, como hace el servicio entre mensajes. */
function avanzar(c: ContextoHilo, entrada: Entrada) {
  const d = decidir(c, entrada);
  const siguiente = { ...c, ...d.hilo, estado: d.estado } as ContextoHilo;
  if (d.efectos.some((e) => e.tipo === 'ACTUALIZAR_UBICACION'))
    siguiente.tieneUbicacion = true;
  return { d, c: siguiente };
}

const tipos = (d: ReturnType<typeof decidir>) => d.efectos.map((e) => e.tipo);
const textos = (d: ReturnType<typeof decidir>) =>
  d.mensajes.map((m) => m.texto).join(' | ');

describe('camino feliz con ubicación', () => {
  it('ubicación correcta → pregunta disponibilidad → confirmada', () => {
    const uno = avanzar(contexto(), { tipo: 'UBICACION_CORRECTA' });
    expect(uno.d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
    expect(textos(uno.d)).toContain('en el transcurso del día de hoy');
    expect(uno.d.efectos).toEqual([]);

    const dos = avanzar(uno.c, { tipo: 'PUEDE_HOY' });
    expect(dos.d.estado).toBe('CONFIRMADA');
    expect(tipos(dos.d)).toEqual(['CONFIRMAR_ENTREGA']);
    expect(textos(dos.d)).toContain('El rider se comunicará contigo');
  });

  it('un «sí» escrito vale como el botón de cada paso', () => {
    const uno = avanzar(contexto(), { tipo: 'SI' });
    expect(uno.d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
    const dos = avanzar(uno.c, { tipo: 'SI' });
    expect(dos.d.estado).toBe('CONFIRMADA');
  });

  it('con varios paquetes habla en plural', () => {
    const d = decidir(contexto({ cantidadPaquetes: 3 }), {
      tipo: 'UBICACION_CORRECTA',
    });
    expect(textos(d)).toContain('los paquetes');
  });
});

describe('ubicación', () => {
  it('«no es el lugar» pide la ubicación con el botón nativo', () => {
    const d = decidir(contexto(), { tipo: 'UBICACION_INCORRECTA' });
    expect(d.estado).toBe('ESPERANDO_UBICACION');
    expect(d.mensajes[0].tipo).toBe('SOLICITUD_UBICACION');
  });

  it('sin ubicación: compartirla dentro de la zona actualiza y sigue', () => {
    const inicio = contexto({ tieneUbicacion: false });
    const uno = avanzar(inicio, { tipo: 'COMPARTIR_UBICACION' });
    expect(uno.d.estado).toBe('ESPERANDO_UBICACION');

    const dos = avanzar(uno.c, {
      tipo: 'UBICACION',
      latitud: 13.7,
      longitud: -89.2,
      cobertura: 'MISMA_ZONA',
    });
    expect(dos.d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
    expect(dos.d.efectos).toEqual([
      { tipo: 'ACTUALIZAR_UBICACION', latitud: 13.7, longitud: -89.2 },
    ]);
  });

  it('envía la ubicación sin que se la pidan (respuesta a la plantilla)', () => {
    const d = decidir(contexto({ tieneUbicacion: false }), {
      tipo: 'UBICACION',
      latitud: 13.7,
      longitud: -89.2,
      cobertura: 'MISMA_ZONA',
    });
    expect(d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
  });

  it.each([
    ['FUERA', 'FUERA_DE_COBERTURA'],
    ['OTRA_ZONA', 'OTRA_ZONA'],
  ] as const)(
    'ubicación %s: se escala y no se toca el pedido',
    (cobertura, motivo) => {
      const d = decidir(contexto({ estado: 'ESPERANDO_UBICACION' }), {
        tipo: 'UBICACION',
        latitud: 1,
        longitud: 1,
        cobertura,
      });
      expect(d.estado).toBe('ESCALADA');
      expect(d.efectos).toEqual([{ tipo: 'ESCALAR', motivo }]);
      expect(textos(d)).toContain('fuera de la zona de entrega');
    },
  );

  it('enlace ilegible: se pide otra vez y a la segunda se escala', () => {
    const uno = avanzar(contexto({ estado: 'ESPERANDO_UBICACION' }), {
      tipo: 'ENLACE_NO_LEIDO',
    });
    expect(uno.d.estado).toBe('ESPERANDO_UBICACION');
    expect(uno.d.mensajes[0].tipo).toBe('SOLICITUD_UBICACION');
    const dos = avanzar(uno.c, { tipo: 'ENLACE_NO_LEIDO' });
    expect(dos.d.estado).toBe('ESCALADA');
    expect(dos.d.efectos).toEqual([
      { tipo: 'ESCALAR', motivo: 'UBICACION_NO_LEIDA' },
    ]);
  });

  it('dijo que puede hoy antes de dar la ubicación: al darla queda confirmada', () => {
    const inicio = contexto({
      estado: 'ESPERANDO_DISPONIBILIDAD',
      tieneUbicacion: false,
    });
    const uno = avanzar(inicio, { tipo: 'PUEDE_HOY' });
    expect(uno.d.estado).toBe('ESPERANDO_UBICACION');
    expect(uno.c.disponibilidadConfirmada).toBe(true);
    expect(uno.d.efectos).toEqual([]);

    const dos = avanzar(uno.c, {
      tipo: 'UBICACION',
      latitud: 13.7,
      longitud: -89.2,
      cobertura: 'MISMA_ZONA',
    });
    expect(dos.d.estado).toBe('CONFIRMADA');
    expect(tipos(dos.d)).toEqual(['ACTUALIZAR_UBICACION', 'CONFIRMAR_ENTREGA']);
  });

  it('dijo que el lugar no es correcto: «sí puedo» no confirma con el lugar viejo', () => {
    const uno = avanzar(contexto(), { tipo: 'UBICACION_INCORRECTA' });
    const dos = avanzar(uno.c, { tipo: 'PUEDE_HOY' });
    expect(dos.d.estado).toBe('ESPERANDO_UBICACION');
    expect(dos.d.efectos).toEqual([]);
  });

  it('ubicación nueva a mitad de otro paso: se guarda y se repite lo pendiente', () => {
    const d = decidir(contexto({ estado: 'ESPERANDO_DISPONIBILIDAD' }), {
      tipo: 'UBICACION',
      latitud: 13.7,
      longitud: -89.2,
      cobertura: 'MISMA_ZONA',
    });
    expect(d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
    expect(tipos(d)).toEqual(['ACTUALIZAR_UBICACION']);
    expect(textos(d)).toContain('en el transcurso del día de hoy');
  });
});

describe('reprogramación', () => {
  const esperando = contexto({ estado: 'ESPERANDO_DISPONIBILIDAD' });

  it('no puede hoy → pregunta cuándo → propone → confirma → reprogramada', () => {
    const uno = avanzar(esperando, { tipo: 'NO_PUEDE_HOY' });
    expect(uno.d.estado).toBe('ESPERANDO_NUEVA_FECHA');
    expect(textos(uno.d)).toContain('de lunes a sábado');

    const dos = avanzar(uno.c, {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-10',
      franja: 'TARDE',
      resumen: 'Estará de viaje hoy.',
    });
    expect(dos.d.estado).toBe('CONFIRMANDO_FECHA');
    expect(textos(dos.d)).toBe(
      'Entonces lo entregamos el jueves 10 de diciembre por la tarde, ¿correcto?',
    );
    // Aún no se toca el pedido: falta su confirmación.
    expect(dos.d.efectos).toEqual([]);

    const tres = avanzar(dos.c, { tipo: 'FECHA_CORRECTA' });
    expect(tres.d.estado).toBe('REPROGRAMADA');
    expect(tres.d.efectos).toEqual([
      {
        tipo: 'REPROGRAMAR',
        dia: '2026-12-10',
        franja: 'TARDE',
        resumen: 'Estará de viaje hoy.',
      },
    ]);
  });

  it('propone día sin franja: se le pregunta la franja con botones', () => {
    const uno = avanzar(esperando, {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-11',
      franja: null,
      resumen: null,
    });
    expect(uno.d.estado).toBe('ESPERANDO_NUEVA_FECHA');
    expect(uno.d.mensajes[0].tipo).toBe('BOTONES');
    expect(textos(uno.d)).toContain('viernes 11 de diciembre');

    const dos = avanzar(uno.c, { tipo: 'FRANJA', franja: 'MANANA' });
    expect(dos.d.estado).toBe('CONFIRMANDO_FECHA');
    expect(textos(dos.d)).toContain('viernes 11 de diciembre por la mañana');
  });

  it('propone franja sin día: se le pregunta el día y se conserva la franja', () => {
    const uno = avanzar(contexto({ estado: 'ESPERANDO_NUEVA_FECHA' }), {
      tipo: 'PROPONE_FECHA',
      dia: null,
      franja: 'TARDE',
      resumen: null,
    });
    expect(uno.d.estado).toBe('ESPERANDO_NUEVA_FECHA');
    const dos = avanzar(uno.c, {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-12',
      franja: null,
      resumen: null,
    });
    expect(dos.d.estado).toBe('CONFIRMANDO_FECHA');
    expect(textos(dos.d)).toContain('sábado 12 de diciembre por la tarde');
  });

  it.each([
    ['2026-12-13', 'domingos'],
    ['2026-12-20', 'próximos 7 días'],
    ['2026-12-09', 'ya pasó o es hoy'],
  ])(
    'fecha %s no válida: explica la regla y vuelve a preguntar',
    (dia, pista) => {
      const d = decidir(contexto({ estado: 'ESPERANDO_NUEVA_FECHA' }), {
        tipo: 'PROPONE_FECHA',
        dia,
        franja: 'TARDE',
        resumen: null,
      });
      expect(d.estado).toBe('ESPERANDO_NUEVA_FECHA');
      expect(textos(d)).toContain(pista);
      expect(d.efectos).toEqual([]);
      expect(d.hilo.diaPropuesto).toBeNull();
    },
  );

  it('dos fechas no válidas seguidas: pasa a una persona', () => {
    const uno = avanzar(contexto({ estado: 'ESPERANDO_NUEVA_FECHA' }), {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-13',
      franja: 'TARDE',
      resumen: null,
    });
    const dos = avanzar(uno.c, {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-20',
      franja: 'TARDE',
      resumen: null,
    });
    expect(dos.d.estado).toBe('ESCALADA');
    expect(dos.d.efectos).toEqual([
      { tipo: 'ESCALAR', motivo: 'FECHA_NO_VALIDA' },
    ]);
  });

  it('«no, otra fecha» borra la propuesta y vuelve a preguntar', () => {
    const d = decidir(
      contexto({
        estado: 'CONFIRMANDO_FECHA',
        diaPropuesto: '2026-12-10',
        franjaPropuesta: 'TARDE',
      }),
      { tipo: 'NO' },
    );
    expect(d.estado).toBe('ESPERANDO_NUEVA_FECHA');
    expect(d.hilo.diaPropuesto).toBeNull();
    expect(d.hilo.franjaPropuesta).toBeNull();
  });

  it('confirma al día siguiente una fecha que ya no sirve: no se reprograma', () => {
    const d = decidir(
      contexto({
        estado: 'CONFIRMANDO_FECHA',
        diaPropuesto: '2026-12-10',
        franjaPropuesta: 'TARDE',
        hoy: '2026-12-10',
      }),
      { tipo: 'FECHA_CORRECTA' },
    );
    expect(d.estado).toBe('ESPERANDO_NUEVA_FECHA');
    expect(d.efectos).toEqual([]);
  });

  it('dice directamente otro día cuando se le pregunta si puede hoy', () => {
    const d = decidir(esperando, {
      tipo: 'PROPONE_FECHA',
      dia: '2026-12-10',
      franja: 'MANANA',
      resumen: null,
    });
    expect(d.estado).toBe('CONFIRMANDO_FECHA');
  });

  it('cambia de idea y dice que sí puede hoy: se confirma y se olvida la fecha', () => {
    const d = decidir(
      contexto({
        estado: 'ESPERANDO_NUEVA_FECHA',
        diaPropuesto: '2026-12-10',
      }),
      { tipo: 'PUEDE_HOY' },
    );
    expect(d.estado).toBe('CONFIRMADA');
    expect(tipos(d)).toEqual(['CONFIRMAR_ENTREGA']);
  });
});

describe('salidas en cualquier momento', () => {
  it.each([
    'SALUDO_ENVIADO',
    'ESPERANDO_UBICACION',
    'ESPERANDO_DISPONIBILIDAD',
    'ESPERANDO_NUEVA_FECHA',
    'CONFIRMANDO_FECHA',
  ] as const)('BAJA en %s registra la baja y cierra', (estado) => {
    const d = decidir(contexto({ estado }), { tipo: 'BAJA' });
    expect(d.estado).toBe('BAJA');
    expect(d.efectos).toEqual([{ tipo: 'REGISTRAR_BAJA' }]);
  });

  it('pedir una persona escala y avisa que un agente escribirá', () => {
    const d = decidir(contexto({ estado: 'ESPERANDO_DISPONIBILIDAD' }), {
      tipo: 'PIDE_PERSONA',
    });
    expect(d.estado).toBe('ESCALADA');
    expect(textos(d)).toBe('Un agente te escribirá en breve.');
    expect(d.efectos).toEqual([{ tipo: 'ESCALAR', motivo: 'PIDE_PERSONA' }]);
  });

  it('distinguir entre paquetes escala', () => {
    const d = decidir(contexto({ cantidadPaquetes: 2 }), {
      tipo: 'DISTINGUE_PAQUETES',
    });
    expect(d.efectos).toEqual([
      { tipo: 'ESCALAR', motivo: 'DISTINGUE_PAQUETES' },
    ]);
  });
});

describe('respuestas que no se entienden', () => {
  it('la primera vez repregunta con disculpa; la segunda escala', () => {
    const inicio = contexto({ estado: 'ESPERANDO_DISPONIBILIDAD' });
    const uno = avanzar(inicio, { tipo: 'NO_ENTENDIDO' });
    expect(uno.d.estado).toBe('ESPERANDO_DISPONIBILIDAD');
    expect(textos(uno.d)).toMatch(/^Disculpa, no logré entenderte\. ¿Puedes/);
    expect(uno.d.mensajes[0].tipo).toBe('BOTONES');

    const dos = avanzar(uno.c, { tipo: 'NO_ENTENDIDO' });
    expect(dos.d.estado).toBe('ESCALADA');
    expect(dos.d.efectos).toEqual([
      { tipo: 'ESCALAR', motivo: 'NO_ENTENDIDO' },
    ]);
  });

  it('una respuesta entendida pone el contador a cero', () => {
    const uno = avanzar(contexto(), { tipo: 'NO_ENTENDIDO' });
    expect(uno.c.repreguntas).toBe(1);
    const dos = avanzar(uno.c, { tipo: 'UBICACION_CORRECTA' });
    expect(dos.c.repreguntas).toBe(0);
  });

  it('un botón de un paso anterior no se toma como respuesta del actual', () => {
    // Toca «Sí, es correcto» (de la plantilla) cuando ya se le pregunta la fecha.
    const d = decidir(
      contexto({
        estado: 'CONFIRMANDO_FECHA',
        diaPropuesto: '2026-12-10',
        franjaPropuesta: 'TARDE',
      }),
      { tipo: 'UBICACION_CORRECTA' },
    );
    expect(d.estado).toBe('CONFIRMANDO_FECHA');
    expect(d.efectos).toEqual([]);
  });

  it('«sí» cuando se espera una ubicación o una fecha no confirma nada', () => {
    for (const estado of [
      'ESPERANDO_UBICACION',
      'ESPERANDO_NUEVA_FECHA',
    ] as const) {
      const d = decidir(contexto({ estado }), { tipo: 'SI' });
      expect(d.estado).toBe(estado);
      expect(d.efectos).toEqual([]);
    }
  });
});

describe('preguntaPendiente', () => {
  it('devuelve la pregunta de cada estado', () => {
    expect(preguntaPendiente(contexto()).texto).toContain('lugar de entrega');
    expect(preguntaPendiente(contexto({ tieneUbicacion: false })).tipo).toBe(
      'SOLICITUD_UBICACION',
    );
    expect(
      preguntaPendiente(
        contexto({
          estado: 'ESPERANDO_NUEVA_FECHA',
          diaPropuesto: '2026-12-10',
        }),
      ).texto,
    ).toContain('por la mañana o por la tarde');
  });
});

describe('ningún camino marca el pedido como fallido', () => {
  it('los únicos efectos posibles son los cinco declarados', () => {
    const entradas: Entrada[] = [
      { tipo: 'UBICACION_CORRECTA' },
      { tipo: 'UBICACION_INCORRECTA' },
      { tipo: 'COMPARTIR_UBICACION' },
      { tipo: 'PUEDE_HOY' },
      { tipo: 'NO_PUEDE_HOY' },
      { tipo: 'FRANJA', franja: 'TARDE' },
      { tipo: 'FECHA_CORRECTA' },
      { tipo: 'FECHA_INCORRECTA' },
      { tipo: 'UBICACION', latitud: 1, longitud: 1, cobertura: 'FUERA' },
      { tipo: 'UBICACION', latitud: 1, longitud: 1, cobertura: 'MISMA_ZONA' },
      { tipo: 'ENLACE_NO_LEIDO' },
      { tipo: 'SI' },
      { tipo: 'NO' },
      {
        tipo: 'PROPONE_FECHA',
        dia: '2026-12-10',
        franja: 'TARDE',
        resumen: null,
      },
      { tipo: 'PIDE_PERSONA' },
      { tipo: 'BAJA' },
      { tipo: 'DISTINGUE_PAQUETES' },
      { tipo: 'NO_ENTENDIDO' },
    ];
    const permitidos = new Set([
      'ACTUALIZAR_UBICACION',
      'CONFIRMAR_ENTREGA',
      'REPROGRAMAR',
      'ESCALAR',
      'REGISTRAR_BAJA',
    ]);
    for (const estado of [
      'SALUDO_ENVIADO',
      'ESPERANDO_UBICACION',
      'ESPERANDO_DISPONIBILIDAD',
      'ESPERANDO_NUEVA_FECHA',
      'CONFIRMANDO_FECHA',
    ] as const) {
      for (const tieneUbicacion of [true, false]) {
        for (const entrada of entradas) {
          const d = decidir(
            contexto({
              estado,
              tieneUbicacion,
              diaPropuesto: '2026-12-10',
              franjaPropuesta: 'TARDE',
            }),
            entrada,
          );
          // Siempre responde algo y nunca inventa efectos.
          expect(d.mensajes.length).toBeGreaterThan(0);
          for (const efecto of d.efectos)
            expect(permitidos.has(efecto.tipo)).toBe(true);
        }
      }
    }
  });
});
