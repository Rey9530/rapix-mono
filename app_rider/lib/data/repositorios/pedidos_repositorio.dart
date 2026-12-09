import 'dart:io';
import 'package:dio/dio.dart';
import '../../core/network/excepciones_api.dart';
import '../modelos/pedido.dart';

class PedidosRepositorio {
  final Dio _dio;

  PedidosRepositorio({required Dio dio}) : _dio = dio;

  Future<List<Pedido>> recogidasPendientes() async {
    final r = await _dio.get<List<dynamic>>('/repartidores/yo/recogidas-pendientes');
    return r.data!
        .map((e) => Pedido.desdeJsonAnidado(e as Map<String, dynamic>))
        .toList();
  }

  Future<List<Pedido>> entregasPendientes() async {
    final r = await _dio.get<List<dynamic>>('/repartidores/yo/entregas-pendientes');
    return r.data!.map((e) => Pedido.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<List<Pedido>> activosEnCurso() async {
    final r = await _dio.get<List<dynamic>>('/repartidores/yo/activos-en-curso');
    return r.data!
        .map((e) => Pedido.desdeJsonAnidado(e as Map<String, dynamic>))
        .toList();
  }

  /// Aplica la misma transición a varios pedidos en paralelo. Cada llamada usa
  /// el endpoint individual existente; si alguna falla devuelve el error en
  /// `fallidos` en vez de propagar, para que la UI muestre éxito parcial.
  Future<ResultadoBulk> transicionesBulk(
    List<String> ids,
    Future<Pedido> Function(String id) operacion,
  ) async {
    final resultados = await Future.wait(
      ids.map((id) async {
        try {
          await operacion(id);
          return _ResultadoItem(id, null);
        } catch (e) {
          return _ResultadoItem(id, e);
        }
      }),
    );
    final fallidos = resultados
        .where((r) => r.error != null)
        .map((r) => FalloBulk(r.id, r.error!))
        .toList();
    return ResultadoBulk(
      exitosos: resultados.length - fallidos.length,
      fallidos: fallidos,
    );
  }

  Future<Pedido> pedidoPorId(String id) async {
    final r = await _dio.get<Map<String, dynamic>>('/pedidos/$id');
    return Pedido.fromJson(r.data!);
  }

  Future<Pedido> recoger(String id, {double? lat, double? lng, String? notas}) =>
      _transicion(id, 'recoger', lat: lat, lng: lng, notas: notas);

  /// Notifica al vendedor (vía FCM) que el rider ya está en la tienda.
  /// No cambia el estado del pedido. Lanza `ExcepcionApi` si el backend rechaza.
  Future<AvisoLlegadaTiendaResultado> avisarLlegadaTienda(
    String pedidoId, {
    double? lat,
    double? lng,
    String? notas,
  }) async {
    final body = <String, dynamic>{'pedidoId': pedidoId};
    if (lat != null) body['latitud'] = lat;
    if (lng != null) body['longitud'] = lng;
    if (notas != null && notas.isNotEmpty) body['notas'] = notas;
    try {
      final r = await _dio.post<Map<String, dynamic>>(
        '/repartidores/yo/aviso-llegada-tienda',
        data: body,
      );
      final data = r.data ?? const <String, dynamic>{};
      return AvisoLlegadaTiendaResultado(
        pedidoId: data['pedidoId'] as String? ?? pedidoId,
        vendedorId: data['vendedorId'] as String?,
        notificacionId: data['notificacionId'] as String?,
        estadoNotificacion: data['estadoNotificacion'] as String?,
      );
    } on DioException catch (e) {
      throw _mapearError(e, 'No se pudo avisar al vendedor');
    }
  }

  Future<Pedido> enTransito(String id, {double? lat, double? lng, String? notas}) =>
      _transicion(id, 'en-transito', lat: lat, lng: lng, notas: notas);

  Future<Pedido> llegarIntercambio(String id, {double? lat, double? lng, String? notas}) =>
      _transicion(id, 'llegar-intercambio', lat: lat, lng: lng, notas: notas);

  Future<Pedido> tomarEntrega(String id, {double? lat, double? lng, String? notas}) =>
      _transicion(id, 'tomar-entrega', lat: lat, lng: lng, notas: notas);

  Future<Pedido> fallar(
    String id, {
    required String motivo,
    double? lat,
    double? lng,
    String? notas,
  }) =>
      _transicion(id, 'fallar', lat: lat, lng: lng, notas: notas, motivo: motivo);

  Future<Pedido> _transicion(
    String id,
    String accion, {
    double? lat,
    double? lng,
    String? notas,
    String? motivo,
  }) async {
    final body = <String, dynamic>{};
    if (lat != null) body['latitud'] = lat;
    if (lng != null) body['longitud'] = lng;
    if (notas != null && notas.isNotEmpty) body['notas'] = notas;
    if (motivo != null) body['motivo'] = motivo;
    try {
      final r = await _dio.post<Map<String, dynamic>>(
        '/pedidos/$id/$accion',
        data: body,
      );
      return Pedido.fromJson(r.data!);
    } on DioException catch (e) {
      throw _mapearError(e, 'No se pudo $accion el pedido');
    }
  }

  Future<Pedido> entregar({
    required String id,
    required File foto,
    File? firma,
    String? recibidoPor,
    double? lat,
    double? lng,
    String? notas,
  }) async {
    final form = FormData();
    form.files.add(
      MapEntry('foto', await MultipartFile.fromFile(foto.path, filename: 'foto.jpg')),
    );
    if (firma != null) {
      form.files.add(
        MapEntry('firma', await MultipartFile.fromFile(firma.path, filename: 'firma.png')),
      );
    }
    if (recibidoPor != null && recibidoPor.isNotEmpty) {
      form.fields.add(MapEntry('recibidoPor', recibidoPor));
    }
    if (lat != null) form.fields.add(MapEntry('latitud', lat.toString()));
    if (lng != null) form.fields.add(MapEntry('longitud', lng.toString()));
    if (notas != null && notas.isNotEmpty) {
      form.fields.add(MapEntry('notas', notas));
    }

    try {
      final r = await _dio.post<Map<String, dynamic>>(
        '/pedidos/$id/entregar',
        data: form,
        // Subir una foto con datos móviles lentos tarda más que una petición
        // normal: se amplían los tiempos solo para esta llamada.
        options: Options(
          contentType: 'multipart/form-data',
          sendTimeout: const Duration(seconds: 60),
          receiveTimeout: const Duration(seconds: 60),
        ),
      );
      return Pedido.fromJson(r.data!);
    } on DioException catch (e) {
      throw _mapearError(e, 'No se pudo entregar el pedido');
    }
  }

  static String mensajeError(Object error) {
    if (error is ExcepcionApi) return error.mensaje;
    return 'Error inesperado';
  }

  ExcepcionApi _mapearError(DioException e, String mensajePorDefecto) {
    final statusCode = e.response?.statusCode;
    final data = e.response?.data;
    String mensaje = mensajePorDefecto;
    String? codigoNegocio;
    if (data is Map<String, dynamic>) {
      final m = data['message'];
      if (m is String) mensaje = m;
      if (m is List && m.isNotEmpty) mensaje = m.first.toString();
      if (data['codigo'] is String) codigoNegocio = data['codigo'] as String;
    }
    return ExcepcionApi(mensaje, codigoHttp: statusCode, codigoNegocio: codigoNegocio);
  }
}

class ResultadoBulk {
  final int exitosos;
  final List<FalloBulk> fallidos;

  const ResultadoBulk({required this.exitosos, required this.fallidos});

  int get total => exitosos + fallidos.length;
  bool get todoOk => fallidos.isEmpty;
}

class AvisoLlegadaTiendaResultado {
  final String pedidoId;
  final String? vendedorId;
  final String? notificacionId;
  final String? estadoNotificacion;

  const AvisoLlegadaTiendaResultado({
    required this.pedidoId,
    this.vendedorId,
    this.notificacionId,
    this.estadoNotificacion,
  });
}

class FalloBulk {
  final String pedidoId;
  final Object error;

  const FalloBulk(this.pedidoId, this.error);
}

class _ResultadoItem {
  final String id;
  final Object? error;
  _ResultadoItem(this.id, this.error);
}
