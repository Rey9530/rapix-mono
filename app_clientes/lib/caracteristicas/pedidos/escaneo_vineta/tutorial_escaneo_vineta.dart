import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../nucleo/tema/tokens_rapix.dart';

/// Tono oscuro del ámbar, legible sobre el fondo resaltado.
const colorAvisoEscaneo = Color(0xFFB45309);

/// Tutorial de «Escanear viñeta»: tres pasos con una viñeta de ejemplo (datos
/// inventados), consejos de luz y encuadre, y cómo se ven los datos cargados.
///
/// La primera vez es obligatorio: no se puede saltar, solo terminar o salir
/// con «atrás» (y entonces no se escanea). Devuelve `true` al terminarlo.
/// Después se puede volver a ver desde «Ver tutorial», ya con botón de cerrar.
class TutorialEscaneoVineta extends StatefulWidget {
  const TutorialEscaneoVineta({super.key, required this.primeraVez});

  final bool primeraVez;

  static Future<bool> mostrar(
    BuildContext context, {
    required bool primeraVez,
  }) async {
    final terminado = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => TutorialEscaneoVineta(primeraVez: primeraVez),
      ),
    );
    return terminado ?? false;
  }

  @override
  State<TutorialEscaneoVineta> createState() => _TutorialEscaneoVinetaEstado();
}

class _TutorialEscaneoVinetaEstado extends State<TutorialEscaneoVineta> {
  static const _pasos = 3;
  final _paginas = PageController();
  int _paso = 0;

  @override
  void dispose() {
    _paginas.dispose();
    super.dispose();
  }

  void _irA(int paso) {
    _paginas.animateToPage(
      paso,
      duration: const Duration(milliseconds: 260),
      curve: Curves.easeOutCubic,
    );
  }

