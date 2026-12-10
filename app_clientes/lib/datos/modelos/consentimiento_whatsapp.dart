/// Declaración del vendedor de que sus clientes aceptan que Rapix les escriba
/// por WhatsApp para coordinar la entrega de sus paquetes.
class ConsentimientoWhatsapp {
  const ConsentimientoWhatsapp({required this.autorizado, this.autorizadoEn});

  /// `true` mientras la declaración esté vigente.
  final bool autorizado;

  /// Instante en que se hizo la declaración vigente; `null` si no la hay.
  final DateTime? autorizadoEn;

  /// Solo un `true` explícito cuenta como declaración: si el campo falta o
  /// llega con otro tipo, la app no da por hecho que el vendedor declaró.
  factory ConsentimientoWhatsapp.desdeJson(Map<String, dynamic> json) {
    final fecha = json['autorizadoEn'];
    return ConsentimientoWhatsapp(
      autorizado: json['autorizado'] == true,
      autorizadoEn: fecha is String ? DateTime.tryParse(fecha) : null,
    );
  }
}
