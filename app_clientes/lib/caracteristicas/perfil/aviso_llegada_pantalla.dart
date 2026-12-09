import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../nucleo/notificaciones/servicio_notificaciones.dart';
import '../../nucleo/tema/tokens_rapix.dart';

/// Ruta de esta pantalla.
const rutaAvisoLlegada = '/perfil/aviso-llegada';

/// Segundos de margen de «Probar en 10 segundos».
const _segundosPruebaDiferida = 10;

/// Explica el aviso «el repartidor ya llegó», deja probar cómo suena en este
/// teléfono y abre los ajustes del sistema para ese aviso. Qué tan fuerte
/// suena con el teléfono en silencio o en «No molestar» depende de cada
/// marca: por eso se ofrece la prueba.
class AvisoLlegadaPantalla extends ConsumerStatefulWidget {
  const AvisoLlegadaPantalla({super.key});

  @override
  ConsumerState<AvisoLlegadaPantalla> createState() =>
      _AvisoLlegadaPantallaEstado();
}

class _AvisoLlegadaPantallaEstado extends ConsumerState<AvisoLlegadaPantalla>
    with WidgetsBindingObserver {
  bool _pruebaProgramada = false;

  /// `false` si el sistema tiene bloqueadas las notificaciones de Rapix.
  bool _permitidas = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _revisarPermiso();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  // Al volver de los ajustes del sistema se vuelve a comprobar.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _revisarPermiso();
  }

  Future<void> _revisarPermiso() async {
    final permitidas = await ref
        .read(servicioNotificacionesProvider)
        .notificacionesPermitidas();
    if (mounted) setState(() => _permitidas = permitidas);
  }

  Future<void> _activarNotificaciones() async {
    await ref
        .read(servicioNotificacionesProvider)
        .pedirPermisoDeNotificaciones();
    await _revisarPermiso();
  }

  Future<void> _probarAhora() =>
      ref.read(servicioNotificacionesProvider).probarAlertaLlegada();

  Future<void> _probarDespues() async {
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _pruebaProgramada = true);
    await ref
        .read(servicioNotificacionesProvider)
        .probarAlertaLlegada(
          retraso: const Duration(seconds: _segundosPruebaDiferida),
        );
    messenger.showSnackBar(
      const SnackBar(
        content: Text(
          'Sonará en $_segundosPruebaDiferida segundos. Sal de la app o '
          'bloquea el teléfono para probarlo.',
        ),
        duration: Duration(seconds: 6),
      ),
    );
    await Future<void>.delayed(
      const Duration(seconds: _segundosPruebaDiferida),
    );
    if (mounted) setState(() => _pruebaProgramada = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Aviso de llegada')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
        children: [
          Text(
            'Cuando el repartidor llega a tu local y te espera afuera, tu '
            'teléfono suena como una alarma para que salgas a entregarle los '
            'paquetes.',
            style: GoogleFonts.inter(fontSize: 15, color: t.tinta, height: 1.4),
          ),
          const SizedBox(height: 20),
          if (!_permitidas) ...[
            _AvisoNotificacionesDesactivadas(alActivar: _activarNotificaciones),
            const SizedBox(height: 16),
          ],
          FilledButton.icon(
            onPressed: _probarAhora,
            icon: const Icon(Icons.notifications_active),
            label: const Text('Probar alarma ahora'),
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _pruebaProgramada ? null : _probarDespues,
            icon: const Icon(Icons.timer_outlined),
            label: Text(
              _pruebaProgramada
                  ? 'Sonará en unos segundos…'
                  : 'Probar en $_segundosPruebaDiferida segundos',
            ),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
          const SizedBox(height: 28),
          Text(
            'PARA QUE SUENE SIEMPRE',
            style: GoogleFonts.inter(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: t.tintaSilenciada,
            ),
          ),
          const SizedBox(height: 8),
          const _Consejo(
            icono: Icons.volume_up_outlined,
            texto:
                'Sube el volumen de alarma de tu teléfono: este aviso usa ese '
                'volumen, no el de las notificaciones.',
          ),
          const _Consejo(
            icono: Icons.do_not_disturb_on_outlined,
            texto:
                'Si usas «No molestar», permite que Rapix o las alarmas lo '
                'interrumpan.',
          ),
          const _Consejo(
            icono: Icons.battery_saver_outlined,
            texto:
                'No cierres Rapix a la fuerza ni le restrinjas la batería: el '
                'aviso podría llegar tarde.',
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => ref
                .read(servicioNotificacionesProvider)
                .abrirAjustesAlertaLlegada(),
            icon: const Icon(Icons.settings_outlined),
            label: const Text('Abrir ajustes del aviso'),
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
        ],
      ),
    );
  }
}

/// Las notificaciones de Rapix están bloqueadas en el sistema: el aviso de
/// llegada no puede sonar. Es lo primero que hay que resolver.
class _AvisoNotificacionesDesactivadas extends StatelessWidget {
  const _AvisoNotificacionesDesactivadas({required this.alActivar});

  final VoidCallback alActivar;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      label: 'Aviso: las notificaciones de Rapix están desactivadas',
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: TokensRapix.peligroSuave,
          border: Border.all(color: TokensRapix.peligro),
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
                  Icons.notifications_off_outlined,
                  size: 22,
                  color: TokensRapix.peligro,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Las notificaciones de Rapix están desactivadas en este '
                    'teléfono. Así el aviso de llegada no sonará.',
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: TokensRapix.tinta,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            FilledButton(
              onPressed: alActivar,
              style: FilledButton.styleFrom(
                backgroundColor: TokensRapix.peligro,
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(44),
              ),
              child: const Text('Activar notificaciones'),
            ),
          ],
        ),
      ),
    );
  }
}

class _Consejo extends StatelessWidget {
  const _Consejo({required this.icono, required this.texto});

  final IconData icono;
  final String texto;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icono, size: 22, color: TokensRapix.verde),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              texto,
              style: GoogleFonts.inter(
                fontSize: 14,
                color: t.tinta,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
