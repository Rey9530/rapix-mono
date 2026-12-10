import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../datos/modelos/consentimiento_whatsapp.dart';
import '../../../nucleo/tema/tokens_rapix.dart';
import 'coordinacion_whatsapp_controlador.dart';

/// Ruta de esta pantalla.
const rutaCoordinacionWhatsapp = '/perfil/coordinacion-whatsapp';

const tituloCoordinacionWhatsapp = 'Coordinación de entrega por WhatsApp';

const explicacionCoordinacionWhatsapp =
    'Cuando recogemos un paquete, Rapix le escribe por WhatsApp a tu cliente '
    'para confirmar el lugar de entrega y si puede recibirlo hoy. Si no '
    'puede, acordamos otro día con él. En cada mensaje tu cliente puede pedir '
    'que no le escribamos más.';

/// Texto de la declaración que hace el vendedor al activar el interruptor.
const declaracionConsentimientoWhatsapp =
    'Declaro que mis clientes aceptan que Rapix les escriba por WhatsApp '
    'para coordinar la entrega de sus paquetes.';

const _avisoAlActivar =
    'Mientras esté activo, Rapix les escribirá por WhatsApp a los '
    'destinatarios de tus pedidos cuando recojamos sus paquetes. Puedes '
    'desactivarlo cuando quieras.';

const _avisoAlDesactivar =
    'Rapix dejará de escribir por WhatsApp a los destinatarios de tus '
    'pedidos nuevos.';

/// Donde el vendedor declara (o retira) que sus clientes aceptan que Rapix
/// les escriba por WhatsApp para coordinar la entrega. Sin la declaración,
/// Rapix no escribe a ningún destinatario de sus pedidos.
class CoordinacionWhatsappPantalla extends ConsumerStatefulWidget {
  const CoordinacionWhatsappPantalla({super.key});

  @override
  ConsumerState<CoordinacionWhatsappPantalla> createState() =>
      _CoordinacionWhatsappPantallaEstado();
}

