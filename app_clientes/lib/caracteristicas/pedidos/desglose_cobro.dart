import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../datos/repositorios/pedidos_repositorio.dart';
import '../../nucleo/tema/tokens_rapix.dart';

// Cuánto paga el cliente al recibir un pedido contra entrega.
//
// El vendedor escribe el valor del paquete y el sistema le suma el envío
// (p. ej. $7 + $3 = $10). El repartidor cobra el total al entregar; el
// vendedor paga el envío al recoger y se le devuelve en el depósito. Quien
// guarda el total es el backend (`valorPaquete` → `montoContraEntrega`); aquí
// solo se muestra.

final _formato = NumberFormat.currency(
  locale: 'en_US',
  symbol: r'$',
  decimalDigits: 2,
);

/// Monto con el formato de El Salvador: `$1,250.50`.
String formatoDinero(double monto) => _formato.format(monto);

/// Valor del paquete + envío, sumado en centavos.
double totalACobrar({required double valorPaquete, required double envio}) =>
    ((valorPaquete * 100).round() + (envio * 100).round()) / 100;

/// Desglose «Paquete + Envío = Total a cobrar a tu cliente» de la pantalla de
/// crear pedido (barra inferior y confirmación).
class ResumenCobro extends StatelessWidget {
  const ResumenCobro({
    super.key,
    required this.valorPaquete,
    required this.preview,
  });

  final double valorPaquete;
  final AsyncValue<PreviewCostoEnvio> preview;

  @override
  Widget build(BuildContext context) {
    // `valueOrNull`: en Riverpod 2, `value` relanza el error si el preview falló.
    final datos = preview.valueOrNull;
    final cargando = preview.isLoading;
    final fallo = !cargando && preview.hasError;
    // Con paquete recargado el envío ya está pagado: no se suma.
    final envioSeSuma = datos?.debeMostrarse ?? false;
    final envio = envioSeSuma ? datos!.costoEnvio : 0.0;

    final String textoEnvio;
    final String textoTotal;
    if (cargando) {
      textoEnvio = 'Calculando…';
      textoTotal = 'Calculando…';
    } else if (fallo || datos == null) {
      textoEnvio = 'No disponible';
      textoTotal = 'Se calcula al crear';
    } else {
      textoEnvio = envioSeSuma
          ? '+ ${formatoDinero(envio)}'
          : 'Incluido en tu paquete';
      textoTotal = formatoDinero(
        totalACobrar(valorPaquete: valorPaquete, envio: envio),
      );
    }
    final sinTotal = cargando || fallo || datos == null;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _FilaResumenCosto(
          etiqueta: 'Paquete',
          valor: formatoDinero(valorPaquete),
        ),
        const SizedBox(height: 4),
        _FilaResumenCosto(
          etiqueta: 'Envío',
          valor: textoEnvio,
          silenciado: sinTotal,
        ),
        const SizedBox(height: 8),
        Container(height: 1, color: tokens(context).contorno),
        const SizedBox(height: 8),
        _FilaResumenCosto(
          etiqueta: 'Total a cobrar a tu cliente',
          valor: textoTotal,
          esTotal: true,
          silenciado: sinTotal,
        ),
        if (!sinTotal && envioSeSuma) ...[
          const SizedBox(height: 10),
          _NotaEnvioAlRecoger(envio: envio),
        ],
      ],
    );
  }
}

class _FilaResumenCosto extends StatelessWidget {
  const _FilaResumenCosto({
    required this.etiqueta,
    required this.valor,
    this.esTotal = false,
    this.silenciado = false,
  });

  final String etiqueta;
  final String valor;
  final bool esTotal;
  final bool silenciado;

  @override
  Widget build(BuildContext context) {
    final colorTinta = silenciado
        ? tokens(context).tintaSilenciada
        : tokens(context).tinta;
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Flexible(
          child: Text(
            etiqueta,
            style: GoogleFonts.inter(
              fontSize: esTotal ? 13 : 12,
              fontWeight: esTotal ? FontWeight.w600 : FontWeight.w500,
              color: esTotal
                  ? tokens(context).tinta
                  : tokens(context).tintaSilenciada,
            ),
          ),
        ),
        const SizedBox(width: 12),
        Text(
          valor,
          style: GoogleFonts.inter(
            fontSize: esTotal ? 20 : 14,
            fontWeight: esTotal ? FontWeight.w700 : FontWeight.w600,
            color: colorTinta,
            letterSpacing: esTotal ? -0.3 : 0,
          ),
        ),
      ],
    );
  }
}

class _NotaEnvioAlRecoger extends StatelessWidget {
  const _NotaEnvioAlRecoger({required this.envio});

  final double envio;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: TokensRapix.ambar.withValues(alpha: 0.12),
        border: Border.all(color: TokensRapix.ambar.withValues(alpha: 0.5)),
        borderRadius: BorderRadius.circular(TokensRapix.radioMd),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.info_outline, size: 16, color: TokensRapix.ambar),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'El envío (${formatoDinero(envio)}) se lo pagas al repartidor '
              'al recoger. Se lo cobramos a tu cliente y te vuelve en tu '
              'depósito.',
              style: GoogleFonts.inter(
                fontSize: 11,
                fontWeight: FontWeight.w500,
                color: tokens(context).tinta,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
