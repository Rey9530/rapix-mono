import 'pedido.dart';

/// Lo que el repartidor cobra al **destinatario** al entregar [pedido]; `0` si
/// no se cobra nada.
///
/// El monto lo calcula el backend (`totalACobrarEntrega`), con la misma regla
/// con la que registra el cobro en la caja. Si la respuesta viene de un
/// backend anterior que aún no lo envía, se aplica aquí esa misma regla: solo
/// el monto contra entrega, y solo si el pago es contra entrega. El costo de
/// envío nunca se cobra al destinatario.
double totalACobrarEnEntrega(Pedido pedido) {
  final delBackend = _monto(pedido.totalACobrarEntrega);
  if (delBackend != null) return delBackend;
  if (pedido.metodoPago != 'CONTRA_ENTREGA') return 0;
  return _monto(pedido.montoContraEntrega) ?? 0;
}

/// Lo que el repartidor cobra al **vendedor** al recoger [pedido]; `0` si no
/// se cobra nada. Mismo criterio que [totalACobrarEnEntrega]: manda el backend
/// (`totalACobrarRecogida`) y, si no viene, se cobra el envío solo cuando el
/// pedido se factura por envío.
double totalACobrarEnRecogida(Pedido pedido) {
  final delBackend = _monto(pedido.totalACobrarRecogida);
  if (delBackend != null) return delBackend;
  if (pedido.modoFacturacion != 'POR_ENVIO') return 0;
  return _monto(pedido.costoEnvio) ?? 0;
}

/// Convierte un monto del API (texto decimal) en número; `null` si no viene o
/// no es un número. Los negativos cuentan como cero.
double? _monto(String? texto) {
  if (texto == null || texto.trim().isEmpty) return null;
  final valor = double.tryParse(texto.trim());
  if (valor == null || valor.isNaN) return null;
  return valor < 0 ? 0 : valor;
}
