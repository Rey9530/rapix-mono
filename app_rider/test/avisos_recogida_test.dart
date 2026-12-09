import 'package:app_rider/data/repositorios/pedidos_repositorio.dart';
import 'package:app_rider/features/recogidas/avisos_recogida.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final ahora = DateTime(2026, 12, 9, 10, 0);

  group('EstadoAvisoParada', () {
    test('sin espera ni tope: disponible', () {
      const estado = EstadoAvisoParada();
      expect(estado.disponible(ahora), isTrue);
      expect(estado.faltan(ahora), isNull);
    });

    test('con espera pendiente: no disponible y dice cuánto falta', () {
      final estado = EstadoAvisoParada(
        proximoPermitidoEn: ahora.add(const Duration(minutes: 12)),
      );
      expect(estado.disponible(ahora), isFalse);
      expect(estado.faltan(ahora), const Duration(minutes: 12));
    });

    test('cuando la espera ya pasó vuelve a estar disponible', () {
      final estado = EstadoAvisoParada(
        proximoPermitidoEn: ahora.subtract(const Duration(seconds: 1)),
      );
      expect(estado.disponible(ahora), isTrue);
    });

    test('agotado hoy: no disponible; al día siguiente, sí', () {
      final estado = EstadoAvisoParada(agotadoEl: ahora);
      expect(estado.agotadoHoy(ahora), isTrue);
      expect(estado.disponible(ahora), isFalse);
      final manana = ahora.add(const Duration(days: 1));
      expect(estado.agotadoHoy(manana), isFalse);
      expect(estado.disponible(manana), isTrue);
    });
  });

  group('etiquetaBotonAviso', () {
    test('sin avisos previos muestra el nombre de la acción', () {
      expect(
        etiquetaBotonAviso(TipoAvisoRecogida.enCamino, null, ahora),
        'Voy en camino',
      );
      expect(
        etiquetaBotonAviso(TipoAvisoRecogida.llegue, null, ahora),
        'Ya llegué',
      );
    });

    test('en espera muestra cuánto falta', () {
      final estado = EstadoAvisoParada(
        proximoPermitidoEn: ahora.add(const Duration(minutes: 27, seconds: 30)),
      );
      expect(
        etiquetaBotonAviso(TipoAvisoRecogida.enCamino, estado, ahora),
        'Avisado · 28 min',
      );
    });

    test('con el tope diario alcanzado lo dice', () {
      expect(
        etiquetaBotonAviso(
          TipoAvisoRecogida.llegue,
          EstadoAvisoParada(agotadoEl: ahora),
          ahora,
        ),
        'Sin avisos hoy',
      );
    });
  });

  group('textoEspera', () {
    test('minutos, redondeando hacia arriba', () {
      expect(textoEspera(const Duration(minutes: 30)), '30 min');
      expect(textoEspera(const Duration(minutes: 2, seconds: 1)), '3 min');
      expect(textoEspera(const Duration(seconds: 60)), '1 min');
    });

    test('por debajo del minuto, en segundos', () {
      expect(textoEspera(const Duration(seconds: 45)), '45 s');
      expect(textoEspera(const Duration(milliseconds: 300)), '1 s');
    });
  });

  group('mensajeAvisoEnviado', () {
    test('«voy en camino»', () {
      expect(
        mensajeAvisoEnviado(TipoAvisoRecogida.enCamino, 'Tienda Ficticia'),
        'Le avisamos a Tienda Ficticia que vas en camino',
      );
    });

    test('«ya llegué» dice cuántos avisos quedan', () {
      String mensaje(int? restantes) => mensajeAvisoEnviado(
        TipoAvisoRecogida.llegue,
        'Tienda Ficticia',
        restantesHoy: restantes,
      );
      expect(
        mensaje(2),
        'Le avisamos a Tienda Ficticia que ya llegaste. '
        'Te quedan 2 avisos hoy.',
      );
      expect(mensaje(1), contains('Te queda 1 aviso hoy.'));
      expect(mensaje(0), contains('Era tu último aviso de hoy'));
      expect(mensaje(null), 'Le avisamos a Tienda Ficticia que ya llegaste.');
    });
  });

  test('claveAviso separa por parada y por tipo', () {
    expect(claveAviso('v1|l1', TipoAvisoRecogida.enCamino), 'v1|l1|EN_CAMINO');
    expect(claveAviso('v1|l1', TipoAvisoRecogida.llegue), 'v1|l1|LLEGUE');
  });

  group('AvisoRecogidaResultado.desdeJson', () {
    test('lee la respuesta del servidor y pasa las fechas a hora local', () {
      final resultado = AvisoRecogidaResultado.desdeJson({
        'tipo': 'LLEGUE',
        'pedidos': 3,
        'proximoPermitidoEn': '2026-12-09T16:03:00.000Z',
        'restantesHoy': 2,
      });
      expect(resultado.pedidos, 3);
      expect(resultado.restantesHoy, 2);
      expect(
        resultado.proximoPermitidoEn!.toUtc(),
        DateTime.utc(2026, 12, 9, 16, 3),
      );
      expect(resultado.proximoPermitidoEn!.isUtc, isFalse);
    });

    test('sin próxima hora ni tope', () {
      final resultado = AvisoRecogidaResultado.desdeJson({
        'pedidos': 1,
        'proximoPermitidoEn': null,
        'restantesHoy': null,
      });
      expect(resultado.proximoPermitidoEn, isNull);
      expect(resultado.restantesHoy, isNull);
    });
  });
}
