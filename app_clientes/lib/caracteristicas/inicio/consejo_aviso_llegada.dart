import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../nucleo/almacenamiento/almacenamiento_seguro.dart';
import '../../nucleo/tema/tokens_rapix.dart';
import '../autenticacion/autenticacion_controlador.dart';
import '../perfil/aviso_llegada_pantalla.dart';

/// `true` mientras el vendedor no haya descartado el consejo del aviso de
/// llegada en este teléfono.
final consejoAvisoLlegadaPendienteProvider = FutureProvider<bool>((ref) async {
  final visto = await ref
      .watch(almacenamientoSeguroProvider)
      .consejoAvisoLlegadaVisto();
  return !visto;
});

/// Consejo que se muestra **una sola vez** en el inicio del vendedor: el
/// aviso «el repartidor ya llegó» suena como alarma, pero el modo «No
/// molestar» de algunos teléfonos puede silenciarlo. Lleva a la pantalla
/// donde se prueba y se ajusta.
class ConsejoAvisoLlegada extends ConsumerWidget {
  const ConsejoAvisoLlegada({super.key, this.espacioInferior = 12});

  /// Separación que se añade debajo del consejo cuando es visible.
  final double espacioInferior;

  Future<void> _descartar(WidgetRef ref) async {
    await ref
        .read(almacenamientoSeguroProvider)
        .marcarConsejoAvisoLlegadaVisto();
    ref.invalidate(consejoAvisoLlegadaPendienteProvider);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final esVendedor =
        ref.watch(autenticacionControladorProvider).usuario?.rol == 'VENDEDOR';
    final pendiente =
        ref.watch(consejoAvisoLlegadaPendienteProvider).valueOrNull ?? false;
    if (!esVendedor || !pendiente) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.only(bottom: espacioInferior),
      child: Semantics(
        container: true,
        label: 'Consejo: aviso de llegada del repartidor',
        child: Container(
          padding: const EdgeInsets.fromLTRB(14, 14, 14, 8),
          decoration: BoxDecoration(
            color: TokensRapix.verdeSuave,
            border: Border.all(color: TokensRapix.verde),
            borderRadius: BorderRadius.circular(TokensRapix.radioLg),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(
                    Icons.notifications_active_outlined,
                    size: 22,
                    color: TokensRapix.verdeOscuro,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'Nuevo: te avisamos cuando el repartidor llega',
                          style: GoogleFonts.inter(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: TokensRapix.tinta,
                            height: 1.25,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Sonará como una alarma. Para que suene siempre, '
                          'permite Rapix en «No molestar» y pruébalo en tu '
                          'teléfono.',
                          style: GoogleFonts.inter(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: TokensRapix.tinta,
                            height: 1.35,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => _descartar(ref),
                    style: TextButton.styleFrom(
                      foregroundColor: TokensRapix.tinta,
                    ),
                    child: const Text('Entendido'),
                  ),
                  const SizedBox(width: 4),
                  TextButton(
                    onPressed: () async {
                      final enrutador = GoRouter.of(context);
                      await _descartar(ref);
                      enrutador.push(rutaAvisoLlegada);
                    },
                    style: TextButton.styleFrom(
                      foregroundColor: TokensRapix.verdeOscuro,
                    ),
                    child: const Text('Probar alarma'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
