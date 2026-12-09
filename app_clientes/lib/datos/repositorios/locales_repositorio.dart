import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../nucleo/red/dio_cliente.dart';
import '../modelos/local.dart';

/// Datos de un local para crearlo o editarlo. En la edición solo se envían
/// los campos que no son `null`; latitud y longitud van siempre juntas.
class DatosLocal {
  const DatosLocal({
    this.nombre,
    this.direccion,
    this.latitud,
    this.longitud,
    this.esPrincipal,
  });

  final String? nombre;
  final String? direccion;
  final double? latitud;
  final double? longitud;
  final bool? esPrincipal;

  Map<String, dynamic> aJson() => {
    if (nombre != null) 'nombre': nombre,
    if (direccion != null) 'direccion': direccion,
    if (latitud != null && longitud != null) ...{
      'latitud': latitud,
      'longitud': longitud,
    },
    if (esPrincipal != null) 'esPrincipal': esPrincipal,
  };
}

class LocalesRepositorio {
  LocalesRepositorio(this._dio);

  final Dio _dio;

  static const _ruta = '/usuarios/yo/locales';

  Future<List<Local>> listar() async {
    final respuesta = await _dio.get<List<dynamic>>(_ruta);
    return Local.listaDesdeJson(respuesta.data);
  }

  Future<Local> crear(DatosLocal datos) async {
    final respuesta = await _dio.post<Map<String, dynamic>>(
      _ruta,
      data: datos.aJson(),
    );
    return Local.desdeJson(respuesta.data!);
  }

  Future<Local> actualizar(String id, DatosLocal datos) async {
    final respuesta = await _dio.patch<Map<String, dynamic>>(
      '$_ruta/$id',
      data: datos.aJson(),
    );
    return Local.desdeJson(respuesta.data!);
  }

  Future<void> eliminar(String id) async {
    await _dio.delete<void>('$_ruta/$id');
  }
}

final localesRepositorioProvider = Provider<LocalesRepositorio>((ref) {
  return LocalesRepositorio(ref.watch(dioClienteProvider));
});
