import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/features/recogidas/agrupacion_recogidas.dart';
import 'package:app_rider/features/recogidas/widgets/algoritmo_ruta.dart';
import 'package:app_rider/features/rutas/ruta_del_dia.dart';
import 'package:flutter_test/flutter_test.dart';

/// Pedido por recoger de prueba. Todos los datos son ficticios.
Pedido recogida(
  String id, {
  String? vendedor = 'v1',
  String? nombreVendedor = 'Tienda Ficticia',
  String? local,
  String? nombreLocal,
  String? direccion,
  double? lat = 13.70,
  double? lng = -89.20,
}) => Pedido(
  id: id,
  codigoSeguimiento: 'PRUEBA-$id',
  estado: EstadoPedido.ASIGNADO,
  vendedorId: vendedor,
  nombreVendedor: vendedor == null ? null : nombreVendedor,
  localId: local,
  nombreLocal: nombreLocal,
  direccionOrigen: direccion,
  latitudOrigen: lat,
  longitudOrigen: lng,
);

List<List<String>> idsPorGrupo(List<GrupoTiendaLocal> grupos) => [
  for (final grupo in grupos) [for (final p in grupo.pedidos) p.id],
];

void main() {
  group('claveTiendaLocal', () {
    test('con local usa vendedor y local, sin mirar las coordenadas', () {
      final a = recogida('1', local: 'l1', lat: 13.70, lng: -89.20);
      final b = recogida('2', local: 'l1', lat: 13.75, lng: -89.25);
      expect(claveTiendaLocal(a), 'v1|l1');
      expect(claveTiendaLocal(b), 'v1|l1');
    });

    test('sin local usa las coordenadas de origen a 5 decimales', () {
      final pedido = recogida('1', lat: 13.7, lng: -89.2);
      expect(claveTiendaLocal(pedido), 'v1|13.70000,-89.20000');
    });

    test('sin local ni coordenadas sigue separando por vendedor', () {
      final a = recogida('1', lat: null, lng: null);
      final b = recogida('2', vendedor: 'v2', lat: null, lng: null);
      expect(claveTiendaLocal(a), 'v1|sin-ubicacion');
      expect(claveTiendaLocal(a), isNot(claveTiendaLocal(b)));
    });

    test('sin vendedor cae en la clave del grupo «sin vendedor»', () {
      final pedido = recogida('1', vendedor: null, local: 'l1');
      expect(claveTiendaLocal(pedido), kClaveSinVendedor);
    });
  });

  group('agruparPorTiendaYLocal', () {
    test('dos locales del mismo vendedor forman dos grupos', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', local: 'l1', nombreLocal: 'Local principal'),
        recogida('2', local: 'l2', nombreLocal: 'Sucursal Centro'),
      ]);

      expect(idsPorGrupo(grupos), [
        ['1'],
        ['2'],
      ]);
      expect(grupos.map((g) => g.clave), ['v1|l1', 'v1|l2']);
      expect(grupos.map((g) => g.nombre), [
        'Tienda Ficticia',
        'Tienda Ficticia',
      ]);
      expect(grupos.every((g) => g.tiendaConVariasParadas), isTrue);
    });

    test(
      'dos locales distintos en el mismo punto siguen siendo dos grupos',
      () {
        final grupos = agruparPorTiendaYLocal([
          recogida('1', local: 'l1', lat: 13.70, lng: -89.20),
          recogida('2', local: 'l2', lat: 13.70, lng: -89.20),
        ]);
        expect(grupos, hasLength(2));
      },
    );

    test('dos pedidos del mismo local forman un solo grupo', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', local: 'l1'),
        recogida('2', local: 'l1'),
      ]);

      expect(idsPorGrupo(grupos), [
        ['1', '2'],
      ]);
      expect(grupos.single.tiendaConVariasParadas, isFalse);
    });

    test('sin local agrupa por las coordenadas de origen', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', lat: 13.70, lng: -89.20),
        recogida('2', lat: 13.75, lng: -89.25),
        // Misma coordenada que el pedido 1 al redondear a 5 decimales.
        recogida('3', lat: 13.700001, lng: -89.200004),
      ]);

      expect(idsPorGrupo(grupos), [
        ['1', '3'],
        ['2'],
      ]);
      expect(grupos.map((g) => g.clave), [
        'v1|13.70000,-89.20000',
        'v1|13.75000,-89.25000',
      ]);
    });

    test('un pedido antiguo sin local no se mezcla con los de un local', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', local: 'l1', lat: 13.70, lng: -89.20),
        recogida('2', lat: 13.70, lng: -89.20),
      ]);
      expect(grupos, hasLength(2));
    });

    test('vendedores distintos no se mezclan aunque compartan punto', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', vendedor: 'v1'),
        recogida('2', vendedor: 'v2', nombreVendedor: 'Otra Tienda Ficticia'),
      ]);
      expect(grupos.map((g) => g.nombre), [
        'Tienda Ficticia',
        'Otra Tienda Ficticia',
      ]);
      expect(grupos.any((g) => g.tiendaConVariasParadas), isFalse);
    });

    test('los pedidos sin vendedor caen juntos en «Sin vendedor»', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', vendedor: null, lat: 13.70, lng: -89.20),
        recogida('2', local: 'l1'),
        recogida('3', vendedor: null, lat: 13.90, lng: -89.40),
      ]);

      expect(idsPorGrupo(grupos), [
        ['1', '3'],
        ['2'],
      ]);
      final sinVendedor = grupos.first;
      expect(sinVendedor.clave, kClaveSinVendedor);
      expect(sinVendedor.vendedorId, isNull);
      expect(sinVendedor.nombre, 'Sin vendedor');
      expect(sinVendedor.subtitulo, isNull);
    });

    test('conserva el orden de la ruta', () {
      // Orden de visita: Sucursal Norte, otra tienda, Sucursal Centro. Los
      // pedidos de un mismo local llegan separados por otros.
      final grupos = agruparPorTiendaYLocal([
        recogida('n1', local: 'norte'),
        recogida('o1', vendedor: 'v2', local: 'otro'),
        recogida('c1', local: 'centro'),
        recogida('n2', local: 'norte'),
        recogida('c2', local: 'centro'),
      ]);

      expect(grupos.map((g) => g.clave), ['v1|norte', 'v2|otro', 'v1|centro']);
      expect(idsPorGrupo(grupos), [
        ['n1', 'n2'],
        ['o1'],
        ['c1', 'c2'],
      ]);
    });

    test('la dirección del grupo es la de su local', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', local: 'l1', direccion: 'Calle Ficticia 1'),
        recogida('2', local: 'l2', direccion: 'Avenida Inventada 2'),
        recogida('3', local: 'l2', direccion: 'Avenida Inventada 2'),
      ]);
      expect(grupos.map((g) => g.direccion), [
        'Calle Ficticia 1',
        'Avenida Inventada 2',
      ]);
    });

    test('una lista vacía no produce grupos', () {
      expect(agruparPorTiendaYLocal(const []), isEmpty);
    });
  });

  group('nombre del local en la cabecera', () {
    test('se muestra si no es el local por defecto', () {
      final grupo = agruparPorTiendaYLocal([
        recogida('1', local: 'l2', nombreLocal: 'Sucursal Centro'),
      ]).single;
      expect(grupo.etiquetaLocal, 'Local: Sucursal Centro');
      // Con una sola parada de la tienda no hace falta repetir la dirección.
      expect(grupo.subtitulo, 'Local: Sucursal Centro');
    });

    test(
      '«Local principal» no se muestra si la tienda tiene un solo grupo',
      () {
        final grupo = agruparPorTiendaYLocal([
          recogida('1', local: 'l1', nombreLocal: kNombreLocalPrincipal),
          recogida('2', local: 'l1', nombreLocal: kNombreLocalPrincipal),
        ]).single;
        expect(grupo.etiquetaLocal, isNull);
        expect(grupo.subtitulo, isNull);
      },
    );

    test(
      '«Local principal» sí se muestra si la tienda tiene varios grupos',
      () {
        final grupos = agruparPorTiendaYLocal([
          recogida(
            '1',
            local: 'l1',
            nombreLocal: kNombreLocalPrincipal,
            direccion: 'Calle Ficticia 1',
          ),
          recogida(
            '2',
            local: 'l2',
            nombreLocal: 'Sucursal Centro',
            direccion: 'Avenida Inventada 2',
          ),
        ]);
        expect(grupos.map((g) => g.etiquetaLocal), [
          'Local: Local principal',
          'Local: Sucursal Centro',
        ]);
        expect(grupos.map((g) => g.subtitulo), [
          'Local: Local principal\nCalle Ficticia 1',
          'Local: Sucursal Centro\nAvenida Inventada 2',
        ]);
      },
    );

    test('otra tienda con «Local principal» no cuenta como grupo repetido', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', local: 'l1', nombreLocal: kNombreLocalPrincipal),
        recogida(
          '2',
          vendedor: 'v2',
          nombreVendedor: 'Otra Tienda Ficticia',
          local: 'l9',
          nombreLocal: kNombreLocalPrincipal,
        ),
      ]);
      expect(grupos.map((g) => g.etiquetaLocal), [null, null]);
    });

    test('sin nombre de local no hay etiqueta, aunque haya varios grupos', () {
      final grupos = agruparPorTiendaYLocal([
        recogida('1', lat: 13.70, lng: -89.20, direccion: 'Calle Ficticia 1'),
        recogida('2', lat: 13.75, lng: -89.25, direccion: 'Calle Ficticia 9'),
      ]);
      expect(grupos.map((g) => g.etiquetaLocal), [null, null]);
      // La dirección es lo único que distingue las dos paradas.
      expect(grupos.map((g) => g.subtitulo), [
        'Calle Ficticia 1',
        'Calle Ficticia 9',
      ]);
    });

    test('etiquetaDeLocal aplica la regla sobre el nombre', () {
      expect(etiquetaDeLocal(null, tiendaConVariasParadas: true), isNull);
      expect(etiquetaDeLocal('  ', tiendaConVariasParadas: true), isNull);
      expect(
        etiquetaDeLocal('Local principal', tiendaConVariasParadas: false),
        isNull,
      );
      expect(
        etiquetaDeLocal('Local principal', tiendaConVariasParadas: true),
        'Local: Local principal',
      );
      expect(
        etiquetaDeLocal('Sucursal Norte', tiendaConVariasParadas: false),
        'Local: Sucursal Norte',
      );
    });
  });

  group('agruparPorTienda', () {
    test('usa la misma agrupación por tienda + local', () {
      final paradas = agruparPorTienda([
        recogida('1', local: 'l1'),
        recogida('2', local: 'l2'),
        recogida('3', local: 'l1'),
      ]);
      expect(
        [
          for (final parada in paradas) [for (final p in parada) p.id],
        ],
        [
          ['1', '3'],
          ['2'],
        ],
      );
    });
  });

  group('paradas de la ruta', () {
    test('dos locales del mismo vendedor son dos paradas', () {
      final paradas = construirParadas(
        recogidas: [
          recogida('1', local: 'l1', lat: 13.70, lng: -89.20),
          recogida('2', local: 'l2', lat: 13.75, lng: -89.25),
        ],
      ).paradas;
      expect(paradas.map((p) => p.clave), ['R:v1|l1', 'R:v1|l2']);
    });

    test('dos locales en el mismo punto no se funden en una parada', () {
      final paradas = construirParadas(
        recogidas: [
          recogida('1', local: 'l1', lat: 13.70, lng: -89.20),
          recogida('2', local: 'l2', lat: 13.70, lng: -89.20),
        ],
      ).paradas;
      expect(paradas, hasLength(2));
    });

    test('dos pedidos del mismo local son una sola parada', () {
      final paradas = construirParadas(
        recogidas: [
          recogida('1', local: 'l1'),
          recogida('2', local: 'l1'),
        ],
      ).paradas;
      expect(paradas.single.pedidos.map((p) => p.id), ['1', '2']);
    });

    test('sin vendedor, cada punto de origen sigue siendo una parada', () {
      final paradas = construirParadas(
        recogidas: [
          recogida('1', vendedor: null, lat: 13.70, lng: -89.20),
          recogida('2', vendedor: null, lat: 13.90, lng: -89.40),
        ],
      ).paradas;
      expect(paradas, hasLength(2));
    });

    test('cada grupo de la lista corresponde a una parada de la ruta', () {
      final pedidos = [
        recogida('c1', local: 'centro', lat: 13.70, lng: -89.20),
        recogida('n1', local: 'norte', lat: 13.75, lng: -89.25),
        recogida('c2', local: 'centro', lat: 13.70, lng: -89.20),
        recogida('a1', lat: 13.80, lng: -89.30), // antiguo, sin local
      ];
      final base = construirParadas(recogidas: pedidos).paradas;
      // Orden de visita distinto del de llegada: norte, antiguo, centro.
      final ruta = RutaDelDia(
        paradas: [
          base.firstWhere((p) => p.clave == 'R:v1|norte'),
          base.firstWhere((p) => p.clave == 'R:v1|13.80000,-89.30000'),
          base.firstWhere((p) => p.clave == 'R:v1|centro'),
        ],
        trazado: const [],
      );

      final grupos = agruparPorTiendaYLocal(ruta.ordenar(pedidos));

      expect(idsPorGrupo(grupos), [
        ['n1'],
        ['a1'],
        ['c1', 'c2'],
      ]);
      expect(
        grupos.map((g) => 'R:${g.clave}'),
        ruta.paradas.map((p) => p.clave),
      );
      for (final grupo in grupos) {
        final numeros = grupo.pedidos
            .map((p) => ruta.numeroDeParada(p.id))
            .toSet();
        expect(numeros, hasLength(1));
      }
      expect(grupos.map((g) => ruta.numeroDeParada(g.pedidos.first.id)), [
        1,
        2,
        3,
      ]);
    });

    test(
      'la etiqueta del local de una parada sigue la regla de las listas',
      () {
        final unaParada = construirParadas(
          recogidas: [
            recogida('1', local: 'l1', nombreLocal: kNombreLocalPrincipal),
          ],
        ).paradas;
        final rutaUna = RutaDelDia(paradas: unaParada, trazado: const []);
        expect(rutaUna.etiquetaLocalDe(unaParada.single), isNull);

        final dosParadas = construirParadas(
          recogidas: [
            recogida('1', local: 'l1', nombreLocal: kNombreLocalPrincipal),
            recogida(
              '2',
              local: 'l2',
              nombreLocal: 'Sucursal Centro',
              lat: 13.75,
              lng: -89.25,
            ),
          ],
          entregas: [
            const Pedido(
              id: 'e1',
              codigoSeguimiento: 'PRUEBA-e1',
              estado: EstadoPedido.EN_REPARTO,
              nombreCliente: 'Cliente Ficticio',
              nombreLocal: 'Sucursal Centro',
              latitudDestino: 13.72,
              longitudDestino: -89.22,
            ),
          ],
        ).paradas;
        final rutaDos = RutaDelDia(paradas: dosParadas, trazado: const []);
        expect(
          {for (final p in dosParadas) p.clave: rutaDos.etiquetaLocalDe(p)},
          {
            'E:e1': null, // las entregas no muestran local
            'R:v1|l1': 'Local: Local principal',
            'R:v1|l2': 'Local: Sucursal Centro',
          },
        );
      },
    );
  });

  group('Pedido.desdeJsonAnidado', () {
    Map<String, dynamic> jsonBase() => {
      'id': 'p1',
      'codigoSeguimiento': 'PRUEBA-p1',
      'estado': 'ASIGNADO',
      'vendedorId': 'v1',
      'vendedor': {'id': 'v1', 'nombreNegocio': 'Tienda Ficticia'},
    };

    test('aplana el local anidado en localId y nombreLocal', () {
      final pedido = Pedido.desdeJsonAnidado({
        ...jsonBase(),
        'localId': 'l2',
        'local': {'id': 'l2', 'nombre': 'Sucursal Centro'},
      });
      expect(pedido.vendedorId, 'v1');
      expect(pedido.nombreVendedor, 'Tienda Ficticia');
      expect(pedido.localId, 'l2');
      expect(pedido.nombreLocal, 'Sucursal Centro');
    });

    test('con local null conserva el localId suelto', () {
      final pedido = Pedido.desdeJsonAnidado({
        ...jsonBase(),
        'localId': 'l2',
        'local': null,
      });
      expect(pedido.localId, 'l2');
      expect(pedido.nombreLocal, isNull);
    });

    test('un pedido antiguo sin local queda con ambos campos en null', () {
      final pedido = Pedido.desdeJsonAnidado({
        ...jsonBase(),
        'localId': null,
        'local': null,
      });
      expect(pedido.localId, isNull);
      expect(pedido.nombreLocal, isNull);

      final sinClaves = Pedido.desdeJsonAnidado(jsonBase());
      expect(sinClaves.localId, isNull);
      expect(sinClaves.nombreLocal, isNull);
    });
  });
}
