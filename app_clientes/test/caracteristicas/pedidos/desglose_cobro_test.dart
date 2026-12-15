import 'package:app_clientes/caracteristicas/pedidos/desglose_cobro.dart';
import 'package:app_clientes/datos/repositorios/pedidos_repositorio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _porEnvio = PreviewCostoEnvio(
  modoFacturacion: 'POR_ENVIO',
  costoEnvio: 3,
  fuente: 'REGLA',
);

const _conPaquete = PreviewCostoEnvio(
  modoFacturacion: 'PAQUETE',
  costoEnvio: 0,
  fuente: 'PAQUETE',
);

Future<void> _montar(
  WidgetTester tester,
  double valorPaquete,
  AsyncValue<PreviewCostoEnvio> preview,
) {
  return tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: ResumenCobro(valorPaquete: valorPaquete, preview: preview),
      ),
    ),
  );
}

/// Valor que se pinta en la misma fila que [etiqueta].
String _valorDe(WidgetTester tester, String etiqueta) {
  final fila = find.ancestor(
    of: find.text(etiqueta),
    matching: find.byType(Row),
  );
  final textos = tester
      .widgetList<Text>(
        find.descendant(of: fila.first, matching: find.byType(Text)),
      )
      .map((t) => t.data ?? '')
      .toList();
  return textos.last;
}

void main() {
  group('totalACobrar', () {
    test('suma el envío al valor del paquete (7 + 3 = 10)', () {
      expect(totalACobrar(valorPaquete: 7, envio: 3), 10);
    });

    test('suma en centavos, sin errores de coma flotante', () {
      expect(totalACobrar(valorPaquete: 7.1, envio: 3), 10.1);
      expect(totalACobrar(valorPaquete: 0.1, envio: 0.2), 0.3);
    });
  });

  test('formatoDinero usa el formato de El Salvador', () {
    expect(formatoDinero(7), r'$7.00');
    expect(formatoDinero(1250.5), r'$1,250.50');
  });

  group('ResumenCobro', () {
    testWidgets('por envío: paquete + envío = total a cobrar al cliente', (
      tester,
    ) async {
      await _montar(tester, 7, const AsyncValue.data(_porEnvio));

      expect(_valorDe(tester, 'Paquete'), r'$7.00');
      expect(_valorDe(tester, 'Envío'), r'+ $3.00');
      expect(_valorDe(tester, 'Total a cobrar a tu cliente'), r'$10.00');
      expect(find.textContaining('te vuelve en tu depósito'), findsOneWidget);
      expect(
        find.textContaining(r'El envío ($3.00) se lo pagas al repartidor'),
        findsOneWidget,
      );
      // El texto de R3 que confundía a los vendedores ya no aparece.
      expect(find.textContaining('Cobramos a tu cliente'), findsNothing);
      expect(find.textContaining('súmalo al monto'), findsNothing);
    });

    testWidgets('sin valor todavía: el total es solo el envío', (tester) async {
      await _montar(tester, 0, const AsyncValue.data(_porEnvio));

      expect(_valorDe(tester, 'Paquete'), r'$0.00');
      expect(_valorDe(tester, 'Total a cobrar a tu cliente'), r'$3.00');
    });

    testWidgets('con paquete recargado no se suma envío', (tester) async {
      await _montar(tester, 7, const AsyncValue.data(_conPaquete));

      expect(_valorDe(tester, 'Envío'), 'Incluido en tu paquete');
      expect(_valorDe(tester, 'Total a cobrar a tu cliente'), r'$7.00');
      expect(find.textContaining('te vuelve en tu depósito'), findsNothing);
    });

    testWidgets('mientras se calcula el envío no se inventa un total', (
      tester,
    ) async {
      await _montar(tester, 7, const AsyncValue.loading());

      expect(_valorDe(tester, 'Envío'), 'Calculando…');
      expect(_valorDe(tester, 'Total a cobrar a tu cliente'), 'Calculando…');
    });

    testWidgets('si el envío falla, el total se calcula al crear', (
      tester,
    ) async {
      await _montar(
        tester,
        7,
        AsyncValue.error(Exception('sin conexión'), StackTrace.empty),
      );

      expect(_valorDe(tester, 'Envío'), 'No disponible');
      expect(
        _valorDe(tester, 'Total a cobrar a tu cliente'),
        'Se calcula al crear',
      );
    });
  });
}
