import 'dart:math' as math;

import '../../data/modelos/pedido.dart';
import '../recogidas/agrupacion_recogidas.dart';
import '../recogidas/widgets/algoritmo_ruta.dart';

typedef Coordenada = ({double latitud, double longitud});

/// Qué paradas forman la ruta: las tiendas por recoger, los clientes por
/// entregar, o todo lo pendiente del repartidor (pestaña «Mapa»).
enum ModoRuta { recogidas, entregas, todas }

enum TipoParada { recogida, entrega }

/// Un punto del mapa que el repartidor debe visitar. En recogidas agrupa
/// todos los pedidos de una misma tienda; en entregas es un pedido.
class ParadaRuta {
  /// Identificador estable de la parada: no cambia aunque la ruta se
  /// recalcule y las paradas cambien de posición.
  final String clave;
  final TipoParada tipo;
  final double latitud;
  final double longitud;
  final List<Pedido> pedidos;

  const ParadaRuta({
    required this.clave,
    required this.tipo,
    required this.latitud,
    required this.longitud,
    required this.pedidos,
  });

  Coordenada get coordenada => (latitud: latitud, longitud: longitud);

  String? get nombre => tipo == TipoParada.recogida
      ? pedidos.first.nombreVendedor
      : pedidos.first.nombreCliente;

  /// Nombre del local donde se recoge; `null` en entregas y en pedidos
  /// antiguos sin local.
  String? get nombreLocal =>
      tipo == TipoParada.recogida ? pedidos.first.nombreLocal : null;
}

/// La ruta calculada: paradas en orden de visita y trazado para el mapa.
class RutaDelDia {
  /// Paradas en el orden en que deben visitarse.
  final List<ParadaRuta> paradas;

  /// Trazado de la ruta, desde el punto de partida hasta la última parada.
  /// Vacío si no hay nada que trazar (por ejemplo, una sola parada y sin
  /// ubicación del repartidor).
  final List<Coordenada> trazado;

  /// Pedidos que no tienen coordenadas y por eso no entran en la ruta.
  final List<Pedido> sinUbicacion;

  /// Entregas que el destinatario pidió recibir otro día: no son paradas de
  /// la ruta de hoy, ni se pintan en el mapa, ni cuentan como paradas.
  final List<Pedido> reprogramados;

  final double distanciaMetros;
  final double duracionSegundos;

  /// `true` si no se pudo obtener el trazado por calles: el orden es «más
  /// cercano primero» y el trazado une las paradas en línea recta.
  final bool aproximada;

  /// Ubicación del repartidor desde la que se calculó, si se conocía.
  final Coordenada? origen;

  const RutaDelDia({
    required this.paradas,
    required this.trazado,
    this.sinUbicacion = const [],
    this.reprogramados = const [],
    this.distanciaMetros = 0,
    this.duracionSegundos = 0,
    this.aproximada = false,
    this.origen,
  });

  static const vacia = RutaDelDia(paradas: [], trazado: []);

  String get firma => firmaDeParadas(paradas);

  /// Número de parada (desde 1) en la que se atiende el pedido, o `null` si
  /// el pedido no está en la ruta.
  int? numeroDeParada(String pedidoId) {
    for (var i = 0; i < paradas.length; i++) {
      if (paradas[i].pedidos.any((p) => p.id == pedidoId)) return i + 1;
    }
    return null;
  }

  /// «Local: …» de una parada de recogida, o `null` si el nombre del local no
  /// aporta nada (misma regla que las cabeceras de las listas: se muestra si
  /// no es el local por defecto o si la tienda tiene varias paradas).
  String? etiquetaLocalDe(ParadaRuta parada) {
    if (parada.tipo != TipoParada.recogida) return null;
    final vendedorId = parada.pedidos.first.vendedorId;
    final paradasDeLaTienda = vendedorId == null
        ? 1
        : paradas
            .where((p) =>
                p.tipo == TipoParada.recogida &&
                p.pedidos.first.vendedorId == vendedorId)
            .length;
    return etiquetaDeLocal(
      parada.nombreLocal,
      tiendaConVariasParadas: paradasDeLaTienda > 1,
    );
  }

