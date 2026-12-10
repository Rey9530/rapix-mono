import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/features/entregas/reprogramacion_entrega.dart';
import 'package:app_rider/widgets/aviso_reprogramacion.dart';
import 'package:app_rider/widgets/tarjeta_pedido.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Pedido _pedido({
  String id = 'p1',
  EstadoPedido estado = EstadoPedido.EN_REPARTO,
  bool noEntregarHoy = false,
  String? entregaReprogramadaPara,
  String? franjaEntrega,
  String? notasCambioEntrega,
  bool? entregaConfirmada,
  String? notaRider,
}) => Pedido(
  id: id,
  codigoSeguimiento: 'RPX-PRUEBA-$id',
  estado: estado,
  direccionOrigen: 'Origen ficticio',
  direccionDestino: 'Destino ficticio',
  noEntregarHoy: noEntregarHoy,
  entregaReprogramadaPara: entregaReprogramadaPara,
  franjaEntrega: franjaEntrega,
  notasCambioEntrega: notasCambioEntrega,
  entregaConfirmada: entregaConfirmada,
  notaRider: notaRider,
);

Future<void> _montar(WidgetTester tester, Widget hijo) => tester.pumpWidget(
  MaterialApp(
    home: Scaffold(body: SingleChildScrollView(child: hijo)),
  ),
);

/// Color de fondo del bloque que contiene [texto].
Color? _fondoDe(WidgetTester tester, String texto) {
  final contenedor = tester.widget<Container>(
    find.ancestor(of: find.text(texto), matching: find.byType(Container)).first,
  );
  return (contenedor.decoration as BoxDecoration?)?.color;
}