class _CoordinacionWhatsappPantallaEstado
    extends ConsumerState<CoordinacionWhatsappPantalla> {
  /// Valor que se está guardando; `null` si no hay un cambio en curso. El
  /// interruptor lo muestra mientras tanto y, al terminar, vuelve a mostrar
  /// lo que diga el backend: el valor nuevo o, si falló, el anterior.
  bool? _valorEnviado;

  String? _errorCambio;

  Future<void> _alCambiar(bool activar) async {
    if (_valorEnviado != null) return;
    final confirmado = await showDialog<bool>(
      context: context,
      builder: (_) =>
          activar ? const _DialogoActivar() : const _DialogoDesactivar(),
    );
    if (confirmado != true || !mounted) return;

    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      _valorEnviado = activar;
      _errorCambio = null;
    });
    try {
      await ref.read(consentimientoWhatsappProvider.notifier).cambiar(activar);
      if (!mounted) return;
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(
              activar
                  ? 'Coordinación por WhatsApp activada.'
                  : 'Coordinación por WhatsApp desactivada.',
            ),
            duration: const Duration(seconds: 3),
          ),
        );
    } catch (e) {
      if (!mounted) return;
      setState(() => _errorCambio = formatearErrorConsentimientoWhatsapp(e));
    } finally {
      if (mounted) setState(() => _valorEnviado = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final consentimiento = ref.watch(consentimientoWhatsappProvider);
    final t = tokens(context);

    return Scaffold(
      backgroundColor: t.fondo,
      appBar: AppBar(
        backgroundColor: t.fondo,
        // El título es largo: en pantallas angostas se encoge en vez de
        // cortarse con puntos suspensivos.
        title: const FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(tituloCoordinacionWhatsapp),
        ),
      ),
      body: consentimiento.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => _ErrorCarga(
          mensaje: formatearErrorConsentimientoWhatsapp(e),
          alReintentar: () => ref.invalidate(consentimientoWhatsappProvider),
        ),
        data: (datos) => RefreshIndicator(
          color: TokensRapix.verde,
          onRefresh: () async {
            ref.invalidate(consentimientoWhatsappProvider);
            await ref.read(consentimientoWhatsappProvider.future);
          },
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              Text(
                explicacionCoordinacionWhatsapp,
                style: GoogleFonts.inter(
                  fontSize: 15,
                  color: t.tinta,
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 16),
              _TarjetaDeclaracion(
                consentimiento: datos,
                valorEnviado: _valorEnviado,
                alCambiar: _alCambiar,
              ),
              if (_errorCambio != null) ...[
                const SizedBox(height: 12),
                _ErrorCambio(mensaje: _errorCambio!),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Interruptor con el texto de la declaración y, debajo, su estado.
class _TarjetaDeclaracion extends StatelessWidget {
  const _TarjetaDeclaracion({
    required this.consentimiento,
    required this.valorEnviado,
    required this.alCambiar,
  });

  final ConsentimientoWhatsapp consentimiento;
  final bool? valorEnviado;
  final ValueChanged<bool> alCambiar;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    final guardando = valorEnviado != null;
    final activo = consentimiento.autorizado;

    return Container(
      decoration: BoxDecoration(
        color: t.superficie,
        borderRadius: BorderRadius.circular(TokensRapix.radioLg),
        border: Border.all(color: t.contorno),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SwitchListTile.adaptive(
            value: valorEnviado ?? activo,
            activeThumbColor: TokensRapix.verde,
            onChanged: guardando ? null : alCambiar,
            title: Text(
              declaracionConsentimientoWhatsapp,
              style: GoogleFonts.inter(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: t.tinta,
                height: 1.35,
              ),
            ),
            contentPadding: const EdgeInsets.fromLTRB(14, 8, 8, 8),
          ),
          Divider(height: 1, thickness: 1, color: t.contornoSuave),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(
              children: [
                if (guardando)
                  const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: TokensRapix.verde,
                    ),
                  )
                else
                  Icon(
                    activo
                        ? Icons.check_circle_rounded
                        : Icons.pause_circle_outline_rounded,
                    size: 18,
                    color: activo ? TokensRapix.verde : t.tintaSilenciada,
                  ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    guardando
                        ? 'Guardando…'
                        : textoEstadoConsentimientoWhatsapp(consentimiento),
                    style: GoogleFonts.inter(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: activo && !guardando
                          ? t.verdeTinta
                          : t.tintaSilenciada,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// El cambio no se guardó: el interruptor ya volvió a su valor anterior.
class _ErrorCambio extends StatelessWidget {
  const _ErrorCambio({required this.mensaje});

  final String mensaje;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: t.peligroSuave,
          borderRadius: BorderRadius.circular(TokensRapix.radioMd),
          border: Border.all(color: TokensRapix.peligro.withValues(alpha: 0.3)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(
              Icons.error_outline,
              size: 18,
              color: TokensRapix.peligro,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'No se guardó el cambio. $mensaje',
                style: GoogleFonts.inter(
                  fontSize: 13,
                  color: t.tinta,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ErrorCarga extends StatelessWidget {
  const _ErrorCarga({required this.mensaje, required this.alReintentar});

  final String mensaje;
  final VoidCallback alReintentar;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              mensaje,
              textAlign: TextAlign.center,
              style: GoogleFonts.inter(
                fontSize: 14,
                color: tokens(context).tinta,
              ),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: alReintentar,
              child: const Text('Reintentar'),
            ),
          ],
        ),
      ),
    );
  }
}

class _DialogoActivar extends StatelessWidget {
  const _DialogoActivar();

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text(tituloCoordinacionWhatsapp),
      content: const SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '«$declaracionConsentimientoWhatsapp»',
              style: TextStyle(fontWeight: FontWeight.w600),
            ),
            SizedBox(height: 12),
            Text(_avisoAlActivar),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Declarar y activar'),
        ),
      ],
    );
  }
}

class _DialogoDesactivar extends StatelessWidget {
  const _DialogoDesactivar();

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('¿Desactivar la coordinación por WhatsApp?'),
      content: const Text(_avisoAlDesactivar),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancelar'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Desactivar'),
        ),
      ],
    );
  }
}
