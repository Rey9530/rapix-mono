import 'package:app_clientes/datos/modelos/pedido.dart';
import 'package:app_clientes/nucleo/notificaciones/alerta_llegada.dart';
import 'package:app_clientes/widgets/alerta_llegada_superpuesta.dart';
import 'package:app_clientes/widgets/linea_tiempo_estado.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> _montarAlerta(
  WidgetTester tester,
  AlertaLlegada alerta, {
  required VoidCallback alEnterado,
  VoidCallback? alVerPedido,
}) => tester.pumpWidget(
  MaterialApp(
    home: PantallaAlertaLlegada(
      alerta: alerta,
      alEnterado: alEnterado,
      alVerPedido: alVerPedido,
    ),
  ),
);

EventoPedido _evento(Map<String, dynamic> json) =>
    EventoPedido.desdeJson({'id': 'e1', 'creadoEn': null, ...json});

void main() {
  group('esAvisoDeLlegada', () {
    test('solo el aviso «Ya llegué» dispara la alarma', () {
      expect(esAvisoDeLlegada({'tipo': 'RIDER_EN_TIENDA'}), isTrue);
      expect(esAvisoDeLlegada({'tipo': 'RIDER_EN_CAMINO'}), isFalse);
      expect(
        esAvisoDeLlegada({'plantillaClave': 'PEDIDO_ENTREGADO_VENDEDOR'}),
        isFalse,
      );
      expect(esAvisoDeLlegada(const {}), isFalse);
    });
  });

  group('AlertaLlegada.desdePush', () {
    test('usa el título, el cuerpo y la ruta del pedido del push', () {
      final alerta = AlertaLlegada.desdePush(
        titulo: 'Tu repartidor ya llegó',
        cuerpo: 'Rider Ficticio ya llegó a tu local y te espera afuera.',
        datos: {
          'tipo': 'RIDER_EN_TIENDA',
          'plantillaClave': 'PEDIDO_RIDER_EN_TIENDA_VENDEDOR',
          'pedidoId': 'p1',
        },
      );
      expect(alerta.titulo, 'Tu repartidor ya llegó');
      expect(alerta.cuerpo, contains('te espera afuera'));
      expect(alerta.ruta, '/pedidos/p1');
      expect(alerta.esPrueba, isFalse);
    });

    test('sin título ni cuerpo no queda vacía', () {
      final alerta = AlertaLlegada.desdePush(
        titulo: null,
        cuerpo: '  ',
        datos: {'tipo': 'RIDER_EN_TIENDA'},
      );
      expect(alerta.titulo, 'Tu repartidor ya llegó');
      expect(alerta.cuerpo, 'Te espera afuera de tu local.');
      expect(alerta.ruta, isNull);
    });
  });

  group('PantallaAlertaLlegada', () {
    testWidgets('muestra el aviso y «Enterado» lo cierra', (tester) async {
      var enterado = 0;
      await _montarAlerta(
        tester,
        const AlertaLlegada(
          titulo: 'Tu repartidor ya llegó',
          cuerpo: 'Rider Ficticio te espera afuera.',
        ),
        alEnterado: () => enterado++,
      );
      // La animación del icono no termina nunca: no se usa pumpAndSettle.
      await tester.pump(const Duration(milliseconds: 100));

      expect(find.text('Tu repartidor ya llegó'), findsOneWidget);
      expect(find.text('Rider Ficticio te espera afuera.'), findsOneWidget);
      expect(find.text('Ver pedido'), findsNothing);

      await tester.tap(find.text('Enterado'));
      expect(enterado, 1);
    });

    testWidgets('con pedido ofrece «Ver pedido»', (tester) async {
      var verPedido = 0;
      await _montarAlerta(
        tester,
        const AlertaLlegada(titulo: 't', cuerpo: 'c', ruta: '/pedidos/p1'),
        alEnterado: () {},
        alVerPedido: () => verPedido++,
      );
      await tester.pump(const Duration(milliseconds: 100));

      await tester.tap(find.text('Ver pedido'));
      expect(verPedido, 1);
    });
  });

  group('avisos del repartidor en el historial', () {
    test('cada aviso tiene su título y no repite el estado', () {
      final enCamino = _evento({
        'estado': 'ASIGNADO',
        'tipo': 'AVISO_EN_CAMINO',
        'notas': 'El repartidor avisó que va en camino al local.',
      });
      final llegada = _evento({
        'estado': 'ASIGNADO',
        'tipo': 'AVISO_LLEGADA',
        'notas': 'El repartidor avisó que ya llegó al local y espera afuera.',
      });
      expect(enCamino.esAvisoDelRepartidor, isTrue);
      expect(enCamino.titulo, 'El repartidor va en camino a tu local');
      expect(enCamino.notasVisibles, isNull);
      expect(llegada.titulo, 'El repartidor llegó a tu local');
      expect(llegada.notasVisibles, isNull);
    });

    test('si el repartidor escribió una nota, se muestra solo la nota', () {
      final evento = _evento({
        'estado': 'ASIGNADO',
        'tipo': 'AVISO_LLEGADA',
        'notas':
            'El repartidor avisó que ya llegó al local y espera afuera. '
            'Nota: Estoy en la entrada lateral',
      });
      expect(evento.notasVisibles, 'Estoy en la entrada lateral');
    });

    test('un cambio de estado se muestra como siempre', () {
      final evento = _evento({
        'estado': 'EN_PUNTO_INTERCAMBIO',
        'tipo': null,
        'notas': 'Recibido en bodega',
      });
      expect(evento.esAvisoDelRepartidor, isFalse);
      expect(evento.titulo, 'EN PUNTO INTERCAMBIO');
      expect(evento.notasVisibles, 'Recibido en bodega');
    });

    testWidgets('la línea de tiempo pinta el título del aviso', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: LineaTiempoEstado(
                eventos: [
                  _evento({'id': 'a', 'estado': 'ASIGNADO'}),
                  _evento({
                    'id': 'b',
                    'estado': 'ASIGNADO',
                    'tipo': 'AVISO_LLEGADA',
                    'notas':
                        'El repartidor avisó que ya llegó al local y espera '
                        'afuera.',
                  }),
                ],
              ),
            ),
          ),
        ),
      );
      expect(find.text('ASIGNADO'), findsOneWidget);
      expect(find.text('El repartidor llegó a tu local'), findsOneWidget);
      expect(find.textContaining('avisó'), findsNothing);
    });
  });
}
