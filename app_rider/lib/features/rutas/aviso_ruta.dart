import 'package:flutter/material.dart';

import 'ruta_del_dia.dart';

/// Aviso que los mapas muestran sobre la ruta cuando hay algo que el
/// repartidor debe saber: que el trazado es aproximado, que hay pedidos sin
/// ubicación que no aparecen en el mapa o que hay entregas reprogramadas
/// para otro día que no entran en la ruta. No ocupa espacio si no hay avisos.
class AvisoRuta extends StatelessWidget {
  final RutaDelDia ruta;

  const AvisoRuta({super.key, required this.ruta});

  @override
  Widget build(BuildContext context) {
    final mensajes = <String>[
      if (ruta.aproximada && ruta.paradas.isNotEmpty)
        'Ruta aproximada: no se pudo obtener el trazado por calles.',
      if (ruta.sinUbicacion.length == 1)
        '1 pedido no tiene ubicación y no aparece en el mapa.',
      if (ruta.sinUbicacion.length > 1)
        '${ruta.sinUbicacion.length} pedidos no tienen ubicación y no '
            'aparecen en el mapa.',
      if (ruta.reprogramados.length == 1)
        '1 reprogramado: no se entrega hoy y no entra en la ruta.',
      if (ruta.reprogramados.length > 1)
        '${ruta.reprogramados.length} reprogramados: no se entregan hoy y '
            'no entran en la ruta.',
    ];
    if (mensajes.isEmpty) return const SizedBox.shrink();

    final tema = Theme.of(context);
    return Card(
      color: tema.colorScheme.tertiaryContainer,
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              Icons.info_outline,
              size: 18,
              color: tema.colorScheme.onTertiaryContainer,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                mensajes.join('\n'),
                style: tema.textTheme.bodySmall?.copyWith(
                  color: tema.colorScheme.onTertiaryContainer,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Distintivo con el número de parada, para las listas.
class NumeroParada extends StatelessWidget {
  final int numero;

  const NumeroParada({super.key, required this.numero});

  @override
  Widget build(BuildContext context) {
    final tema = Theme.of(context);
    return Container(
      width: 26,
      height: 26,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: tema.colorScheme.primary,
        shape: BoxShape.circle,
      ),
      child: Text(
        '$numero',
        style: tema.textTheme.labelMedium?.copyWith(
          color: tema.colorScheme.onPrimary,
          fontWeight: FontWeight.bold,
        ),
      ),
    );
  }
}
