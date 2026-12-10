import 'package:flutter/material.dart';

import '../data/modelos/pedido.dart';
import '../features/entregas/reprogramacion_entrega.dart';
import 'secciones_detalle_pedido.dart';

/// Aviso del detalle del pedido sobre la fecha de entrega acordada con el
/// destinatario por WhatsApp. Sale de los datos del pedido, así que se ve
/// aunque el repartidor no haya abierto la notificación.
///
/// - Reprogramado para otro día: bloque rojo «NO ENTREGAR HOY» con la fecha.
/// - La fecha acordada ya llegó: bloque informativo (no rojo).
/// - Sin reprogramación: no ocupa espacio.
///
/// Es solo informativo: no bloquea ninguna acción sobre el pedido.
class AvisoReprogramacionEntrega extends StatelessWidget {
  final Pedido pedido;

  /// Día de hoy (`AAAA-MM-DD`). Por defecto, el de El Salvador.
  final String? hoy;

  const AvisoReprogramacionEntrega({super.key, required this.pedido, this.hoy});

  @override
  Widget build(BuildContext context) {
    final aviso = avisoDeReprogramacion(
      pedido,
      hoy: hoy ?? hoyEnElSalvador(),
    );
    if (aviso == null) return const SizedBox.shrink();

    final detalle = aviso.detalle;
    final semantica = detalle == null
        ? aviso.titulo
        : '${aviso.titulo}. $detalle';

    if (aviso.noEntregarHoy) {
      return Semantics(
        container: true,
        label: semantica,
        child: ExcludeSemantics(
          child: Container(
            margin: const EdgeInsets.symmetric(vertical: 6),
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.red.shade700,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                const Icon(Icons.event_busy, size: 36, color: Colors.white),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        aviso.titulo,
                        style: const TextStyle(
                          fontSize: 22,
                          height: 1.15,
                          fontWeight: FontWeight.w800,
                          color: Colors.white,
                        ),
                      ),
                      if (detalle != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          detalle,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w600,
                            color: Colors.white,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    const color = Colors.indigo;
    return Semantics(
      container: true,
      label: semantica,
      child: ExcludeSemantics(
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 6),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.10),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: color.shade300, width: 1.5),
          ),
          child: Row(
            children: [
              Icon(Icons.event_available, size: 32, color: color.shade700),
              const SizedBox(width: 14),
              Expanded(
                child: Text(
                  aviso.titulo,
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: color.shade900,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Sección «Notas del cambio»: el motivo por el que se cambió la fecha de
/// entrega.
class TarjetaNotasCambioEntrega extends StatelessWidget {
  final Pedido pedido;
  const TarjetaNotasCambioEntrega({super.key, required this.pedido});

  static bool aplicaPara(Pedido p) =>
      (p.notasCambioEntrega ?? '').trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    return TarjetaSeccion(
      titulo: 'Notas del cambio',
      icono: Icons.edit_calendar_outlined,
      hijos: [
        Text(
          pedido.notasCambioEntrega!.trim(),
          style: Theme.of(context).textTheme.bodyLarge,
        ),
      ],
    );
  }
}

/// Sección «Nota para la entrega»: lo que dejó anotado la coordinación con
/// el destinatario (`notaRider`). Va destacada cuando no se logró confirmar
/// la entrega (`entregaConfirmada == false`), porque entonces el repartidor
/// debe llamar antes de ir.
class TarjetaNotaEntrega extends StatelessWidget {
  final Pedido pedido;
  const TarjetaNotaEntrega({super.key, required this.pedido});

  static bool aplicaPara(Pedido p) => (p.notaRider ?? '').trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    final nota = pedido.notaRider!.trim();
    final tema = Theme.of(context);

    if (pedido.entregaConfirmada != false) {
      return TarjetaSeccion(
        titulo: 'Nota para la entrega',
        icono: pedido.entregaConfirmada == true
            ? Icons.mark_chat_read_outlined
            : Icons.sticky_note_2_outlined,
        colorIcono: pedido.entregaConfirmada == true ? Colors.green : null,
        hijos: [Text(nota, style: tema.textTheme.bodyLarge)],
      );
    }

    const color = Colors.orange;
    return Semantics(
      container: true,
      label: 'Nota para la entrega, sin confirmar: $nota',
      child: ExcludeSemantics(
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 6),
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: color.withValues(alpha: 0.14),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: color.shade600, width: 1.5),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.phone_in_talk, size: 28, color: color.shade900),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Nota para la entrega',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: color.shade900,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      nota,
                      style: TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                        color: Colors.brown.shade900,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Etiqueta roja «No entregar hoy · jue 11 dic» para las tarjetas de las
/// listas.
class EtiquetaNoEntregarHoy extends StatelessWidget {
  final Pedido pedido;
  const EtiquetaNoEntregarHoy({super.key, required this.pedido});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: Colors.red.shade700,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.event_busy, size: 13, color: Colors.white),
          const SizedBox(width: 4),
          Flexible(
            child: Text(
              etiquetaNoEntregarHoy(pedido),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Cabecera de la sección «Reprogramados» de las listas, con el recuento.
class CabeceraReprogramados extends StatelessWidget {
  final int cantidad;
  const CabeceraReprogramados({super.key, required this.cantidad});

  @override
  Widget build(BuildContext context) {
    final tema = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.event_busy, size: 18, color: Colors.red.shade700),
              const SizedBox(width: 6),
              Text(
                'Reprogramados ($cantidad)',
                style: tema.textTheme.labelLarge?.copyWith(
                  color: Colors.red.shade700,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            'No se entregan hoy y no entran en la ruta.',
            style: tema.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
