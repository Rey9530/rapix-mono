import 'package:app_clientes/caracteristicas/pedidos/escaneo_vineta/escaneo_vineta.dart';
import 'package:app_clientes/caracteristicas/pedidos/escaneo_vineta/tarjeta_escanear_vineta.dart';
import 'package:app_clientes/caracteristicas/pedidos/escaneo_vineta/tutorial_escaneo_vineta.dart';
import 'package:app_clientes/datos/modelos/lectura_vineta.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

// Datos inventados: ninguna viñeta real.
Map<String, dynamic> _respuesta() => {
  'campos': {
    'nombreCliente': {
      'valor': 'Ana Gómez',
      'confianza': 'ALTA',
      'estado': 'OK',
    },
    'telefonoCliente': {
      'valor': null,
      'confianza': null,
      'estado': 'VACIO',
      'leido': '7000-000',
    },
    'direccionDestino': {
      'valor': 'Col. Las Flores, casa 12',
      'confianza': 'MEDIA',
      'estado': 'REVISAR',
    },
    'urlMapasDestino': {'valor': null, 'confianza': null, 'estado': 'VACIO'},
    'montoContraEntrega': {
      'valor': '15.00',
      'confianza': 'BAJA',
      'estado': 'REVISAR',
    },
    'notasDestino': {'valor': null, 'confianza': null, 'estado': 'VACIO'},
  },
  'restantesHoy': 97,
};

DioException _error(int? estado, [Map<String, dynamic>? cuerpo]) {
  final peticion = RequestOptions(path: '/pedidos/escanear-vineta');
  return DioException(
    requestOptions: peticion,
    response: estado == null
        ? null
        : Response(requestOptions: peticion, statusCode: estado, data: cuerpo),
  );
}

