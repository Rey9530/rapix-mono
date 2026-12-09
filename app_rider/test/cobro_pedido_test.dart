import 'package:app_rider/data/modelos/cobro_pedido.dart';
import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/widgets/tarjeta_pedido.dart';
import 'package:app_rider/widgets/tarjeta_total_a_cobrar.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Pedido _pedido({
  EstadoPedido estado = EstadoPedido.EN_REPARTO,
  String? metodoPago,
  String? modoFacturacion,
  String? costoEnvio,
  String? montoContraEntrega,
  String? valorDeclarado,
  String? totalACobrarEntrega,
  String? totalACobrarRecogida,
}) => Pedido(
  id: 'p1',
  codigoSeguimiento: 'DEL-0000-00001',
  estado: estado,
  direccionOrigen: 'Origen ficticio',
  direccionDestino: 'Destino ficticio',
  metodoPago: metodoPago,
  modoFacturacion: modoFacturacion,
  costoEnvio: costoEnvio,
  montoContraEntrega: montoContraEntrega,
  valorDeclarado: valorDeclarado,
  totalACobrarEntrega: totalACobrarEntrega,
  totalACobrarRecogida: totalACobrarRecogida,
);

Future<void> _montar(WidgetTester tester, Widget hijo) => tester.pumpWidget(
  MaterialApp(
    home: Scaffold(body: SingleChildScrollView(child: hijo)),
  ),
);