  /// Los pedidos en el orden de la ruta; los que no tienen ubicación van al
  /// final, en el orden en que llegaron.
  List<Pedido> ordenar(List<Pedido> pedidos) {
    final numero = <String, int>{
      for (var i = 0; i < paradas.length; i++)
        for (final p in paradas[i].pedidos) p.id: i,
    };
    final posicionOriginal = <String, int>{
      for (var i = 0; i < pedidos.length; i++) pedidos[i].id: i,
    };
    final ordenados = [...pedidos];
    ordenados.sort((a, b) {
      final na = numero[a.id] ?? paradas.length;
      final nb = numero[b.id] ?? paradas.length;
      if (na != nb) return na.compareTo(nb);
      return posicionOriginal[a.id]!.compareTo(posicionOriginal[b.id]!);
    });
    return ordenados;
  }

  RutaDelDia copiarCon({
    List<ParadaRuta>? paradas,
    List<Pedido>? sinUbicacion,
    List<Pedido>? reprogramados,
  }) {
    return RutaDelDia(
      paradas: paradas ?? this.paradas,
      trazado: trazado,
      sinUbicacion: sinUbicacion ?? this.sinUbicacion,
      reprogramados: reprogramados ?? this.reprogramados,
      distanciaMetros: distanciaMetros,
      duracionSegundos: duracionSegundos,
      aproximada: aproximada,
      origen: origen,
    );
  }
}

/// Convierte los pedidos pendientes en paradas. Las recogidas se agrupan por
/// tienda + local (vendedor y local; en pedidos antiguos sin local, vendedor
/// y punto de origen): dos locales del mismo vendedor son dos paradas y dos
/// pedidos del mismo local, una. Cada entrega es su propia parada. El
/// resultado va ordenado por clave para que el mismo conjunto de pedidos
/// produzca siempre la misma consulta.
({List<ParadaRuta> paradas, List<Pedido> sinUbicacion}) construirParadas({
  List<Pedido> recogidas = const [],
  List<Pedido> entregas = const [],
}) {
  final porClave = <String, ParadaRuta>{};
  final sinUbicacion = <Pedido>[];

  for (final pedido in recogidas) {
    if (!pedido.tieneCoordenadasOrigen) {
      sinUbicacion.add(pedido);
      continue;
    }
    final latitud = pedido.latitudOrigen!;
    final longitud = pedido.longitudOrigen!;
    // Misma clave que las cabeceras de las listas. Sin vendedor no hay tienda
    // que identificar: cada punto de origen es una parada.
    final clave = pedido.vendedorId == null
        ? 'R:sin-vendedor:${puntoOrigenRedondeado(pedido)}'
        : 'R:${claveTiendaLocal(pedido)}';
    final existente = porClave[clave];
    if (existente == null) {
      porClave[clave] = ParadaRuta(
        clave: clave,
        tipo: TipoParada.recogida,
        latitud: latitud,
        longitud: longitud,
        pedidos: [pedido],
      );
    } else if (existente.pedidos.every((p) => p.id != pedido.id)) {
      existente.pedidos.add(pedido);
    }
  }

  for (final pedido in entregas) {
    if (!pedido.tieneCoordenadasDestino) {
      sinUbicacion.add(pedido);
      continue;
    }
    final clave = 'E:${pedido.id}';
    porClave.putIfAbsent(
      clave,
      () => ParadaRuta(
        clave: clave,
        tipo: TipoParada.entrega,
        latitud: pedido.latitudDestino!,
        longitud: pedido.longitudDestino!,
        pedidos: [pedido],
      ),
    );
  }

  final paradas = porClave.values.toList()
    ..sort((a, b) => a.clave.compareTo(b.clave));
  return (paradas: paradas, sinUbicacion: sinUbicacion);
}

/// Identifica un conjunto de paradas sin importar su orden.
String firmaDeParadas(Iterable<ParadaRuta> paradas) {
  final claves = paradas.map((p) => p.clave).toList()..sort();
  return claves.join('|');
}

