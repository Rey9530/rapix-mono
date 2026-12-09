import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart' as geo;
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;
import 'package:permission_handler/permission_handler.dart' as ph;

import '../../../core/config/entorno.dart';
import '../../../data/modelos/pedido.dart';
import '../../../widgets/boton_con_carga.dart';
import '../../recogidas/widgets/algoritmo_ruta.dart';
import '../../rutas/aviso_ruta.dart';
import '../../rutas/proveedor_ruta.dart';
import '../../rutas/ruta_del_dia.dart';
import '../proveedor_entregas.dart';

/// Tab "Ruta" de la pantalla de entregas. Muestra el mapa con mi ubicación
/// y los marcadores numerados de los clientes (destino) pendientes en el
/// orden de visita, con el trazado de la ruta por calles. El orden y el
/// trazado salen de [rutaProveedor], el mismo que ordena la pestaña «Listado».
///
/// Al pulsar "Iniciar ruta" se suscribe al stream de GPS y avanza
/// automáticamente a la siguiente parada cuando el rider entra en el radio
/// de geofencing del cliente actual. La acción es **pasiva**: solo resalta
/// el marcador como visitado. La confirmación real de la entrega (foto,
/// firma, receptor) la hace el rider manualmente desde el comprobante.
class VistaMapaEntregas extends ConsumerStatefulWidget {
  const VistaMapaEntregas({super.key});

  @override
  ConsumerState<VistaMapaEntregas> createState() =>
      _VistaMapaEntregasEstado();
}

