import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../datos/modelos/consentimiento_whatsapp.dart';
import '../../../datos/repositorios/consentimiento_whatsapp_repositorio.dart';
import '../../../nucleo/util/fechas.dart';
import '../../autenticacion/autenticacion_controlador.dart';

/// `true` si la sesión actual es de un vendedor. La declaración de WhatsApp
/// solo existe para ellos: con otro rol ni siquiera se consulta.
final sesionEsDeVendedorProvider = Provider.autoDispose<bool>((ref) {
  return ref.watch(
    autenticacionControladorProvider.select(
      (estado) => estado.usuario?.rol == 'VENDEDOR',
    ),
  );
});

/// Declaración de consentimiento de WhatsApp del vendedor. La comparten la
/// pantalla donde se gestiona, el acceso del perfil y el aviso del inicio.
class ConsentimientoWhatsappControlador
    extends AutoDisposeAsyncNotifier<ConsentimientoWhatsapp> {
  @override
  Future<ConsentimientoWhatsapp> build() {
    return ref.watch(consentimientoWhatsappRepositorioProvider).obtener();
  }

  /// Declara o retira el consentimiento. Si el backend lo rechaza, lanza el
  /// error y el estado conserva el valor anterior.
  Future<void> cambiar(bool autorizado) async {
    final actualizado = await ref
        .read(consentimientoWhatsappRepositorioProvider)
        .cambiar(autorizado: autorizado);
    state = AsyncData(actualizado);
  }
}

final consentimientoWhatsappProvider =
    AsyncNotifierProvider.autoDispose<
      ConsentimientoWhatsappControlador,
      ConsentimientoWhatsapp
    >(ConsentimientoWhatsappControlador.new);

/// Estado de la declaración tal como lo lee el vendedor: «Activo desde el
/// 9 de diciembre de 2026» (día en hora de El Salvador) o «Inactivo: no
/// escribimos a tus clientes».
String textoEstadoConsentimientoWhatsapp(
  ConsentimientoWhatsapp consentimiento,
) {
  if (!consentimiento.autorizado) {
    return 'Inactivo: no escribimos a tus clientes';
  }
  final desde = consentimiento.autorizadoEn;
  if (desde == null) return 'Activo';
  return 'Activo desde el ${fechaLargaNegocio(desde)}';
}

/// Regla del aviso del inicio: solo se invita a activar la coordinación a un
/// vendedor que no ha declarado y que no descartó el aviso en este teléfono.
///
/// [consentimiento] es `null` mientras la consulta carga o si falló: sin la
/// respuesta del backend no se muestra nada.
bool debeMostrarAvisoCoordinacionWhatsapp({
  required bool esVendedor,
  required bool descartado,
  required ConsentimientoWhatsapp? consentimiento,
}) {
  if (!esVendedor || descartado || consentimiento == null) return false;
  return !consentimiento.autorizado;
}

const _mensajesPorCodigo = <String, String>{
  'PERFIL_VENDEDOR_NO_ENCONTRADO': 'Tu cuenta no tiene perfil de vendedor.',
};

/// Mensaje legible para un error al consultar o cambiar la declaración.
String formatearErrorConsentimientoWhatsapp(Object error) {
  if (error is! DioException) return 'Ocurrió un error inesperado.';
  final respuesta = error.response;
  if (respuesta == null) {
    return 'No pudimos conectar con Rapix. Revisa tu conexión e intenta de '
        'nuevo.';
  }
  final data = respuesta.data;
  if (data is Map) {
    final mensaje = _mensajesPorCodigo[data['codigo']];
    if (mensaje != null) return mensaje;
  }
  if (respuesta.statusCode == 403) {
    return 'Solo las cuentas de vendedor pueden usar la coordinación de '
        'entrega por WhatsApp.';
  }
  return 'No fue posible completar la operación. Intenta de nuevo.';
}