  void _siguiente() {
    if (_paso < _pasos - 1) {
      _irA(_paso + 1);
    } else {
      Navigator.of(context).pop(true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    final ultimo = _paso == _pasos - 1;
    return Scaffold(
      backgroundColor: t.fondo,
      appBar: AppBar(
        title: const Text('Escanear viñeta'),
        leading: IconButton(
          tooltip: _paso == 0 ? 'Salir' : 'Paso anterior',
          icon: Icon(_paso == 0 ? Icons.close : Icons.arrow_back, size: 22),
          onPressed: () =>
              _paso == 0 ? Navigator.of(context).pop(false) : _irA(_paso - 1),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: PageView(
                controller: _paginas,
                onPageChanged: (paso) => setState(() => _paso = paso),
                children: const [
                  _Paso(
                    ilustracion: _VinetaDeEjemplo(),
                    titulo: 'Tómale una foto a la viñeta',
                    texto:
                        'Impresa o escrita a mano. Leemos el nombre, el '
                        'teléfono, la dirección, el enlace de Maps, el monto a '
                        'cobrar y las notas, y llenamos el pedido por ti.',
                  ),
                  _Paso(
                    ilustracion: _EncuadreBienYMal(),
                    titulo: 'Que se lea bien',
                    texto: '',
                    consejos: [
                      (
                        Icons.wb_sunny_outlined,
                        'Buena luz, sin sombras ni reflejos.',
                      ),
                      (
                        Icons.crop_free,
                        'La viñeta completa y de frente, llenando la foto.',
                      ),
                      (
                        Icons.center_focus_strong_outlined,
                        'Letra enfocada y sin dedos encima.',
                      ),
                      (Icons.filter_1_outlined, 'Una sola viñeta por foto.'),
                    ],
                  ),
                  _Paso(
                    ilustracion: _FormularioDeEjemplo(),
                    titulo: 'Revisa antes de crear',
                    texto:
                        'Lo que leímos con dudas o no encontramos queda '
                        'marcado en ámbar. Corrígelo y crea el pedido como '
                        'siempre: nada se crea solo.\n\n'
                        'La foto se envía solo para leer los datos; no la guardamos.',
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Semantics(
                    label: 'Paso ${_paso + 1} de $_pasos',
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        for (var i = 0; i < _pasos; i++)
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 200),
                            margin: const EdgeInsets.symmetric(horizontal: 3),
                            width: i == _paso ? 22 : 8,
                            height: 8,
                            decoration: BoxDecoration(
                              color: i == _paso
                                  ? TokensRapix.verde
                                  : t.contorno,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _siguiente,
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                      ),
                      child: Text(
                        !ultimo
                            ? 'Siguiente'
                            : widget.primeraVez
                            ? 'Escanear mi primera viñeta'
                            : 'Entendido',
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Paso extends StatelessWidget {
  const _Paso({
    required this.ilustracion,
    required this.titulo,
    required this.texto,
    this.consejos = const [],
  });

  final Widget ilustracion;
  final String titulo;
  final String texto;
  final List<(IconData, String)> consejos;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: t.verdeSuave,
              borderRadius: BorderRadius.circular(TokensRapix.radioXl),
            ),
            child: ilustracion,
          ),
          const SizedBox(height: 22),
          Text(
            titulo,
            style: GoogleFonts.inter(
              fontSize: 22,
              fontWeight: FontWeight.w700,
              color: t.tinta,
              letterSpacing: -0.3,
              height: 1.2,
            ),
          ),
          if (texto.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              texto,
              style: GoogleFonts.inter(
                fontSize: 15,
                color: t.tintaSilenciada,
                height: 1.45,
              ),
            ),
          ],
          for (final (icono, consejo) in consejos) ...[
            const SizedBox(height: 14),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(icono, size: 22, color: t.verdeTinta),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    consejo,
                    style: GoogleFonts.inter(
                      fontSize: 15,
                      color: t.tinta,
                      height: 1.35,
                    ),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Viñeta dibujada, con datos inventados: el ejemplo del tutorial.
class _VinetaDeEjemplo extends StatelessWidget {
  const _VinetaDeEjemplo({this.compacta = false});

  final bool compacta;

  @override
  Widget build(BuildContext context) {
    final tamano = compacta ? 9.0 : 14.0;
    // Tinta azul en cursiva: sugiere letra a mano sin cargar otra tipografía.
    TextStyle manuscrita() => GoogleFonts.inter(
      fontSize: tamano * 1.1,
      fontWeight: FontWeight.w500,
      fontStyle: FontStyle.italic,
      color: const Color(0xFF1E3A8A),
      height: 1.2,
    );
    TextStyle rotulo() => GoogleFonts.inter(
      fontSize: tamano * 0.68,
      fontWeight: FontWeight.w700,
      color: const Color(0xFF6B7280),
      letterSpacing: 0.6,
    );
    Widget dato(String etiqueta, String valor) => Padding(
      padding: EdgeInsets.only(top: compacta ? 3 : 7),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(etiqueta, style: rotulo()),
          Text(valor, style: manuscrita()),
        ],
      ),
    );

    return Semantics(
      label:
          'Viñeta de ejemplo con nombre, teléfono, dirección y monto a cobrar',
      excludeSemantics: true,
      child: Container(
        padding: EdgeInsets.all(compacta ? 8 : 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(compacta ? 6 : 10),
          border: Border.all(color: const Color(0xFFD1D5DB)),
          boxShadow: const [
            BoxShadow(
              color: Color(0x14000000),
              blurRadius: 10,
              offset: Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Icon(
                  Icons.local_shipping_outlined,
                  size: tamano * 1.2,
                  color: const Color(0xFF374151),
                ),
                SizedBox(width: compacta ? 4 : 6),
                Text(
                  'ENVÍO',
                  style: GoogleFonts.inter(
                    fontSize: tamano * 0.85,
                    fontWeight: FontWeight.w800,
                    color: const Color(0xFF374151),
                    letterSpacing: 1,
                  ),
                ),
                const Spacer(),
                if (!compacta)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF3F4F6),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      'EJEMPLO',
                      style: GoogleFonts.inter(
                        fontSize: 9,
                        fontWeight: FontWeight.w700,
                        color: const Color(0xFF6B7280),
                        letterSpacing: 0.6,
                      ),
                    ),
                  ),
              ],
            ),
            dato('PARA', 'Ana Gómez'),
            dato('TEL', '7000-0000'),
            dato('DIRECCIÓN', 'Col. Las Flores, pasaje 3, casa 12'),
            dato('COBRAR', r'$15.00'),
          ],
        ),
      ),
    );
  }
}

/// Dos encuadres: uno bueno (viñeta completa y de frente) y uno malo
/// (cortada, torcida y oscura).
class _EncuadreBienYMal extends StatelessWidget {
  const _EncuadreBienYMal();

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: const [
        Expanded(child: _Encuadre(bien: true)),
        SizedBox(width: 14),
        Expanded(child: _Encuadre(bien: false)),
      ],
    );
  }
}

class _Encuadre extends StatelessWidget {
  const _Encuadre({required this.bien});

  final bool bien;

  @override
  Widget build(BuildContext context) {
    final color = bien ? TokensRapix.verdeOscuro : TokensRapix.peligro;
    final vineta = bien
        ? const Padding(
            padding: EdgeInsets.all(10),
            child: _VinetaDeEjemplo(compacta: true),
          )
        : Transform.translate(
            offset: const Offset(34, 18),
            child: Transform.rotate(
              angle: -0.32,
              child: const Opacity(
                opacity: 0.45,
                child: _VinetaDeEjemplo(compacta: true),
              ),
            ),
          );
    return Semantics(
      label: bien
          ? 'Así sí: la viñeta completa, de frente y con buena luz'
          : 'Así no: la viñeta cortada, torcida y oscura',
      excludeSemantics: true,
      child: Column(
        children: [
          AspectRatio(
            aspectRatio: 0.82,
            child: Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(
                color: bien ? const Color(0xFFE5E7EB) : const Color(0xFF4B5563),
                borderRadius: BorderRadius.circular(TokensRapix.radioMd),
                border: Border.all(color: color, width: 2),
              ),
              child: Center(child: vineta),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                bien ? Icons.check_circle : Icons.cancel,
                size: 18,
                color: color,
              ),
              const SizedBox(width: 5),
              Text(
                bien ? 'Así sí' : 'Así no',
                style: GoogleFonts.inter(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: color,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Cómo queda el formulario tras escanear: un dato claro, uno dudoso y uno
/// que no se encontró.
class _FormularioDeEjemplo extends StatelessWidget {
  const _FormularioDeEjemplo();

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Semantics(
      label:
          'Ejemplo del formulario: el nombre leído con claridad, el teléfono '
          'marcado para revisar y el enlace de Maps sin encontrar',
      excludeSemantics: true,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: t.superficie,
          borderRadius: BorderRadius.circular(TokensRapix.radioLg),
          border: Border.all(color: t.contorno),
        ),
        child: const Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            _CampoDeEjemplo(etiqueta: 'NOMBRE COMPLETO', valor: 'Ana Gómez'),
            _CampoDeEjemplo(
              etiqueta: 'TELÉFONO',
              valor: '70000000',
              aviso: 'Revisa este dato',
            ),
            _CampoDeEjemplo(
              etiqueta: 'URL DE GOOGLE MAPS',
              valor: '',
              aviso: 'La viñeta no trae enlace de Maps (opcional).',
              ultimo: true,
            ),
          ],
        ),
      ),
    );
  }
}

class _CampoDeEjemplo extends StatelessWidget {
  const _CampoDeEjemplo({
    required this.etiqueta,
    required this.valor,
    this.aviso,
    this.ultimo = false,
  });

  final String etiqueta;
  final String valor;
  final String? aviso;
  final bool ultimo;

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      decoration: BoxDecoration(
        color: aviso == null ? null : TokensRapix.ambar.withValues(alpha: 0.16),
        border: ultimo
            ? null
            : Border(bottom: BorderSide(color: t.contornoSuave)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            etiqueta,
            style: GoogleFonts.inter(
              fontSize: 10,
              fontWeight: FontWeight.w600,
              color: t.tintaSilenciada,
              letterSpacing: 0.4,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            valor.isEmpty ? '—' : valor,
            style: GoogleFonts.inter(
              fontSize: 15,
              fontWeight: FontWeight.w500,
              color: valor.isEmpty ? t.tintaSuave : t.tinta,
            ),
          ),
          if (aviso != null) ...[
            const SizedBox(height: 3),
            AvisoDeCampoEscaneado(texto: aviso!),
          ],
        ],
      ),
    );
  }
}

/// Línea «⚠ Revisa este dato» que acompaña a un campo resaltado. La comparten
/// el tutorial y el formulario real, para que se vean idénticos.
class AvisoDeCampoEscaneado extends StatelessWidget {
  const AvisoDeCampoEscaneado({super.key, required this.texto});

  final String texto;

  @override
  Widget build(BuildContext context) {
    final oscuro = Theme.of(context).brightness == Brightness.dark;
    final color = oscuro ? TokensRapix.ambar : colorAvisoEscaneo;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 1),
          child: Icon(Icons.error_outline, size: 14, color: color),
        ),
        const SizedBox(width: 5),
        Expanded(
          child: Text(
            texto,
            style: GoogleFonts.inter(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: color,
              height: 1.3,
            ),
          ),
        ),
      ],
    );
  }
}
