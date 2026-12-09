import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/excepciones_api.dart';
import '../../../core/proveedores_globales.dart';
import '../../../data/modelos/pedido.dart';
import '../../../data/repositorios/pedidos_repositorio.dart';
import '../../../widgets/boton_con_carga.dart';
import '../../../widgets/tarjeta_pedido.dart';
import '../../rutas/aviso_ruta.dart';
import '../../rutas/proveedor_ruta.dart';
import '../../rutas/ruta_del_dia.dart';
import '../agrupacion_recogidas.dart';
import '../avisos_recogida.dart';
import '../proveedor_recogidas.dart';

/// Contenido del tab "Listado": los pedidos por recoger agrupados por tienda
/// y local (cada local de un vendedor es una parada), en el mismo orden que
/// la pestaña «Ruta» y con su número de parada. Las tiendas sin ubicación van
/// al final.
class VistaListaRecogidas extends ConsumerWidget {
  const VistaListaRecogidas({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asincrono = ref.watch(recogidasPendientesProveedor);
    // Mientras la ruta se calcula, la lista se muestra en el orden recibido.
    final ruta = ref.watch(rutaProveedor(ModoRuta.recogidas)).valueOrNull;

    return RefreshIndicator(
      onRefresh: () async {
        try {
          final future = ref.refresh(recogidasPendientesProveedor.future);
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
                        ref.invalidate(recogidasPendientesProveedor);
                      },
                      estilo: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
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
                        Icon(Icons.inbox_outlined, size: 56, color: Colors.grey),
                        SizedBox(height: 16),
                        Text(
                          'No hay pedidos asignados para recoger',
                          textAlign: TextAlign.center,
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          }
          // Los grupos (tienda + local) se forman en el orden en que aparece
          // cada uno, así que basta con ordenar antes los pedidos según la
          // ruta. Usan la misma clave que las paradas de la ruta.
          final grupos = agruparPorTiendaYLocal(ruta?.ordenar(lista) ?? lista);
          return ListView.builder(
            padding: const EdgeInsets.symmetric(vertical: 8),
            itemCount: grupos.length,
            itemBuilder: (context, index) {
              final grupo = grupos[index];
              return _GrupoVendedor(
                // Con `key`, si la lista se reordena, el estado de un grupo
                // (enviando aviso) no pasa al grupo que ocupe su lugar.
                key: ValueKey(grupo.clave),
                claveParada: grupo.clave,
                numeroParada: ruta?.numeroDeParada(grupo.pedidos.first.id),
                nombre: grupo.nombre,
                subtitulo: grupo.subtitulo,
                pedidos: grupo.pedidos,
                vendedorId: grupo.vendedorId,
                onTapPedido: (id) => context.go('/inicio/recogidas/$id'),
              );
            },
          );
        },
      ),
    );
  }
}

class _GrupoVendedor extends ConsumerStatefulWidget {
  /// Número de la parada (tienda + local) en la ruta, o `null` si no está en
  /// ella (ruta aún sin calcular o tienda sin ubicación).
  final int? numeroParada;
  final String nombre;

  /// Local y dirección de la parada, cuando ayudan a distinguirla (ver
  /// [GrupoTiendaLocal.subtitulo]).
  final String? subtitulo;

  /// Clave tienda + local de la parada: los avisos van por parada, no por
  /// vendedor, porque cada local se avisa por separado.
  final String claveParada;
  final String? vendedorId;
  final List<Pedido> pedidos;
  final void Function(String id) onTapPedido;

  const _GrupoVendedor({
    super.key,
    required this.numeroParada,
    required this.nombre,
    required this.subtitulo,
    required this.claveParada,
    required this.vendedorId,
    required this.pedidos,
    required this.onTapPedido,
  });

  @override
  ConsumerState<_GrupoVendedor> createState() => _GrupoVendedorEstado();
}

class _GrupoVendedorEstado extends ConsumerState<_GrupoVendedor> {
  /// Aviso que se está enviando ahora, si hay alguno.
  TipoAvisoRecogida? _enviando;

  /// Refresca la cuenta atrás de los botones mientras haya una espera activa.
  Timer? _reloj;

  @override
  void dispose() {
    _reloj?.cancel();
    super.dispose();
  }

  void _asegurarReloj(bool hayEspera) {
    if (!hayEspera) {
      _reloj?.cancel();
      _reloj = null;
      return;
    }
    _reloj ??= Timer.periodic(const Duration(seconds: 5), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final avisos = ref.watch(avisosRecogidaProveedor);
    final ahora = DateTime.now();
    final estadoEnCamino =
        avisos[claveAviso(widget.claveParada, TipoAvisoRecogida.enCamino)];
    final estadoLlegue =
        avisos[claveAviso(widget.claveParada, TipoAvisoRecogida.llegue)];
    final puedeAvisar = widget.pedidos.any(
      (p) => p.estado == EstadoPedido.ASIGNADO,
    );
    _asegurarReloj(
      estadoEnCamino?.faltan(ahora) != null ||
          estadoLlegue?.faltan(ahora) != null,
    );

    return Theme(
      data: theme.copyWith(dividerColor: Colors.transparent),
      child: ExpansionTile(
        initiallyExpanded: true,
        tilePadding: const EdgeInsets.symmetric(horizontal: 16),
        childrenPadding: EdgeInsets.zero,
        leading: widget.numeroParada == null
            ? null
            : NumeroParada(numero: widget.numeroParada!),
        title: Text(
          '${widget.nombre} (${widget.pedidos.length})',
          style: theme.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
        ),
        subtitle: widget.subtitulo == null
            ? null
            : Text(
                widget.subtitulo!,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
              ),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Row(
              children: [
                Expanded(
                  child: _BotonAviso(
                    tipo: TipoAvisoRecogida.enCamino,
                    estado: estadoEnCamino,
                    ahora: ahora,
                    habilitado: puedeAvisar && _enviando == null,
                    enviando: _enviando == TipoAvisoRecogida.enCamino,
                    alPulsar: () => _avisar(TipoAvisoRecogida.enCamino),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _BotonAviso(
                    tipo: TipoAvisoRecogida.llegue,
                    estado: estadoLlegue,
                    ahora: ahora,
                    habilitado: puedeAvisar && _enviando == null,
                    enviando: _enviando == TipoAvisoRecogida.llegue,
                    alPulsar: () => _avisar(TipoAvisoRecogida.llegue),
                  ),
                ),
              ],
            ),
          ),
          ...widget.pedidos.map(
            (p) => TarjetaPedido(
              pedido: p,
              onTap: () => widget.onTapPedido(p.id),
            ),
          ),
        ],
      ),
    );
  }

