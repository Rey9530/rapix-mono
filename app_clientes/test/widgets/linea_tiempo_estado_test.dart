import 'package:app_clientes/datos/modelos/pedido.dart';
import 'package:app_clientes/widgets/linea_tiempo_estado.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

EventoPedido _evento(String estado, String? creadoEn, {String? notas}) {
  return EventoPedido.desdeJson({
    'id': 'evento-$estado',
    'estado': estado,
    'creadoEn': creadoEn,
    'notas': notas,
  });
}

/// Textos de la línea de tiempo en el orden en que se pintan.
List<String> _textos(WidgetTester tester) {
  return tester
      .widgetList<Text>(find.byType(Text))
      .map((t) => t.data ?? '')
      .toList();
}

Future<void> _montar(WidgetTester tester, List<EventoPedido> eventos) {
  return tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(child: LineaTiempoEstado(eventos: eventos)),
      ),
    ),
  );
}

void main() {
  group('eventosEnOrdenCronologico', () {
    test('ordena del más antiguo al más reciente', () {
      final ordenados = eventosEnOrdenCronologico([
        _evento('ENTREGADO', '2026-11-16T19:16:00.000Z'),
        _evento('PENDIENTE_ASIGNACION', '2026-11-16T01:58:00.000Z'),
        _evento('RECOGIDO', '2026-11-16T16:38:00.000Z'),
      ]);
      expect(
        ordenados.map((e) => e.estadoNuevo),
        ['PENDIENTE_ASIGNACION', 'RECOGIDO', 'ENTREGADO'],
      );
    });

    test('con el mismo instante conserva el orden del backend', () {
      const instante = '2026-11-16T16:38:00.000Z';
      final ordenados = eventosEnOrdenCronologico([
        _evento('RECOGIDO', instante),
        _evento('EN_TRANSITO', instante),
        _evento('EN_PUNTO_INTERCAMBIO', instante),
      ]);
      expect(
        ordenados.map((e) => e.estadoNuevo),
        ['RECOGIDO', 'EN_TRANSITO', 'EN_PUNTO_INTERCAMBIO'],
      );
    });

    test('si falta una fecha respeta el orden recibido', () {
      final ordenados = eventosEnOrdenCronologico([
        _evento('ASIGNADO', '2026-11-16T02:00:00.000Z'),
        _evento('RECOGIDO', null),
        _evento('PENDIENTE_ASIGNACION', '2026-11-16T01:58:00.000Z'),
      ]);
      expect(
        ordenados.map((e) => e.estadoNuevo),
        ['ASIGNADO', 'RECOGIDO', 'PENDIENTE_ASIGNACION'],
      );
    });

    test('no modifica la lista original', () {
      final original = [
        _evento('ENTREGADO', '2026-11-16T19:16:00.000Z'),
        _evento('ASIGNADO', '2026-11-16T01:58:00.000Z'),
      ];
      eventosEnOrdenCronologico(original);
      expect(original.first.estadoNuevo, 'ENTREGADO');
    });
  });

  group('EventoPedido.desdeJson', () {
    test('una fecha ilegible queda en null, no se sustituye por «ahora»', () {
      expect(_evento('ASIGNADO', 'no-es-fecha').creadoEn, isNull);
      expect(_evento('ASIGNADO', null).creadoEn, isNull);
    });
  });

  group('evento ENTREGA_REPROGRAMADA', () {
    EventoPedido reprogramacion(String notas, {String estado = 'RECOGIDO'}) {
      return EventoPedido.desdeJson({
        'id': 'evento-reprogramacion',
        'tipo': 'ENTREGA_REPROGRAMADA',
        'estado': estado,
        'creadoEn': '2026-12-09T20:30:00.000Z',
        'notas': notas,
      });
    }

    test('su título habla de la fecha y no repite el estado del pedido', () {
      final evento = reprogramacion(
        'Entrega reprogramada para el jueves 11 de diciembre por la tarde. '
        'Hoy trabaja hasta tarde.',
      );
      expect(evento.titulo, 'Cambio en la fecha de entrega');
      expect(evento.titulo, isNot(contains('RECOGIDO')));
      // El estado del pedido en ese momento se conserva, pero no cambió.
      expect(evento.estadoNuevo, 'RECOGIDO');
      expect(
        reprogramacion('Se quitó la reprogramación.', estado: 'EN_TRANSITO')
            .titulo,
        'Cambio en la fecha de entrega',
      );
    });

    test('no es un aviso del repartidor y muestra la nota completa', () {
      const nota =
          'Entrega reprogramada para el jueves 11 de diciembre por la tarde. '
          'Hoy trabaja hasta tarde.';
      final evento = reprogramacion(nota);
      expect(evento.esAvisoDelRepartidor, isFalse);
      expect(evento.notasVisibles, nota);
      expect(
        reprogramacion('Se quitó la reprogramación de la entrega.')
            .notasVisibles,
        'Se quitó la reprogramación de la entrega.',
      );
    });

    test('una nota con «Nota:» no se recorta como en los avisos', () {
      const nota = 'Entrega reprogramada para mañana. Nota: llamar antes.';
      expect(reprogramacion(nota).notasVisibles, nota);
    });

    test('sin nota no se muestra texto bajo el título', () {
      expect(reprogramacion('   ').notasVisibles, isNull);
    });

    testWidgets('la línea de tiempo lo pinta entre los cambios de estado', (
      tester,
    ) async {
      await _montar(tester, [
        _evento('RECOGIDO', '2026-12-09T16:38:00.000Z'),
        reprogramacion('Se quitó la reprogramación de la entrega.'),
        _evento('ENTREGADO', '2026-12-10T19:16:00.000Z'),
      ]);

      expect(_textos(tester), [
        'RECOGIDO',
        '09/12/2026, 10:38 AM',
        'Cambio en la fecha de entrega',
        '09/12/2026, 2:30 PM',
        'Se quitó la reprogramación de la entrega.',
        'ENTREGADO',
        '10/12/2026, 1:16 PM',
      ]);
    });
  });

  group('LineaTiempoEstado', () {
    testWidgets('pinta los eventos en orden cronológico y hora del negocio',
        (tester) async {
      await _montar(tester, [
        _evento('ENTREGADO', '2026-11-16T19:16:00.000Z'),
        _evento('ASIGNADO', '2026-11-16T01:58:30.000Z',
            notas: 'Asignado automáticamente'),
        _evento('PENDIENTE_ASIGNACION', '2026-11-16T01:58:00.000Z',
            notas: 'Pedido creado'),
      ]);

      expect(_textos(tester), [
        'PENDIENTE ASIGNACION',
        '15/11/2026, 7:58 PM',
        'Pedido creado',
        'ASIGNADO',
        '15/11/2026, 7:58 PM',
        'Asignado automáticamente',
        'ENTREGADO',
        '16/11/2026, 1:16 PM',
      ]);
    });

    testWidgets('un evento sin fecha lo indica', (tester) async {
      await _montar(tester, [_evento('ASIGNADO', null)]);
      expect(find.text('Fecha no disponible'), findsOneWidget);
    });

    testWidgets('sin eventos muestra el mensaje vacío', (tester) async {
      await _montar(tester, const []);
      expect(find.text('Aún no hay eventos registrados.'), findsOneWidget);
    });
  });
}
