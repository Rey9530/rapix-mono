import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/features/entregas/pantalla_detalle_entrega.dart';
import 'package:app_rider/features/recogidas/pantalla_detalle_recogida.dart';
import 'package:app_rider/features/recogidas/proveedor_recogidas.dart';
import 'package:app_rider/widgets/aviso_reprogramacion.dart';
import 'package:app_rider/widgets/secciones_detalle_pedido.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

Pedido _pedido({
  EstadoPedido estado = EstadoPedido.EN_REPARTO,
  bool noEntregarHoy = false,
  String? entregaReprogramadaPara,
  String? franjaEntrega,
  String? notasCambioEntrega,
  bool? entregaConfirmada,
  String? notaRider,
}) => Pedido(
  id: 'p1',
  codigoSeguimiento: 'RPX-PRUEBA-1',
  estado: estado,
  nombreCliente: 'Cliente de Prueba',
  direccionOrigen: 'Origen ficticio',
  direccionDestino: 'Destino ficticio',
  noEntregarHoy: noEntregarHoy,
  entregaReprogramadaPara: entregaReprogramadaPara,
  franjaEntrega: franjaEntrega,
  notasCambioEntrega: notasCambioEntrega,
  entregaConfirmada: entregaConfirmada,
  notaRider: notaRider,
);

/// Monta la pantalla de detalle que corresponde a [ruta] con el enrutador,
/// igual que en la app (`/inicio/entregas/:id` o `/inicio/en-curso/:id`).
Future<void> _montar(WidgetTester tester, String ruta, Pedido pedido) async {
  tester.view.physicalSize = const Size(1080, 4800);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);

  final enrutador = GoRouter(
    initialLocation: ruta,
    routes: [
      GoRoute(
        path: '/inicio/entregas/:pedidoId',
        builder: (context, state) => PantallaDetalleEntrega(
          pedidoId: state.pathParameters['pedidoId']!,
        ),
      ),
      for (final lista in ['recogidas', 'en-curso'])
        GoRoute(
          path: '/inicio/$lista/:pedidoId',
          builder: (context, state) => PantallaDetalleRecogida(
            pedidoId: state.pathParameters['pedidoId']!,
          ),
        ),
    ],
  );
  addTearDown(enrutador.dispose);

  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        pedidoPorIdProveedor.overrideWith((ref, id) async => pedido),
      ],
      child: MaterialApp.router(routerConfig: enrutador),
    ),
  );
  await tester.pumpAndSettle();
}

/// El botón (de cualquier variante) que contiene [texto].
ButtonStyleButton _boton(WidgetTester tester, String texto) =>
    tester.widget<ButtonStyleButton>(
      find
          .ancestor(
            of: find.text(texto),
            matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
          )
          .first,
    );

final _reprogramado = _pedido(
  noEntregarHoy: true,
  entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
  franjaEntrega: 'TARDE',
  notasCambioEntrega: 'Hoy trabaja hasta tarde.',
  entregaConfirmada: false,
  notaRider: 'Coordinación pendiente con un agente; llama antes de ir',
);

void main() {
  group('PantallaDetalleEntrega', () {
    testWidgets('reprogramado: aviso rojo arriba de todo, notas del cambio y '
        'nota para la entrega', (tester) async {
      await _montar(tester, '/inicio/entregas/p1', _reprogramado);

      expect(find.text('NO ENTREGAR HOY'), findsOneWidget);
      expect(
        find.text('Reprogramado para viernes 11 de diciembre por la tarde'),
        findsOneWidget,
      );
      expect(find.text('Notas del cambio'), findsOneWidget);
      expect(find.text('Hoy trabaja hasta tarde.'), findsOneWidget);
      expect(find.text('Nota para la entrega'), findsOneWidget);
      expect(
        find.text('Coordinación pendiente con un agente; llama antes de ir'),
        findsOneWidget,
      );

      // El aviso va antes que la cabecera y que el resto del detalle.
      final yAviso = tester.getTopLeft(find.text('NO ENTREGAR HOY')).dy;
      expect(
        yAviso,
        lessThan(tester.getTopLeft(find.byType(CabeceraPedido)).dy),
      );
      expect(
        tester.getTopLeft(find.text('Notas del cambio')).dy,
        lessThan(tester.getTopLeft(find.byType(CabeceraPedido)).dy),
      );
    });

    testWidgets('el aviso es informativo: los botones siguen activos', (
      tester,
    ) async {
      await _montar(tester, '/inicio/entregas/p1', _reprogramado);

      expect(_boton(tester, 'Confirmar entrega').onPressed, isNotNull);
      expect(_boton(tester, 'Marcar como fallida').onPressed, isNotNull);
    });

    testWidgets('ya llegó el día acordado: aviso informativo, sin rojo', (
      tester,
    ) async {
      await _montar(
        tester,
        '/inicio/entregas/p1',
        _pedido(
          entregaReprogramadaPara: '2026-12-08T00:00:00.000Z',
          franjaEntrega: 'MANANA',
        ),
      );

      expect(find.text('NO ENTREGAR HOY'), findsNothing);
      expect(find.textContaining('Entrega acordada para'), findsOneWidget);
    });

    testWidgets('sin coordinación: no aparece nada de esto', (tester) async {
      await _montar(tester, '/inicio/entregas/p1', _pedido());

      expect(find.text('NO ENTREGAR HOY'), findsNothing);
      expect(find.textContaining('Entrega acordada'), findsNothing);
      expect(find.byType(TarjetaNotasCambioEntrega), findsNothing);
      expect(find.byType(TarjetaNotaEntrega), findsNothing);
      expect(find.text('RPX-PRUEBA-1'), findsOneWidget);
    });

    testWidgets('muestra la nota del bot aunque no haya reprogramación', (
      tester,
    ) async {
      await _montar(
        tester,
        '/inicio/entregas/p1',
        _pedido(
          entregaConfirmada: true,
          notaRider: 'Confirmó por WhatsApp que puede recibir hoy',
        ),
      );

      expect(find.text('Nota para la entrega'), findsOneWidget);
      expect(
        find.text('Confirmó por WhatsApp que puede recibir hoy'),
        findsOneWidget,
      );
    });
  });

  group('PantallaDetalleRecogida (pedido en curso)', () {
    testWidgets('reprogramado en tránsito: aviso rojo y el paso siguiente '
        'sigue disponible', (tester) async {
      await _montar(
        tester,
        '/inicio/en-curso/p1',
        _reprogramado.copyWith(estado: EstadoPedido.EN_TRANSITO),
      );

      expect(find.text('NO ENTREGAR HOY'), findsOneWidget);
      expect(find.text('Notas del cambio'), findsOneWidget);
      expect(find.text('Nota para la entrega'), findsOneWidget);
      expect(_boton(tester, 'Llegué al punto').onPressed, isNotNull);
    });

    testWidgets('reprogramado en el punto de intercambio: se puede tomar '
        'para entregar', (tester) async {
      await _montar(
        tester,
        '/inicio/en-curso/p1',
        _reprogramado.copyWith(estado: EstadoPedido.EN_PUNTO_INTERCAMBIO),
      );

      expect(find.text('NO ENTREGAR HOY'), findsOneWidget);
      expect(_boton(tester, 'Tomar para entregar').onPressed, isNotNull);
    });

    testWidgets('la notificación abre este detalle (/inicio/recogidas/:id) y '
        'el aviso se ve', (tester) async {
      await _montar(tester, '/inicio/recogidas/p1', _reprogramado);

      expect(find.text('NO ENTREGAR HOY'), findsOneWidget);
    });
  });
}
