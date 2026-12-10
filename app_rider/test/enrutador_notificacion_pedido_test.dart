import 'package:app_rider/core/proveedores_globales.dart';
import 'package:app_rider/core/router/enrutador_app.dart';
import 'package:app_rider/data/modelos/pedido.dart';
import 'package:app_rider/data/modelos/usuario.dart';
import 'package:app_rider/features/autenticacion/controlador_autenticacion.dart';
import 'package:app_rider/features/en_curso/proveedor_en_curso.dart';
import 'package:app_rider/features/entregas/proveedor_entregas.dart';
import 'package:app_rider/features/recogidas/proveedor_recogidas.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _SesionFalsa extends ControladorAutenticacion {
  @override
  Future<Usuario?> build() async => const Usuario(
    id: 'u1',
    email: 'repartidor.prueba@example.com',
    telefono: '00000000',
    nombreCompleto: 'Repartidor de Prueba',
    rol: 'REPARTIDOR',
    estado: 'ACTIVO',
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('abrir la notificación de un pedido descarta el detalle y las listas '
      'en memoria, para que se vea la reprogramación', () async {
    // El servidor «reprograma» el pedido después de la primera lectura.
    var reprogramado = false;
    var lecturasEntregas = 0;
    var lecturasEnCurso = 0;
    var lecturasRecogidas = 0;
    Pedido pedido() => Pedido(
      id: 'p1',
      codigoSeguimiento: 'RPX-PRUEBA-1',
      estado: EstadoPedido.EN_REPARTO,
      noEntregarHoy: reprogramado,
      entregaReprogramadaPara: reprogramado
          ? '2026-12-11T00:00:00.000Z'
          : null,
    );

    final contenedor = ProviderContainer(
      overrides: [
        controladorAutenticacionProveedor.overrideWith(_SesionFalsa.new),
        pedidoPorIdProveedor.overrideWith((ref, id) async => pedido()),
        entregasPendientesProveedor.overrideWith((ref) async {
          lecturasEntregas++;
          return [pedido()];
        }),
        pedidosEnCursoProveedor.overrideWith((ref) async {
          lecturasEnCurso++;
          return <Pedido>[];
        }),
        recogidasPendientesProveedor.overrideWith((ref) async {
          lecturasRecogidas++;
          return <Pedido>[];
        }),
      ],
    );
    addTearDown(contenedor.dispose);

    await contenedor.read(controladorAutenticacionProveedor.future);
    contenedor.read(enrutadorAppProveedor);
    final push = contenedor.read(servicioPushProveedor);

    // El repartidor ya había visto el pedido y las listas.
    expect(
      (await contenedor.read(pedidoPorIdProveedor('p1').future)).noEntregarHoy,
      isFalse,
    );
    expect(
      (await contenedor.read(entregasPendientesProveedor.future))
          .single
          .noEntregarHoy,
      isFalse,
    );
    await contenedor.read(pedidosEnCursoProveedor.future);
    await contenedor.read(recogidasPendientesProveedor.future);

    // El destinatario cambia el día y llega «No entregar hoy: RPX-PRUEBA-1».
    reprogramado = true;
    push.deepLinkPendiente.value = '/inicio/recogidas/p1';

    expect(push.deepLinkPendiente.value, isNull);
    expect(
      (await contenedor.read(pedidoPorIdProveedor('p1').future)).noEntregarHoy,
      isTrue,
    );
    expect(
      (await contenedor.read(entregasPendientesProveedor.future))
          .single
          .noEntregarHoy,
      isTrue,
    );
    await contenedor.read(pedidosEnCursoProveedor.future);
    await contenedor.read(recogidasPendientesProveedor.future);
    expect(lecturasEntregas, 2);
    expect(lecturasEnCurso, 2);
    expect(lecturasRecogidas, 2);
  });
}
