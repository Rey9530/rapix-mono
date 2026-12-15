import '../../nucleo/util/parseo_json.dart';

class Pedido {
  Pedido({
    required this.id,
    required this.codigoSeguimiento,
    required this.estado,
    required this.nombreCliente,
    required this.telefonoCliente,
    required this.direccionOrigen,
    required this.latitudOrigen,
    required this.longitudOrigen,
    required this.direccionDestino,
    required this.latitudDestino,
    required this.longitudDestino,
    required this.metodoPago,
    required this.creadoEn,
    this.emailCliente,
    this.descripcionPaquete,
    this.urlFotoPaquete,
    this.montoContraEntrega,
    this.tarifaTotal,
    this.costoEnvio,
    this.modoFacturacion,
    this.notasOrigen,
    this.notasDestino,
    this.zonaOrigen,
    this.localId,
    this.nombreLocal,
    this.zonaDestino,
    this.pesoPaqueteKg,
    this.valorDeclarado,
    this.motivoCancelado,
    this.motivoFallo,
    this.programadoPara,
    this.recogidoEn,
    this.enIntercambioEn,
    this.entregadoEn,
    this.canceladoEn,
    this.repartidorRecogida,
    this.repartidorEntrega,
    this.eventos = const [],
    this.comprobantes = const [],
  });

  final String id;
  final String codigoSeguimiento;
  final String estado;
  final String nombreCliente;
  final String telefonoCliente;
  final String? emailCliente;
  final String direccionOrigen;
  final double latitudOrigen;
  final double longitudOrigen;
  final String direccionDestino;
  final double latitudDestino;
  final double longitudDestino;
  final String metodoPago;
  final DateTime? creadoEn;
  final String? descripcionPaquete;
  final String? urlFotoPaquete;
  final double? montoContraEntrega;
  final double? tarifaTotal;
  final double? costoEnvio;
  final String? modoFacturacion;
  final String? notasOrigen;
  final String? notasDestino;
  final ZonaResumen? zonaOrigen;

  /// Local del vendedor del que sale el pedido (null en pedidos antiguos).
  final String? localId;
  final String? nombreLocal;
  final ZonaResumen? zonaDestino;
  final double? pesoPaqueteKg;
  final double? valorDeclarado;
  final String? motivoCancelado;
  final String? motivoFallo;
  final DateTime? programadoPara;
  final DateTime? recogidoEn;
  final DateTime? enIntercambioEn;
  final DateTime? entregadoEn;
  final DateTime? canceladoEn;
  final RepartidorAsignado? repartidorRecogida;
  final RepartidorAsignado? repartidorEntrega;
  final List<EventoPedido> eventos;
  final List<ComprobantePedido> comprobantes;

  /// Envío que el vendedor paga al repartidor al recoger: el costo de envío
  /// si el pedido se factura por envío; 0 con paquete recargado.
  double get envioAlRecoger =>
      modoFacturacion == 'POR_ENVIO' ? (costoEnvio ?? 0) : 0;

  /// Valor del paquete: lo que paga el cliente (`montoContraEntrega`) menos
  /// el envío que se le suma y que al vendedor le vuelve en el depósito. Es
  /// lo que el vendedor recibe en limpio. `null` si no es contra entrega.
  double? get valorPaquete {
    final monto = montoContraEntrega;
    if (metodoPago != 'CONTRA_ENTREGA' || monto == null) return null;
    return ((monto * 100).round() - (envioAlRecoger * 100).round()) / 100;
  }

