import 'dart:convert';
import 'dart:typed_data';

import 'package:app_clientes/nucleo/almacenamiento/almacenamiento_seguro.dart';
import 'package:app_clientes/nucleo/red/dio_cliente.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

/// Servidor falso: responde 401 a la subida mientras el token sea el viejo,
/// renueva el token en `/autenticacion/refrescar` y, con el token nuevo,
/// responde a la subida con [estadoTrasRenovar].
class _AdaptadorFalso implements HttpClientAdapter {
  _AdaptadorFalso({this.estadoTrasRenovar = 200, this.renovacionFalla = false});

  final int estadoTrasRenovar;
  final bool renovacionFalla;
  final subidas = <String>[];
  var bytesDeLaUltimaSubida = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Se lee el cuerpo entero, como haría un servidor: consume el FormData.
    var bytes = 0;
    await requestStream?.forEach((trozo) => bytes += trozo.length);

    ResponseBody json(int estado, Map<String, dynamic> cuerpo) =>
        ResponseBody.fromString(
          jsonEncode(cuerpo),
          estado,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );

    if (options.path.endsWith('/autenticacion/refrescar')) {
      return renovacionFalla
          ? json(401, {'codigo': 'TOKEN_INVALIDO'})
          : json(200, {'tokenAcceso': 'nuevo', 'tokenRefresco': 'refresco-2'});
    }
    final token = '${options.headers['Authorization']}';
    subidas.add(token);
    bytesDeLaUltimaSubida = bytes;
    if (token != 'Bearer nuevo') return json(401, {'codigo': 'NO_AUTORIZADO'});
    return estadoTrasRenovar == 200
        ? json(200, {'ok': true})
        : json(estadoTrasRenovar, {'codigo': 'VINETA_ILEGIBLE'});
  }

  @override
  void close({bool force = false}) {}
}

FormData _formulario() => FormData.fromMap({
  'foto': MultipartFile.fromBytes(
    List<int>.filled(2048, 7),
    filename: 'vineta.jpg',
  ),
});

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late AlmacenamientoSeguro almacen;
  late Dio dio;

  Future<_AdaptadorFalso> preparar(_AdaptadorFalso adaptador) async {
    FlutterSecureStorage.setMockInitialValues({});
    final contenedor = ProviderContainer();
    addTearDown(contenedor.dispose);
    almacen = contenedor.read(almacenamientoSeguroProvider);
    await almacen.guardarTokens(
      tokenAcceso: 'viejo',
      tokenRefresco: 'refresco-1',
    );
    dio = contenedor.read(dioClienteProvider)..httpClientAdapter = adaptador;
    return adaptador;
  }

  test(
    'una subida con el token caducado se reenvía entera tras renovarlo',
    () async {
      final servidor = await preparar(_AdaptadorFalso());
      final respuesta = await dio.post<dynamic>(
        '/pedidos/escanear-vineta',
        data: _formulario(),
      );
      expect(respuesta.statusCode, 200);
      expect(servidor.subidas, ['Bearer viejo', 'Bearer nuevo']);
      // El reintento lleva la foto completa, no un cuerpo vacío.
      expect(servidor.bytesDeLaUltimaSubida, greaterThan(2048));
      expect(await almacen.tokenAcceso(), 'nuevo');
    },
  );

  test(
    'si el reintento falla por la petición, no se cierra la sesión',
    () async {
      await preparar(_AdaptadorFalso(estadoTrasRenovar: 422));
      await expectLater(
        dio.post<dynamic>('/pedidos/escanear-vineta', data: _formulario()),
        throwsA(
          isA<DioException>()
              .having((e) => e.response?.statusCode, 'estado', 422)
              .having(
                (e) => (e.response?.data as Map)['codigo'],
                'codigo',
                'VINETA_ILEGIBLE',
              ),
        ),
      );
      expect(await almacen.tokenAcceso(), 'nuevo');
      expect(await almacen.tokenRefresco(), 'refresco-2');
    },
  );

  test('si no se puede renovar el token, la sesión sí se cierra', () async {
    await preparar(_AdaptadorFalso(renovacionFalla: true));
    await expectLater(
      dio.post<dynamic>('/pedidos/escanear-vineta', data: _formulario()),
      throwsA(
        isA<DioException>().having(
          (e) => e.response?.statusCode,
          'estado',
          401,
        ),
      ),
    );
    expect(await almacen.tokenAcceso(), isNull);
  });
}
