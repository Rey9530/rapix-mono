import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../nucleo/tema/tokens_rapix.dart';
import 'tutorial_escaneo_vineta.dart';

/// Segunda forma de crear un pedido, arriba del formulario: «Escanear viñeta».
/// Tras un escaneo muestra el [resumen] de lo que hay que revisar.
class TarjetaEscanearVineta extends StatelessWidget {
  const TarjetaEscanearVineta({
    super.key,
    required this.alEscanear,
    required this.alVerTutorial,
    this.resumen,
    this.porRevisar = 0,
  });

  /// `null` deshabilita el botón (mientras se escanea o se envía el pedido).
  final VoidCallback? alEscanear;
  final VoidCallback alVerTutorial;

  /// Texto tras un escaneo correcto; `null` si aún no se ha escaneado.
  final String? resumen;

  /// Campos que quedaron resaltados tras el escaneo.
  final int porRevisar;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    final escaneado = resumen != null;
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 6),
      decoration: BoxDecoration(
        color: t.verdeSuave,
        borderRadius: BorderRadius.circular(TokensRapix.radioLg),
        border: Border.all(color: TokensRapix.verde.withValues(alpha: 0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(
                Icons.document_scanner_outlined,
                size: 26,
                color: t.verdeTinta,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Escanear viñeta',
                      style: GoogleFonts.inter(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: t.tinta,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Tómale una foto y llenamos el pedido por ti.',
                      style: GoogleFonts.inter(
                        fontSize: 13,
                        color: t.tintaSilenciada,
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (escaneado) ...[
            const SizedBox(height: 12),
            Semantics(
              liveRegion: true,
              child: porRevisar > 0
                  ? AvisoDeCampoEscaneado(texto: resumen!)
                  : Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.check_circle_outline,
                          size: 15,
                          color: t.verdeTinta,
                        ),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            resumen!,
                            style: GoogleFonts.inter(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: t.verdeTinta,
                              height: 1.3,
                            ),
                          ),
                        ),
                      ],
                    ),
            ),
          ],
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: alEscanear,
            icon: const Icon(Icons.photo_camera_outlined, size: 20),
            label: Text(escaneado ? 'Escanear otra viñeta' : 'Escanear viñeta'),
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
          Align(
            alignment: Alignment.center,
            child: TextButton(
              onPressed: alVerTutorial,
              child: const Text('Ver tutorial'),
            ),
          ),
        ],
      ),
    );
  }
}

/// Capa que cubre el formulario mientras la IA lee la viñeta.
class CapaLeyendoVineta extends StatelessWidget {
  const CapaLeyendoVineta({super.key});

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Positioned.fill(
      child: AbsorbPointer(
        child: ColoredBox(
          color: Colors.black.withValues(alpha: 0.45),
          child: Center(
            child: Semantics(
              liveRegion: true,
              container: true,
              child: Container(
                margin: const EdgeInsets.all(32),
                padding: const EdgeInsets.fromLTRB(24, 22, 24, 20),
                decoration: BoxDecoration(
                  color: t.superficie,
                  borderRadius: BorderRadius.circular(TokensRapix.radioLg),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SizedBox(
                      width: 34,
                      height: 34,
                      child: CircularProgressIndicator(strokeWidth: 3),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'Leyendo la viñeta…',
                      style: GoogleFonts.inter(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: t.tinta,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Tarda unos segundos.',
                      style: GoogleFonts.inter(
                        fontSize: 13,
                        color: t.tintaSilenciada,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
