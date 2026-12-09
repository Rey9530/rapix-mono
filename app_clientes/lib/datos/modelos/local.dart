/// Local (sucursal) de un vendedor: punto del que salen sus pedidos.
class Local {
  const Local({
    required this.id,
    required this.nombre,
    required this.direccion,
    required this.latitud,
    required this.longitud,
    required this.esPrincipal,
    this.nombreZona,
  });

  final String id;
  final String nombre;
  final String direccion;
  final double latitud;
  final double longitud;
  final bool esPrincipal;

  /// Zona de cobertura que contiene al local; `null` si hoy queda fuera de
  /// cobertura (no se pueden crear pedidos desde él).
  final String? nombreZona;

  bool get enCobertura => nombreZona != null;

  factory Local.desdeJson(Map<String, dynamic> json) {
    final zona = json['zona'];
    return Local(
      id: json['id'] as String,
      nombre: json['nombre'] as String? ?? '',
      direccion: json['direccion'] as String? ?? '',
      latitud: (json['latitud'] as num?)?.toDouble() ?? 0,
      longitud: (json['longitud'] as num?)?.toDouble() ?? 0,
      esPrincipal: json['esPrincipal'] as bool? ?? false,
      nombreZona: zona is Map ? zona['nombre'] as String? : null,
    );
  }

  static List<Local> listaDesdeJson(Object? json) {
    if (json is! List) return const [];
    return json
        .whereType<Map>()
        .map((e) => Local.desdeJson(Map<String, dynamic>.from(e)))
        .toList();
  }
}
