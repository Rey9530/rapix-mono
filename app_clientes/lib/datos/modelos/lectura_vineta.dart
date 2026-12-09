/// Resultado de «Escanear viñeta» (`POST /pedidos/escanear-vineta`): lo que la
/// IA leyó en la foto, ya normalizado por el backend, campo por campo.
library;

/// `ok`: se leyó con claridad. `revisar`: hay valor, pero dudoso.
/// `vacio`: no venía en la viñeta o no se pudo leer.
enum EstadoCampoVineta { ok, revisar, vacio }

class CampoVineta {
  const CampoVineta({this.valor, required this.estado, this.leido});

  static const vacio = CampoVineta(estado: EstadoCampoVineta.vacio);

  final String? valor;
  final EstadoCampoVineta estado;

  /// Lo que se leyó cuando el backend lo descartó por no tener un formato
  /// válido (por ejemplo, un teléfono al que le faltan dígitos).
  final String? leido;

  bool get tieneValor => valor != null && valor!.isNotEmpty;

  factory CampoVineta.desdeJson(Object? json) {
    if (json is! Map) return vacio;
    final valor = json['valor'];
    final texto = valor is String && valor.trim().isNotEmpty ? valor : null;
    final leido = json['leido'];
    return CampoVineta(
      valor: texto,
      // Sin valor siempre es «vacío», diga lo que diga el estado recibido; y
      // cualquier estado desconocido se trata como «revisar», nunca como ok.
      estado: texto == null
          ? EstadoCampoVineta.vacio
          : json['estado'] == 'OK'
          ? EstadoCampoVineta.ok
          : EstadoCampoVineta.revisar,
      leido: leido is String && leido.trim().isNotEmpty ? leido : null,
    );
  }
}

class LecturaVineta {
  const LecturaVineta({
    required this.nombreCliente,
    required this.telefonoCliente,
    required this.direccionDestino,
    required this.urlMapasDestino,
    required this.montoContraEntrega,
    required this.notasDestino,
    this.restantesHoy,
  });

  final CampoVineta nombreCliente;
  final CampoVineta telefonoCliente;
  final CampoVineta direccionDestino;
  final CampoVineta urlMapasDestino;
  final CampoVineta montoContraEntrega;
  final CampoVineta notasDestino;

  /// Escaneos que le quedan hoy al vendedor.
  final int? restantesHoy;

  factory LecturaVineta.desdeJson(Map<String, dynamic> json) {
    final campos = json['campos'];
    final mapa = campos is Map ? campos : const <String, dynamic>{};
    final restantes = json['restantesHoy'];
    return LecturaVineta(
      nombreCliente: CampoVineta.desdeJson(mapa['nombreCliente']),
      telefonoCliente: CampoVineta.desdeJson(mapa['telefonoCliente']),
      direccionDestino: CampoVineta.desdeJson(mapa['direccionDestino']),
      urlMapasDestino: CampoVineta.desdeJson(mapa['urlMapasDestino']),
      montoContraEntrega: CampoVineta.desdeJson(mapa['montoContraEntrega']),
      notasDestino: CampoVineta.desdeJson(mapa['notasDestino']),
      restantesHoy: restantes is num ? restantes.toInt() : null,
    );
  }
}
