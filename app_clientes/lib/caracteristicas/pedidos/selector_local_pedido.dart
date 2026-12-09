import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../datos/modelos/local.dart';
import '../../nucleo/tema/tokens_rapix.dart';

/// Devuelve el id del local del que debe salir un pedido nuevo, o `null` si
/// el vendedor todavía tiene que elegirlo.
///
/// - Sin locales: `null` (el backend usa el domicilio del perfil).
/// - Un solo local: ese, sin preguntar.
/// - Varios: el elegido, siempre que siga existiendo; si no, `null`.
String? resolverLocalDelPedido(List<Local> locales, String? elegido) {
  if (locales.isEmpty) return null;
  if (locales.length == 1) return locales.first.id;
  return locales.any((l) => l.id == elegido) ? elegido : null;
}

/// `true` cuando el vendedor tiene varios locales y debe elegir uno.
bool requiereElegirLocal(List<Local> locales) => locales.length > 1;

/// Selector obligatorio del local de recogida. Solo se muestra cuando el
/// vendedor tiene más de un local; con uno solo no ocupa espacio.
class SelectorLocalPedido extends StatelessWidget {
  const SelectorLocalPedido({
    super.key,
    required this.locales,
    required this.seleccionado,
    required this.alCambiar,
    this.mostrarError = false,
  });

  final List<Local> locales;
  final String? seleccionado;
  final ValueChanged<String> alCambiar;

  /// Resalta el selector cuando se intentó enviar sin elegir local.
  final bool mostrarError;

  @override
  Widget build(BuildContext context) {
    if (!requiereElegirLocal(locales)) return const SizedBox.shrink();
    final t = tokens(context);

    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 4),
            child: Text(
              '¿DE QUÉ LOCAL SALE?',
              style: GoogleFonts.inter(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                letterSpacing: 0.6,
                color: t.tintaSilenciada,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
            child: Text(
              mostrarError
                  ? 'Elige el local donde el repartidor recogerá el paquete.'
                  : 'El repartidor recogerá el paquete en el local que elijas.',
              style: GoogleFonts.inter(
                fontSize: 12,
                fontWeight: mostrarError ? FontWeight.w600 : FontWeight.w500,
                color: mostrarError ? TokensRapix.peligro : t.tintaSilenciada,
              ),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: t.superficie,
              borderRadius: BorderRadius.circular(TokensRapix.radioLg),
              border: Border.all(
                color: mostrarError ? TokensRapix.peligro : t.contorno,
                width: mostrarError ? 1.5 : 1,
              ),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              children: [
                for (var i = 0; i < locales.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: t.contorno),
                  _OpcionLocal(
                    local: locales[i],
                    elegido: locales[i].id == seleccionado,
                    alTocar: locales[i].enCobertura
                        ? () => alCambiar(locales[i].id)
                        : null,
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _OpcionLocal extends StatelessWidget {
  const _OpcionLocal({
    required this.local,
    required this.elegido,
    required this.alTocar,
  });

  final Local local;
  final bool elegido;
  final VoidCallback? alTocar;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    final deshabilitado = alTocar == null;
    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: elegido,
      enabled: !deshabilitado,
      child: InkWell(
        onTap: alTocar,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
          child: Row(
            children: [
              Icon(
                elegido
                    ? Icons.radio_button_checked
                    : Icons.radio_button_unchecked,
                size: 22,
                color: elegido
                    ? TokensRapix.verde
                    : t.tintaSilenciada.withValues(
                        alpha: deshabilitado ? 0.4 : 1,
                      ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      local.esPrincipal
                          ? '${local.nombre} · Principal'
                          : local.nombre,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: deshabilitado ? t.tintaSilenciada : t.tinta,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      deshabilitado
                          ? 'Fuera de la zona de cobertura'
                          : local.direccion,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: GoogleFonts.inter(
                        fontSize: 12,
                        color: deshabilitado
                            ? TokensRapix.peligro
                            : t.tintaSilenciada,
                        height: 1.3,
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
