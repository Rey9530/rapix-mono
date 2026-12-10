import 'package:app_rider/core/proveedores_globales.dart';
import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/data/modelos/ruta_optimizada.dart';
import 'package:app_rider/data/repositorios/mapas_repositorio.dart';
import 'package:app_rider/features/en_curso/proveedor_en_curso.dart';
import 'package:app_rider/features/entregas/proveedor_entregas.dart';
import 'package:app_rider/features/recogidas/proveedor_recogidas.dart';
import 'package:app_rider/features/rutas/proveedor_ruta.dart';
import 'package:app_rider/features/rutas/ruta_del_dia.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

/// Servicio de rutas falso: cuenta las llamadas y devuelve las paradas en
/// orden inverso al recibido, con un trazado recto sobre la latitud 13.70.
class MapasFalso implements MapasRepositorio {
  int llamadas = 0;
  bool fallar = false;
  bool aproximada = false;
  List<({double latitud, double longitud})> ultimosPuntos = const [];

  @override
  Future<RutaOptimizada> optimizarRuta(
    List<({double latitud, double longitud})> puntos,
  ) async {
    llamadas++;
    ultimosPuntos = puntos;
    if (fallar) throw Exception('sin conexión');
    return RutaOptimizada(
      // (13.70, -89.20) → (13.70, -89.10)
      geometriaPolyline: '_xrrA~zl_P?_pR',
      distanciaMetros: 10800,
      duracionSegundos: 1500,
      ordenWaypoints: [
        0,
        for (var i = puntos.length - 1; i >= 1; i--) i,
      ],
      aproximada: aproximada,
    );
  }
}

Pedido entrega(String id, double lat, double lng) => Pedido(
      id: id,
      codigoSeguimiento: 'PRUEBA-$id',
      estado: EstadoPedido.EN_REPARTO,
      latitudDestino: lat,
      longitudDestino: lng,
    );

