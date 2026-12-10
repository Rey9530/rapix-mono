import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart' as geo;

import '../../core/proveedores_globales.dart';
import '../../data/modelos/pedido.dart';
import '../en_curso/proveedor_en_curso.dart';
import '../entregas/proveedor_entregas.dart';
import '../entregas/reprogramacion_entrega.dart';
import '../recogidas/proveedor_recogidas.dart';
import 'ruta_del_dia.dart';

/// Si el repartidor se aleja más que esto del trazado, la ruta se recalcula
/// desde donde está.
const double kDesvioRecalculoMetros = 150;

/// Tiempo mínimo entre dos recálculos provocados por el movimiento del
/// repartidor. Los cambios en las paradas (una completada, una nueva)
/// recalculan de inmediato.
const Duration kIntervaloMinimoRecalculo = Duration(seconds: 60);

/// Máximo de paradas que el backend acepta en un cálculo.
const int kMaximoParadasPorCalculo = 49;

/// Estimación para la ruta de respaldo: las calles alargan la línea recta
/// alrededor de un 40 % y en ciudad se promedian unos 25 km/h.
const double _factorCalles = 1.4;
const double _velocidadUrbanaMps = 25 / 3.6;

typedef LectorPosicion = Future<Coordenada?> Function();

/// Lee la ubicación del repartidor **sin pedir permisos**: solo responde si
/// el permiso ya estaba concedido. Así las listas pueden ordenarse desde la
/// ubicación real sin mostrar diálogos que el repartidor no provocó.
Future<Coordenada?> leerPosicionSinPedirPermiso() async {
  try {
    if (!await geo.Geolocator.isLocationServiceEnabled()) return null;
    final permiso = await geo.Geolocator.checkPermission();
    if (permiso != geo.LocationPermission.whileInUse &&
        permiso != geo.LocationPermission.always) {
      return null;
    }
    geo.Position? posicion;
    try {
      posicion = await geo.Geolocator.getCurrentPosition(
        locationSettings: const geo.LocationSettings(
          accuracy: geo.LocationAccuracy.high,
          timeLimit: Duration(seconds: 6),
        ),
      );
    } catch (_) {
      // Sin señal a tiempo: vale la última posición conocida, aunque pueda
      // estar desfasada; la ruta se recalcula cuando llegue una nueva.
      posicion = await geo.Geolocator.getLastKnownPosition();
    }
    if (posicion == null) return null;
    return (latitud: posicion.latitude, longitud: posicion.longitude);
  } catch (_) {
    return null;
  }
}

final posicionConocidaRiderProveedor = Provider<LectorPosicion>(
  (ref) => leerPosicionSinPedirPermiso,
);

/// Reloj inyectable para poder probar los intervalos de recálculo.
final relojRutaProveedor = Provider<DateTime Function()>(
  (ref) => DateTime.now,
);

/// Ruta del repartidor para cada modo. La usan los mapas (para dibujar) y
/// las listas (para mostrar los pedidos en el mismo orden).
final rutaProveedor =
    AsyncNotifierProvider.family<ControladorRuta, RutaDelDia, ModoRuta>(
  ControladorRuta.new,
);

class ControladorRuta extends FamilyAsyncNotifier<RutaDelDia, ModoRuta> {
  Coordenada? _posicion;
  RutaDelDia? _ultima;
  DateTime? _calculadaEn;
  bool _recalculando = false;

  /// Última ubicación conocida del repartidor.
  Coordenada? get posicion => _posicion;

  @override
  Future<RutaDelDia> build(ModoRuta arg) async {
    final recogidas = arg == ModoRuta.entregas
        ? const <Pedido>[]
        : await ref.watch(recogidasPendientesProveedor.future);
    final entregas = <Pedido>[
      if (arg != ModoRuta.recogidas)
        ...await ref.watch(entregasPendientesProveedor.future),
      if (arg == ModoRuta.todas)
        ...await ref.watch(pedidosEnCursoProveedor.future),
    ];
    // Las entregas que el destinatario pidió para otro día no entran en la
    // ruta de hoy: ni paradas, ni marcadores, ni recuento. Las recogidas no
    // se tocan: el paquete se recoge igual.
    final separadas = separarReprogramados(entregas);
    final vistos = <String>{};
    final reprogramados = <Pedido>[
      for (final p in separadas.reprogramados)
        if (vistos.add(p.id)) p,
    ];
    final base = construirParadas(
      recogidas: recogidas,
      entregas: separadas.deHoy,
    );

    _posicion ??= await ref.read(posicionConocidaRiderProveedor)();

    // Mismas paradas que la vez anterior (por ejemplo, al deslizar para
    // refrescar): se conserva el orden y el trazado, sin gastar otro cálculo.
    final previa = _ultima;
    if (previa != null && previa.firma == firmaDeParadas(base.paradas)) {
      final porClave = {for (final p in base.paradas) p.clave: p};
      return _ultima = previa.copiarCon(
        paradas: [for (final p in previa.paradas) porClave[p.clave]!],
        sinUbicacion: base.sinUbicacion,
        reprogramados: reprogramados,
      );
    }
    return _calcular(base.paradas, base.sinUbicacion, reprogramados);
  }

