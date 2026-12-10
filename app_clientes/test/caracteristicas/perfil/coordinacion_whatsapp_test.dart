import 'dart:async';

import 'package:app_clientes/caracteristicas/perfil/coordinacion_whatsapp/coordinacion_whatsapp_controlador.dart';
import 'package:app_clientes/caracteristicas/perfil/coordinacion_whatsapp/coordinacion_whatsapp_pantalla.dart';
import 'package:app_clientes/datos/modelos/consentimiento_whatsapp.dart';
import 'package:app_clientes/datos/repositorios/consentimiento_whatsapp_repositorio.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

const _inactivo = ConsentimientoWhatsapp(autorizado: false);
const _textoInactivo = 'Inactivo: no escribimos a tus clientes';

// 21:30 del 9 de diciembre en El Salvador = 03:30 UTC del día 10.
final _activo = ConsentimientoWhatsapp(
  autorizado: true,
  autorizadoEn: DateTime.parse('2026-12-10T03:30:00.000Z'),
);
const _textoActivo = 'Activo desde el 9 de diciembre de 2026';

DioException _errorHttp(int estado, [Map<String, dynamic>? cuerpo]) {
  final opciones = RequestOptions(path: '/consentimiento');
  return DioException(
    requestOptions: opciones,
    response: Response<dynamic>(
      requestOptions: opciones,
      statusCode: estado,
      data: cuerpo,
    ),
  );
}

DioException _errorDeRed() => DioException(
  requestOptions: RequestOptions(path: '/consentimiento'),
  type: DioExceptionType.connectionError,
);

/// Repositorio falso: guarda la declaración en memoria. [fallaConsulta] hace
/// fallar la lectura y [cambio], si se da, decide cuándo y cómo termina el
/// siguiente cambio.
class _RepoFalso implements ConsentimientoWhatsappRepositorio {
  _RepoFalso(this.actual, {this.fallaConsulta = false, this.cambio});

  ConsentimientoWhatsapp actual;
  bool fallaConsulta;
  Completer<ConsentimientoWhatsapp>? cambio;
  final cambios = <bool>[];

  @override
  Future<ConsentimientoWhatsapp> obtener() async {
    if (fallaConsulta) throw _errorDeRed();
    return actual;
  }

  @override
  Future<ConsentimientoWhatsapp> cambiar({required bool autorizado}) async {
    cambios.add(autorizado);
    final pendiente = cambio;
    if (pendiente != null) return actual = await pendiente.future;
    return actual = autorizado ? _activo : _inactivo;
  }
}

Widget _envolver(_RepoFalso repo) {
  return ProviderScope(
    overrides: [
      consentimientoWhatsappRepositorioProvider.overrideWithValue(repo),
    ],
    child: const MaterialApp(home: CoordinacionWhatsappPantalla()),
  );
}

bool _interruptor(WidgetTester tester) =>
    tester.widget<Switch>(find.byType(Switch)).value;

