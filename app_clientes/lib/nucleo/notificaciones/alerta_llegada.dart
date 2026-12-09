import 'manejador_deep_link.dart';

/// Canal de Android del aviso «el repartidor ya llegó». Tiene su propio
/// sonido largo y usa el volumen de **alarma**, para que el vendedor lo oiga
/// aunque tenga bajo el volumen de notificaciones.
///
/// El backend envía ese push con este mismo id de canal y de sonido
/// (`mensaje-push.ts`). Android no deja cambiar el sonido ni la importancia de
/// un canal ya creado: si algún día hay que cambiarlos, se crea otro id.
const String canalLlegadaId = 'rapix_llegada_repartidor';
const String canalLlegadaNombre = 'Llegada del repartidor';
const String canalLlegadaDescripcion =
    'Suena como alarma cuando el repartidor ya está afuera de tu local.';

/// Recurso `res/raw/llegada_repartidor.ogg` (sin extensión).
const String sonidoLlegada = 'llegada_repartidor';

/// Id fijo de la notificación local de la alerta, para poder silenciarla.
const int idNotificacionLlegada = 0x4C4C4547; // «LLEG»

/// Valor de `data.tipo` con que el backend marca el aviso «Ya llegué».
const String tipoAvisoLlegada = 'RIDER_EN_TIENDA';

/// `true` si los datos de un push corresponden al aviso «Ya llegué».
bool esAvisoDeLlegada(Map<String, dynamic> datos) =>
    datos['tipo']?.toString() == tipoAvisoLlegada;

/// Lo que muestra la alerta a pantalla completa.
class AlertaLlegada {
  final String titulo;
  final String cuerpo;

  /// Ruta del pedido al que lleva «Ver pedido», si el aviso la trae.
  final String? ruta;

  /// La generó el propio usuario desde «Probar alarma».
  final bool esPrueba;

  const AlertaLlegada({
    required this.titulo,
    required this.cuerpo,
    this.ruta,
    this.esPrueba = false,
  });

  /// Construye la alerta a partir de un push. Sin título o cuerpo usa textos
  /// genéricos: la alerta nunca debe quedar vacía.
  factory AlertaLlegada.desdePush({
    String? titulo,
    String? cuerpo,
    required Map<String, dynamic> datos,
  }) => AlertaLlegada(
    titulo: _oPorDefecto(titulo, 'Tu repartidor ya llegó'),
    cuerpo: _oPorDefecto(cuerpo, 'Te espera afuera de tu local.'),
    ruta: rutaDesdePayload(datos),
  );

  static const AlertaLlegada deEjemplo = AlertaLlegada(
    titulo: 'Tu repartidor ya llegó',
    cuerpo: 'Esto es una prueba. Así sonará cuando el repartidor esté afuera.',
    esPrueba: true,
  );
}

String _oPorDefecto(String? texto, String porDefecto) =>
    (texto == null || texto.trim().isEmpty) ? porDefecto : texto.trim();
