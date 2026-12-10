import 'package:app_clientes/nucleo/enrutador/boton_atras_android.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

/// Pantalla mínima con un botón que abre un diálogo, como «Eliminar cuenta».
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

/// Misma forma que el enrutador de la app: pestañas con navegador propio.
GoRouter _enrutador() => GoRouter(
  initialLocation: '/inicio',
  routes: [
    StatefulShellRoute.indexedStack(
      builder: (_, _, shell) => Scaffold(
        body: shell,
        // Como la barra inferior: cambia de pestaña conservando su historial.
        bottomNavigationBar: Row(
          children: [
            TextButton(
              onPressed: () => shell.goBranch(0),
              child: const Text('Ir a Inicio'),
            ),
            TextButton(
              onPressed: () => shell.goBranch(1),
              child: const Text('Ir a Perfil'),
            ),
          ],
        ),
      ),
      branches: [
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/inicio',
              builder: (_, _) => const _PantallaConDialogo('Inicio'),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: '/perfil',
              builder: (_, _) => const Scaffold(body: Text('Perfil')),
              routes: [
                GoRoute(
                  path: 'cuentas',
                  builder: (_, _) => const _PantallaConDialogo('Cuentas'),
                ),
              ],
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
    final enrutador = _enrutador();
    addTearDown(enrutador.dispose);
    await tester.pumpWidget(
      MaterialApp.router(
        routerConfig: enrutador,
        onNavigationNotification: avisarAtrasAAndroid(enrutador),
      ),
    );
    await tester.pumpAndSettle();
    return enrutador;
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

  group('botón atrás de Android con pestañas', () {
    setUp(() => debugDefaultTargetPlatformOverride = TargetPlatform.android);

    testWidgets(
      'tras cerrar un diálogo en una pantalla interior, atrás sigue siendo de la app',
      (tester) async {
        final enrutador = await montar(tester);
        enrutador.go('/perfil/cuentas');
        await tester.pumpAndSettle();
        expect(find.text('Cuentas'), findsOneWidget);
        expect(avisos.last, isTrue);

        await abrirYCancelarDialogo(tester);

        // El fallo: aquí Flutter avisaba `false` y Android cerraba la app.
        expect(avisos.last, isTrue);

        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(find.text('Perfil'), findsOneWidget);
        expect(find.text('Cuentas'), findsNothing);
        debugDefaultTargetPlatformOverride = null;
      },
    );

    testWidgets(
      'en la pantalla raíz de una pestaña, atrás se deja al sistema',
      (tester) async {
        await montar(tester);
        expect(find.text('Inicio'), findsOneWidget);

        await abrirYCancelarDialogo(tester);

        expect(avisos.last, isFalse);
        debugDefaultTargetPlatformOverride = null;
      },
    );

    testWidgets(
      'al volver a una pestaña que quedó en una pantalla interior, atrás es de la app',
      (tester) async {
        final enrutador = await montar(tester);
        enrutador.go('/perfil/cuentas');
        await tester.pumpAndSettle();

        await tester.tap(find.text('Ir a Inicio'));
        await tester.pumpAndSettle();
        await abrirYCancelarDialogo(tester);
        expect(avisos.last, isFalse, reason: 'Inicio es raíz de su pestaña');

        // Cambiar de pestaña no mueve ningún navegador: nadie avisa a Flutter.
        await tester.tap(find.text('Ir a Perfil'));
        await tester.pumpAndSettle();
        expect(find.text('Cuentas'), findsOneWidget);

        expect(avisos.last, isTrue);
        debugDefaultTargetPlatformOverride = null;
      },
    );

    testWidgets('al volver a la raíz de la pestaña se devuelve al sistema', (
      tester,
    ) async {
      final enrutador = await montar(tester);
      enrutador.go('/perfil/cuentas');
      await tester.pumpAndSettle();
      expect(avisos.last, isTrue);

      enrutador.pop();
      await tester.pumpAndSettle();

      expect(find.text('Perfil'), findsOneWidget);
      expect(avisos.last, isFalse);
      debugDefaultTargetPlatformOverride = null;
    });
  });
}
