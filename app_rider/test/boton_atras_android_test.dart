import 'package:app_rider/core/router/boton_atras_android.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

/// Pantalla mínima con un botón que abre un diálogo, como «Marcar como fallida».
class _PantallaConDialogo extends StatelessWidget {
  const _PantallaConDialogo(this.titulo);
  final String titulo;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(titulo)),
      body: TextButton(
        onPressed: () => showDialog<void>(
          context: context,
          builder: (dialogo) => AlertDialog(
            title: const Text('¿Eliminar?'),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(dialogo).pop(),
                child: const Text('Cancelar'),
              ),
            ],
          ),
        ),
        child: const Text('Abrir diálogo'),
      ),
    );
  }
}

/// Misma forma que el router de la app: lista y detalle dentro de un `ShellRoute`.
GoRouter _router() => GoRouter(
  initialLocation: '/entregas',
  routes: [
    ShellRoute(
      builder: (_, _, hijo) => Scaffold(body: hijo),
      routes: [
        GoRoute(
          path: '/entregas',
          builder: (_, _) => const _PantallaConDialogo('Entregas'),
          routes: [
            GoRoute(
              path: 'detalle',
              builder: (_, _) => const _PantallaConDialogo('Detalle'),
            ),
          ],
        ),
      ],
    ),
  ],
);

void main() {
  /// Lo último que la app le dijo a Android: `true` = «atrás lo atiendo yo».
  late List<bool> avisos;

  Future<GoRouter> montar(WidgetTester tester) async {
    avisos = [];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (llamada) async {
        if (llamada.method == 'SystemNavigator.setFrameworkHandlesBack') {
          avisos.add(llamada.arguments as bool);
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      ),
    );
    // Sin ciclo de vida activo no se avisa a la plataforma.
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final router = _router();
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(
        routerConfig: router,
        onNavigationNotification: avisarAtrasAAndroid(router),
      ),
    );
    await tester.pumpAndSettle();
    return router;
  }

  Future<void> abrirYCancelarDialogo(WidgetTester tester) async {
    await tester.tap(find.text('Abrir diálogo'));
    await tester.pumpAndSettle();
    expect(find.text('¿Eliminar?'), findsOneWidget);
    expect(
      avisos.last,
      isTrue,
      reason: 'con el diálogo abierto, atrás lo cierra',
    );
    await tester.tap(find.text('Cancelar'));
    await tester.pumpAndSettle();
    expect(find.text('¿Eliminar?'), findsNothing);
  }

  group('botón atrás de Android con barra de pestañas', () {
    setUp(() => debugDefaultTargetPlatformOverride = TargetPlatform.android);

    testWidgets(
      'tras cerrar un diálogo en el detalle, atrás sigue siendo de la app',
      (tester) async {
        final router = await montar(tester);
        router.go('/entregas/detalle');
        await tester.pumpAndSettle();
        expect(find.text('Detalle'), findsOneWidget);
        expect(avisos.last, isTrue);

        await abrirYCancelarDialogo(tester);

        // El fallo: aquí Flutter avisaba `false` y Android cerraba la app.
        expect(avisos.last, isTrue);

        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(find.text('Entregas'), findsOneWidget);
        expect(find.text('Detalle'), findsNothing);
        debugDefaultTargetPlatformOverride = null;
      },
    );

    testWidgets('en la lista, atrás se deja al sistema', (tester) async {
      await montar(tester);
      expect(find.text('Entregas'), findsOneWidget);

      await abrirYCancelarDialogo(tester);

      expect(avisos.last, isFalse);
      debugDefaultTargetPlatformOverride = null;
    });
  });
}
