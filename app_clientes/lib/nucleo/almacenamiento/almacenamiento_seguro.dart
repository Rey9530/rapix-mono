import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Wrapper sobre flutter_secure_storage para tokens de sesion.
class AlmacenamientoSeguro {
  AlmacenamientoSeguro(this._almacen);

  final FlutterSecureStorage _almacen;

  static const _claveTokenAcceso = 'token_acceso';
  static const _claveTokenRefresco = 'token_refresco';
  static const _claveUsuario = 'usuario_json';
  static const _claveTema = 'tema_app';
  static const _claveTokenFcm = 'token_fcm';
  static const _claveConsejoAvisoLlegada = 'consejo_aviso_llegada_visto';
  static const _claveTutorialEscaneoVineta = 'tutorial_escaneo_vineta_visto';
  static const _claveAvisoCoordinacionWhatsapp =
      'aviso_coordinacion_whatsapp_descartado';

  Future<void> guardarTokens({
    required String tokenAcceso,
    required String tokenRefresco,
  }) async {
    await _almacen.write(key: _claveTokenAcceso, value: tokenAcceso);
    await _almacen.write(key: _claveTokenRefresco, value: tokenRefresco);
  }

  Future<String?> tokenAcceso() => _almacen.read(key: _claveTokenAcceso);
  Future<String?> tokenRefresco() => _almacen.read(key: _claveTokenRefresco);

  Future<void> guardarUsuario(String usuarioJson) =>
      _almacen.write(key: _claveUsuario, value: usuarioJson);

  Future<String?> usuario() => _almacen.read(key: _claveUsuario);

  Future<void> guardarTema(String modo) =>
      _almacen.write(key: _claveTema, value: modo);

  Future<String?> tema() => _almacen.read(key: _claveTema);

  Future<void> guardarTokenFcm(String token) =>
      _almacen.write(key: _claveTokenFcm, value: token);

  Future<String?> tokenFcm() => _almacen.read(key: _claveTokenFcm);

  Future<void> eliminarTokenFcm() => _almacen.delete(key: _claveTokenFcm);

  /// El consejo del aviso de llegada se muestra una vez por teléfono: la
  /// marca no se borra al cerrar sesión.
  Future<bool> consejoAvisoLlegadaVisto() async =>
      await _almacen.read(key: _claveConsejoAvisoLlegada) == '1';

  Future<void> marcarConsejoAvisoLlegadaVisto() =>
      _almacen.write(key: _claveConsejoAvisoLlegada, value: '1');

  /// El tutorial de «Escanear viñeta» es obligatorio la primera vez en cada
  /// teléfono: la marca tampoco se borra al cerrar sesión.
  Future<bool> tutorialEscaneoVinetaVisto() async =>
      await _almacen.read(key: _claveTutorialEscaneoVineta) == '1';

  Future<void> marcarTutorialEscaneoVinetaVisto() =>
      _almacen.write(key: _claveTutorialEscaneoVineta, value: '1');

  /// Si el vendedor descarta el aviso que invita a activar la coordinación
  /// de entrega por WhatsApp, no vuelve a aparecer en este teléfono: la marca
  /// tampoco se borra al cerrar sesión.
  Future<bool> avisoCoordinacionWhatsappDescartado() async =>
      await _almacen.read(key: _claveAvisoCoordinacionWhatsapp) == '1';

  Future<void> marcarAvisoCoordinacionWhatsappDescartado() =>
      _almacen.write(key: _claveAvisoCoordinacionWhatsapp, value: '1');

  Future<void> limpiar() async {
    await _almacen.delete(key: _claveTokenAcceso);
    await _almacen.delete(key: _claveTokenRefresco);
    await _almacen.delete(key: _claveUsuario);
    await _almacen.delete(key: _claveTema);
    await _almacen.delete(key: _claveTokenFcm);
  }
}

final almacenamientoSeguroProvider = Provider<AlmacenamientoSeguro>((ref) {
  return AlmacenamientoSeguro(
    const FlutterSecureStorage(
      aOptions: AndroidOptions(encryptedSharedPreferences: true),
    ),
  );
});