  factory Pedido.desdeJson(Map<String, dynamic> json) {
    final costoEnvioBruto = parseDoubleSeguro(json['costoEnvio']);
    return Pedido(
      id: json['id'] as String,
      codigoSeguimiento: json['codigoSeguimiento'] as String? ?? '',
      estado: json['estado'] as String,
      nombreCliente: json['nombreCliente'] as String? ?? '',
      telefonoCliente: json['telefonoCliente'] as String? ?? '',
      emailCliente: json['emailCliente'] as String?,
      direccionOrigen: json['direccionOrigen'] as String? ?? '',
      latitudOrigen: parseDoubleSeguroODefault(json['latitudOrigen']),
      longitudOrigen: parseDoubleSeguroODefault(json['longitudOrigen']),
      direccionDestino: json['direccionDestino'] as String? ?? '',
      latitudDestino: parseDoubleSeguroODefault(json['latitudDestino']),
      longitudDestino: parseDoubleSeguroODefault(json['longitudDestino']),
      metodoPago: json['metodoPago'] as String? ?? 'CONTRA_ENTREGA',
      creadoEn: _fecha(json['creadoEn']),
      descripcionPaquete: json['descripcionPaquete'] as String?,
      urlFotoPaquete: json['urlFotoPaquete'] as String?,
      montoContraEntrega: parseDoubleSeguro(json['montoContraEntrega']),
      tarifaTotal: parseDoubleSeguro(json['tarifaTotal'] ?? json['costoEnvio']),
      costoEnvio: costoEnvioBruto,
      modoFacturacion: json['modoFacturacion'] as String?,
      notasOrigen: json['notasOrigen'] as String?,
      notasDestino: json['notasDestino'] as String?,
      zonaOrigen: _zona(json['zonaOrigen']),
      localId: json['localId'] as String?,
      nombreLocal: json['local'] is Map
          ? (json['local'] as Map)['nombre'] as String?
          : null,
      zonaDestino: _zona(json['zonaDestino']),
      pesoPaqueteKg: parseDoubleSeguro(json['pesoPaqueteKg']),
      valorDeclarado: parseDoubleSeguro(json['valorDeclarado']),
      motivoCancelado: json['motivoCancelado'] as String?,
      motivoFallo: json['motivoFallo'] as String?,
      programadoPara: _fecha(json['programadoPara']),
      recogidoEn: _fecha(json['recogidoEn']),
      enIntercambioEn: _fecha(json['enIntercambioEn']),
      entregadoEn: _fecha(json['entregadoEn']),
      canceladoEn: _fecha(json['canceladoEn']),
      repartidorRecogida: _repartidor(json['repartidorRecogida']),
      repartidorEntrega: _repartidor(json['repartidorEntrega']),
      eventos: (json['eventos'] as List?)
              ?.map((e) => EventoPedido.desdeJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      comprobantes: (json['comprobantes'] as List?)
              ?.map((e) =>
                  ComprobantePedido.desdeJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
    );
  }

  static RepartidorAsignado? _repartidor(dynamic raw) {
    if (raw == null) return null;
    return RepartidorAsignado.desdeJson(raw as Map<String, dynamic>);
  }

  static ZonaResumen? _zona(dynamic raw) {
    if (raw == null) return null;
    return ZonaResumen.desdeJson(raw as Map<String, dynamic>);
  }

  static DateTime? _fecha(dynamic raw) {
    if (raw == null) return null;
    if (raw is String && raw.isEmpty) return null;
    return DateTime.tryParse(raw.toString());
  }

  static const _estadosTerminales = {'ENTREGADO', 'CANCELADO', 'DEVUELTO'};

  static bool esEstadoTerminal(String estado) =>
      _estadosTerminales.contains(estado);

  bool get esEditable => !esEstadoTerminal(estado);
}

class ZonaResumen {
  ZonaResumen({required this.id, required this.codigo, required this.nombre});

  final String id;
  final String codigo;
  final String nombre;

  factory ZonaResumen.desdeJson(Map<String, dynamic> json) {
    return ZonaResumen(
      id: json['id'] as String? ?? '',
      codigo: json['codigo'] as String? ?? '',
      nombre: json['nombre'] as String? ?? '',
    );
  }
}

class RepartidorAsignado {
  RepartidorAsignado({
    required this.id,
    required this.nombreCompleto,
    this.telefono,
    this.latitud,
    this.longitud,
  });

  final String id;
  final String nombreCompleto;
  final String? telefono;
  final double? latitud;
  final double? longitud;

  factory RepartidorAsignado.desdeJson(Map<String, dynamic> json) {
    final ubicacion = json['ubicacionActual'] as Map<String, dynamic>?;
    final usuario = json['usuario'] as Map<String, dynamic>? ?? json;
    return RepartidorAsignado(
      id: (json['id'] ?? usuario['id']) as String,
      nombreCompleto: usuario['nombreCompleto'] as String? ?? '',
      telefono: usuario['telefono'] as String?,
      latitud: parseDoubleSeguro(ubicacion?['latitud']),
      longitud: parseDoubleSeguro(ubicacion?['longitud']),
    );
  }
}

class EventoPedido {
  EventoPedido({
    required this.id,
    required this.tipo,
    required this.creadoEn,
    this.estadoNuevo,
    this.notas,
  });

  final String id;
  final String tipo;
  final DateTime? creadoEn;
  final String? estadoNuevo;
  final String? notas;

  /// El evento es un aviso del repartidor («voy en camino» / «ya llegué») y
  /// no un cambio de estado del pedido.
  bool get esAvisoDelRepartidor =>
      tipo == 'AVISO_EN_CAMINO' || tipo == 'AVISO_LLEGADA';

  /// Título del evento en el historial.
  String get titulo => switch (tipo) {
    'AVISO_EN_CAMINO' => 'El repartidor va en camino a tu local',
    'AVISO_LLEGADA' => 'El repartidor llegó a tu local',
    // Cambió el día de entrega, no el estado del pedido: `estadoNuevo` trae
    // el estado que ya tenía y no debe usarse como título.
    'ENTREGA_REPROGRAMADA' => 'Cambio en la fecha de entrega',
    _ => (estadoNuevo ?? tipo).replaceAll('_', ' '),
  };

  /// Notas a mostrar bajo el título. En un aviso el título ya dice lo que
  /// pasó, así que solo se muestra la nota que haya escrito el repartidor.
  String? get notasVisibles {
    final texto = notas?.trim();
    if (texto == null || texto.isEmpty) return null;
    if (!esAvisoDelRepartidor) return texto;
    const marca = ' Nota: ';
    final posicion = texto.indexOf(marca);
    return posicion < 0 ? null : texto.substring(posicion + marca.length);
  }

  factory EventoPedido.desdeJson(Map<String, dynamic> json) {
    final estado = json['estado'] as String?;
    return EventoPedido(
      id: json['id'] as String,
      tipo: (json['tipo'] as String?) ?? estado ?? '',
      // Una fecha ausente o ilegible queda en null: antes se sustituía en
      // silencio por «ahora» y el evento aparecía con una fecha inventada.
      creadoEn: DateTime.tryParse(json['creadoEn'] as String? ?? ''),
      estadoNuevo: (json['estadoNuevo'] as String?) ?? estado,
      notas: json['notas'] as String?,
    );
  }
}

/// Devuelve los eventos del más antiguo al más reciente, igual que el
/// historial del panel de administración.
///
/// El backend ya los envía en ese orden; se reordenan por si llegaran
/// mezclados, usando la posición original para desempatar instantes iguales.
/// Si algún evento no tiene fecha se respeta el orden del backend.
List<EventoPedido> eventosEnOrdenCronologico(List<EventoPedido> eventos) {
  if (eventos.any((e) => e.creadoEn == null)) return [...eventos];
  final indexados = [
    for (var i = 0; i < eventos.length; i++) (indice: i, evento: eventos[i]),
  ];
  indexados.sort((a, b) {
    final porFecha = a.evento.creadoEn!.compareTo(b.evento.creadoEn!);
    return porFecha != 0 ? porFecha : a.indice.compareTo(b.indice);
  });
  return [for (final par in indexados) par.evento];
}

class ComprobantePedido {
  ComprobantePedido({
    required this.id,
    required this.tipo,
    required this.url,
    this.descripcion,
  });

  final String id;
  final String tipo;
  final String url;
  final String? descripcion;

  factory ComprobantePedido.desdeJson(Map<String, dynamic> json) {
    return ComprobantePedido(
      id: json['id'] as String,
      tipo: json['tipo'] as String? ?? 'FOTO',
      // El backend envía la foto en `urlFoto` (modelo ComprobanteEntrega);
      // `url` y `urlPublica` se aceptan por compatibilidad.
      url: _primerTexto([json['urlFoto'], json['url'], json['urlPublica']]),
      descripcion: (json['descripcion'] ?? json['notas']) as String?,
    );
  }

  /// `true` si hay una foto que mostrar.
  bool get tieneFoto => url.isNotEmpty;

  static String _primerTexto(List<dynamic> candidatos) {
    for (final valor in candidatos) {
      if (valor is String && valor.trim().isNotEmpty) return valor.trim();
    }
    return '';
  }
}