/// Orden «más cercano primero» desde [origen]. Sin origen, conserva el orden
/// recibido. Es el respaldo cuando no hay conexión con el servicio de rutas.
List<ParadaRuta> ordenarParadasPorCercania(
  List<ParadaRuta> paradas,
  Coordenada? origen,
) {
  if (origen == null || paradas.length < 2) return [...paradas];
  final restantes = [...paradas];
  final resultado = <ParadaRuta>[];
  var actual = origen;
  while (restantes.isNotEmpty) {
    var mejor = 0;
    var mejorDistancia = double.infinity;
    for (var i = 0; i < restantes.length; i++) {
      final d = distanciaMetrosHaversine(
        actual.latitud,
        actual.longitud,
        restantes[i].latitud,
        restantes[i].longitud,
      );
      if (d < mejorDistancia) {
        mejorDistancia = d;
        mejor = i;
      }
    }
    final siguiente = restantes.removeAt(mejor);
    resultado.add(siguiente);
    actual = siguiente.coordenada;
  }
  return resultado;
}

/// Longitud en línea recta de un recorrido, en metros.
double longitudRecorridoMetros(List<Coordenada> puntos) {
  var total = 0.0;
  for (var i = 1; i < puntos.length; i++) {
    total += distanciaMetrosHaversine(
      puntos[i - 1].latitud,
      puntos[i - 1].longitud,
      puntos[i].latitud,
      puntos[i].longitud,
    );
  }
  return total;
}

/// Distancia mínima, en metros, de [punto] al [trazado]. Sirve para saber si
/// el repartidor se salió de la ruta. Devuelve infinito si no hay trazado.
double distanciaAlTrazadoMetros(List<Coordenada> trazado, Coordenada punto) {
  if (trazado.isEmpty) return double.infinity;
  if (trazado.length == 1) {
    return distanciaMetrosHaversine(
      punto.latitud,
      punto.longitud,
      trazado.first.latitud,
      trazado.first.longitud,
    );
  }

  // A escala de ciudad basta una proyección plana centrada en el punto.
  const metrosPorGrado = 111320.0;
  final escalaLongitud =
      metrosPorGrado * math.cos(punto.latitud * math.pi / 180);
  double x(Coordenada c) => (c.longitud - punto.longitud) * escalaLongitud;
  double y(Coordenada c) => (c.latitud - punto.latitud) * metrosPorGrado;

  var minima = double.infinity;
  for (var i = 1; i < trazado.length; i++) {
    final ax = x(trazado[i - 1]);
    final ay = y(trazado[i - 1]);
    final bx = x(trazado[i]);
    final by = y(trazado[i]);
    final dx = bx - ax;
    final dy = by - ay;
    final largo2 = dx * dx + dy * dy;
    // Proyección del punto (el origen del plano) sobre el segmento.
    final t = largo2 == 0
        ? 0.0
        : ((-ax * dx - ay * dy) / largo2).clamp(0.0, 1.0);
    final px = ax + t * dx;
    final py = ay + t * dy;
    final d = math.sqrt(px * px + py * py);
    if (d < minima) minima = d;
  }
  return minima;
}

/// Decodifica un polyline de Mapbox/Google (precisión 5).
List<Coordenada> decodificarPolyline(String codificado) {
  final coordenadas = <Coordenada>[];
  var indice = 0;
  var latitud = 0;
  var longitud = 0;

  int leerValor() {
    var resultado = 0;
    var desplazamiento = 0;
    int byte;
    do {
      byte = codificado.codeUnitAt(indice++) - 63;
      resultado |= (byte & 0x1f) << desplazamiento;
      desplazamiento += 5;
    } while (byte >= 0x20 && indice < codificado.length);
    return (resultado & 1) != 0 ? ~(resultado >> 1) : (resultado >> 1);
  }

  while (indice < codificado.length) {
    latitud += leerValor();
    if (indice >= codificado.length) break; // cadena truncada
    longitud += leerValor();
    coordenadas.add((latitud: latitud / 1e5, longitud: longitud / 1e5));
  }
  return coordenadas;
}