  void _recordar(TipoAvisoRecogida tipo, EstadoAvisoParada estado) {
    final actuales = ref.read(avisosRecogidaProveedor);
    ref.read(avisosRecogidaProveedor.notifier).state = {
      ...actuales,
      claveAviso(widget.claveParada, tipo): estado,
    };
  }

  Future<void> _avisar(TipoAvisoRecogida tipo) async {
    final messenger = ScaffoldMessenger.of(context);
    final repo = ref.read(pedidosRepositorioProveedor);
    final pedido = widget.pedidos.firstWhere(
      (p) => p.estado == EstadoPedido.ASIGNADO,
    );

    setState(() => _enviando = tipo);
    try {
      Position? pos;
      try {
        pos = await _ubicacionActual();
      } catch (_) {
        // continúa sin geo
      }
      final resultado = await repo.avisarRecogida(
        pedido.id,
        tipo.valorApi,
        lat: pos?.latitude,
        lng: pos?.longitude,
      );
      _recordar(
        tipo,
        EstadoAvisoParada(
          proximoPermitidoEn: resultado.proximoPermitidoEn,
          agotadoEl: resultado.restantesHoy == 0 ? DateTime.now() : null,
        ),
      );
      if (!mounted) return;
      messenger.showSnackBar(
        SnackBar(
          content: Text(
            mensajeAvisoEnviado(
              tipo,
              widget.nombre,
              restantesHoy: resultado.restantesHoy,
            ),
          ),
          backgroundColor: Colors.green,
        ),
      );
    } on ExcepcionLimiteAviso catch (e) {
      // El servidor manda: se recuerda su respuesta para la cuenta atrás.
      _recordar(
        tipo,
        EstadoAvisoParada(
          proximoPermitidoEn: e.reintentarEn,
          agotadoEl: e.agotadoHoy ? DateTime.now() : null,
        ),
      );
      messenger.showSnackBar(
        SnackBar(
          content: Text(e.mensaje),
          backgroundColor: Colors.orange.shade800,
        ),
      );
    } on ExcepcionApi catch (e) {
      messenger.showSnackBar(
        SnackBar(
          content: Text(e.mensaje),
          backgroundColor: Colors.red,
        ),
      );
    } finally {
      if (mounted) setState(() => _enviando = null);
    }
  }

  Future<Position?> _ubicacionActual() async {
    final habilitado = await Geolocator.isLocationServiceEnabled();
    if (!habilitado) return null;
    var permiso = await Geolocator.checkPermission();
    if (permiso == LocationPermission.denied) {
      permiso = await Geolocator.requestPermission();
      if (permiso == LocationPermission.denied) return null;
    }
    if (permiso == LocationPermission.deniedForever) return null;
    return Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
    );
  }
}

/// Botón de un aviso de la parada. «Ya llegué» va relleno porque es el que
/// hace sonar la alarma del vendedor; «Voy en camino», con borde.
class _BotonAviso extends StatelessWidget {
  final TipoAvisoRecogida tipo;
  final EstadoAvisoParada? estado;
  final DateTime ahora;
  final bool habilitado;
  final bool enviando;
  final VoidCallback alPulsar;

  const _BotonAviso({
    required this.tipo,
    required this.estado,
    required this.ahora,
    required this.habilitado,
    required this.enviando,
    required this.alPulsar,
  });

  @override
  Widget build(BuildContext context) {
    final disponible = estado?.disponible(ahora) ?? true;
    final esLlegada = tipo == TipoAvisoRecogida.llegue;
    final icono = enviando
        ? const SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(strokeWidth: 2),
          )
        : Icon(
            !disponible
                ? Icons.check_circle
                : esLlegada
                ? Icons.notifications_active
                : Icons.near_me,
            size: 18,
          );
    final etiqueta = Text(
      etiquetaBotonAviso(tipo, estado, ahora),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
    );
    final alPresionar = habilitado && disponible ? alPulsar : null;
    const tamano = Size.fromHeight(44);
    const relleno = EdgeInsets.symmetric(horizontal: 8);

    return esLlegada
        ? FilledButton.icon(
            onPressed: alPresionar,
            icon: icono,
            label: etiqueta,
            style: FilledButton.styleFrom(minimumSize: tamano, padding: relleno),
          )
        : OutlinedButton.icon(
            onPressed: alPresionar,
            icon: icono,
            label: etiqueta,
            style: OutlinedButton.styleFrom(
              minimumSize: tamano,
              padding: relleno,
            ),
          );
  }
}