class _VistaMapaEntregasEstado extends ConsumerState<VistaMapaEntregas>
    with WidgetsBindingObserver {
  // ─── Managers de Mapbox ────────────────────────────────────────────
  mb.MapboxMap? _mapa;
  mb.CircleAnnotationManager? _gestorCirculos;
  mb.PointAnnotationManager? _gestorEtiquetas;
  mb.PolylineAnnotationManager? _gestorPolilineas;

  // ─── Estado de navegación ─────────────────────────────────────────
  StreamSubscription<geo.Position>? _subUbicacion;
  Timer? _timerWatchdog;

  /// Ruta vigente: clientes en orden de visita y trazado por calles.
  RutaDelDia _ruta = RutaDelDia.vacia;

  /// Paradas ya visitadas (entró al radio de geofencing) o saltadas. Se
  /// guardan por clave y no por posición, porque la ruta se recalcula.
  final Set<String> _visitadas = <String>{};

  bool _encuadrePendiente = true;

  List<ParadaRuta> get _paradas => _ruta.paradas;

  /// Posición de la parada actual: la primera que no se ha visitado.
  int get _indiceActual {
    final i = _paradas.indexWhere((p) => !_visitadas.contains(p.clave));
    return i < 0 ? _paradas.length : i;
  }

  bool _rutaIniciada = false;
  bool _iniciando = false;
  bool _procesandoVisita = false;
  bool _rutaCompletada = false;

  geo.Position? _posicionRider;
  geo.Position? _ultimaPosicionCentrada;
  DateTime? _ultimaEmisionEn;

  bool _permisoDenegado = false;
  bool _gpsApagado = false;

  bool get _tokenConfigurado => Entorno.tokenMapbox.isNotEmpty;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _subUbicacion?.cancel();
    _timerWatchdog?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState estado) {
    // Si la app vuelve a primer plano y la ruta estaba activa, repinta para
    // que el marcador del rider se actualice con la posición más reciente
    // (el stream puede haberse pausado en background).
    if (estado == AppLifecycleState.resumed && _rutaIniciada) {
      _dibujarRutaSiHayDatos();
    }
  }

  // ─── Render ───────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    if (!_tokenConfigurado) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'MAPBOX_TOKEN no configurado.\n'
            'Inicia Flutter con --dart-define=MAPBOX_TOKEN=pk.xxx',
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    // Repinta el mapa cada vez que cambie la lista de entregas pendientes
    // (p. ej. cuando se completa una y el provider se invalida).
    ref.listen(rutaProveedor(ModoRuta.entregas), (_, siguiente) {
      if (siguiente.hasValue && !siguiente.isLoading) {
        _dibujarRutaSiHayDatos();
      }
    });

    final entregas = ref.watch(entregasPendientesProveedor);

    return Stack(
      children: [
        mb.MapWidget(
          key: const ValueKey('mapa-entregas-ruta'),
          cameraOptions: mb.CameraOptions(
            center: mb.Point(coordinates: mb.Position(-89.2182, 13.6929)),
            zoom: 12,
          ),
          onMapCreated: _alCrearMapa,
        ),
        // Banner superior para estado de GPS / permisos.
        if (_permisoDenegado || _gpsApagado || _mostrarWatchdog())
          Positioned(
            top: 12,
            left: 12,
            right: 12,
            child: _BannerEstado(
              permisoDenegado: _permisoDenegado,
              gpsApagado: _gpsApagado,
              watchdog: _mostrarWatchdog(),
            ),
          ),
        // Botón flotante de recarga manual.
        Positioned(
          top: 12,
          right: 12,
          child: BotonConCarga(
            variante: VarianteBoton.flotante,
            heroTag: 'recargar-entregas',
            tooltip: 'Recargar',
            onPressed: () async {
              ref.invalidate(entregasPendientesProveedor);
              _encuadrePendiente = !_rutaIniciada;
              await ref
                  .read(rutaProveedor(ModoRuta.entregas).notifier)
                  .recalcularAhora();
              await _dibujarRutaSiHayDatos();
            },
            icono: const Icon(Icons.refresh),
          ),
        ),
        // Avisos de la ruta (aproximada, pedidos sin ubicación).
        if (!(_permisoDenegado || _gpsApagado || _mostrarWatchdog()))
          Positioned(
            top: 12,
            left: 12,
            right: 76,
            child: AvisoRuta(ruta: _ruta),
          ),
        // Estado vacío.
        if (entregas.maybeWhen(
              data: (lista) => lista.isEmpty,
              orElse: () => false,
            ))
          const Positioned.fill(child: _OverlayVacio()),
        // Panel inferior de acción.
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: SafeArea(
            top: false,
            child: _PanelInferior(
              rutaIniciada: _rutaIniciada,
              rutaCompletada: _rutaCompletada,
              procesando: _procesandoVisita,
              iniciando: _iniciando,
              indiceActual: _indiceActual,
              totalParadas: _paradas.length,
              paradaActual: _paradaActual,
              onIniciar: _iniciarRuta,
              onDetener: _detenerRuta,
              onSaltar: _saltarParadaActual,
            ),
          ),
        ),
      ],
    );
  }

  ParadaRuta? get _paradaRutaActual {
    final i = _indiceActual;
    return i < _paradas.length ? _paradas[i] : null;
  }

  Pedido? get _paradaActual => _paradaRutaActual?.pedidos.first;

  bool _mostrarWatchdog() {
    if (!_rutaIniciada) return false;
    if (_procesandoVisita) return false;
    final ultima = _ultimaEmisionEn;
    if (ultima == null) return false;
    return DateTime.now().difference(ultima) >
        const Duration(seconds: 20);
  }

  // ─── Creación del mapa ────────────────────────────────────────────

  Future<void> _alCrearMapa(mb.MapboxMap mapa) async {
    _mapa = mapa;
    _gestorCirculos = await mapa.annotations.createCircleAnnotationManager();
    _gestorEtiquetas = await mapa.annotations.createPointAnnotationManager();
    _gestorPolilineas =
        await mapa.annotations.createPolylineAnnotationManager();
    await _dibujarRutaSiHayDatos();
  }

  bool _dibujando = false;
  bool _redibujarPendiente = false;

  /// Redibuja el mapa. Si ya hay un redibujado en curso no lanza otro en
  /// paralelo (se mezclarían los marcadores): lo deja anotado y lo repite
  /// al terminar.
  Future<void> _dibujarRutaSiHayDatos() async {
    if (_dibujando) {
      _redibujarPendiente = true;
      return;
    }
    _dibujando = true;
    try {
      await _dibujarRuta();
    } finally {
      _dibujando = false;
    }
    if (_redibujarPendiente && mounted) {
      _redibujarPendiente = false;
      await _dibujarRutaSiHayDatos();
    }
  }

  Future<void> _dibujarRuta() async {
    if (_mapa == null ||
        _gestorCirculos == null ||
        _gestorEtiquetas == null ||
        _gestorPolilineas == null) {
      return;
    }

    final controlador = ref.read(rutaProveedor(ModoRuta.entregas).notifier);
    RutaDelDia ruta;
    try {
      ruta = await ref.read(rutaProveedor(ModoRuta.entregas).future);
    } catch (_) {
      return; // el error de carga ya se muestra en la pestaña «Listado»
    }
    if (!mounted) return;

    setState(() {
      _ruta = ruta;
      // Olvida las visitas de paradas que ya no están en la ruta.
      _visitadas.retainAll(ruta.paradas.map((p) => p.clave).toSet());
      if (ruta.paradas.isEmpty) {
        _rutaCompletada = false;
      }
    });

    await _gestorCirculos!.deleteAll();
    await _gestorEtiquetas!.deleteAll();
    await _gestorPolilineas!.deleteAll();

    // Trazado de la ruta, debajo de los marcadores.
    if (ruta.trazado.length >= 2) {
      await _gestorPolilineas!.create(
        mb.PolylineAnnotationOptions(
          geometry: mb.LineString(
            coordinates: [
              for (final c in ruta.trazado) mb.Position(c.longitud, c.latitud),
            ],
          ),
          lineColor: 0xFF1E88E5,
          lineWidth: 5.0,
          lineOpacity: 0.85,
        ),
      );
    }

    // Marcador del rider: la posición del GPS si la ruta está activa, o la
    // última conocida con la que se calculó la ruta.
    final posGps = _posicionRider;
    final Coordenada? rider = posGps != null
        ? (latitud: posGps.latitude, longitud: posGps.longitude)
        : controlador.posicion;
    if (rider != null) {
      await _gestorCirculos!.create(
        mb.CircleAnnotationOptions(
          geometry: mb.Point(
            coordinates: mb.Position(rider.longitud, rider.latitud),
          ),
          circleColor: 0xFF1E88E5,
          circleRadius: 10,
          circleStrokeColor: 0xFFFFFFFF,
          circleStrokeWidth: 3,
        ),
      );
    }

    // Marcadores numerados de los clientes, en orden de visita.
    final indiceActual = _indiceActual;
    for (var i = 0; i < ruta.paradas.length; i++) {
      final parada = ruta.paradas[i];
      final geometria = mb.Point(
        coordinates: mb.Position(parada.longitud, parada.latitud),
      );
      final visitada = _visitadas.contains(parada.clave);
      final esActual = !visitada && i == indiceActual && _rutaIniciada;

      await _gestorCirculos!.create(
        mb.CircleAnnotationOptions(
          geometry: geometria,
          circleColor: visitada
              ? 0xFFBDBDBD
              : (esActual ? 0xFF1E88E5 : 0xFFFFFFFF),
          circleRadius: visitada ? 12 : (esActual ? 16 : 14),
          circleStrokeColor: visitada ? 0xFF9E9E9E : 0xFF1E88E5,
          circleStrokeWidth: visitada ? 2 : 3,
        ),
      );
      await _gestorEtiquetas!.create(
        mb.PointAnnotationOptions(
          geometry: geometria,
          textField: '${i + 1}',
          textColor: visitada
              ? 0xFF9E9E9E
              : (esActual ? 0xFFFFFFFF : 0xFF1E88E5),
          textSize: 14.0,
          textHaloColor: 0xFF1E88E5,
          textHaloWidth: visitada ? 0.0 : (esActual ? 0.5 : 1.0),
        ),
      );
    }

    // Encuadra toda la ruta al cargar o recargar. Con la ruta iniciada, la
    // cámara la mueve el stream de posición.
    if (_encuadrePendiente && !_rutaIniciada) {
      final puntos = <mb.Point>[
        if (rider != null)
          mb.Point(coordinates: mb.Position(rider.longitud, rider.latitud)),
        for (final p in ruta.paradas)
          mb.Point(coordinates: mb.Position(p.longitud, p.latitud)),
      ];
      if (puntos.length == 1) {
        await _mapa!.flyTo(
          mb.CameraOptions(center: puntos.first, zoom: 14),
          mb.MapAnimationOptions(duration: 600),
        );
        _encuadrePendiente = false;
      } else if (puntos.length > 1) {
        final camara = await _mapa!.cameraForCoordinatesPadding(
          puntos,
          mb.CameraOptions(),
          mb.MbxEdgeInsets(top: 96, left: 48, bottom: 140, right: 48),
          15,
          null,
        );
        await _mapa!.flyTo(camara, mb.MapAnimationOptions(duration: 600));
        _encuadrePendiente = false;
      }
    }
  }

  // ─── Iniciar / detener ruta ──────────────────────────────────────

  Future<void> _iniciarRuta() async {
    if (_iniciando || _rutaIniciada) return; // anti-doble-tap
    setState(() => _iniciando = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final habilitado = await geo.Geolocator.isLocationServiceEnabled();
      if (!habilitado) {
        setState(() => _gpsApagado = true);
        messenger.showSnackBar(const SnackBar(
          content: Text('Activa el GPS para iniciar la ruta'),
          backgroundColor: Colors.red,
        ));
        return;
      }

      var permiso = await geo.Geolocator.checkPermission();
      if (permiso == geo.LocationPermission.denied) {
        permiso = await geo.Geolocator.requestPermission();
      }
      if (permiso == geo.LocationPermission.denied ||
          permiso == geo.LocationPermission.deniedForever) {
        setState(() => _permisoDenegado = true);
        messenger.showSnackBar(SnackBar(
          content: const Text(
            'Sin permiso de ubicación. Actívalo en ajustes del sistema.',
          ),
          action: SnackBarAction(
            label: 'Ajustes',
            onPressed: () => ph.openAppSettings(),
          ),
          backgroundColor: Colors.red,
        ));
        return;
      }

      // Posición inicial.
      geo.Position? posInicial;
      try {
        posInicial = await geo.Geolocator.getCurrentPosition(
          locationSettings: const geo.LocationSettings(
            accuracy: geo.LocationAccuracy.high,
          ),
        );
      } catch (_) {
        // seguimos sin posición inicial; el stream la traerá
      }
      if (posInicial != null) {
        _posicionRider = posInicial;
        _ultimaPosicionCentrada = posInicial;
      }

      setState(() {
        _rutaIniciada = true;
        _rutaCompletada = false;
        _permisoDenegado = false;
        _gpsApagado = false;
        _visitadas.clear();
      });

      // Con la posición inicial la ruta puede recalcularse desde donde está
      // el repartidor (si antes no se conocía su ubicación).
      if (posInicial != null) {
        await ref
            .read(rutaProveedor(ModoRuta.entregas).notifier)
            .informarPosicion(posInicial.latitude, posInicial.longitude);
      }
      await _dibujarRutaSiHayDatos();

      // Si ya estaba dentro del radio del primer cliente al iniciar, marca
      // inmediatamente; si no, el stream lo hará al acercarse.
      if (posInicial != null) _verificarGeofencing(posInicial);

      // Suscribirse al stream de posición.
      _subUbicacion?.cancel();
      _subUbicacion = geo.Geolocator.getPositionStream(
        locationSettings: const geo.LocationSettings(
          accuracy: geo.LocationAccuracy.high,
          distanceFilter: 5,
        ),
      ).listen(_onNuevaPosicion, onError: (_) {/* silencioso */});

      // Watchdog: detecta pérdida del stream (no emite en 20 s).
      _timerWatchdog?.cancel();
      _timerWatchdog = Timer.periodic(const Duration(seconds: 10), (_) {
        if (mounted) setState(() {});
      });

      messenger.showSnackBar(const SnackBar(
        content: Text('Ruta iniciada. Acerca al primer cliente.'),
        backgroundColor: Colors.green,
      ));
    } finally {
      if (mounted) setState(() => _iniciando = false);
    }
  }

  Future<void> _detenerRuta() async {
    await _subUbicacion?.cancel();
    _subUbicacion = null;
    _timerWatchdog?.cancel();
    _timerWatchdog = null;
    setState(() {
      _rutaIniciada = false;
      _rutaCompletada = false;
      _visitadas.clear();
      _ultimaPosicionCentrada = null;
      _encuadrePendiente = true;
    });
    await _dibujarRutaSiHayDatos();
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
      content: Text('Ruta detenida'),
    ));
  }

  Future<void> _saltarParadaActual() async {
    if (!_rutaIniciada) return;
    await _avanzarSiguienteParada(forzado: true);
  }

  // ─── Stream de posición ───────────────────────────────────────────

  Future<void> _onNuevaPosicion(geo.Position pos) async {
    if (!mounted || !_rutaIniciada) return;
    _posicionRider = pos;
    _ultimaEmisionEn = DateTime.now();

    // Avisa al controlador de la ruta: recalcula solo si el repartidor se
    // desvió del trazado y ya pasó el intervalo mínimo entre cálculos.
    await ref
        .read(rutaProveedor(ModoRuta.entregas).notifier)
        .informarPosicion(pos.latitude, pos.longitude);
    if (!mounted) return;

    final ultima = _ultimaPosicionCentrada;
    final distancia = ultima == null
        ? double.infinity
        : distanciaMetrosHaversine(
            ultima.latitude,
            ultima.longitude,
            pos.latitude,
            pos.longitude,
          );

    await _dibujarRutaSiHayDatos();

    if (distancia >= kUmbralDistanciaMinimaMetros) {
      _ultimaPosicionCentrada = pos;
      final mapa = _mapa;
      if (mapa != null) {
        await mapa.flyTo(
          mb.CameraOptions(
            center: mb.Point(
              coordinates: mb.Position(pos.longitude, pos.latitude),
            ),
            zoom: 14,
          ),
          mb.MapAnimationOptions(duration: 500),
        );
      }
    }

    _verificarGeofencing(pos);
  }

  // ─── Geofencing (pasivo: solo marca visita, no llama endpoints) ───

  Future<void> _verificarGeofencing(geo.Position pos) async {
    if (!_rutaIniciada || _procesandoVisita) return;
    final parada = _paradaActual;
    if (parada == null) return;

    final latDestino = parada.latitudDestino;
    final lngDestino = parada.longitudDestino;
    if (latDestino == null || lngDestino == null) return;

    final distancia = distanciaMetrosHaversine(
      pos.latitude,
      pos.longitude,
      latDestino,
      lngDestino,
    );
    if (distancia <= kRadioGeofenceMetros) {
      await _visitarClienteActual();
    }
  }

  Future<void> _visitarClienteActual() async {
    if (_procesandoVisita) return;
    final parada = _paradaActual;
    if (parada == null) return;

    setState(() => _procesandoVisita = true);
    try {
      final nombreCliente = parada.nombreCliente ?? 'el cliente';
      // Marca la parada actual como visitada (lo hace `_avanzarSiguienteParada`).
      // NO se llama a ningún endpoint: la confirmación de la entrega se hace
      // manualmente desde el comprobante.
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('Llegaste a $nombreCliente. Confirma la entrega desde '
            'el comprobante.'),
        backgroundColor: Colors.green,
      ));
      await _avanzarSiguienteParada(forzado: true);
    } finally {
      if (mounted) setState(() => _procesandoVisita = false);
    }
  }

  Future<void> _avanzarSiguienteParada({required bool forzado}) async {
    final visitada = _paradaRutaActual;
    if (visitada != null) {
      setState(() => _visitadas.add(visitada.clave));
    }
    if (_indiceActual >= _paradas.length) {
      setState(() {
        _rutaCompletada = true;
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Ruta completada'),
        backgroundColor: Colors.green,
      ));
      await _detenerRuta();
      return;
    }
    await _dibujarRutaSiHayDatos();
    final parada = _paradaActual;
    final mapa = _mapa;
    if (parada != null && mapa != null && parada.latitudDestino != null) {
      await mapa.flyTo(
        mb.CameraOptions(
          center: mb.Point(
            coordinates: mb.Position(
              parada.longitudDestino!,
              parada.latitudDestino!,
            ),
          ),
          zoom: 14,
        ),
        mb.MapAnimationOptions(duration: 800),
      );
    }
  }
}

