import 'dart:async';

import 'package:app_clientes/caracteristicas/inicio/aviso_cuenta_bancaria.dart';
import 'package:app_clientes/caracteristicas/perfil/cuentas_bancarias/cuentas_bancarias_controlador.dart';
import 'package:app_clientes/datos/modelos/cuenta_bancaria.dart';
import 'package:app_clientes/datos/repositorios/cuentas_bancarias_repositorio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';

const _titulo = 'Agrega tu cuenta bancaria';
const _boton = 'Agregar cuenta bancaria';

CuentaBancaria _cuenta() => CuentaBancaria(
  id: 'c1',
  banco: Banco(id: 'b1', codigo: 'FICTICIO', nombre: 'Banco Ficticio'),
  tipoCuenta: TipoCuentaBancaria.values.first,
  numeroCuenta: '00000000',
  esPrincipal: true,
);

/// Repositorio falso: devuelve lo que haya en [cuentas] o falla si [falla].
class _RepoFalso implements CuentasBancariasRepositorio {
  _RepoFalso({List<CuentaBancaria>? cuentas, this.falla = false, this.espera})
    : cuentas = cuentas ?? [];

  List<CuentaBancaria> cuentas;
  final bool falla;
  final Completer<void>? espera;

  @override
  Future<List<CuentaBancaria>> listar() async {
    if (espera != null) await espera!.future;
    if (falla) throw Exception('sin conexión');
    return cuentas;
  }

  @override
  Future<List<Banco>> listarBancos() async => [];

  @override
  Future<CuentaBancaria> crear(CrearCuentaBancariaEntrada entrada) async =>
      throw UnimplementedError();

  @override
  Future<CuentaBancaria> actualizar(
    String id,
    ActualizarCuentaBancariaEntrada entrada,
  ) async => throw UnimplementedError();

  @override
  Future<void> eliminar(String id) async {}
}

Widget _envolver(_RepoFalso repo, {ProviderContainer? contenedor}) {
  final enrutador = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) => const Scaffold(body: AvisoCuentaBancaria()),
      ),
      GoRoute(
        path: rutaNuevaCuentaBancaria,
        builder: (_, _) =>
            const Scaffold(body: Text('FORMULARIO NUEVA CUENTA')),
      ),
    ],
  );
  final app = MaterialApp.router(routerConfig: enrutador);
  if (contenedor != null) {
    return UncontrolledProviderScope(container: contenedor, child: app);
  }
  return ProviderScope(
    overrides: [cuentasBancariasRepositorioProvider.overrideWithValue(repo)],
    child: app,
  );
}

void main() {
  testWidgets('muestra el aviso con su botón si no hay cuentas', (
    tester,
  ) async {
    await tester.pumpWidget(_envolver(_RepoFalso()));
    await tester.pumpAndSettle();

    expect(find.text(_titulo), findsOneWidget);
    expect(find.text(_boton), findsOneWidget);
  });

  testWidgets('no muestra nada si ya hay una cuenta', (tester) async {
    await tester.pumpWidget(_envolver(_RepoFalso(cuentas: [_cuenta()])));
    await tester.pumpAndSettle();

    expect(find.text(_titulo), findsNothing);
    expect(find.text(_boton), findsNothing);
  });

  testWidgets('no muestra nada mientras carga', (tester) async {
    final espera = Completer<void>();
    await tester.pumpWidget(_envolver(_RepoFalso(espera: espera)));
    await tester.pump();

    expect(find.text(_titulo), findsNothing);

    espera.complete();
    await tester.pumpAndSettle();
    expect(find.text(_titulo), findsOneWidget);
  });

  testWidgets('no da una alarma falsa si la consulta falla', (tester) async {
    await tester.pumpWidget(_envolver(_RepoFalso(falla: true)));
    await tester.pumpAndSettle();

    expect(find.text(_titulo), findsNothing);
  });

  testWidgets('el botón lleva al formulario de nueva cuenta', (tester) async {
    await tester.pumpWidget(_envolver(_RepoFalso()));
    await tester.pumpAndSettle();

    await tester.tap(find.text(_boton));
    await tester.pumpAndSettle();

    expect(find.text('FORMULARIO NUEVA CUENTA'), findsOneWidget);
  });

  testWidgets('desaparece al registrar una cuenta', (tester) async {
    final repo = _RepoFalso();
    final contenedor = ProviderContainer(
      overrides: [cuentasBancariasRepositorioProvider.overrideWithValue(repo)],
    );
    addTearDown(contenedor.dispose);

    await tester.pumpWidget(_envolver(repo, contenedor: contenedor));
    await tester.pumpAndSettle();
    expect(find.text(_titulo), findsOneWidget);

    // Lo mismo que hace el formulario al guardar: la cuenta existe en el
    // backend y se invalida el proveedor.
    repo.cuentas = [_cuenta()];
    contenedor.invalidate(cuentasBancariasProvider);
    await tester.pumpAndSettle();

    expect(find.text(_titulo), findsNothing);
  });
}
