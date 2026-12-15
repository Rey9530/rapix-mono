import 'package:flutter/material.dart';

/// Logo de Rapix Rider: el símbolo RR con «RAPIX» y debajo «RIDER» en el
/// verde de la marca.
///
/// La imagen sale de `logo_RAPIX_RIDER_vertical.svg` (raíz del repo). El
/// verde va fijo porque el `primary` del tema es azul.
class LogoRapixRider extends StatelessWidget {
  const LogoRapixRider({super.key, this.alto = 120});

  /// Alto de la imagen del logo; «RIDER» escala con él.
  final double alto;

  static const Color verdeRapix = Color(0xFF39A935);

  @override
  Widget build(BuildContext context) {
    final espaciado = alto * 0.025;
    return Semantics(
      label: 'Rapix Rider',
      image: true,
      child: ExcludeSemantics(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Image.asset('assets/logo_rapix_rider.png', height: alto),
            SizedBox(height: alto * 0.1),
            // El letterSpacing deja aire tras la última letra: el padding
            // izquierdo lo compensa para que «RIDER» quede centrado.
            Padding(
              padding: EdgeInsets.only(left: espaciado),
              child: Text(
                'RIDER',
                style: TextStyle(
                  fontSize: alto * 0.2,
                  fontWeight: FontWeight.w800,
                  fontStyle: FontStyle.italic,
                  letterSpacing: espaciado,
                  color: verdeRapix,
                  height: 1,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
