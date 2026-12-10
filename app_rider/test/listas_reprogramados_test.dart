import 'package:app_rider/core/proveedores_globales.dart';
import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/data/modelos/ruta_optimizada.dart';
import 'package:app_rider/data/repositorios/mapas_repositorio.dart';
import 'package:app_rider/features/en_curso/pantalla_lista_en_curso.dart';
import 'package:app_rider/features/en_curso/proveedor_en_curso.dart';
import 'package:app_rider/features/entregas/proveedor_entregas.dart';
import 'package:app_rider/features/entregas/widgets/vista_lista_entregas.dart';
import 'package:app_rider/features/recogidas/proveedor_recogidas.dart';
import 'package:app_rider/features/rutas/aviso_ruta.dart';
import 'package:app_rider/features/rutas/proveedor_ruta.dart';
import 'package:app_rider/features/rutas/ruta_del_dia.dart';
import 'package:app_rider/widgets/aviso_reprogramacion.dart';
import 'package:app_rider/widgets/tarjeta_pedido.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// Servicio de rutas falso: conserva el orden en que recibe las paradas.
class _MapasFalso implements MapasRepositorio {
  @override
  Future<RutaOptimizada> optimizarRuta(
    List<({double latitud, double longitud})> puntos,
  ) async {
    return RutaOptimizada(
      geometriaPolyline: '_xrrA~zl_P?_pR',
      distanciaMetros: 1000,
      duracionSegundos: 300,
      ordenWaypoints: [for (var i = 0; i < puntos.length; i++) i],
      aproximada: false,
    );
  }
}

Pedido _pedido(
  String id, {
  EstadoPedido estado = EstadoPedido.EN_REPARTO,
  bool reprogramado = false,
  double? lat = 13.70,
  double? lng = -89.20,
}) => Pedido(
  id: id,
  codigoSeguimiento: 'RPX-PRUEBA-$id',
  estado: estado,
  vendedorId: 'v1',
  nombreVendedor: 'Tienda de prueba',
  localId: 'l1',
  direccionDestino: 'Destino ficticio $id',
  latitudDestino: lat,
  longitudDestino: lng,
  noEntregarHoy: reprogramado,
  entregaReprogramadaPara: reprogramado ? '2026-12-11T00:00:00.000Z' : null,
  franjaEntrega: reprogramado ? 'TARDE' : null,
);

Future<void> _montar(
  WidgetTester tester,
  Widget hijo, {
  List<Pedido> entregas = const [],
  List<Pedido> enCurso = const [],
}) async {
  // Pantalla alta para que la lista construya todas sus filas.
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        mapasRepositorioProveedor.overrideWithValue(_MapasFalso()),
        entregasPendientesProveedor.overrideWith((ref) async => entregas),
        pedidosEnCursoProveedor.overrideWith((ref) async => enCurso),
        recogidasPendientesProveedor.overrideWith((ref) async => <Pedido>[]),
        posicionConocidaRiderProveedor.overrideWithValue(
          () async => (latitud: 13.69, longitud: -89.21),
        ),
      ],
      child: MaterialApp(home: Scaffold(body: hijo)),
    ),
  );
  await tester.pumpAndSettle();
}

/// Códigos de las tarjetas, de arriba abajo.
List<String> _codigosEnPantalla(WidgetTester tester) {
  final tarjetas = tester.widgetList<TarjetaPedido>(find.byType(TarjetaPedido));
  return [for (final t in tarjetas) t.pedido.codigoSeguimiento];
}

