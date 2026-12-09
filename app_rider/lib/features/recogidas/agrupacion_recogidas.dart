import '../../data/modelos/pedido.dart';

/// Clave del grupo donde caen los pedidos que llegan sin `vendedorId`.
const String kClaveSinVendedor = '__sin_vendedor__';

/// Nombre que el backend le pone al primer local de todo vendedor.
const String kNombreLocalPrincipal = 'Local principal';

/// Clave de la parada de recogida de [pedido]: la tienda y el local del que
/// sale. Es la única fuente de la agrupación «por tienda + local» de las
/// listas y de las paradas de la ruta.
///
/// - Con `localId`: `vendedorId|localId`.
/// - Sin `localId` (pedido antiguo): `vendedorId|latitud,longitud`, con las
///   coordenadas de origen redondeadas a 5 decimales (≈ 1 m).
/// - Sin `vendedorId`: [kClaveSinVendedor].
String claveTiendaLocal(Pedido pedido) {
  final vendedorId = pedido.vendedorId;
  if (vendedorId == null) return kClaveSinVendedor;
  final localId = pedido.localId;
  if (localId != null && localId.isNotEmpty) return '$vendedorId|$localId';
  return '$vendedorId|${puntoOrigenRedondeado(pedido)}';
}

/// Coordenadas de origen de [pedido] redondeadas a 5 decimales, o
/// `sin-ubicacion` si el pedido no las tiene.
String puntoOrigenRedondeado(Pedido pedido) {
  final latitud = pedido.latitudOrigen;
  final longitud = pedido.longitudOrigen;
  if (latitud == null || longitud == null) return 'sin-ubicacion';
  return '${latitud.toStringAsFixed(5)},${longitud.toStringAsFixed(5)}';
}

/// Texto «Local: …» para la cabecera de una parada, o `null` cuando el nombre
/// del local no aporta nada: no hay nombre, o es el local por defecto
/// ([kNombreLocalPrincipal]) y la tienda solo tiene esa parada en la lista.
String? etiquetaDeLocal(
  String? nombreLocal, {
  required bool tiendaConVariasParadas,
}) {
  final nombre = nombreLocal?.trim();
  if (nombre == null || nombre.isEmpty) return null;
  if (nombre == kNombreLocalPrincipal && !tiendaConVariasParadas) return null;
  return 'Local: $nombre';
}

/// Los pedidos que se recogen en un mismo local de una misma tienda.
class GrupoTiendaLocal {
  /// Resultado de [claveTiendaLocal] para todos los pedidos del grupo.
  final String clave;

  /// `null` solo en el grupo «sin vendedor».
  final String? vendedorId;

  /// Nombre del negocio, o «Sin vendedor».
  final String nombre;

  final String? nombreLocal;

  /// Dirección de recogida del grupo: la del local.
  final String? direccion;

  /// `true` si la misma tienda aparece con más de un grupo en la lista.
  final bool tiendaConVariasParadas;

  final List<Pedido> pedidos;

  const GrupoTiendaLocal({
    required this.clave,
    required this.vendedorId,
    required this.nombre,
    required this.nombreLocal,
    required this.direccion,
    required this.tiendaConVariasParadas,
    required this.pedidos,
  });

  /// «Local: …» si el nombre del local aporta algo; si no, `null`.
  String? get etiquetaLocal => etiquetaDeLocal(
    nombreLocal,
    tiendaConVariasParadas: tiendaConVariasParadas,
  );

  /// Líneas que van bajo el título de la cabecera: el local (si aporta algo)
  /// y, cuando la tienda tiene varias paradas en la lista, la dirección de
  /// esta, que es lo que permite distinguirlas. `null` si no hay nada que
  /// añadir al nombre del negocio.
  String? get subtitulo {
    final lineas = <String>[
      ?etiquetaLocal,
      if (tiendaConVariasParadas) ?direccion,
    ];
    return lineas.isEmpty ? null : lineas.join('\n');
  }
}

/// Agrupa [pedidos] por tienda + local ([claveTiendaLocal]). Los grupos salen
/// en el orden en que aparece su primer pedido, y dentro de cada grupo los
/// pedidos conservan el orden recibido: si la lista viene ordenada según la
/// ruta, los grupos quedan en orden de visita.
List<GrupoTiendaLocal> agruparPorTiendaYLocal(Iterable<Pedido> pedidos) {
  // Los mapas literales de Dart conservan el orden de inserción.
  final porClave = <String, List<Pedido>>{};
  for (final pedido in pedidos) {
    porClave
        .putIfAbsent(claveTiendaLocal(pedido), () => <Pedido>[])
        .add(pedido);
  }

  final gruposPorVendedor = <String, int>{};
  for (final grupo in porClave.values) {
    final vendedorId = grupo.first.vendedorId;
    if (vendedorId == null) continue;
    gruposPorVendedor[vendedorId] = (gruposPorVendedor[vendedorId] ?? 0) + 1;
  }

  return [
    for (final MapEntry(key: clave, value: grupo) in porClave.entries)
      _construirGrupo(
        clave,
        grupo,
        tiendaConVariasParadas:
            (gruposPorVendedor[grupo.first.vendedorId] ?? 0) > 1,
      ),
  ];
}

GrupoTiendaLocal _construirGrupo(
  String clave,
  List<Pedido> pedidos, {
  required bool tiendaConVariasParadas,
}) {
  final vendedorId = pedidos.first.vendedorId;
  // En el grupo «sin vendedor» se mezclan orígenes que no tienen relación:
  // ni el local ni la dirección de un pedido valen para los demás.
  final conVendedor = vendedorId != null;
  return GrupoTiendaLocal(
    clave: clave,
    vendedorId: vendedorId,
    nombre: _primero(pedidos, (p) => p.nombreVendedor) ?? 'Sin vendedor',
    nombreLocal: conVendedor ? _primero(pedidos, (p) => p.nombreLocal) : null,
    direccion: conVendedor ? _primero(pedidos, (p) => p.direccionOrigen) : null,
    tiendaConVariasParadas: tiendaConVariasParadas,
    pedidos: pedidos,
  );
}

/// Primer valor con texto que da [selector] sobre [pedidos].
String? _primero(List<Pedido> pedidos, String? Function(Pedido) selector) {
  for (final pedido in pedidos) {
    final valor = selector(pedido)?.trim();
    if (valor != null && valor.isNotEmpty) return valor;
  }
  return null;
}