void main() {
  group('LecturaVineta.desdeJson', () {
    test('lee cada campo con su estado', () {
      final lectura = LecturaVineta.desdeJson(_respuesta());
      expect(lectura.nombreCliente.valor, 'Ana Gómez');
      expect(lectura.nombreCliente.estado, EstadoCampoVineta.ok);
      expect(lectura.telefonoCliente.tieneValor, isFalse);
      expect(lectura.telefonoCliente.leido, '7000-000');
      expect(lectura.direccionDestino.estado, EstadoCampoVineta.revisar);
      expect(lectura.montoContraEntrega.valor, '15.00');
      expect(lectura.restantesHoy, 97);
    });

    test('una respuesta incompleta o rara nunca da un campo por bueno', () {
      final lectura = LecturaVineta.desdeJson({
        'campos': {
          // Estado desconocido → revisar.
          'nombreCliente': {'valor': 'Ana', 'estado': 'NUEVO_ESTADO'},
          // «OK» sin valor → vacío.
          'telefonoCliente': {'valor': '  ', 'estado': 'OK'},
          'direccionDestino': 'texto suelto',
        },
      });
      expect(lectura.nombreCliente.estado, EstadoCampoVineta.revisar);
      expect(lectura.telefonoCliente.estado, EstadoCampoVineta.vacio);
      expect(lectura.direccionDestino.estado, EstadoCampoVineta.vacio);
      expect(lectura.notasDestino.estado, EstadoCampoVineta.vacio);
      expect(lectura.restantesHoy, isNull);
      expect(
        LecturaVineta.desdeJson(const {}).nombreCliente.estado,
        EstadoCampoVineta.vacio,
      );
    });
  });

  group('avisoDeCampo', () {
    final lectura = LecturaVineta.desdeJson(_respuesta());
    String? aviso(CampoEscaneado campo) =>
        avisoDeCampo(campo, lectura.campo(campo));

    test('un dato claro no lleva aviso', () {
      expect(aviso(CampoEscaneado.nombre), isNull);
    });

    test('un dato dudoso pide revisarlo', () {
      expect(aviso(CampoEscaneado.direccion), 'Revisa este dato');
      expect(aviso(CampoEscaneado.monto), startsWith('Revisa este dato'));
    });

    test('el monto leído siempre avisa que el campo es el valor del paquete', () {
      // La viñeta trae lo que se cobra al cliente; el campo es el valor del
      // paquete y el envío se suma aparte: el vendedor debe confirmarlo.
      const claro = CampoVineta(valor: '10.00', estado: EstadoCampoVineta.ok);
      final avisoClaro = avisoDeCampo(CampoEscaneado.monto, claro);
      expect(avisoClaro, contains(r'$10.00'));
      expect(avisoClaro, contains('valor del paquete'));
      expect(avisoClaro, contains('el envío se suma aparte'));

      final avisoDudoso = aviso(CampoEscaneado.monto);
      expect(avisoDudoso, contains(r'$15.00'));
      expect(avisoDudoso, contains('valor del paquete'));
    });

    test('sin monto en la viñeta pide el valor del paquete', () {
      expect(
        avisoDeCampo(CampoEscaneado.monto, CampoVineta.vacio),
        contains('valor del paquete'),
      );
    });

    test('un teléfono descartado muestra lo que se leyó', () {
      expect(aviso(CampoEscaneado.telefono), contains('«7000-000»'));
    });

    test('los datos opcionales que faltan lo dicen', () {
      expect(aviso(CampoEscaneado.urlMapas), contains('opcional'));
      expect(aviso(CampoEscaneado.notas), contains('opcional'));
    });

    test('todos los campos vacíos tienen su aviso', () {
      for (final campo in CampoEscaneado.values) {
        expect(avisoDeCampo(campo, CampoVineta.vacio), isNotNull);
      }
    });
  });

  test('resumenDeEscaneo cuenta lo que hay que revisar', () {
    expect(resumenDeEscaneo(0), isNot(contains('ámbar')));
    expect(resumenDeEscaneo(3), contains('marcados en ámbar'));
  });

  group('ExcepcionEscaneoVineta.desdeDio', () {
    test(
      'viñeta ilegible: usa el mensaje del backend y se puede reintentar',
      () {
        final e = ExcepcionEscaneoVineta.desdeDio(
          _error(422, {
            'codigo': 'VINETA_ILEGIBLE',
            'mensaje': 'No pudimos leer la viñeta. Acércate y busca buena luz.',
          }),
        );
        expect(e.tipo, TipoFalloEscaneo.ilegible);
        expect(e.mensaje, contains('Acércate'));
        expect(e.sePuedeReintentar, isTrue);
      },
    );

    test('límite alcanzado: no ofrece reintentar', () {
      final e = ExcepcionEscaneoVineta.desdeDio(
        _error(429, {
          'codigo': 'ESCANEO_VINETA_LIMITE',
          'mensaje': 'Alcanzaste el límite de escaneos de hoy.',
        }),
      );
      expect(e.tipo, TipoFalloEscaneo.limite);
      expect(e.sePuedeReintentar, isFalse);
    });

    test('sin conexión, proveedor caído o tiempo agotado', () {
      expect(
        ExcepcionEscaneoVineta.desdeDio(_error(null)).tipo,
        TipoFalloEscaneo.servicio,
      );
      final caido = ExcepcionEscaneoVineta.desdeDio(
        _error(503, {
          'codigo': 'ESCANEO_VINETA_NO_DISPONIBLE',
          'mensaje': 'El escaneo no está disponible en este momento.',
        }),
      );
      expect(caido.tipo, TipoFalloEscaneo.servicio);
      expect(caido.mensaje, contains('no está disponible'));
      // El throttler responde 429 sin `codigo`: mensaje propio, no el técnico.
      final frenado = ExcepcionEscaneoVineta.desdeDio(
        _error(429, {'message': 'ThrottlerException: Too Many Requests'}),
      );
      expect(frenado.mensaje, isNot(contains('Throttler')));
    });

    test('foto demasiado pesada', () {
      final e = ExcepcionEscaneoVineta.desdeDio(_error(413, {'message': 'x'}));
      expect(e.mensaje, contains('pesa demasiado'));
    });
  });

  group('TutorialEscaneoVineta', () {
    /// Abre el tutorial y devuelve cómo consultar con qué resultado se cerró.
    Future<bool? Function()> abrir(
      WidgetTester tester, {
      required bool primeraVez,
    }) async {
      bool? resultado;
      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => TextButton(
              onPressed: () async =>
                  resultado = await TutorialEscaneoVineta.mostrar(
                    context,
                    primeraVez: primeraVez,
                  ),
              child: const Text('abrir'),
            ),
          ),
        ),
      );
      await tester.tap(find.text('abrir'));
      await tester.pumpAndSettle();
      return () => resultado;
    }

    testWidgets('la primera vez hay que pasar los tres pasos para escanear', (
      tester,
    ) async {
      final resultado = await abrir(tester, primeraVez: true);

      expect(find.text('Tómale una foto a la viñeta'), findsOneWidget);
      // No hay forma de saltarlo: solo «Siguiente».
      expect(find.text('Escanear mi primera viñeta'), findsNothing);
      expect(find.textContaining('Omitir'), findsNothing);

      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      expect(find.text('Que se lea bien'), findsOneWidget);
      expect(find.textContaining('Buena luz'), findsOneWidget);

      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      expect(find.text('Revisa antes de crear'), findsOneWidget);
      expect(find.text('Revisa este dato'), findsOneWidget);

      await tester.tap(find.text('Escanear mi primera viñeta'));
      await tester.pumpAndSettle();
      expect(resultado(), isTrue);
      expect(find.text('abrir'), findsOneWidget);
    });

    testWidgets('salir sin terminarlo no cuenta como visto', (tester) async {
      final resultado = await abrir(tester, primeraVez: true);
      await tester.tap(find.byTooltip('Salir'));
      await tester.pumpAndSettle();
      expect(resultado(), isFalse);
    });

    testWidgets('al verlo de nuevo termina en «Entendido»', (tester) async {
      await abrir(tester, primeraVez: false);
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Siguiente'));
      await tester.pumpAndSettle();
      expect(find.text('Entendido'), findsOneWidget);
      expect(find.text('Escanear mi primera viñeta'), findsNothing);
    });
  });

  group('TarjetaEscanearVineta', () {
    Future<void> montar(WidgetTester tester, Widget tarjeta) =>
        tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: SingleChildScrollView(child: tarjeta)),
          ),
        );

    testWidgets('ofrece escanear y ver el tutorial', (tester) async {
      var escaneos = 0;
      var tutoriales = 0;
      await montar(
        tester,
        TarjetaEscanearVineta(
          alEscanear: () => escaneos++,
          alVerTutorial: () => tutoriales++,
        ),
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Escanear viñeta'));
      await tester.tap(find.text('Ver tutorial'));
      expect(escaneos, 1);
      expect(tutoriales, 1);
    });

    testWidgets('tras escanear muestra el resumen y permite repetir', (
      tester,
    ) async {
      await montar(
        tester,
        TarjetaEscanearVineta(
          alEscanear: () {},
          alVerTutorial: () {},
          resumen: resumenDeEscaneo(2),
          porRevisar: 2,
        ),
      );
      expect(find.textContaining('marcados en ámbar'), findsOneWidget);
      expect(find.text('Escanear otra viñeta'), findsOneWidget);
    });

    testWidgets('mientras se escanea el botón queda deshabilitado', (
      tester,
    ) async {
      await montar(
        tester,
        TarjetaEscanearVineta(alEscanear: null, alVerTutorial: () {}),
      );
      final boton = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(boton.onPressed, isNull);
    });
  });
}
