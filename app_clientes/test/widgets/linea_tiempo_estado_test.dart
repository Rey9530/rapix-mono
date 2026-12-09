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