void main() {
  group('VistaListaEntregas', () {
    testWidgets('los reprogramados van al final, en su sección, con etiqueta '
        'roja y sin número de parada', (tester) async {
      await _montar(
        tester,
        const VistaListaEntregas(),
        entregas: [
          _pedido('a', reprogramado: true, lng: -89.19),
          _pedido('b', lng: -89.18),
          _pedido('c', lng: -89.17),
        ],
      );

      expect(_codigosEnPantalla(tester), [
        'RPX-PRUEBA-b',
        'RPX-PRUEBA-c',
        'RPX-PRUEBA-a',
      ]);
      expect(find.text('Reprogramados (1)'), findsOneWidget);
      expect(find.text('No entregar hoy · vie 11 dic'), findsOneWidget);

      // Solo las dos entregas de hoy tienen número de parada: 1 y 2.
      expect(find.byType(NumeroParada), findsNWidgets(2));
      final numeros = tester
          .widgetList<NumeroParada>(find.byType(NumeroParada))
          .map((n) => n.numero);
      expect(numeros, [1, 2]);

      // La cabecera queda entre las entregas de hoy y el reprogramado.
      final yCabecera = tester.getTopLeft(find.text('Reprogramados (1)')).dy;
      expect(
        tester.getTopLeft(find.text('RPX-PRUEBA-c')).dy,
        lessThan(yCabecera),
      );
      expect(
        tester.getTopLeft(find.text('RPX-PRUEBA-a')).dy,
        greaterThan(yCabecera),
      );
    });

    testWidgets('sin reprogramados no aparece la sección', (tester) async {
      await _montar(
        tester,
        const VistaListaEntregas(),
        entregas: [_pedido('a'), _pedido('b', lng: -89.18)],
      );

      expect(find.byType(CabeceraReprogramados), findsNothing);
      expect(find.textContaining('No entregar hoy'), findsNothing);
      expect(find.byType(NumeroParada), findsNWidgets(2));
    });

    testWidgets('«sin ubicación» y «reprogramados» son secciones distintas', (
      tester,
    ) async {
      await _montar(
        tester,
        const VistaListaEntregas(),
        entregas: [
          _pedido('r', reprogramado: true, lat: null, lng: null),
          _pedido('s', lat: null, lng: null),
          _pedido('a'),
        ],
      );

      expect(_codigosEnPantalla(tester), [
        'RPX-PRUEBA-a',
        'RPX-PRUEBA-s',
        'RPX-PRUEBA-r',
      ]);
      expect(find.text('Sin ubicación en el mapa'), findsOneWidget);
      expect(find.text('Reprogramados (1)'), findsOneWidget);
      expect(
        tester.getTopLeft(find.text('Sin ubicación en el mapa')).dy,
        lessThan(tester.getTopLeft(find.text('Reprogramados (1)')).dy),
      );
    });

    testWidgets('si todo está reprogramado solo queda esa sección', (
      tester,
    ) async {
      await _montar(
        tester,
        const VistaListaEntregas(),
        entregas: [
          _pedido('a', reprogramado: true),
          _pedido('b', reprogramado: true, lng: -89.18),
        ],
      );

      expect(find.text('Reprogramados (2)'), findsOneWidget);
      expect(find.byType(NumeroParada), findsNothing);
      expect(find.text('Sin ubicación en el mapa'), findsNothing);
      expect(find.byType(TarjetaPedido), findsNWidgets(2));
    });
  });

  group('PantallaListaEnCurso', () {
    testWidgets('los reprogramados salen del grupo de la tienda y van al '
        'final', (tester) async {
      await _montar(
        tester,
        const PantallaListaEnCurso(),
        enCurso: [
          _pedido('a', estado: EstadoPedido.EN_TRANSITO, reprogramado: true),
          _pedido('b', estado: EstadoPedido.EN_TRANSITO),
          _pedido('c', estado: EstadoPedido.RECOGIDO),
        ],
      );

      expect(find.text('Tienda de prueba (2)'), findsOneWidget);
      expect(find.text('Reprogramados (1)'), findsOneWidget);
      expect(_codigosEnPantalla(tester), [
        'RPX-PRUEBA-b',
        'RPX-PRUEBA-c',
        'RPX-PRUEBA-a',
      ]);
      expect(find.text('No entregar hoy · vie 11 dic'), findsOneWidget);
    });

    testWidgets('un reprogramado se puede seguir seleccionando para moverlo '
        'de estado', (tester) async {
      await _montar(
        tester,
        const PantallaListaEnCurso(),
        enCurso: [
          _pedido('a', estado: EstadoPedido.EN_TRANSITO, reprogramado: true),
          _pedido('b', estado: EstadoPedido.EN_TRANSITO),
        ],
      );

      await tester.longPress(find.text('RPX-PRUEBA-a'));
      await tester.pumpAndSettle();

      expect(find.text('1 seleccionado'), findsOneWidget);
      // La acción en bloque que toca en ese estado sigue disponible.
      final boton = tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Llegué al intercambio'),
      );
      expect(boton.onPressed, isNotNull);
    });

    testWidgets('sin reprogramados no aparece la sección', (tester) async {
      await _montar(
        tester,
        const PantallaListaEnCurso(),
        enCurso: [_pedido('b', estado: EstadoPedido.EN_TRANSITO)],
      );

      expect(find.byType(CabeceraReprogramados), findsNothing);
    });
  });

  group('AvisoRuta', () {
    Future<void> montarAviso(WidgetTester tester, RutaDelDia ruta) =>
        tester.pumpWidget(
          MaterialApp(home: Scaffold(body: AvisoRuta(ruta: ruta))),
        );

    testWidgets('cuenta aparte los reprogramados', (tester) async {
      await montarAviso(
        tester,
        RutaDelDia(
          paradas: const [],
          trazado: const [],
          reprogramados: [
            _pedido('a', reprogramado: true),
            _pedido('b', reprogramado: true),
          ],
        ),
      );
      expect(
        find.textContaining('2 reprogramados: no se entregan hoy'),
        findsOneWidget,
      );
    });

    testWidgets('uno solo, en singular', (tester) async {
      await montarAviso(
        tester,
        RutaDelDia(
          paradas: const [],
          trazado: const [],
          reprogramados: [_pedido('a', reprogramado: true)],
        ),
      );
      expect(
        find.textContaining('1 reprogramado: no se entrega hoy'),
        findsOneWidget,
      );
    });

    testWidgets('sin reprogramados no dice nada', (tester) async {
      await montarAviso(tester, RutaDelDia.vacia);
      expect(find.textContaining('reprogramado'), findsNothing);
    });
  });
}
