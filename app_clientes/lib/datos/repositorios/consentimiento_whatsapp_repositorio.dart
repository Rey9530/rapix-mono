import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../nucleo/red/dio_cliente.dart';
import '../modelos/consentimiento_whatsapp.dart';

/// Declaración de consentimiento de WhatsApp del vendedor en sesión.
class ConsentimientoWhatsappRepositorio {
  ConsentimientoWhatsappRepositorio(this._dio);

  final Dio _dio;

  static const _ruta = '/vendedores/yo/consentimiento-whatsapp';

  Future<ConsentimientoWhatsapp> obtener() async {
    final respuesta = await _dio.get<Map<String, dynamic>>(_ruta);
    return ConsentimientoWhatsapp.desdeJson(respuesta.data!);
  }

  /// Declara (`true`) o retira (`false`) el consentimiento y devuelve cómo
  /// quedó en el backend.
  Future<ConsentimientoWhatsapp> cambiar({required bool autorizado}) async {
    final respuesta = await _dio.put<Map<String, dynamic>>(
      _ruta,
      data: {'autorizado': autorizado},
    );
    return ConsentimientoWhatsapp.desdeJson(respuesta.data!);
  }
}

final consentimientoWhatsappRepositorioProvider =
    Provider<ConsentimientoWhatsappRepositorio>((ref) {
      return ConsentimientoWhatsappRepositorio(ref.watch(dioClienteProvider));
    });
