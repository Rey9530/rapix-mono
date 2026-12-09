import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/features/rutas/ruta_del_dia.dart';
import 'package:flutter_test/flutter_test.dart';

Pedido recogida(
  String id, {
  String? vendedor,
  double? lat,
  double? lng,
}) =>
    Pedido(
      id: id,
      codigoSeguimiento: 'PRUEBA-$id',
      estado: EstadoPedido.ASIGNADO,
      vendedorId: vendedor,
      nombreVendedor: vendedor == null ? null : 'Tienda $vendedor',
      latitudOrigen: lat,
      longitudOrigen: lng,
    );

Pedido entrega(String id, {double? lat, double? lng}) => Pedido(
      id: id,
      codigoSeguimiento: 'PRUEBA-$id',
      estado: EstadoPedido.EN_REPARTO,
      nombreCliente: 'Cliente $id',
      latitudDestino: lat,
      longitudDestino: lng,
    );

void main() {
  group('construirParadas', () {
    test('agrupa en una sola parada los pedidos de la misma tienda', () {
      final resultado = construirParadas(
        recogidas: [
          recogida('1', vendedor: 'a', lat: 13.70, lng: -89.20),
          recogida('2', vendedor: 'b', lat: 13.71, lng: -89.21),
          recogida('3', vendedor: 'a', lat: 13.70, lng: -89.20),
        ],
      );

      expect(resultado.paradas, hasLength(2));
      final tiendaA = resultado.paradas
          .firstWhere((p) => p.pedidos.first.vendedorId == 'a');
      expect(tiendaA.pedidos.map((p) => p.id), ['1', '3']);
      expect(tiendaA.tipo, TipoParada.recogida);
      expect(tiendaA.nombre, 'Tienda a');
    });

    test('separa dos puntos de origen distintos del mismo vendedor', () {
      final resultado = construirParadas(
        recogidas: [
          recogida('1', vendedor: 'a', lat: 13.70, lng: -89.20),
          recogida('2', vendedor: 'a', lat: 13.75, lng: -89.25),
        ],
      );
      expect(resultado.paradas, hasLength(2));
    });

    test('cada entrega es su propia parada, con las coordenadas de destino',
        () {
      final resultado = construirParadas(
        entregas: [
          entrega('1', lat: 13.70, lng: -89.20),
          entrega('2', lat: 13.70, lng: -89.20),
        ],
      );
      expect(resultado.paradas.map((p) => p.clave), ['E:1', 'E:2']);
      expect(resultado.paradas.first.tipo, TipoParada.entrega);
      expect(resultado.paradas.first.nombre, 'Cliente 1');
    });

    test('los pedidos sin coordenadas quedan fuera de la ruta', () {
      final resultado = construirParadas(
        recogidas: [recogida('1', vendedor: 'a')],
        entregas: [entrega('2'), entrega('3', lat: 13.7, lng: -89.2)],
      );
      expect(resultado.paradas.map((p) => p.clave), ['E:3']);
      expect(resultado.sinUbicacion.map((p) => p.id), ['1', '2']);
    });

    test('el orden de entrada no cambia el resultado', () {
      final a = entrega('a', lat: 13.70, lng: -89.20);
      final b = entrega('b', lat: 13.71, lng: -89.21);
      final c = entrega('c', lat: 13.72, lng: -89.22);
      final uno = construirParadas(entregas: [a, b, c]).paradas;
      final dos = construirParadas(entregas: [c, a, b]).paradas;
      expect(uno.map((p) => p.clave), dos.map((p) => p.clave));
      expect(firmaDeParadas(uno), firmaDeParadas(dos.reversed));
    });

    test('un pedido repetido no duplica la parada', () {
      final p = entrega('1', lat: 13.7, lng: -89.2);
      expect(construirParadas(entregas: [p, p]).paradas, hasLength(1));
    });
  });

  group('ordenarParadasPorCercania', () {
    final paradas = construirParadas(
      entregas: [
        entrega('lejos', lat: 13.70, lng: -89.10),
        entrega('cerca', lat: 13.70, lng: -89.19),
        entrega('medio', lat: 13.70, lng: -89.15),
      ],
    ).paradas;

    test('visita primero la parada más cercana al repartidor', () {
      final orden = ordenarParadasPorCercania(
        paradas,
        (latitud: 13.70, longitud: -89.20),
      );
      expect(orden.map((p) => p.clave), ['E:cerca', 'E:medio', 'E:lejos']);
    });

    test('sin ubicación del repartidor conserva el orden recibido', () {
      final orden = ordenarParadasPorCercania(paradas, null);
      expect(orden.map((p) => p.clave), paradas.map((p) => p.clave));
    });
  });

  group('RutaDelDia', () {
    final a = entrega('a', lat: 13.70, lng: -89.20);
    final b = entrega('b', lat: 13.71, lng: -89.21);
    final sinCoordenadas = entrega('c');
    final paradas = construirParadas(entregas: [a, b]).paradas;
    final ruta = RutaDelDia(
      paradas: paradas.reversed.toList(), // b primero, luego a
      trazado: const [],
      sinUbicacion: [sinCoordenadas],
    );

    test('numera las paradas desde 1 en orden de visita', () {
      expect(ruta.numeroDeParada('b'), 1);
      expect(ruta.numeroDeParada('a'), 2);
      expect(ruta.numeroDeParada('c'), isNull);
    });

    test('ordena los pedidos como la ruta y deja al final los sin ubicación',
        () {
      final ordenados = ruta.ordenar([sinCoordenadas, a, b]);
      expect(ordenados.map((p) => p.id), ['b', 'a', 'c']);
    });

    test('la firma no depende del orden de visita', () {
      expect(ruta.firma, firmaDeParadas(paradas));
    });
  });

  group('distanciaAlTrazadoMetros', () {
    // Tramo recto de oeste a este sobre la latitud 13.70.
    const trazado = <Coordenada>[
      (latitud: 13.70, longitud: -89.20),
      (latitud: 13.70, longitud: -89.18),
    ];

    test('es casi cero sobre el trazado', () {
      final d = distanciaAlTrazadoMetros(
        trazado,
        (latitud: 13.70, longitud: -89.19),
      );
      expect(d, lessThan(1));
    });

    test('mide la separación perpendicular al tramo', () {
      // 0.002° de latitud son unos 222 m.
      final d = distanciaAlTrazadoMetros(
        trazado,
        (latitud: 13.702, longitud: -89.19),
      );
      expect(d, closeTo(222, 5));
    });

    test('más allá del final mide hasta el último punto', () {
      // 0.001° de longitud a esta latitud son unos 108 m.
      final d = distanciaAlTrazadoMetros(
        trazado,
        (latitud: 13.70, longitud: -89.179),
      );
      expect(d, closeTo(108, 5));
    });

    test('sin trazado devuelve infinito', () {
      expect(
        distanciaAlTrazadoMetros(const [], (latitud: 13.7, longitud: -89.2)),
        double.infinity,
      );
    });
  });

  group('decodificarPolyline', () {
    test('decodifica el ejemplo de referencia del formato', () {
      final puntos = decodificarPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
      expect(puntos, hasLength(3));
      expect(puntos[0].latitud, closeTo(38.5, 1e-9));
      expect(puntos[0].longitud, closeTo(-120.2, 1e-9));
      expect(puntos[2].latitud, closeTo(43.252, 1e-9));
      expect(puntos[2].longitud, closeTo(-126.453, 1e-9));
    });

    test('una cadena vacía no produce puntos', () {
      expect(decodificarPolyline(''), isEmpty);
    });
  });
}
