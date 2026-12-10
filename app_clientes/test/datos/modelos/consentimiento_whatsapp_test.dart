import 'dart:convert';
import 'dart:typed_data';

import 'package:app_clientes/datos/modelos/consentimiento_whatsapp.dart';
import 'package:app_clientes/datos/repositorios/consentimiento_whatsapp_repositorio.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

/// Servidor falso: anota cada petición y responde con [respuesta].
class _AdaptadorFalso implements HttpClientAdapter {
  _AdaptadorFalso(this.respuesta);

  final Map<String, dynamic> respuesta;
  final peticiones = <String>[];
  final cuerpos = <Object?>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final bytes = <int>[];
    await requestStream?.forEach(bytes.addAll);
    peticiones.add('${options.method} ${options.uri.path}');
    cuerpos.add(bytes.isEmpty ? null : jsonDecode(utf8.decode(bytes)));
    return ResponseBody.fromString(
      jsonEncode(respuesta),
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('ConsentimientoWhatsapp.desdeJson', () {
    test('lee una declaración vigente con su fecha', () {
      final c = ConsentimientoWhatsapp.desdeJson({
        'autorizado': true,
        'autorizadoEn': '2026-12-09T18:00:00.000Z',
      });
      expect(c.autorizado, isTrue);
      expect(c.autorizadoEn, DateTime.utc(2026, 12, 9, 18));
    });

    test('sin declaración no hay fecha', () {
      final c = ConsentimientoWhatsapp.desdeJson({
        'autorizado': false,
        'autorizadoEn': null,
      });
      expect(c.autorizado, isFalse);
      expect(c.autorizadoEn, isNull);
    });

    test('si falta el campo no se da por hecha la declaración', () {
      expect(ConsentimientoWhatsapp.desdeJson({}).autorizado, isFalse);
      expect(
        ConsentimientoWhatsapp.desdeJson({'autorizado': 'true'}).autorizado,
        isFalse,
      );
      expect(
        ConsentimientoWhatsapp.desdeJson({'autorizado': 1}).autorizado,
        isFalse,
      );
    });

    test('una fecha ilegible queda en null, no se inventa', () {
      final c = ConsentimientoWhatsapp.desdeJson({
        'autorizado': true,
        'autorizadoEn': 'no-es-fecha',
      });
      expect(c.autorizado, isTrue);
      expect(c.autorizadoEn, isNull);
      expect(
        ConsentimientoWhatsapp.desdeJson({
          'autorizado': true,
          'autorizadoEn': 20261209,
        }).autorizadoEn,
        isNull,
      );
    });
  });

  group('ConsentimientoWhatsappRepositorio', () {
    const ruta = '/api/v1/vendedores/yo/consentimiento-whatsapp';

    (ConsentimientoWhatsappRepositorio, _AdaptadorFalso) preparar(
      Map<String, dynamic> respuesta,
    ) {
      final servidor = _AdaptadorFalso(respuesta);
      final dio = Dio(BaseOptions(baseUrl: 'https://api.ejemplo.test/api/v1'))
        ..httpClientAdapter = servidor;
      return (ConsentimientoWhatsappRepositorio(dio), servidor);
    }

    test('obtener consulta la declaración del vendedor en sesión', () async {
      final (repo, servidor) = preparar({
        'autorizado': false,
        'autorizadoEn': null,
      });
      final c = await repo.obtener();
      expect(servidor.peticiones, ['GET $ruta']);
      expect(c.autorizado, isFalse);
    });

    test('cambiar envía la declaración por PUT y lee cómo quedó', () async {
      final (repo, servidor) = preparar({
        'autorizado': true,
        'autorizadoEn': '2026-12-09T18:00:00.000Z',
      });
      final c = await repo.cambiar(autorizado: true);
      expect(servidor.peticiones, ['PUT $ruta']);
      expect(servidor.cuerpos, [
        {'autorizado': true},
      ]);
      expect(c.autorizado, isTrue);
      expect(c.autorizadoEn, DateTime.utc(2026, 12, 9, 18));
    });

    test('retirarla envía autorizado=false', () async {
      final (repo, servidor) = preparar({
        'autorizado': false,
        'autorizadoEn': null,
      });
      await repo.cambiar(autorizado: false);
      expect(servidor.cuerpos, [
        {'autorizado': false},
      ]);
    });
  });
}
