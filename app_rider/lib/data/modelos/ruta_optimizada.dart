/// Respuesta de `POST /mapas/optimizar-ruta`.
class RutaOptimizada {
  /// Trazado completo de la ruta, como polyline codificado (precisión 5).
  final String geometriaPolyline;
  final double distanciaMetros;
  final double duracionSegundos;

  /// Orden de visita de los puntos enviados (índices base 0).
  final List<int> ordenWaypoints;

  /// `true` si el backend no pudo obtener el trazado por calles: la geometría
  /// une las paradas en línea recta y las cifras son estimadas.
  final bool aproximada;

  const RutaOptimizada({
    required this.geometriaPolyline,
    required this.distanciaMetros,
    required this.duracionSegundos,
    required this.ordenWaypoints,
    this.aproximada = false,
  });

  factory RutaOptimizada.fromJson(Map<String, dynamic> json) {
    return RutaOptimizada(
      geometriaPolyline: (json['geometriaPolyline'] as String?) ?? '',
      distanciaMetros: (json['distanciaMetros'] as num?)?.toDouble() ?? 0,
      duracionSegundos: (json['duracionSegundos'] as num?)?.toDouble() ?? 0,
      ordenWaypoints: ((json['ordenWaypoints'] as List?) ?? const [])
          .map((e) => (e as num).toInt())
          .toList(growable: false),
      aproximada: json['aproximada'] == true,
    );
  }
}