// ─── Subwidgets ────────────────────────────────────────────────────

class _BannerEstado extends StatelessWidget {
  final bool permisoDenegado;
  final bool gpsApagado;
  final bool watchdog;

  const _BannerEstado({
    required this.permisoDenegado,
    required this.gpsApagado,
    required this.watchdog,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    String mensaje;
    Color color;
    if (permisoDenegado) {
      mensaje = 'Permiso de ubicación denegado. Actívalo en ajustes.';
      color = Colors.red.shade700;
    } else if (gpsApagado) {
      mensaje = 'GPS apagado. Enciéndelo para iniciar la ruta.';
      color = Colors.orange.shade800;
    } else if (watchdog) {
      mensaje = 'GPS sin señal, reintentando…';
      color = Colors.orange.shade800;
    } else {
      return const SizedBox.shrink();
    }
    return Card(
      color: color,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          children: [
            const Icon(Icons.warning_amber, color: Colors.white, size: 20),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                mensaje,
                style: theme.textTheme.bodyMedium
                    ?.copyWith(color: Colors.white),
              ),
            ),
            if (permisoDenegado)
              BotonConCarga(
                variante: VarianteBoton.text,
                estilo: TextButton.styleFrom(foregroundColor: Colors.white),
                onPressed: () => ph.openAppSettings(),
                etiqueta: const Text('Ajustes'),
              ),
          ],
        ),
      ),
    );
  }
}

