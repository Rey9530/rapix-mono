import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../nucleo/notificaciones/alerta_llegada.dart';
import '../nucleo/notificaciones/servicio_notificaciones.dart';
import '../nucleo/tema/tokens_rapix.dart';

/// Envuelve toda la app y, cuando llega el aviso «el repartidor ya llegó» con
/// la app abierta, la cubre con una alerta a pantalla completa. El sonido y
/// la vibración (los pone la notificación del canal de alarma) siguen hasta
/// que el vendedor pulsa «Enterado» o «Ver pedido».
class AlertaLlegadaSuperpuesta extends ConsumerWidget {
  const AlertaLlegadaSuperpuesta({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final servicio = ref.watch(servicioNotificacionesProvider);
    return ValueListenableBuilder<AlertaLlegada?>(
      valueListenable: servicio.alertaLlegada,
      builder: (context, alerta, _) => Stack(
        children: [
          child,
          if (alerta != null)
            Positioned.fill(
              child: PantallaAlertaLlegada(
                alerta: alerta,
                alEnterado: servicio.silenciarAlertaLlegada,
                alVerPedido: alerta.ruta == null
                    ? null
                    : () async {
                        final ruta = alerta.ruta;
                        await servicio.silenciarAlertaLlegada();
                        servicio.deepLinkPendiente.value = ruta;
                      },
              ),
            ),
        ],
      ),
    );
  }
}

/// Contenido de la alerta. Separado del proveedor para poder probarlo solo.
class PantallaAlertaLlegada extends StatefulWidget {
  const PantallaAlertaLlegada({
    super.key,
    required this.alerta,
    required this.alEnterado,
    this.alVerPedido,
  });

  final AlertaLlegada alerta;
  final VoidCallback alEnterado;
  final VoidCallback? alVerPedido;

  @override
  State<PantallaAlertaLlegada> createState() => _PantallaAlertaLlegadaEstado();
}

class _PantallaAlertaLlegadaEstado extends State<PantallaAlertaLlegada>
    with SingleTickerProviderStateMixin {
  late final AnimationController _pulso = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _pulso.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final alerta = widget.alerta;
    return Semantics(
      container: true,
      liveRegion: true,
      label: '${alerta.titulo}. ${alerta.cuerpo}',
      child: Material(
        color: TokensRapix.verdeOscuro,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 32, 24, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Spacer(),
                Center(
                  child: ScaleTransition(
                    scale: Tween<double>(begin: 0.9, end: 1.12).animate(
                      CurvedAnimation(parent: _pulso, curve: Curves.easeInOut),
                    ),
                    child: Container(
                      width: 132,
                      height: 132,
                      decoration: const BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(
                        Icons.notifications_active,
                        size: 72,
                        color: TokensRapix.verdeOscuro,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 32),
                ExcludeSemantics(
                  child: Text(
                    alerta.titulo,
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      fontSize: 30,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                      height: 1.15,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                ExcludeSemantics(
                  child: Text(
                    alerta.cuerpo,
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      fontSize: 18,
                      fontWeight: FontWeight.w500,
                      color: Colors.white,
                      height: 1.35,
                    ),
                  ),
                ),
                const Spacer(),
                FilledButton(
                  onPressed: widget.alEnterado,
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: TokensRapix.verdeOscuro,
                    minimumSize: const Size.fromHeight(60),
                    textStyle: GoogleFonts.inter(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(TokensRapix.radioLg),
                    ),
                  ),
                  child: const Text('Enterado'),
                ),
                if (widget.alVerPedido != null) ...[
                  const SizedBox(height: 10),
                  TextButton(
                    onPressed: widget.alVerPedido,
                    style: TextButton.styleFrom(
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(48),
                      textStyle: GoogleFonts.inter(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    child: const Text('Ver pedido'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
