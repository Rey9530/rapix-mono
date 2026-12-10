import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../widgets/aviso_reprogramacion.dart';
import '../../../widgets/boton_con_carga.dart';
import '../../../widgets/tarjeta_pedido.dart';
import '../../rutas/aviso_ruta.dart';
import '../../rutas/proveedor_ruta.dart';
import '../../rutas/ruta_del_dia.dart';
import '../proveedor_entregas.dart';
import '../reprogramacion_entrega.dart';

/// Tab "Listado" de la pantalla de entregas. Muestra los pedidos pendientes
/// de entrega del rider en el mismo orden que la pestaña «Ruta», con su
/// número de parada. Los pedidos sin ubicación van después y, al final, en
/// la sección «Reprogramados», los que el destinatario pidió para otro día.
///
/// La lista se refresca con pull-to-refresh y, al pulsar una tarjeta,
/// navega al detalle del pedido en `/inicio/entregas/:id`.
class VistaListaEntregas extends ConsumerWidget {
  const VistaListaEntregas({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asincrono = ref.watch(entregasPendientesProveedor);
    // Mientras la ruta se calcula, la lista se muestra en el orden recibido.
    final ruta = ref.watch(rutaProveedor(ModoRuta.entregas)).valueOrNull;

    return RefreshIndicator(
      onRefresh: () async {
        try {
          final future = ref.refresh(entregasPendientesProveedor.future);
          await future;
        } catch (_) {
          // Si el refresh falla, el bloque `error:` del `.when` muestra feedback.
        }
      },
      child: asincrono.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ListView(
          children: [
            const SizedBox(height: 200),
            Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(Icons.error_outline,
                        size: 56, color: Theme.of(context).colorScheme.error),
                    const SizedBox(height: 16),
                    Text('Error: $e', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    BotonConCarga(
                      variante: VarianteBoton.tonal,
                      onPressed: () async {
                        ref.invalidate(entregasPendientesProveedor);
                      },
                      etiqueta: const Text('Reintentar'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
        data: (lista) {
          if (lista.isEmpty) {
            return ListView(
              children: const [
                SizedBox(height: 200),
                Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Column(
                      children: [
                        Icon(Icons.local_shipping_outlined,
                            size: 56, color: Colors.grey),
                        SizedBox(height: 16),
                        Text(
                          'No hay entregas pendientes',
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          }
          // Los reprogramados para otro día salen de la ruta de hoy y van al
          // final, en su propia sección y sin número de parada.
          final separados = separarReprogramados(lista);
          final deHoy = ruta?.ordenar(separados.deHoy) ?? separados.deHoy;
          final reprogramados = separados.reprogramados;
          final ordenados = [...deHoy, ...reprogramados];
          final primeroSinUbicacion = ruta == null
              ? -1
              : deHoy.indexWhere((p) => ruta.numeroDeParada(p.id) == null);
          final primeroReprogramado =
              reprogramados.isEmpty ? -1 : deHoy.length;
          return ListView.builder(
            padding: const EdgeInsets.symmetric(vertical: 8),
            itemCount: ordenados.length,
            itemBuilder: (context, index) {
              final pedido = ordenados[index];
              final esReprogramado =
                  primeroReprogramado >= 0 && index >= primeroReprogramado;
              final numero =
                  esReprogramado ? null : ruta?.numeroDeParada(pedido.id);
              final tarjeta = Stack(
                children: [
                  TarjetaPedido(
                    pedido: pedido,
                    onTap: () => context.go('/inicio/entregas/${pedido.id}'),
                  ),
                  if (numero != null)
                    Positioned(
                      left: 6,
                      top: 0,
                      child: NumeroParada(numero: numero),
                    ),
                ],
              );
              if (index == primeroReprogramado) {
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    CabeceraReprogramados(cantidad: reprogramados.length),
                    tarjeta,
                  ],
                );
              }
              if (index != primeroSinUbicacion) return tarjeta;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                    child: Text(
                      'Sin ubicación en el mapa',
                      style: Theme.of(context).textTheme.labelLarge,
                    ),
                  ),
                  tarjeta,
                ],
              );
            },
          );
        },
      ),
    );
  }
}