class _OverlayVacio extends StatelessWidget {
  const _OverlayVacio();

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.local_shipping_outlined,
                  size: 56, color: Colors.grey.shade600),
              const SizedBox(height: 12),
              const Text(
                'No hay entregas pendientes',
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PanelInferior extends StatelessWidget {
  final bool rutaIniciada;
  final bool rutaCompletada;
  final bool procesando;
  final bool iniciando;
  final int indiceActual;
  final int totalParadas;
  final Pedido? paradaActual;
  final Future<void> Function() onIniciar;
  final Future<void> Function() onDetener;
  final Future<void> Function() onSaltar;

  const _PanelInferior({
    required this.rutaIniciada,
    required this.rutaCompletada,
    required this.procesando,
    required this.iniciando,
    required this.indiceActual,
    required this.totalParadas,
    required this.paradaActual,
    required this.onIniciar,
    required this.onDetener,
    required this.onSaltar,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tieneParadas = totalParadas > 0;

    return Material(
      elevation: 6,
      color: theme.colorScheme.surface,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        child: !rutaIniciada
            ? SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: (tieneParadas && !iniciando) ? onIniciar : null,
                  icon: iniciando
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.play_arrow),
                  label: Text(iniciando ? 'Iniciando…' : 'Iniciar ruta'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(48),
                  ),
                ),
              )
            : rutaCompletada
                ? SizedBox(
                    width: double.infinity,
                    child: BotonConCarga(
                      variante: VarianteBoton.tonal,
                      onPressed: onDetener,
                      icono: const Icon(Icons.stop_circle_outlined),
                      etiqueta: const Text('Ruta completada — Detener'),
                      estilo: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                    ),
                  )
                : Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Cliente ${indiceActual + 1} de $totalParadas',
                              style: theme.textTheme.titleSmall
                                  ?.copyWith(fontWeight: FontWeight.bold),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              paradaActual?.nombreCliente ?? 'Sin cliente',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                            Text(
                              procesando
                                  ? 'Marcando visita…'
                                  : 'Acerca al cliente (≤ ${kRadioGeofenceMetros.toInt()} m)',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      OutlinedButton.icon(
                        onPressed: procesando ? null : onSaltar,
                        icon: const Icon(Icons.skip_next),
                        label: const Text('Saltar'),
                      ),
                    ],
                  ),
      ),
    );
  }
}