void main() {
  group('Pedido.fromJson', () {
    Map<String, dynamic> base() => {
      'id': 'p1',
      'codigoSeguimiento': 'RPX-PRUEBA-1',
      'estado': 'EN_REPARTO',
    };

    test('lee los campos de la coordinación de entrega', () {
      final pedido = Pedido.fromJson({
        ...base(),
        'noEntregarHoy': true,
        'entregaReprogramadaPara': '2026-12-11T00:00:00.000Z',
        'franjaEntrega': 'TARDE',
        'notasCambioEntrega': 'Hoy trabaja hasta tarde.',
        'entregaConfirmada': false,
        'notaRider': 'No se logró confirmar; llama antes de ir',
      });

      expect(pedido.noEntregarHoy, isTrue);
      expect(pedido.entregaReprogramadaPara, '2026-12-11T00:00:00.000Z');
      expect(pedido.franjaEntrega, 'TARDE');
      expect(pedido.notasCambioEntrega, 'Hoy trabaja hasta tarde.');
      expect(pedido.entregaConfirmada, isFalse);
      expect(pedido.notaRider, 'No se logró confirmar; llama antes de ir');
    });

    test('una respuesta antigua sin los campos no falla: no reprogramado', () {
      final pedido = Pedido.fromJson(base());

      expect(pedido.noEntregarHoy, isFalse);
      expect(pedido.entregaReprogramadaPara, isNull);
      expect(pedido.franjaEntrega, isNull);
      expect(pedido.notasCambioEntrega, isNull);
      expect(pedido.entregaConfirmada, isNull);
      expect(pedido.notaRider, isNull);
    });

    test('noEntregarHoy nulo se trata como falso', () {
      final pedido = Pedido.fromJson({...base(), 'noEntregarHoy': null});
      expect(pedido.noEntregarHoy, isFalse);
    });

    test('desdeJsonAnidado conserva los campos nuevos', () {
      final pedido = Pedido.desdeJsonAnidado({
        ...base(),
        'vendedor': {'id': 'v1', 'nombreNegocio': 'Tienda de prueba'},
        'local': null,
        'noEntregarHoy': true,
        'entregaReprogramadaPara': '2026-12-11T00:00:00.000Z',
        'franjaEntrega': 'MANANA',
      });

      expect(pedido.nombreVendedor, 'Tienda de prueba');
      expect(pedido.noEntregarHoy, isTrue);
      expect(pedido.franjaEntrega, 'MANANA');
    });

    test('copyWith, igualdad y toJson incluyen los campos nuevos', () {
      final original = _pedido();
      final cambiado = original.copyWith(
        noEntregarHoy: true,
        entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
        franjaEntrega: 'TARDE',
        notasCambioEntrega: 'Sale de viaje.',
        entregaConfirmada: true,
        notaRider: 'Confirmó por WhatsApp que puede recibir hoy',
      );

      expect(cambiado, isNot(original));
      expect(cambiado.hashCode, isNot(original.hashCode));
      expect(cambiado.copyWith(), cambiado);
      expect(cambiado.copyWith(notasCambioEntrega: null).notasCambioEntrega,
          isNull);
      expect(Pedido.fromJson(cambiado.toJson()), cambiado);
      expect(cambiado.toJson()['noEntregarHoy'], isTrue);
      expect(cambiado.toString(), contains('franjaEntrega: TARDE'));
    });
  });

  group('diaCalendario', () {
    test('toma los 10 primeros caracteres sin convertir a hora local', () {
      // Medianoche UTC: en El Salvador (UTC-6) todavía sería el día 10.
      expect(diaCalendario('2026-12-11T00:00:00.000Z'), '2026-12-11');
      expect(diaCalendario('2026-12-11'), '2026-12-11');
      expect(diaCalendario('2026-01-01T00:00:00.000Z'), '2026-01-01');
    });

    test('devuelve null si no hay fecha o no es válida', () {
      expect(diaCalendario(null), isNull);
      expect(diaCalendario(''), isNull);
      expect(diaCalendario('2026-12'), isNull);
      expect(diaCalendario('11/12/2026 00:00'), isNull);
      expect(diaCalendario('2026-02-31T00:00:00.000Z'), isNull);
      expect(diaCalendario('2026-13-01'), isNull);
    });
  });

  group('formatearDiaEntrega', () {
    test('día de la semana, día y mes, con la franja', () {
      expect(
        formatearDiaEntrega('2025-12-11', franja: 'TARDE'),
        'jueves 11 de diciembre por la tarde',
      );
      expect(
        formatearDiaEntrega('2025-12-11', franja: 'MANANA'),
        'jueves 11 de diciembre por la mañana',
      );
    });

    test('sin franja, o con una franja desconocida, solo el día', () {
      expect(formatearDiaEntrega('2025-12-11'), 'jueves 11 de diciembre');
      expect(
        formatearDiaEntrega('2025-12-11', franja: 'NOCHE'),
        'jueves 11 de diciembre',
      );
    });

    test('acepta la fecha ISO del servidor y no se corre de día', () {
      // El día de la semana sale del calendario: el 11 de diciembre de 2026
      // es viernes (y el 10, que sería el resultado de convertir la
      // medianoche UTC a hora de El Salvador, es jueves).
      expect(
        formatearDiaEntrega('2026-12-11T00:00:00.000Z', franja: 'TARDE'),
        'viernes 11 de diciembre por la tarde',
      );
    });

    test('los siete días de la semana, y el día sin cero a la izquierda', () {
      expect(formatearDiaEntrega('2026-12-07'), 'lunes 7 de diciembre');
      expect(formatearDiaEntrega('2026-12-08'), 'martes 8 de diciembre');
      expect(formatearDiaEntrega('2026-12-09'), 'miércoles 9 de diciembre');
      expect(formatearDiaEntrega('2026-12-10'), 'jueves 10 de diciembre');
      expect(formatearDiaEntrega('2026-12-11'), 'viernes 11 de diciembre');
      expect(formatearDiaEntrega('2026-12-12'), 'sábado 12 de diciembre');
      expect(formatearDiaEntrega('2026-12-13'), 'domingo 13 de diciembre');
    });

    test('cambio de mes, de año y año bisiesto', () {
      expect(formatearDiaEntrega('2027-01-01'), 'viernes 1 de enero');
      expect(formatearDiaEntrega('2028-02-29'), 'martes 29 de febrero');
      expect(formatearDiaEntrega('2026-09-15'), 'martes 15 de septiembre');
    });

    test('fecha inválida: null', () {
      expect(formatearDiaEntrega(null, franja: 'TARDE'), isNull);
      expect(formatearDiaEntrega('mañana'), isNull);
    });
  });

  group('formatearDiaCorto', () {
    test('día de la semana, día y mes abreviados', () {
      expect(formatearDiaCorto('2025-12-11T00:00:00.000Z'), 'jue 11 dic');
      expect(formatearDiaCorto('2026-12-11'), 'vie 11 dic');
      expect(formatearDiaCorto('2027-01-02'), 'sáb 2 ene');
    });

    test('fecha inválida: null', () {
      expect(formatearDiaCorto(null), isNull);
      expect(formatearDiaCorto('pronto'), isNull);
    });
  });

  group('hoyEnElSalvador', () {
    test('usa UTC-6, sin depender de la zona del teléfono', () {
      // 05:59 UTC del día 10 todavía es el día 9 en El Salvador.
      expect(hoyEnElSalvador(DateTime.utc(2026, 12, 10, 5, 59)), '2026-12-09');
      expect(hoyEnElSalvador(DateTime.utc(2026, 12, 10, 6)), '2026-12-10');
      expect(hoyEnElSalvador(DateTime.utc(2027, 1, 1, 3)), '2026-12-31');
    });
  });

  group('avisoDeReprogramacion', () {
    const hoy = '2026-12-09';

    test('reprogramado para otro día: aviso rojo con la fecha y la franja', () {
      final aviso = avisoDeReprogramacion(
        _pedido(
          noEntregarHoy: true,
          entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
          franjaEntrega: 'TARDE',
        ),
        hoy: hoy,
      )!;

      expect(aviso.noEntregarHoy, isTrue);
      expect(aviso.titulo, 'NO ENTREGAR HOY');
      expect(
        aviso.detalle,
        'Reprogramado para viernes 11 de diciembre por la tarde',
      );
    });

    test('reprogramado sin franja: solo el día', () {
      final aviso = avisoDeReprogramacion(
        _pedido(noEntregarHoy: true, entregaReprogramadaPara: '2026-12-11'),
        hoy: hoy,
      )!;
      expect(aviso.detalle, 'Reprogramado para viernes 11 de diciembre');
    });

    test('reprogramado sin fecha legible: avisa igual, sin inventar el día',
        () {
      final aviso = avisoDeReprogramacion(
        _pedido(noEntregarHoy: true),
        hoy: hoy,
      )!;
      expect(aviso.noEntregarHoy, isTrue);
      expect(aviso.titulo, 'NO ENTREGAR HOY');
      expect(aviso.detalle, 'Reprogramado para otro día');
    });

    test('la fecha acordada es hoy: aviso informativo con «hoy»', () {
      final aviso = avisoDeReprogramacion(
        _pedido(
          entregaReprogramadaPara: '2026-12-09T00:00:00.000Z',
          franjaEntrega: 'TARDE',
        ),
        hoy: hoy,
      )!;

      expect(aviso.noEntregarHoy, isFalse);
      expect(aviso.titulo, 'Entrega acordada para hoy por la tarde');
      expect(aviso.detalle, isNull);
    });

    test('la fecha acordada es hoy y no hay franja', () {
      final aviso = avisoDeReprogramacion(
        _pedido(entregaReprogramadaPara: '2026-12-09T00:00:00.000Z'),
        hoy: hoy,
      )!;
      expect(aviso.titulo, 'Entrega acordada para hoy');
    });

    test('la fecha acordada no es hoy y el servidor no dice «no entregar»: '
        'informativo con la fecha', () {
      final aviso = avisoDeReprogramacion(
        _pedido(
          entregaReprogramadaPara: '2026-12-08T00:00:00.000Z',
          franjaEntrega: 'MANANA',
        ),
        hoy: hoy,
      )!;

      expect(aviso.noEntregarHoy, isFalse);
      expect(
        aviso.titulo,
        'Entrega acordada para el martes 8 de diciembre por la mañana',
      );
    });

    test('manda el servidor: con fecha futura pero noEntregarHoy en falso no '
        'se pinta en rojo', () {
      final aviso = avisoDeReprogramacion(
        _pedido(entregaReprogramadaPara: '2026-12-11T00:00:00.000Z'),
        hoy: hoy,
      )!;
      expect(aviso.noEntregarHoy, isFalse);
    });

    test('sin reprogramación no hay aviso', () {
      expect(avisoDeReprogramacion(_pedido(), hoy: hoy), isNull);
    });

    test('un pedido ya cerrado no avisa', () {
      for (final estado in [
        EstadoPedido.ENTREGADO,
        EstadoPedido.CANCELADO,
        EstadoPedido.DEVUELTO,
      ]) {
        expect(
          avisoDeReprogramacion(
            _pedido(
              estado: estado,
              noEntregarHoy: true,
              entregaReprogramadaPara: '2026-12-11',
            ),
            hoy: hoy,
          ),
          isNull,
          reason: estado.name,
        );
      }
    });
  });

  group('etiquetaNoEntregarHoy', () {
    test('con fecha corta', () {
      expect(
        etiquetaNoEntregarHoy(
          _pedido(
            noEntregarHoy: true,
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
          ),
        ),
        'No entregar hoy · vie 11 dic',
      );
    });

    test('sin fecha', () {
      expect(
        etiquetaNoEntregarHoy(_pedido(noEntregarHoy: true)),
        'No entregar hoy',
      );
    });
  });

  group('separarReprogramados', () {
    test('separa «de hoy» y «reprogramados» conservando el orden', () {
      final resultado = separarReprogramados([
        _pedido(id: 'a'),
        _pedido(id: 'b', noEntregarHoy: true),
        _pedido(id: 'c'),
        _pedido(
          id: 'd',
          estado: EstadoPedido.EN_TRANSITO,
          noEntregarHoy: true,
        ),
      ]);

      expect(resultado.deHoy.map((p) => p.id), ['a', 'c']);
      expect(resultado.reprogramados.map((p) => p.id), ['b', 'd']);
    });

    test('con fecha acordada pero noEntregarHoy en falso sigue en la ruta '
        'de hoy', () {
      final resultado = separarReprogramados([
        _pedido(id: 'a', entregaReprogramadaPara: '2026-12-09'),
      ]);

      expect(resultado.deHoy.map((p) => p.id), ['a']);
      expect(resultado.reprogramados, isEmpty);
    });

    test('lista vacía', () {
      final resultado = separarReprogramados(const []);
      expect(resultado.deHoy, isEmpty);
      expect(resultado.reprogramados, isEmpty);
    });

    test('un pedido cerrado nunca cuenta como reprogramado', () {
      final resultado = separarReprogramados([
        _pedido(id: 'a', estado: EstadoPedido.ENTREGADO, noEntregarHoy: true),
      ]);
      expect(resultado.reprogramados, isEmpty);
    });
  });

  group('AvisoReprogramacionEntrega', () {
    testWidgets('reprogramado: bloque rojo con «NO ENTREGAR HOY» y la fecha', (
      tester,
    ) async {
      await _montar(
        tester,
        AvisoReprogramacionEntrega(
          hoy: '2026-12-09',
          pedido: _pedido(
            noEntregarHoy: true,
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
            franjaEntrega: 'TARDE',
          ),
        ),
      );

      expect(find.text('NO ENTREGAR HOY'), findsOneWidget);
      expect(
        find.text('Reprogramado para viernes 11 de diciembre por la tarde'),
        findsOneWidget,
      );
      expect(_fondoDe(tester, 'NO ENTREGAR HOY'), Colors.red.shade700);
    });

    testWidgets('ya llegó el día: aviso informativo, no rojo', (tester) async {
      await _montar(
        tester,
        AvisoReprogramacionEntrega(
          hoy: '2026-12-11',
          pedido: _pedido(
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
            franjaEntrega: 'TARDE',
          ),
        ),
      );

      expect(find.text('Entrega acordada para hoy por la tarde'),
          findsOneWidget);
      expect(find.text('NO ENTREGAR HOY'), findsNothing);
      expect(
        _fondoDe(tester, 'Entrega acordada para hoy por la tarde'),
        isNot(Colors.red.shade700),
      );
    });

    testWidgets('sin reprogramación no pinta nada', (tester) async {
      await _montar(tester, AvisoReprogramacionEntrega(pedido: _pedido()));

      expect(find.byType(Container), findsNothing);
      expect(find.textContaining('ENTREGAR'), findsNothing);
      expect(find.textContaining('acordada'), findsNothing);
    });
  });

  group('TarjetaNotasCambioEntrega', () {
    test('solo aplica si hay notas con texto', () {
      expect(TarjetaNotasCambioEntrega.aplicaPara(_pedido()), isFalse);
      expect(
        TarjetaNotasCambioEntrega.aplicaPara(
          _pedido(notasCambioEntrega: '   '),
        ),
        isFalse,
      );
      expect(
        TarjetaNotasCambioEntrega.aplicaPara(
          _pedido(notasCambioEntrega: 'Hoy trabaja hasta tarde.'),
        ),
        isTrue,
      );
    });

    testWidgets('muestra el rótulo y el motivo', (tester) async {
      await _montar(
        tester,
        TarjetaNotasCambioEntrega(
          pedido: _pedido(notasCambioEntrega: 'Hoy trabaja hasta tarde.'),
        ),
      );

      expect(find.text('Notas del cambio'), findsOneWidget);
      expect(find.text('Hoy trabaja hasta tarde.'), findsOneWidget);
    });
  });

  group('TarjetaNotaEntrega', () {
    const nota = 'No se logró confirmar; llama antes de ir';

    test('solo aplica si hay nota con texto', () {
      expect(TarjetaNotaEntrega.aplicaPara(_pedido()), isFalse);
      expect(TarjetaNotaEntrega.aplicaPara(_pedido(notaRider: ' ')), isFalse);
      expect(TarjetaNotaEntrega.aplicaPara(_pedido(notaRider: nota)), isTrue);
    });

    testWidgets('sin confirmar: va destacada', (tester) async {
      await _montar(
        tester,
        TarjetaNotaEntrega(
          pedido: _pedido(notaRider: nota, entregaConfirmada: false),
        ),
      );

      expect(find.text('Nota para la entrega'), findsOneWidget);
      expect(find.text(nota), findsOneWidget);
      expect(find.byIcon(Icons.phone_in_talk), findsOneWidget);
      expect(find.byType(Card), findsNothing);
    });

    testWidgets('confirmada o sin dato: sección normal', (tester) async {
      for (final confirmada in [true, null]) {
        await _montar(
          tester,
          TarjetaNotaEntrega(
            pedido: _pedido(
              notaRider: 'Confirmó por WhatsApp que puede recibir hoy',
              entregaConfirmada: confirmada,
            ),
          ),
        );

        expect(find.text('Nota para la entrega'), findsOneWidget);
        expect(
          find.text('Confirmó por WhatsApp que puede recibir hoy'),
          findsOneWidget,
        );
        expect(find.byIcon(Icons.phone_in_talk), findsNothing);
        expect(find.byType(Card), findsOneWidget);
      }
    });
  });

  group('TarjetaPedido', () {
    testWidgets('reprogramado: etiqueta roja con la fecha corta', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            noEntregarHoy: true,
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
          ),
        ),
      );

      expect(find.text('No entregar hoy · vie 11 dic'), findsOneWidget);
      expect(
        _fondoDe(tester, 'No entregar hoy · vie 11 dic'),
        Colors.red.shade700,
      );
    });

    testWidgets('en curso y reprogramado: también lleva la etiqueta', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            estado: EstadoPedido.EN_PUNTO_INTERCAMBIO,
            noEntregarHoy: true,
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
          ),
        ),
      );
      expect(find.textContaining('No entregar hoy'), findsOneWidget);
    });

    testWidgets('por recoger: sin etiqueta, el paquete se recoge igual', (
      tester,
    ) async {
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(
            estado: EstadoPedido.ASIGNADO,
            noEntregarHoy: true,
            entregaReprogramadaPara: '2026-12-11T00:00:00.000Z',
          ),
        ),
      );
      expect(find.textContaining('No entregar hoy'), findsNothing);
    });

    testWidgets('sin reprogramar: sin etiqueta', (tester) async {
      await _montar(tester, TarjetaPedido(pedido: _pedido()));
      expect(find.textContaining('No entregar hoy'), findsNothing);
    });

    testWidgets('la etiqueta no desactiva la tarjeta', (tester) async {
      var toques = 0;
      await _montar(
        tester,
        TarjetaPedido(
          pedido: _pedido(noEntregarHoy: true),
          onTap: () => toques++,
        ),
      );

      await tester.tap(find.byType(TarjetaPedido));
      expect(toques, 1);
    });
  });
}
