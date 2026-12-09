import 'package:app_clientes/caracteristicas/pedidos/selector_local_pedido.dart';
import 'package:app_clientes/datos/modelos/local.dart';
import 'package:app_clientes/datos/repositorios/pedidos_repositorio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Local _local(
  String id,
  String nombre, {
  bool principal = false,
  bool enCobertura = true,
}) => Local(
  id: id,
  nombre: nombre,
  direccion: 'Dirección ficticia de $nombre',
  latitud: 13.7,
  longitud: -89.2,
  esPrincipal: principal,
  nombreZona: enCobertura ? 'Zona de prueba' : null,
);

Future<String?> _montar(
  WidgetTester tester,
  List<Local> locales, {
  String? seleccionado,
  bool mostrarError = false,
}) async {
  String? elegido;
  await tester.pumpWidget(
    MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: SelectorLocalPedido(
            locales: locales,
            seleccionado: seleccionado,
            mostrarError: mostrarError,
            alCambiar: (id) => elegido = id,
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return elegido;
}

void main() {
  final principal = _local('l1', 'Local principal', principal: true);
  final norte = _local('l2', 'Sucursal Norte');

  group('resolverLocalDelPedido', () {
    test('sin locales no hay local que enviar', () {
      expect(resolverLocalDelPedido(const [], null), isNull);
      expect(requiereElegirLocal(const []), isFalse);
    });

    test('con un solo local se usa ese sin preguntar', () {
      expect(resolverLocalDelPedido([principal], null), 'l1');
      expect(requiereElegirLocal([principal]), isFalse);
    });

    test('con varios locales no se elige ninguno por defecto', () {
      expect(resolverLocalDelPedido([principal, norte], null), isNull);
      expect(requiereElegirLocal([principal, norte]), isTrue);
    });

    test('con varios locales devuelve el elegido', () {
      expect(resolverLocalDelPedido([principal, norte], 'l2'), 'l2');
    });

    test('descarta una elección que ya no existe', () {
      expect(resolverLocalDelPedido([principal, norte], 'borrado'), isNull);
    });
  });

  group('SelectorLocalPedido', () {
    testWidgets('con un solo local no se muestra', (tester) async {
      await _montar(tester, [principal]);
      expect(find.text('¿DE QUÉ LOCAL SALE?'), findsNothing);
    });

    testWidgets('con varios locales los lista y marca el principal', (
      tester,
    ) async {
      await _montar(tester, [principal, norte]);
      expect(find.text('¿DE QUÉ LOCAL SALE?'), findsOneWidget);
      expect(find.text('Local principal · Principal'), findsOneWidget);
      expect(find.text('Sucursal Norte'), findsOneWidget);
      expect(find.byIcon(Icons.radio_button_checked), findsNothing);
    });

    testWidgets('al tocar un local avisa con su id', (tester) async {
      String? elegido;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SelectorLocalPedido(
              locales: [principal, norte],
              seleccionado: null,
              alCambiar: (id) => elegido = id,
            ),
          ),
        ),
      );
      await tester.tap(find.text('Sucursal Norte'));
      expect(elegido, 'l2');
    });

    testWidgets('muestra el elegido y el error de selección obligatoria', (
      tester,
    ) async {
      await _montar(tester, [principal, norte], seleccionado: 'l2');
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget);

      await _montar(tester, [principal, norte], mostrarError: true);
      expect(
        find.text('Elige el local donde el repartidor recogerá el paquete.'),
        findsOneWidget,
      );
    });

    testWidgets('un local fuera de cobertura no se puede elegir', (
      tester,
    ) async {
      String? elegido;
      final lejos = _local('l3', 'Sucursal Lejana', enCobertura: false);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SelectorLocalPedido(
              locales: [principal, lejos],
              seleccionado: null,
              alCambiar: (id) => elegido = id,
            ),
          ),
        ),
      );
      expect(find.text('Fuera de la zona de cobertura'), findsOneWidget);
      await tester.tap(find.text('Sucursal Lejana'));
      expect(elegido, isNull);
    });
  });

  group('modelos', () {
    test('Local.desdeJson lee la zona y tolera campos ausentes', () {
      final local = Local.desdeJson({
        'id': 'l1',
        'nombre': 'Sucursal Norte',
        'direccion': 'Dirección ficticia',
        'latitud': 13.7,
        'longitud': -89,
        'esPrincipal': true,
        'zona': {'id': 'z', 'codigo': 'Z', 'nombre': 'Zona de prueba'},
      });
      expect(local.esPrincipal, isTrue);
      expect(local.longitud, -89.0);
      expect(local.enCobertura, isTrue);
      expect(Local.desdeJson({'id': 'l2', 'zona': null}).enCobertura, isFalse);
    });

    test('ContextoVendedor lee los locales y tolera un backend anterior', () {
      final nuevo = ContextoVendedor.desdeJson({
        'tieneUbicacion': true,
        'locales': [
          {'id': 'l1', 'nombre': 'Local principal', 'esPrincipal': true},
          {'id': 'l2', 'nombre': 'Sucursal Norte'},
        ],
      });
      expect(nuevo.locales.map((l) => l.id), ['l1', 'l2']);
      final viejo = ContextoVendedor.desdeJson({'tieneUbicacion': true});
      expect(viejo.locales, isEmpty);
    });

    test('el pedido envía localId solo cuando existe', () {
      CrearPedidoEntrada entrada(String? localId) => CrearPedidoEntrada(
        nombreCliente: 'Persona Ficticia',
        telefonoCliente: '20000001',
        localId: localId,
        direccionOrigen: 'Origen',
        latitudOrigen: 13.7,
        longitudOrigen: -89.2,
        direccionDestino: 'Destino',
        metodoPago: 'PREPAGADO',
        programadoPara: DateTime(2026, 12, 9),
      );
      expect(entrada('l2').aCamposMultipart()['localId'], 'l2');
      expect(entrada(null).aCamposMultipart().containsKey('localId'), isFalse);
    });
  });
}
