import 'package:app_clientes/nucleo/util/fechas.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

void main() {
  setUpAll(() => initializeDateFormatting('es'));

  group('fechaHoraNegocio', () {
    test('convierte de UTC a la hora de El Salvador (UTC-6)', () {
      final fecha = DateTime.parse('2026-11-16T19:16:00.000Z');
      expect(fechaHoraNegocio(fecha), '16/11/2026, 1:16 PM');
    });

    test('un evento de la noche no salta al día siguiente', () {
      // 19:58 del 15 de noviembre en El Salvador = 01:58 UTC del día 16.
      final fecha = DateTime.parse('2026-11-16T01:58:00.000Z');
      expect(fechaHoraNegocio(fecha), '15/11/2026, 7:58 PM');
    });

    test('medianoche y mediodía se escriben como 12', () {
      expect(
        fechaHoraNegocio(DateTime.parse('2026-11-16T06:00:00.000Z')),
        '16/11/2026, 12:00 AM',
      );
      expect(
        fechaHoraNegocio(DateTime.parse('2026-11-16T18:05:00.000Z')),
        '16/11/2026, 12:05 PM',
      );
    });

    test('no depende de cómo venga expresado el instante', () {
      final utc = DateTime.parse('2026-11-16T19:16:00.000Z');
      expect(fechaHoraNegocio(utc.toLocal()), fechaHoraNegocio(utc));
      expect(
        fechaHoraNegocio(DateTime.parse('2026-11-16T13:16:00-06:00')),
        fechaHoraNegocio(utc),
      );
    });

    test('sin fecha lo dice en vez de inventar una', () {
      expect(fechaHoraNegocio(null), 'Fecha no disponible');
      expect(fechaCortaNegocio(null), 'Fecha no disponible');
      expect(fechaRelativaCorta(null), 'Sin fecha');
    });
  });

  group('fechaRelativaCorta', () {
    // 20:00 del 16 de noviembre en El Salvador (ya es día 17 en UTC).
    final ahora = DateTime.parse('2026-11-17T02:00:00.000Z');

    test('usa el día del negocio para decidir «Hoy» y «Ayer»', () {
      expect(
        fechaRelativaCorta(
          DateTime.parse('2026-11-16T19:16:00.000Z'),
          ahora: ahora,
        ),
        'Hoy 1:16 PM',
      );
      expect(
        fechaRelativaCorta(
          DateTime.parse('2026-11-16T01:58:00.000Z'),
          ahora: ahora,
        ),
        'Ayer 7:58 PM',
      );
      expect(
        fechaRelativaCorta(
          DateTime.parse('2026-11-14T15:00:00.000Z'),
          ahora: ahora,
        ),
        '14/11, 9:00 AM',
      );
    });
  });

  group('día del negocio', () {
    test('inicioDelDiaNegocio es la medianoche de El Salvador', () {
      final ahora = DateTime.parse('2026-11-17T02:00:00.000Z');
      expect(
        inicioDelDiaNegocio(ahora),
        DateTime.parse('2026-11-16T06:00:00.000Z'),
      );
    });

    test('ahoraNegocio devuelve la hora de pared del negocio', () {
      final pared = ahoraNegocio(DateTime.parse('2026-11-17T02:30:00.000Z'));
      expect([pared.year, pared.month, pared.day, pared.hour, pared.minute],
          [2026, 11, 16, 20, 30]);
    });
  });

  group('aIsoNegocio', () {
    test('envía el día elegido con el desfase del negocio', () {
      expect(aIsoNegocio(DateTime(2026, 11, 16)), '2026-11-16T00:00:00-06:00');
      expect(
        DateTime.parse(aIsoNegocio(DateTime(2026, 11, 16))).toUtc(),
        DateTime.parse('2026-11-16T06:00:00.000Z'),
      );
    });

    test('usa los componentes tal cual, sin convertir de zona', () {
      expect(
        aIsoNegocio(DateTime.utc(2026, 1, 5, 9, 7, 3)),
        '2026-01-05T09:07:03-06:00',
      );
    });
  });

  group('fechas legibles', () {
    test('fechaLegible usa la hora del negocio', () {
      final texto = fechaLegible(DateTime.parse('2026-11-16T01:58:00.000Z'));
      expect(texto, startsWith('15 nov 2026, 7:58'));
    });

    test('fechaLargaNegocio escribe el día de El Salvador con letras', () {
      expect(
        fechaLargaNegocio(DateTime.parse('2026-12-09T18:00:00.000Z')),
        '9 de diciembre de 2026',
      );
      // 21:30 del 9 de diciembre en El Salvador = 03:30 UTC del día 10.
      expect(
        fechaLargaNegocio(DateTime.parse('2026-12-10T03:30:00.000Z')),
        '9 de diciembre de 2026',
      );
      // 23:59 del 31 de diciembre: todavía no es año nuevo en El Salvador.
      expect(
        fechaLargaNegocio(DateTime.parse('2027-01-01T05:59:00.000Z')),
        '31 de diciembre de 2026',
      );
    });

    test('fechaProgramada muestra solo el día si no se fijó una hora', () {
      expect(
        fechaProgramada(DateTime.parse('2026-11-16T06:00:00.000Z')),
        '16 nov 2026',
      );
      expect(
        fechaProgramada(DateTime.parse('2026-11-16T20:30:00.000Z')),
        startsWith('16 nov 2026, 2:30'),
      );
    });

    test('tiempoRelativo cuenta desde el instante real', () {
      final ahora = DateTime.parse('2026-11-17T02:00:00.000Z');
      expect(
        tiempoRelativo(DateTime.parse('2026-11-17T01:15:00.000Z'), ahora: ahora),
        'hace 45 minutos',
      );
      expect(
        tiempoRelativo(DateTime.parse('2026-11-16T23:00:00.000Z'), ahora: ahora),
        'hace 3 horas',
      );
    });
  });
}
