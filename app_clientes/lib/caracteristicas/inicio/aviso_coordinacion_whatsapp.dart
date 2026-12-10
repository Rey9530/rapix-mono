import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../nucleo/almacenamiento/almacenamiento_seguro.dart';
import '../../nucleo/tema/tokens_rapix.dart';
import '../perfil/coordinacion_whatsapp/coordinacion_whatsapp_controlador.dart';
import '../perfil/coordinacion_whatsapp/coordinacion_whatsapp_pantalla.dart';

/// `true` si el vendedor ya descartó este aviso en este teléfono.
final avisoCoordinacionWhatsappDescartadoProvider = FutureProvider<bool>((ref) {
  return ref
      .watch(almacenamientoSeguroProvider)
      .avisoCoordinacionWhatsappDescartado();
});

/// Aviso discreto del inicio que invita al vendedor a activar la coordinación
/// de entrega por WhatsApp y lo lleva a la pantalla donde se declara.
///
/// Solo aparece cuando el backend confirma que el vendedor no ha declarado.
/// Con otro rol no se consulta nada, y mientras carga o si la consulta falla
/// no se muestra. Desaparece solo al declarar, o para siempre en este
/// teléfono si el vendedor lo descarta.
class AvisoCoordinacionWhatsapp extends ConsumerWidget {
  const AvisoCoordinacionWhatsapp({super.key, this.espacioInferior = 12});

  /// Separación que se añade debajo del aviso cuando es visible.
  final double espacioInferior;

  Future<void> _descartar(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    await ref
        .read(almacenamientoSeguroProvider)
        .marcarAvisoCoordinacionWhatsappDescartado();
    ref.invalidate(avisoCoordinacionWhatsappDescartadoProvider);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        const SnackBar(
          content: Text('Puedes activarla cuando quieras desde tu perfil.'),
          duration: Duration(seconds: 4),
        ),
      );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(sesionEsDeVendedorProvider)) {
      return const SizedBox.shrink();
    }
    // Hasta saber que no se descartó, se trata como descartado: así el aviso
    // no parpadea al abrir la app.
    final descartado =
        ref.watch(avisoCoordinacionWhatsappDescartadoProvider).valueOrNull ??
        true;
    if (descartado) return const SizedBox.shrink();

    final consentimiento = ref
        .watch(consentimientoWhatsappProvider)
        .maybeWhen(data: (datos) => datos, orElse: () => null);
    final visible = debeMostrarAvisoCoordinacionWhatsapp(
      esVendedor: true,
      descartado: descartado,
      consentimiento: consentimiento,
    );
    if (!visible) return const SizedBox.shrink();

    final t = tokens(context);
    return Padding(
      padding: EdgeInsets.only(bottom: espacioInferior),
      child: Semantics(
        container: true,
        label: 'Sugerencia: coordinación de entrega por WhatsApp',
        child: Container(
          padding: const EdgeInsets.fromLTRB(12, 10, 0, 2),
          decoration: BoxDecoration(
            color: t.superficie,
            border: Border.all(color: t.contorno),
            borderRadius: BorderRadius.circular(TokensRapix.radioLg),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Icon(Icons.chat_outlined, size: 20, color: t.verdeTinta),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Activa la coordinación de entrega por WhatsApp para '
                      'que confirmemos con tus clientes antes de entregar.',
                      style: GoogleFonts.inter(
                        fontSize: 13,
                        fontWeight: FontWeight.w500,
                        color: t.tinta,
                        height: 1.35,
                      ),
                    ),
                    TextButton(
                      onPressed: () => context.push(rutaCoordinacionWhatsapp),
                      style: TextButton.styleFrom(
                        foregroundColor: t.verdeTinta,
                        padding: EdgeInsets.zero,
                        alignment: Alignment.centerLeft,
                      ),
                      child: const Text('Activar'),
                    ),
                  ],
                ),
              ),
              IconButton(
                onPressed: () => _descartar(context, ref),
                tooltip: 'No volver a mostrar',
                icon: Icon(Icons.close, size: 18, color: t.tintaSilenciada),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
