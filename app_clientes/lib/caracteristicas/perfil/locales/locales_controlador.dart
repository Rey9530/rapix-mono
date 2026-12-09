import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../datos/modelos/local.dart';
import '../../../datos/repositorios/locales_repositorio.dart';
import '../../../datos/repositorios/pedidos_repositorio.dart';
import '../../autenticacion/autenticacion_controlador.dart';

/// Locales activos del vendedor, el principal primero.
final localesProvider = FutureProvider.autoDispose<List<Local>>((ref) async {
  return ref.watch(localesRepositorioProvider).listar();
});

/// Tras crear, editar o eliminar un local hay que refrescar todo lo que
/// depende de ellos: la lista, el contexto con el que se crean los pedidos y
/// el domicilio del perfil (que es el del local principal).
Future<void> refrescarTrasCambioDeLocales(WidgetRef ref) async {
  ref.invalidate(localesProvider);
  ref.invalidate(contextoVendedorProvider);
  try {
    await ref.read(autenticacionControladorProvider.notifier).recargarUsuario();
  } catch (_) {
    // El domicilio del encabezado se actualizará en la próxima carga.
  }
}

const _mensajesPorCodigo = <String, String>{
  'LOCAL_FUERA_DE_COBERTURA':
      'Esa ubicación está fuera de las zonas donde operamos. Mueve el punto '
      'dentro de la zona de cobertura.',
  'LOCAL_NOMBRE_DUPLICADO': 'Ya tienes un local con ese nombre.',
  'LOCAL_NO_ENCONTRADO': 'El local ya no existe.',
  'LIMITE_LOCALES_ALCANZADO': 'Llegaste al máximo de locales permitidos.',
  'ULTIMO_LOCAL':
      'No puedes eliminar tu único local. Edítalo o crea otro antes.',
  'REASIGNAR_PRINCIPAL_PRIMERO':
      'Marca otro local como principal antes de eliminar este.',
  'DEBE_HABER_PRINCIPAL':
      'Marca otro local como principal en lugar de desmarcar este.',
  'COORDENADAS_INCOMPLETAS': 'Elige la ubicación en el mapa.',
  'SOLO_VENDEDORES': 'Solo los vendedores pueden gestionar locales.',
};

/// Mensaje legible para un error de la API de locales.
String formatearErrorLocal(Object error) {
  if (error is DioException) {
    final data = error.response?.data;
    if (data is Map) {
      final codigo = data['codigo'];
      if (codigo is String && _mensajesPorCodigo.containsKey(codigo)) {
        return _mensajesPorCodigo[codigo]!;
      }
      final mensaje = data['mensaje'] ?? data['message'];
      if (mensaje is String && mensaje.isNotEmpty) return mensaje;
      if (mensaje is List && mensaje.isNotEmpty) {
        return mensaje.first.toString();
      }
    }
    return 'No fue posible completar la operación. Intenta de nuevo.';
  }
  return 'Ocurrió un error inesperado.';
}