void main() {
  setUpAll(() => initializeDateFormatting('es'));

  group('textoEstadoConsentimientoWhatsapp', () {
    test('sin declaración dice que no se escribe a nadie', () {
      expect(textoEstadoConsentimientoWhatsapp(_inactivo), _textoInactivo);
    });

    test('con declaración dice desde qué día, en hora de El Salvador', () {
      expect(textoEstadoConsentimientoWhatsapp(_activo), _textoActivo);
      expect(
        textoEstadoConsentimientoWhatsapp(
          ConsentimientoWhatsapp(
            autorizado: true,
            autorizadoEn: DateTime.parse('2026-12-09T15:00:00-06:00'),
          ),
        ),
        _textoActivo,
      );
    });

    test('una fecha de una declaración retirada no lo vuelve activo', () {
      expect(
        textoEstadoConsentimientoWhatsapp(
          ConsentimientoWhatsapp(
            autorizado: false,
            autorizadoEn: DateTime.parse('2026-12-09T18:00:00.000Z'),
          ),
        ),
        _textoInactivo,
      );
    });

    test('activo sin fecha no inventa una', () {
      expect(
        textoEstadoConsentimientoWhatsapp(
          const ConsentimientoWhatsapp(autorizado: true),
        ),
        'Activo',
      );
    });
  });

  group('debeMostrarAvisoCoordinacionWhatsapp', () {
    bool regla({
      bool esVendedor = true,
      bool descartado = false,
      ConsentimientoWhatsapp? consentimiento = _inactivo,
    }) {
      return debeMostrarAvisoCoordinacionWhatsapp(
        esVendedor: esVendedor,
        descartado: descartado,
        consentimiento: consentimiento,
      );
    }

    test('se muestra al vendedor que no ha declarado', () {
      expect(regla(), isTrue);
    });

    test('no se muestra si ya declaró', () {
      expect(regla(consentimiento: _activo), isFalse);
    });

    test('no se muestra si lo descartó en este teléfono', () {
      expect(regla(descartado: true), isFalse);
    });

    test('no se muestra a cuentas que no son de vendedor', () {
      expect(regla(esVendedor: false), isFalse);
    });

    test('no se muestra sin respuesta del backend (carga o fallo)', () {
      expect(regla(consentimiento: null), isFalse);
    });
  });

  group('formatearErrorConsentimientoWhatsapp', () {
    test('sin respuesta del servidor habla de la conexión', () {
      expect(
        formatearErrorConsentimientoWhatsapp(_errorDeRed()),
        contains('Revisa tu conexión'),
      );
    });

    test('traduce el código de la cuenta sin perfil de vendedor', () {
      expect(
        formatearErrorConsentimientoWhatsapp(
          _errorHttp(404, {'codigo': 'PERFIL_VENDEDOR_NO_ENCONTRADO'}),
        ),
        'Tu cuenta no tiene perfil de vendedor.',
      );
    });

    test('un 403 explica que es solo para vendedores', () {
      expect(
        formatearErrorConsentimientoWhatsapp(
          _errorHttp(403, {'message': 'Forbidden resource'}),
        ),
        contains('Solo las cuentas de vendedor'),
      );
    });

    test('cualquier otro fallo da un mensaje genérico en español', () {
      const generico =
          'No fue posible completar la operación. Intenta de nuevo.';
      expect(
        formatearErrorConsentimientoWhatsapp(
          _errorHttp(400, {
            'message': ['autorizado must be a boolean value'],
          }),
        ),
        generico,
      );
      expect(formatearErrorConsentimientoWhatsapp(_errorHttp(500)), generico);
      expect(
        formatearErrorConsentimientoWhatsapp(StateError('x')),
        'Ocurrió un error inesperado.',
      );
    });
  });

  group('CoordinacionWhatsappPantalla', () {
    testWidgets('muestra la explicación, la declaración y el estado', (
      tester,
    ) async {
      await tester.pumpWidget(_envolver(_RepoFalso(_inactivo)));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await tester.pumpAndSettle();

      expect(find.text(tituloCoordinacionWhatsapp), findsOneWidget);
      expect(find.text(explicacionCoordinacionWhatsapp), findsOneWidget);
      expect(find.text(declaracionConsentimientoWhatsapp), findsOneWidget);
      expect(find.text(_textoInactivo), findsOneWidget);
      expect(_interruptor(tester), isFalse);
    });

    testWidgets('con la declaración vigente dice desde cuándo', (tester) async {
      await tester.pumpWidget(_envolver(_RepoFalso(_activo)));
      await tester.pumpAndSettle();

      expect(find.text(_textoActivo), findsOneWidget);
      expect(_interruptor(tester), isTrue);
    });

    testWidgets('si la consulta falla muestra el error y deja reintentar', (
      tester,
    ) async {
      final repo = _RepoFalso(_inactivo, fallaConsulta: true);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      expect(find.textContaining('Revisa tu conexión'), findsOneWidget);
      expect(find.byType(Switch), findsNothing);

      repo.fallaConsulta = false;
      await tester.tap(find.text('Reintentar'));
      await tester.pumpAndSettle();

      expect(find.text(_textoInactivo), findsOneWidget);
      expect(_interruptor(tester), isFalse);
    });

    testWidgets('activar pide confirmación y «Cancelar» no cambia nada', (
      tester,
    ) async {
      final repo = _RepoFalso(_inactivo);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();

      // El diálogo repite la declaración y explica qué pasará.
      expect(find.text('«$declaracionConsentimientoWhatsapp»'), findsOneWidget);
      expect(
        find.textContaining('les escribirá por WhatsApp a los destinatarios'),
        findsOneWidget,
      );
      expect(find.text('Declarar y activar'), findsOneWidget);

      await tester.tap(find.text('Cancelar'));
      await tester.pumpAndSettle();

      expect(repo.cambios, isEmpty);
      expect(_interruptor(tester), isFalse);
      expect(find.text(_textoInactivo), findsOneWidget);
    });

    testWidgets('«Declarar y activar» guarda y muestra desde cuándo', (
      tester,
    ) async {
      final repo = _RepoFalso(_inactivo);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Declarar y activar'));
      await tester.pumpAndSettle();

      expect(repo.cambios, [true]);
      expect(_interruptor(tester), isTrue);
      expect(find.text(_textoActivo), findsOneWidget);
    });

    testWidgets(
      'si el cambio falla, el interruptor vuelve atrás y se ve el error',
      (tester) async {
        final cambio = Completer<ConsentimientoWhatsapp>();
        final repo = _RepoFalso(_inactivo, cambio: cambio);
        await tester.pumpWidget(_envolver(repo));
        await tester.pumpAndSettle();

        await tester.tap(find.byType(Switch));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Declarar y activar'));
        // El indicador de guardado gira sin fin: no se puede esperar a que
        // la pantalla se asiente mientras el cambio está en curso.
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 300));

        // Mientras se guarda, el interruptor muestra el valor pedido y no
        // admite otro toque.
        expect(_interruptor(tester), isTrue);
        expect(find.text('Guardando…'), findsOneWidget);
        expect(tester.widget<Switch>(find.byType(Switch)).onChanged, isNull);

        cambio.completeError(_errorDeRed());
        await tester.pumpAndSettle();

        expect(repo.cambios, [true]);
        expect(_interruptor(tester), isFalse);
        expect(find.text(_textoInactivo), findsOneWidget);
        expect(find.textContaining('No se guardó el cambio.'), findsOneWidget);
        expect(find.textContaining('Revisa tu conexión'), findsOneWidget);
      },
    );

    testWidgets('el error desaparece al conseguir guardar', (tester) async {
      final cambio = Completer<ConsentimientoWhatsapp>();
      final repo = _RepoFalso(_inactivo, cambio: cambio);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Declarar y activar'));
      await tester.pump();
      cambio.completeError(_errorHttp(500));
      await tester.pumpAndSettle();
      expect(find.textContaining('No se guardó el cambio.'), findsOneWidget);

      repo.cambio = null;
      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Declarar y activar'));
      await tester.pumpAndSettle();

      expect(repo.cambios, [true, true]);
      expect(find.textContaining('No se guardó el cambio.'), findsNothing);
      expect(find.text(_textoActivo), findsOneWidget);
    });

    testWidgets('desactivar pide una confirmación breve y lo retira', (
      tester,
    ) async {
      final repo = _RepoFalso(_activo);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();

      expect(
        find.text(
          'Rapix dejará de escribir por WhatsApp a los destinatarios de tus '
          'pedidos nuevos.',
        ),
        findsOneWidget,
      );
      expect(find.text('Declarar y activar'), findsNothing);

      await tester.tap(find.text('Desactivar'));
      await tester.pumpAndSettle();

      expect(repo.cambios, [false]);
      expect(_interruptor(tester), isFalse);
      expect(find.text(_textoInactivo), findsOneWidget);
    });

    testWidgets('cancelar la desactivación la deja activa', (tester) async {
      final repo = _RepoFalso(_activo);
      await tester.pumpWidget(_envolver(repo));
      await tester.pumpAndSettle();

      await tester.tap(find.byType(Switch));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancelar'));
      await tester.pumpAndSettle();

      expect(repo.cambios, isEmpty);
      expect(_interruptor(tester), isTrue);
      expect(find.text(_textoActivo), findsOneWidget);
    });
  });
}