  /// Los mapas avisan aquí de cada posición nueva del GPS. Solo se recalcula
  /// si antes no se conocía la ubicación o si, pasado el intervalo mínimo,
  /// el repartidor se desvió del trazado o la ruta era aproximada.
  Future<void> informarPosicion(double latitud, double longitud) async {
    _posicion = (latitud: latitud, longitud: longitud);
    final ruta = _ultima;
    if (ruta == null || ruta.paradas.isEmpty) return;
    if (_recalculando || state.isLoading) return;
    if (!_debeRecalcular(ruta)) return;

    _recalculando = true;
    try {
      final paradas = [...ruta.paradas]
        ..sort((a, b) => a.clave.compareTo(b.clave));
      state = AsyncData(
        await _calcular(paradas, ruta.sinUbicacion, ruta.reprogramados),
      );
    } finally {
      _recalculando = false;
    }
  }

  /// Vuelve a calcular la ruta aunque las paradas no hayan cambiado (botón
  /// «Recargar» de los mapas).
  Future<void> recalcularAhora() async {
    _ultima = null;
    ref.invalidateSelf();
    try {
      await future;
    } catch (_) {
      // El estado de error queda disponible para quien observe el proveedor.
    }
  }

  bool _debeRecalcular(RutaDelDia ruta) {
    final posicion = _posicion;
    if (posicion == null) return false;
    if (ruta.origen == null) return true;
    final calculadaEn = _calculadaEn;
    if (calculadaEn != null &&
        ref.read(relojRutaProveedor)().difference(calculadaEn) <
            kIntervaloMinimoRecalculo) {
      return false;
    }
    if (ruta.aproximada) return true;
    return distanciaAlTrazadoMetros(ruta.trazado, posicion) >
        kDesvioRecalculoMetros;
  }

  Future<RutaDelDia> _calcular(
    List<ParadaRuta> paradas,
    List<Pedido> sinUbicacion,
    List<Pedido> reprogramados,
  ) async {
    final origen = _posicion;
    _calculadaEn = ref.read(relojRutaProveedor)();

    if (paradas.isEmpty) {
      return _ultima = RutaDelDia(
        paradas: const [],
        trazado: const [],
        sinUbicacion: sinUbicacion,
        reprogramados: reprogramados,
        origen: origen,
      );
    }

    final puntos = <Coordenada>[
      ?origen,
      ...paradas.map((p) => p.coordenada),
    ];
    if (puntos.length < 2) {
      // Una sola parada y sin ubicación del repartidor: no hay qué trazar.
      return _ultima = RutaDelDia(
        paradas: paradas,
        trazado: const [],
        sinUbicacion: sinUbicacion,
        reprogramados: reprogramados,
      );
    }

    if (paradas.length <= kMaximoParadasPorCalculo) {
      try {
        final respuesta =
            await ref.read(mapasRepositorioProveedor).optimizarRuta(puntos);
        final desplazamiento = origen != null ? 1 : 0;
        final ordenadas = <ParadaRuta>[
          for (final indice in respuesta.ordenWaypoints)
            if (indice >= desplazamiento &&
                indice - desplazamiento < paradas.length)
              paradas[indice - desplazamiento],
        ];
        final completa = ordenadas.length == paradas.length &&
            ordenadas.map((p) => p.clave).toSet().length == paradas.length;
        if (completa) {
          final trazado = decodificarPolyline(respuesta.geometriaPolyline);
          return _ultima = RutaDelDia(
            paradas: ordenadas,
            trazado: trazado.length >= 2
                ? trazado
                : [
                    ?origen,
                    ...ordenadas.map((p) => p.coordenada),
                  ],
            sinUbicacion: sinUbicacion,
            reprogramados: reprogramados,
            distanciaMetros: respuesta.distanciaMetros,
            duracionSegundos: respuesta.duracionSegundos,
            aproximada: respuesta.aproximada || trazado.length < 2,
            origen: origen,
          );
        }
      } catch (_) {
        // Sin conexión o error del servicio: se usa el respaldo local.
      }
    }

    final ordenadas = ordenarParadasPorCercania(paradas, origen);
    final trazado = <Coordenada>[
      ?origen,
      ...ordenadas.map((p) => p.coordenada),
    ];
    final distancia = longitudRecorridoMetros(trazado) * _factorCalles;
    return _ultima = RutaDelDia(
      paradas: ordenadas,
      trazado: trazado,
      sinUbicacion: sinUbicacion,
      reprogramados: reprogramados,
      distanciaMetros: distancia,
      duracionSegundos: distancia / _velocidadUrbanaMps,
      aproximada: true,
      origen: origen,
    );
  }
}
