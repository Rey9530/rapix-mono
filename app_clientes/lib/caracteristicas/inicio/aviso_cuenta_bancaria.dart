import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../nucleo/tema/tokens_rapix.dart';
import '../perfil/cuentas_bancarias/cuentas_bancarias_controlador.dart';

/// Ruta del formulario para registrar una cuenta bancaria.
const rutaNuevaCuentaBancaria = '/perfil/cuentas-bancarias/nueva';

/// Aviso del inicio para el vendedor que todavía no registró una cuenta
/// bancaria: sin ella no se le puede depositar lo cobrado por sus entregas.
///
/// Solo aparece cuando el backend confirma que la lista de cuentas está
/// vacía. Mientras carga o si la consulta falla no muestra nada, para no dar
/// una alarma falsa. Desaparece solo al registrar una cuenta, porque el
/// formulario invalida [cuentasBancariasProvider].
class AvisoCuentaBancaria extends ConsumerWidget {
  const AvisoCuentaBancaria({super.key, this.espacioInferior = 12});

  /// Separación que se añade debajo del aviso cuando es visible.
  final double espacioInferior;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final cuentas = ref.watch(cuentasBancariasProvider);
    final sinCuenta = cuentas.maybeWhen(
      data: (lista) => lista.isEmpty,
      orElse: () => false,
    );
    if (!sinCuenta) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.only(bottom: espacioInferior),
      child: Semantics(
        container: true,
        label: 'Aviso: falta registrar una cuenta bancaria',
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: TokensRapix.ambar.withValues(alpha: 0.14),
            border: Border.all(color: TokensRapix.ambar),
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
                    Icons.account_balance_outlined,
                    size: 22,
                    color: Color(0xFFB45309),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          'Agrega tu cuenta bancaria',
                          style: GoogleFonts.inter(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: tokens(context).tinta,
                            height: 1.25,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Sin una cuenta registrada no podemos depositarte '
                          'lo que cobramos por tus entregas.',
                          style: GoogleFonts.inter(
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                            color: tokens(context).tinta,
                            height: 1.35,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              FilledButton.icon(
                onPressed: () => context.push(rutaNuevaCuentaBancaria),
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Agregar cuenta bancaria'),
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFFB45309),
                  foregroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(44),
                  textStyle: GoogleFonts.inter(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(TokensRapix.radioMd),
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
