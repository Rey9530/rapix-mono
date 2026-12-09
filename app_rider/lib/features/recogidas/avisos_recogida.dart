import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Avisos que el repartidor envía al vendedor desde una parada de recogida.
enum TipoAvisoRecogida {
  /// «Voy en camino»: aviso normal.
  enCamino('EN_CAMINO'),

  /// «Ya llegué»: suena como alarma en la app del vendedor.
  llegue('LLEGUE');

  const TipoAvisoRecogida(this.valorApi);

  /// Valor del campo `tipo` de `POST /repartidores/yo/aviso-recogida`.
  final String valorApi;
}

/// Lo que la app sabe de un aviso ya enviado a una parada. El límite lo
/// decide el servidor; aquí solo se recuerda su última respuesta para
/// mostrar en el botón cuánto falta para poder repetirlo.
class EstadoAvisoParada {
  /// Cuándo podrá repetirse. `null` si no hay espera pendiente.
  final DateTime? proximoPermitidoEn;

  /// Día en que el servidor dijo que ya no quedan avisos (tope diario).
  final DateTime? agotadoEl;

  const EstadoAvisoParada({this.proximoPermitidoEn, this.agotadoEl});

  /// Ya no quedan avisos de este tipo para la parada en el día de [ahora].
  bool agotadoHoy(DateTime ahora) {
    final dia = agotadoEl;
    return dia != null &&
        dia.year == ahora.year &&
        dia.month == ahora.month &&
        dia.day == ahora.day;
  }

  /// Tiempo que falta para poder repetir el aviso; `null` si ya se puede.
  Duration? faltan(DateTime ahora) {
    final proximo = proximoPermitidoEn;
    if (proximo == null || !proximo.isAfter(ahora)) return null;
    return proximo.difference(ahora);
  }

  bool disponible(DateTime ahora) =>
      !agotadoHoy(ahora) && faltan(ahora) == null;
}

/// Texto del botón de un aviso según lo que se sabe de él.
String etiquetaBotonAviso(
  TipoAvisoRecogida tipo,
  EstadoAvisoParada? estado,
  DateTime ahora,
) {
  if (estado != null) {
    if (estado.agotadoHoy(ahora)) return 'Sin avisos hoy';
    final faltan = estado.faltan(ahora);
    if (faltan != null) return 'Avisado · ${textoEspera(faltan)}';
  }
  return switch (tipo) {
    TipoAvisoRecogida.enCamino => 'Voy en camino',
    TipoAvisoRecogida.llegue => 'Ya llegué',
  };
}

/// «28 min» (redondeando hacia arriba) o, por debajo del minuto, «45 s».
String textoEspera(Duration faltan) {
  if (faltan.inSeconds < 60) return '${faltan.inSeconds.clamp(1, 59)} s';
  return '${(faltan.inSeconds / 60).ceil()} min';
}

/// Mensaje de confirmación tras enviar un aviso.
String mensajeAvisoEnviado(
  TipoAvisoRecogida tipo,
  String tienda, {
  int? restantesHoy,
}) {
  switch (tipo) {
    case TipoAvisoRecogida.enCamino:
      return 'Le avisamos a $tienda que vas en camino';
    case TipoAvisoRecogida.llegue:
      final quedan = switch (restantesHoy) {
        null => '',
        0 => ' Era tu último aviso de hoy para este local.',
        1 => ' Te queda 1 aviso hoy.',
        _ => ' Te quedan $restantesHoy avisos hoy.',
      };
      return 'Le avisamos a $tienda que ya llegaste.$quedan';
  }
}

/// Clave del estado de un aviso: parada (tienda + local) y tipo.
String claveAviso(String claveParada, TipoAvisoRecogida tipo) =>
    '$claveParada|${tipo.valorApi}';

/// Estado de los avisos enviados en esta sesión, por [claveAviso]. Vive en
/// memoria: si la app se reinicia, el servidor sigue aplicando el límite y
/// su respuesta vuelve a llenar este estado.
final avisosRecogidaProveedor = StateProvider<Map<String, EstadoAvisoParada>>(
  (ref) => <String, EstadoAvisoParada>{},
);
