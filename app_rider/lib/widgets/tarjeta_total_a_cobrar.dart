import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../data/modelos/cobro_pedido.dart';
import '../data/modelos/pedido.dart';

/// Momento del pedido en el que el repartidor puede tener que cobrar.
enum MomentoCobro {
  /// Al recoger: se cobra el envío al vendedor.
  recogida,

  /// Al entregar: se cobra el monto contra entrega al destinatario.
  entrega,
}

/// Único bloque de cobro del detalle del pedido: **un solo monto destacado**
/// («Total a cobrar») o, si no hay nada que cobrar, un mensaje igual de
/// claro. No muestra subtotales ni montos parciales.
class TarjetaTotalACobrar extends StatelessWidget {
  final Pedido pedido;
  final MomentoCobro momento;

  const TarjetaTotalACobrar({
    super.key,
    required this.pedido,
    required this.momento,
  });

  @override
  Widget build(BuildContext context) {
    final esEntrega = momento == MomentoCobro.entrega;
    final total = esEntrega
        ? totalACobrarEnEntrega(pedido)
        : totalACobrarEnRecogida(pedido);

    if (total <= 0) {
      return _Bloque(
        color: Colors.blueGrey,
        icono: Icons.check_circle_outline,
        semantica: esEntrega
            ? 'No se cobra nada en esta entrega'
            : 'No se cobra nada en esta recogida',
        hijo: Text(
          esEntrega
              ? 'No se cobra nada en esta entrega'
              : 'No se cobra nada en esta recogida',
          style: TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w700,
            color: Colors.blueGrey.shade800,
          ),
        ),
      );
    }

    final monto = NumberFormat.currency(
      locale: 'en_US',
      symbol: r'$',
      decimalDigits: 2,
    ).format(total);
    final color = esEntrega ? Colors.green : Colors.orange;
    return _Bloque(
      color: color,
      icono: Icons.payments_outlined,
      semantica: 'Total a cobrar: $monto',
      hijo: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Total a cobrar',
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w700,
              color: color.shade900,
            ),
          ),
          Text(
            monto,
            style: TextStyle(
              fontSize: 32,
              height: 1.15,
              fontWeight: FontWeight.w800,
              color: color.shade900,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            esEntrega
                ? 'Al destinatario, al entregar'
                : 'Al vendedor, antes de marcar como recogido',
            style: TextStyle(fontSize: 13, color: color.shade900),
          ),
        ],
      ),
    );
  }
}

class _Bloque extends StatelessWidget {
  final MaterialColor color;
  final IconData icono;
  final String semantica;
  final Widget hijo;

  const _Bloque({
    required this.color,
    required this.icono,
    required this.semantica,
    required this.hijo,
  });

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: semantica,
      child: ExcludeSemantics(
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 6),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: color.shade400, width: 1.5),
          ),
          child: Row(
            children: [
              Icon(icono, size: 32, color: color.shade800),
              const SizedBox(width: 14),
              Expanded(child: hijo),
            ],
          ),
        ),
      ),
    );
  }
}
