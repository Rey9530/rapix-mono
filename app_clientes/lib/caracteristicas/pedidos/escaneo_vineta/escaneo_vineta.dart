import 'package:dio/dio.dart';

import '../../../datos/modelos/lectura_vineta.dart';

/// Los datos del formulario de «Nuevo pedido» que puede llenar el escaneo.
enum CampoEscaneado { nombre, telefono, direccion, urlMapas, monto, notas }

extension CamposDeLectura on LecturaVineta {
  CampoVineta campo(CampoEscaneado cual) => switch (cual) {
    CampoEscaneado.nombre => nombreCliente,
    CampoEscaneado.telefono => telefonoCliente,
    CampoEscaneado.direccion => direccionDestino,
    CampoEscaneado.urlMapas => urlMapasDestino,
    CampoEscaneado.monto => montoContraEntrega,
    CampoEscaneado.notas => notasDestino,
  };
}

/// Texto que acompaña a un campo resaltado tras el escaneo, o `null` si el
/// dato se leyó con claridad y no hay nada que avisar.
String? avisoDeCampo(CampoEscaneado cual, CampoVineta campo) {
  if (cual == CampoEscaneado.monto) return _avisoDeMonto(campo);
  switch (campo.estado) {
    case EstadoCampoVineta.ok:
      return null;
    case EstadoCampoVineta.revisar:
      return 'Revisa este dato';
    case EstadoCampoVineta.vacio:
      final leido = campo.leido;
      return switch (cual) {
        CampoEscaneado.nombre => 'No lo encontramos en la viñeta. Escríbelo.',
        CampoEscaneado.telefono =>
          leido != null
              ? 'Leímos «$leido», pero no es un teléfono válido. Escríbelo.'
              : 'No lo encontramos en la viñeta. Escríbelo.',
        CampoEscaneado.direccion =>
          'No la encontramos en la viñeta. Escríbela.',
        CampoEscaneado.urlMapas =>
          leido != null
              ? 'El enlace que leímos no es de Google Maps. Pégalo a mano.'
              : 'La viñeta no trae enlace de Maps (opcional).',
        CampoEscaneado.monto => _avisoDeMonto(campo),
        CampoEscaneado.notas => 'La viñeta no trae notas (opcional).',
      };
  }
}

/// La viñeta dice lo que se cobra a quien recibe, pero el campo del formulario
/// es el valor del paquete y el envío se suma aparte: el monto leído siempre
/// se marca, para que el vendedor confirme que no incluye el envío.
String _avisoDeMonto(CampoVineta campo) {
  const aclaracion =
      'Aquí va solo el valor del paquete: el envío se suma aparte.';
  switch (campo.estado) {
    case EstadoCampoVineta.ok:
      return 'La viñeta dice cobrar \$${campo.valor}. $aclaracion';
    case EstadoCampoVineta.revisar:
      return 'Revisa este dato. La viñeta dice cobrar \$${campo.valor}. '
          '$aclaracion';
    case EstadoCampoVineta.vacio:
      return campo.leido != null
          ? 'No pudimos leer bien el monto. Escribe el valor del paquete.'
          : 'No encontramos un monto en la viñeta. Escribe el valor del '
                'paquete o elige «Prepagado».';
  }
}

/// Resumen que se muestra en la tarjeta tras un escaneo correcto.
String resumenDeEscaneo(int porRevisar) => porRevisar == 0
    ? 'Viñeta leída. Revisa los datos antes de crear el pedido.'
    : 'Viñeta leída. Revisa los datos marcados en ámbar antes de crear el '
          'pedido.';

/// Qué puede hacer el usuario ante un escaneo fallido.
enum TipoFalloEscaneo {
  /// La foto no se pudo leer: conviene tomar otra.
  ilegible,

  /// Se alcanzó el tope de escaneos: reintentar ahora no sirve.
  limite,

  /// Sin conexión, proveedor caído o tiempo agotado: se puede reintentar.
  servicio,
}

class ExcepcionEscaneoVineta implements Exception {
  const ExcepcionEscaneoVineta(this.tipo, this.mensaje);

  final TipoFalloEscaneo tipo;
  final String mensaje;

  bool get sePuedeReintentar => tipo != TipoFalloEscaneo.limite;

  String get titulo => switch (tipo) {
    TipoFalloEscaneo.ilegible => 'Probemos con otra foto',
    TipoFalloEscaneo.limite => 'Límite de escaneos',
    TipoFalloEscaneo.servicio => 'No se pudo escanear',
  };

  @override
  String toString() => mensaje;

  /// Traduce el error HTTP del backend (o la falta de conexión) a un mensaje
  /// para el usuario. El formulario nunca se toca cuando el escaneo falla.
  factory ExcepcionEscaneoVineta.desdeDio(DioException error) {
    final respuesta = error.response;
    if (respuesta == null) {
      return const ExcepcionEscaneoVineta(
        TipoFalloEscaneo.servicio,
        'No hay conexión o el servidor tardó demasiado. '
        'Inténtalo de nuevo o llena el pedido a mano.',
      );
    }
    final datos = respuesta.data;
    final codigo = datos is Map ? datos['codigo'] : null;
    final recibido = datos is Map ? datos['mensaje'] : null;
    final mensaje = recibido is String && recibido.isNotEmpty ? recibido : null;
    switch (codigo) {
      case 'VINETA_ILEGIBLE':
      case 'VINETA_NO_PROCESABLE':
      case 'VINETA_FORMATO_NO_ADMITIDO':
        return ExcepcionEscaneoVineta(
          TipoFalloEscaneo.ilegible,
          mensaje ?? 'No pudimos leer la viñeta. Acércate y busca buena luz.',
        );
      case 'ESCANEO_VINETA_LIMITE':
        return ExcepcionEscaneoVineta(
          TipoFalloEscaneo.limite,
          mensaje ??
              'Alcanzaste el límite de escaneos; inténtalo más tarde o llena '
                  'el pedido a mano.',
        );
    }
    if (respuesta.statusCode == 413) {
      return const ExcepcionEscaneoVineta(
        TipoFalloEscaneo.ilegible,
        'La foto pesa demasiado. Toma otra, más cerca de la viñeta.',
      );
    }
    return ExcepcionEscaneoVineta(
      TipoFalloEscaneo.servicio,
      codigo is String && mensaje != null
          ? mensaje
          : 'El escaneo no está disponible en este momento. '
                'Puedes llenar el pedido a mano.',
    );
  }
}
