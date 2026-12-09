import 'package:flutter/material.dart';
import '../datos/modelos/pedido.dart';
import '../nucleo/util/fechas.dart';

class LineaTiempoEstado extends StatelessWidget {
  const LineaTiempoEstado({super.key, required this.eventos});

  final List<EventoPedido> eventos;

  @override
  Widget build(BuildContext context) {
    if (eventos.isEmpty) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 16),
        child: Text('Aún no hay eventos registrados.'),
      );
    }
    // Del más antiguo al más reciente y en hora del negocio: el mismo orden
    // y las mismas fechas que ve el administrador.
    final ordenados = eventosEnOrdenCronologico(eventos);

    return Column(
      children: [
        for (var i = 0; i < ordenados.length; i++)
          _Hito(
            evento: ordenados[i],
            esPrimero: i == 0,
            esUltimo: i == ordenados.length - 1,
          ),
      ],
    );
  }
}

class _Hito extends StatelessWidget {
  const _Hito({
    required this.evento,
    required this.esPrimero,
    required this.esUltimo,
  });

  final EventoPedido evento;
  final bool esPrimero;
  final bool esUltimo;

  @override
  Widget build(BuildContext context) {
    final colorPrimario = Theme.of(context).colorScheme.primary;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 32,
            child: Column(
              children: [
                Container(
                  width: 2,
                  height: 12,
                  color:
                      esPrimero ? Colors.transparent : colorPrimario.withValues(alpha: 0.4),
                ),
                Container(
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    color: colorPrimario,
                    shape: BoxShape.circle,
                  ),
                ),
                Expanded(
                  child: Container(
                    width: 2,
                    color: esUltimo
                        ? Colors.transparent
                        : colorPrimario.withValues(alpha: 0.4),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(
                bottom: 16,
                top: 4,
                left: 8,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    (evento.estadoNuevo ?? evento.tipo).replaceAll('_', ' '),
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    fechaHoraNegocio(evento.creadoEn),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  if (evento.notas != null && evento.notas!.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(evento.notas!),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
