import 'dart:async';

import 'package:app_clientes/caracteristicas/inicio/aviso_coordinacion_whatsapp.dart';
import 'package:app_clientes/caracteristicas/perfil/coordinacion_whatsapp/coordinacion_whatsapp_controlador.dart';
import 'package:app_clientes/caracteristicas/perfil/coordinacion_whatsapp/coordinacion_whatsapp_pantalla.dart';
import 'package:app_clientes/datos/modelos/consentimiento_whatsapp.dart';
import 'package:app_clientes/datos/repositorios/consentimiento_whatsapp_repositorio.dart';
import 'package:app_clientes/nucleo/almacenamiento/almacenamiento_seguro.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

const _texto =
    'Activa la coordinación de entrega por WhatsApp para que confirmemos con '
    'tus clientes antes de entregar.';
const _descartar = 'No volver a mostrar';

const _inactivo = ConsentimientoWhatsapp(autorizado: false);
final _activo = ConsentimientoWhatsapp(
  autorizado: true,
  autorizadoEn: DateTime.parse('2026-12-09T18:00:00.000Z'),
);

/// Repositorio falso: devuelve [actual], o falla si [falla], y cuenta las
/// consultas que recibe.
class _RepoFalso implements ConsentimientoWhatsappRepositorio {
  _RepoFalso(this.actual, {this.falla = false, this.espera});

  ConsentimientoWhatsapp actual;
  final bool falla;
  final Completer<void>? espera;
  var consultas = 0;

  @override
  Future<ConsentimientoWhatsapp> obtener() async {
    consultas++;
    if (espera != null) await espera!.future;
    if (falla) throw Exception('sin conexión');
    return actual;
  }

  @override
  Future<ConsentimientoWhatsapp> cambiar({required bool autorizado}) async {
    return actual = autorizado ? _activo : _inactivo;
  }
}

List<Override> _sustitutos(_RepoFalso repo, {required bool esVendedor}) => [
  consentimientoWhatsappRepositorioProvider.overrideWithValue(repo),
  sesionEsDeVendedorProvider.overrideWith((ref) => esVendedor),
];

Widget _app() {
  final enrutador = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => const Scaffold(body: AvisoCoordinacionWhatsapp()),
      ),
      GoRoute(
        path: rutaCoordinacionWhatsapp,
        builder: (_, _) =>
            const Scaffold(body: Text('PANTALLA COORDINACION WHATSAPP')),
      ),
    ],
  );
  return MaterialApp.router(routerConfig: enrutador);
}

/// Cada llamada monta la app desde cero, como al volver a abrirla.
Widget _envolver(_RepoFalso repo, {bool esVendedor = true}) {
  return ProviderScope(
    key: UniqueKey(),
    overrides: _sustitutos(repo, esVendedor: esVendedor),
    child: _app(),
  );
}

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  testWidgets('invita a activarla al vendedor que no ha declarado', (
    tester,
  ) async {
    await tester.pumpWidget(_envolver(_RepoFalso(_inactivo)));
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsOneWidget);
    expect(find.text('Activar'), findsOneWidget);
  });

  testWidgets('no aparece si el vendedor ya declaró', (tester) async {
    await tester.pumpWidget(_envolver(_RepoFalso(_activo)));
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsNothing);
  });

  testWidgets('con otro rol no aparece ni se consulta al backend', (
    tester,
  ) async {
    final repo = _RepoFalso(_inactivo);
    await tester.pumpWidget(_envolver(repo, esVendedor: false));
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsNothing);
    expect(repo.consultas, 0);
  });

  testWidgets('no aparece mientras la consulta carga', (tester) async {
    final espera = Completer<void>();
    await tester.pumpWidget(_envolver(_RepoFalso(_inactivo, espera: espera)));
    await tester.pump();
    await tester.pump();

    expect(find.text(_texto), findsNothing);

    espera.complete();
    await tester.pumpAndSettle();
    expect(find.text(_texto), findsOneWidget);
  });

  testWidgets('no aparece si la consulta falla', (tester) async {
    await tester.pumpWidget(_envolver(_RepoFalso(_inactivo, falla: true)));
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsNothing);
  });

  testWidgets('«Activar» lleva a la pantalla de la declaración', (
    tester,
  ) async {
    await tester.pumpWidget(_envolver(_RepoFalso(_inactivo)));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Activar'));
    await tester.pumpAndSettle();

    expect(find.text('PANTALLA COORDINACION WHATSAPP'), findsOneWidget);
  });

  testWidgets('al descartarlo no vuelve a aparecer en este teléfono', (
    tester,
  ) async {
    final repo = _RepoFalso(_inactivo);
    await tester.pumpWidget(_envolver(repo));
    await tester.pumpAndSettle();
    expect(find.text(_texto), findsOneWidget);

    await tester.tap(find.byTooltip(_descartar));
    await tester.pumpAndSettle();
    expect(find.text(_texto), findsNothing);

    // Se vuelve a abrir la app: el vendedor sigue sin declarar, pero el
    // descarte quedó guardado en el teléfono.
    await tester.pumpWidget(_envolver(repo));
    await tester.pumpAndSettle();
    expect(find.text(_texto), findsNothing);

    final contenedor = ProviderContainer();
    addTearDown(contenedor.dispose);
    expect(
      await contenedor
          .read(almacenamientoSeguroProvider)
          .avisoCoordinacionWhatsappDescartado(),
      isTrue,
    );
  });

  testWidgets('sin descartarlo sigue apareciendo al volver a abrir', (
    tester,
  ) async {
    final repo = _RepoFalso(_inactivo);
    await tester.pumpWidget(_envolver(repo));
    await tester.pumpAndSettle();
    await tester.pumpWidget(_envolver(repo));
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsOneWidget);
  });

  testWidgets('desaparece solo cuando el vendedor declara', (tester) async {
    final repo = _RepoFalso(_inactivo);
    final contenedor = ProviderContainer(
      overrides: _sustitutos(repo, esVendedor: true),
    );
    addTearDown(contenedor.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(container: contenedor, child: _app()),
    );
    await tester.pumpAndSettle();
    expect(find.text(_texto), findsOneWidget);

    // Lo mismo que hace la pantalla al confirmar «Declarar y activar».
    await contenedor
        .read(consentimientoWhatsappProvider.notifier)
        .cambiar(true);
    await tester.pumpAndSettle();

    expect(find.text(_texto), findsNothing);
  });
}