void main() {
  late MapasFalso mapas;
  late List<Pedido> entregas;
  late DateTime ahora;
  Coordenada? posicionConocida;

  ProviderContainer crear() {
    final contenedor = ProviderContainer(
      overrides: [
        mapasRepositorioProveedor.overrideWithValue(mapas),
        entregasPendientesProveedor.overrideWith((ref) async => entregas),
        recogidasPendientesProveedor.overrideWith((ref) async => <Pedido>[]),
        pedidosEnCursoProveedor.overrideWith((ref) async => <Pedido>[]),
        posicionConocidaRiderProveedor
            .overrideWithValue(() async => posicionConocida),
        relojRutaProveedor.overrideWithValue(() => ahora),
      ],
    );
    addTearDown(contenedor.dispose);
    return contenedor;
  }

  final proveedor = rutaProveedor(ModoRuta.entregas);

  setUp(() {
    mapas = MapasFalso();
    ahora = DateTime(2026, 12, 8, 9);
    posicionConocida = (latitud: 13.70, longitud: -89.20);
    entregas = [
      entrega('a', 13.70, -89.18),
      entrega('b', 13.70, -89.15),
      entrega('c', 13.70, -89.10),
    ];
  });

  test('envía la ubicación del repartidor primero y aplica el orden recibido',
      () async {
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.llamadas, 1);
    expect(mapas.ultimosPuntos, hasLength(4));
    expect(mapas.ultimosPuntos.first, (latitud: 13.70, longitud: -89.20));
    expect(ruta.paradas.map((p) => p.clave), ['E:c', 'E:b', 'E:a']);
    expect(ruta.aproximada, isFalse);
    expect(ruta.trazado, hasLength(2));
    expect(ruta.distanciaMetros, 10800);
  });

  test('si el servicio falla usa «más cercano primero» y lo marca aproximado',
      () async {
    mapas.fallar = true;
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(ruta.paradas.map((p) => p.clave), ['E:a', 'E:b', 'E:c']);
    expect(ruta.aproximada, isTrue);
    // Trazado en línea recta: ubicación del repartidor y las tres paradas.
    expect(ruta.trazado, hasLength(4));
    expect(ruta.distanciaMetros, greaterThan(0));
  });

  test('respeta la marca de aproximada que envía el backend', () async {
    mapas.aproximada = true;
    final contenedor = crear();
    expect((await contenedor.read(proveedor.future)).aproximada, isTrue);
  });

  test('refrescar con las mismas paradas no gasta otro cálculo', () async {
    final contenedor = crear();
    await contenedor.read(proveedor.future);

    contenedor.invalidate(entregasPendientesProveedor);
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.llamadas, 1);
    expect(ruta.paradas.map((p) => p.clave), ['E:c', 'E:b', 'E:a']);
  });

  test('al completarse una parada recalcula de inmediato', () async {
    final contenedor = crear();
    await contenedor.read(proveedor.future);

    entregas = entregas.where((p) => p.id != 'c').toList();
    contenedor.invalidate(entregasPendientesProveedor);
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.llamadas, 2);
    expect(ruta.paradas.map((p) => p.clave), ['E:b', 'E:a']);
  });

  test('moverse sobre el trazado no recalcula', () async {
    final contenedor = crear();
    await contenedor.read(proveedor.future);
    final controlador = contenedor.read(proveedor.notifier);

    ahora = ahora.add(const Duration(minutes: 5));
    await controlador.informarPosicion(13.7001, -89.16);

    expect(mapas.llamadas, 1);
  });

  test('un desvío recalcula, pero no antes del intervalo mínimo', () async {
    final contenedor = crear();
    await contenedor.read(proveedor.future);
    final controlador = contenedor.read(proveedor.notifier);

    // A unos 550 m del trazado, 30 s después: todavía no.
    ahora = ahora.add(const Duration(seconds: 30));
    await controlador.informarPosicion(13.705, -89.16);
    expect(mapas.llamadas, 1);

    // Pasado el minuto, sí.
    ahora = ahora.add(const Duration(seconds: 31));
    await controlador.informarPosicion(13.705, -89.16);
    expect(mapas.llamadas, 2);
    expect(mapas.ultimosPuntos.first, (latitud: 13.705, longitud: -89.16));
    expect(contenedor.read(proveedor).requireValue.origen,
        (latitud: 13.705, longitud: -89.16));
  });

  test('una ruta aproximada se reintenta pasado el intervalo mínimo',
      () async {
    mapas.fallar = true;
    final contenedor = crear();
    await contenedor.read(proveedor.future);
    final controlador = contenedor.read(proveedor.notifier);

    mapas.fallar = false;
    ahora = ahora.add(const Duration(seconds: 61));
    await controlador.informarPosicion(13.70, -89.20);

    expect(mapas.llamadas, 2);
    expect(contenedor.read(proveedor).requireValue.aproximada, isFalse);
  });

  test('sin ubicación calcula entre paradas y recalcula al conocerla',
      () async {
    posicionConocida = null;
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.ultimosPuntos, hasLength(3));
    expect(ruta.origen, isNull);

    await contenedor.read(proveedor.notifier).informarPosicion(13.70, -89.20);

    expect(mapas.llamadas, 2);
    expect(mapas.ultimosPuntos, hasLength(4));
    expect(contenedor.read(proveedor).requireValue.origen, isNotNull);
  });

  test('una sola parada sin ubicación del repartidor no llama al servicio',
      () async {
    posicionConocida = null;
    entregas = [entrega('a', 13.70, -89.18)];
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.llamadas, 0);
    expect(ruta.paradas, hasLength(1));
    expect(ruta.trazado, isEmpty);
    expect(ruta.aproximada, isFalse);
  });

  test('sin pedidos devuelve una ruta vacía sin llamar al servicio', () async {
    entregas = [];
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(mapas.llamadas, 0);
    expect(ruta.paradas, isEmpty);
  });

  test('los pedidos sin coordenadas se informan aparte', () async {
    entregas = [
      ...entregas,
      const Pedido(
        id: 'x',
        codigoSeguimiento: 'PRUEBA-x',
        estado: EstadoPedido.EN_REPARTO,
      ),
    ];
    final contenedor = crear();
    final ruta = await contenedor.read(proveedor.future);

    expect(ruta.paradas, hasLength(3));
    expect(ruta.sinUbicacion.map((p) => p.id), ['x']);
  });

  group('entregas reprogramadas para otro día', () {
    Pedido reprogramada(String id, double lat, double lng) =>
        entrega(id, lat, lng).copyWith(
          noEntregarHoy: true,
          entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
        );

    test('no entran en la ruta ni se envían al servicio', () async {
      entregas = [
        entrega('a', 13.70, -89.18),
        reprogramada('b', 13.70, -89.15),
        entrega('c', 13.70, -89.10),
      ];
      final contenedor = crear();
      final ruta = await contenedor.read(proveedor.future);

      // Ubicación del repartidor + las dos paradas de hoy.
      expect(mapas.ultimosPuntos, hasLength(3));
      expect(
        mapas.ultimosPuntos,
        isNot(contains((latitud: 13.70, longitud: -89.15))),
      );
      expect(ruta.paradas.map((p) => p.clave), ['E:c', 'E:a']);
      expect(ruta.numeroDeParada('b'), isNull);
      expect(ruta.reprogramados.map((p) => p.id), ['b']);
    });

    test('sin coordenadas tampoco cuentan como «sin ubicación»', () async {
      entregas = [
        entrega('a', 13.70, -89.18),
        const Pedido(
          id: 'x',
          codigoSeguimiento: 'RPX-PRUEBA-x',
          estado: EstadoPedido.EN_REPARTO,
          noEntregarHoy: true,
        ),
      ];
      final contenedor = crear();
      final ruta = await contenedor.read(proveedor.future);

      expect(ruta.sinUbicacion, isEmpty);
      expect(ruta.reprogramados.map((p) => p.id), ['x']);
    });

    test('si todas están reprogramadas la ruta queda vacía', () async {
      entregas = [
        reprogramada('a', 13.70, -89.18),
        reprogramada('b', 13.70, -89.15),
      ];
      final contenedor = crear();
      final ruta = await contenedor.read(proveedor.future);

      expect(mapas.llamadas, 0);
      expect(ruta.paradas, isEmpty);
      expect(ruta.trazado, isEmpty);
      expect(ruta.reprogramados, hasLength(2));
    });

    test('al reprogramarse una parada, sale de la ruta y se recalcula',
        () async {
      final contenedor = crear();
      await contenedor.read(proveedor.future);

      entregas = [
        entregas[0],
        entregas[1].copyWith(noEntregarHoy: true),
        entregas[2],
      ];
      contenedor.invalidate(entregasPendientesProveedor);
      final ruta = await contenedor.read(proveedor.future);

      expect(mapas.llamadas, 2);
      expect(ruta.paradas.map((p) => p.clave), ['E:c', 'E:a']);
      expect(ruta.reprogramados.map((p) => p.id), ['b']);
    });

    test('refrescar con las mismas paradas conserva los reprogramados',
        () async {
      entregas = [...entregas, reprogramada('r', 13.71, -89.12)];
      final contenedor = crear();
      await contenedor.read(proveedor.future);

      contenedor.invalidate(entregasPendientesProveedor);
      final ruta = await contenedor.read(proveedor.future);

      expect(mapas.llamadas, 1);
      expect(ruta.reprogramados.map((p) => p.id), ['r']);
    });

    test('un recálculo por desvío conserva los reprogramados', () async {
      entregas = [...entregas, reprogramada('r', 13.71, -89.12)];
      final contenedor = crear();
      await contenedor.read(proveedor.future);

      ahora = ahora.add(const Duration(seconds: 61));
      await contenedor
          .read(proveedor.notifier)
          .informarPosicion(13.705, -89.16);

      expect(mapas.llamadas, 2);
      final ruta = contenedor.read(proveedor).requireValue;
      expect(ruta.paradas, hasLength(3));
      expect(ruta.reprogramados.map((p) => p.id), ['r']);
    });

    test('en la ruta general salen de las entregas y de los pedidos en curso, '
        'pero las recogidas se mantienen', () async {
      final contenedor = ProviderContainer(
        overrides: [
          mapasRepositorioProveedor.overrideWithValue(mapas),
          entregasPendientesProveedor.overrideWith(
            (ref) async => [
              entrega('a', 13.70, -89.18),
              reprogramada('b', 13.70, -89.15),
            ],
          ),
          recogidasPendientesProveedor.overrideWith(
            (ref) async => [
              // Por recoger: la reprogramación de la entrega no la saca.
              const Pedido(
                id: 'rec',
                codigoSeguimiento: 'RPX-PRUEBA-rec',
                estado: EstadoPedido.ASIGNADO,
                vendedorId: 'v1',
                localId: 'l1',
                latitudOrigen: 13.69,
                longitudOrigen: -89.21,
                noEntregarHoy: true,
              ),
            ],
          ),
          pedidosEnCursoProveedor.overrideWith(
            (ref) async => [
              reprogramada('t', 13.72, -89.14)
                  .copyWith(estado: EstadoPedido.EN_TRANSITO),
            ],
          ),
          posicionConocidaRiderProveedor
              .overrideWithValue(() async => posicionConocida),
          relojRutaProveedor.overrideWithValue(() => ahora),
        ],
      );
      addTearDown(contenedor.dispose);

      final ruta =
          await contenedor.read(rutaProveedor(ModoRuta.todas).future);

      expect(
        ruta.paradas.map((p) => p.clave).toSet(),
        {'E:a', 'R:v1|l1'},
      );
      expect(ruta.reprogramados.map((p) => p.id), ['b', 't']);
    });
  });

  test('recalcularAhora vuelve a calcular aunque nada haya cambiado',
      () async {
    final contenedor = crear();
    await contenedor.read(proveedor.future);

    await contenedor.read(proveedor.notifier).recalcularAhora();

    expect(mapas.llamadas, 2);
  });
}