void main() {
  group('totalACobrarEnEntrega', () {
    test('usa el total que envía el backend', () {
      final pedido = _pedido(
        metodoPago: 'CONTRA_ENTREGA',
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: '3',
        montoContraEntrega: '19',
        totalACobrarEntrega: '19.00',
      );
      expect(totalACobrarEnEntrega(pedido), 19);
    });

    test('el total del backend manda aunque los demás campos digan otra '
        'cosa', () {
      final pedido = _pedido(
        metodoPago: 'CONTRA_ENTREGA',
        montoContraEntrega: '19',
        totalACobrarEntrega: '0.00',
      );
      expect(totalACobrarEnEntrega(pedido), 0);
    });

    test('sin total del backend: solo el monto contra entrega, nunca el '
        'envío ni el valor declarado', () {
      final pedido = _pedido(
        metodoPago: 'CONTRA_ENTREGA',
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: '3',
        valorDeclarado: '50',
        montoContraEntrega: '19',
      );
      expect(totalACobrarEnEntrega(pedido), 19);
    });

    test('sin total del backend y prepagado: no se cobra nada', () {
      final pedido = _pedido(
        metodoPago: 'PREPAGADO',
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: '3',
        montoContraEntrega: '19',
      );
      expect(totalACobrarEnEntrega(pedido), 0);
    });

    test('montos vacíos, ilegibles o negativos cuentan como cero', () {
      expect(
        totalACobrarEnEntrega(
          _pedido(metodoPago: 'CONTRA_ENTREGA', montoContraEntrega: ''),
        ),
        0,
      );
      expect(
        totalACobrarEnEntrega(
          _pedido(metodoPago: 'CONTRA_ENTREGA', montoContraEntrega: 'abc'),
        ),
        0,
      );
      expect(totalACobrarEnEntrega(_pedido(totalACobrarEntrega: '-5')), 0);
    });
  });

  group('totalACobrarEnRecogida', () {
    test('usa el total que envía el backend', () {
      expect(totalACobrarEnRecogida(_pedido(totalACobrarRecogida: '3.00')), 3);
    });

    test('sin total del backend: el envío solo si se factura por envío', () {
      expect(
        totalACobrarEnRecogida(
          _pedido(modoFacturacion: 'POR_ENVIO', costoEnvio: '3'),
        ),
        3,
      );
      expect(
        totalACobrarEnRecogida(
          _pedido(modoFacturacion: 'PAQUETE', costoEnvio: '3'),
        ),
        0,
      );
    });
  });

  group('TarjetaTotalACobrar', () {
    testWidgets('entrega contra entrega: un solo monto destacado', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaTotalACobrar(
          momento: MomentoCobro.entrega,
          pedido: _pedido(
            metodoPago: 'CONTRA_ENTREGA',
            modoFacturacion: 'POR_ENVIO',
            costoEnvio: '3',
            valorDeclarado: '50',
            montoContraEntrega: '19',
            totalACobrarEntrega: '19.00',
          ),
        ),
      );
      expect(find.text('Total a cobrar'), findsOneWidget);
      expect(find.text(r'$19.00'), findsOneWidget);
      // Ningún subtotal ni monto parcial.
      expect(find.textContaining(r'$3'), findsNothing);
      expect(find.textContaining(r'$22'), findsNothing);
      expect(find.textContaining(r'$50'), findsNothing);
      expect(find.textContaining('Envío'), findsNothing);
    });

    testWidgets('entrega prepagada: dice que no se cobra nada', (tester) async {
      await _montar(
        tester,
        TarjetaTotalACobrar(
          momento: MomentoCobro.entrega,
          pedido: _pedido(
            metodoPago: 'PREPAGADO',
            modoFacturacion: 'POR_ENVIO',
            costoEnvio: '3',
            totalACobrarEntrega: '0.00',
          ),
        ),
      );
      expect(find.text('No se cobra nada en esta entrega'), findsOneWidget);
      expect(find.text('Total a cobrar'), findsNothing);
      expect(find.textContaining(r'$'), findsNothing);
    });

    testWidgets('recogida por envío: cobra el envío al vendedor', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaTotalACobrar(
          momento: MomentoCobro.recogida,
          pedido: _pedido(
            estado: EstadoPedido.ASIGNADO,
            metodoPago: 'CONTRA_ENTREGA',
            modoFacturacion: 'POR_ENVIO',
            costoEnvio: '3',
            montoContraEntrega: '19',
            totalACobrarRecogida: '3.00',
            totalACobrarEntrega: '19.00',
          ),
        ),
      );
      expect(find.text(r'$3.00'), findsOneWidget);
      expect(
        find.text('Al vendedor, antes de marcar como recogido'),
        findsOneWidget,
      );
      expect(find.textContaining(r'$19'), findsNothing);
    });

    testWidgets('recogida con paquete recargado: no se cobra nada', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaTotalACobrar(
          momento: MomentoCobro.recogida,
          pedido: _pedido(
            estado: EstadoPedido.ASIGNADO,
            modoFacturacion: 'PAQUETE',
            totalACobrarRecogida: '0.00',
          ),
        ),
      );
      expect(find.text('No se cobra nada en esta recogida'), findsOneWidget);
    });
  });

  group('TarjetaPedido', () {
    testWidgets('por recoger: muestra lo que se cobra al vendedor, no el '
        'monto contra entrega', (tester) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            estado: EstadoPedido.ASIGNADO,
            montoContraEntrega: '19',
            totalACobrarRecogida: '3.00',
            totalACobrarEntrega: '19.00',
          ),
        ),
      );
      expect(find.text('Cobrar'), findsOneWidget);
      expect(find.text(r'$3.00'), findsOneWidget);
      expect(find.textContaining(r'$19'), findsNothing);
    });

    testWidgets('en reparto: muestra lo que se cobra al destinatario', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            montoContraEntrega: '19',
            totalACobrarRecogida: '3.00',
            totalACobrarEntrega: '19.00',
          ),
        ),
      );
      expect(find.text(r'$19.00'), findsOneWidget);
    });

    testWidgets('en reparto y prepagado: no muestra «Cobrar»', (tester) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            metodoPago: 'PREPAGADO',
            costoEnvio: '3',
            totalACobrarEntrega: '0.00',
          ),
        ),
      );
      expect(find.text('Cobrar'), findsNothing);
    });

    testWidgets('en tránsito: no muestra «Cobrar»', (tester) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            estado: EstadoPedido.EN_TRANSITO,
            montoContraEntrega: '19',
            totalACobrarEntrega: '19.00',
          ),
        ),
      );
      expect(find.text('Cobrar'), findsNothing);
    });
  });
}
