// ignore_for_file: constant_identifier_names
// Razón: el glosario del proyecto (CLAUDE.md) exige SCREAMING_SNAKE_CASE para
// valores de enum, alineado con el `EstadoPedido` del backend Prisma.
import 'package:freezed_annotation/freezed_annotation.dart';

part 'pedido.freezed.dart';
part 'pedido.g.dart';

/// Estados posibles del pedido (alineado con `EstadoPedido` del backend).
enum EstadoPedido {
  PENDIENTE_ASIGNACION,
  ASIGNADO,
  RECOGIDO,
  EN_TRANSITO,
  EN_PUNTO_INTERCAMBIO,
  EN_REPARTO,
  ENTREGADO,
  CANCELADO,
  FALLIDO,
  DEVUELTO,
}

@freezed
class Pedido with _$Pedido {
  const factory Pedido({
    required String id,
    required String codigoSeguimiento,
    required EstadoPedido estado,
    String? vendedorId,
    String? nombreVendedor,
    String? localId,
    String? nombreLocal,
    String? nombreCliente,
    String? telefonoCliente,
    String? emailCliente,
    String? direccionOrigen,
    double? latitudOrigen,
    double? longitudOrigen,
    String? notasOrigen,
    String? direccionDestino,
    double? latitudDestino,
    double? longitudDestino,
    String? notasDestino,
    String? descripcionPaquete,
    String? pesoPaqueteKg,
    String? valorDeclarado,
    String? urlFotoPaquete,
    String? metodoPago,
    String? modoFacturacion,
    String? costoEnvio,
    String? montoContraEntrega,

    /// Montos que el repartidor debe cobrar, calculados por el backend con
    /// la misma regla con la que registra la caja. Ver `cobro_pedido.dart`.
    String? totalACobrarRecogida,
    String? totalACobrarEntrega,
    DateTime? recogidoEn,
    DateTime? enIntercambioEn,
    DateTime? entregadoEn,
    DateTime? creadoEn,
    DateTime? actualizadoEn,

    /// Coordinación de la entrega con el destinatario por WhatsApp.
    /// `entregaConfirmada`: `true` si confirmó que puede recibir, `false` si
    /// no se logró confirmar, `null` si aún no se le ha preguntado.
    bool? entregaConfirmada,

    /// Nota que deja el bot para quien entrega («llama antes de ir», etc.).
    String? notaRider,

    /// Lo calcula el servidor: el destinatario pidió recibir el paquete un
    /// día posterior a hoy. Puede faltar en respuestas antiguas.
    @Default(false) bool noEntregarHoy,

    /// Día acordado para la entrega, tal como llega (ISO). Es un día de
    /// calendario: se lee con `diaCalendario` (`reprogramacion_entrega.dart`)
    /// y nunca se convierte a hora local, porque se correría un día.
    String? entregaReprogramadaPara,

    /// `MANANA` | `TARDE` | `null`.
    String? franjaEntrega,

    /// Motivo del cambio de fecha, en una frase.
    String? notasCambioEntrega,
  }) = _Pedido;

  factory Pedido.fromJson(Map<String, dynamic> json) => _$PedidoFromJson(json);

  /// Normaliza el JSON recibido por endpoints que incluyen las relaciones
  /// `vendedor` y `local` anidadas (p. ej.
  /// `/repartidores/yo/recogidas-pendientes`) al shape aplanado que usa el
  /// modelo Freezed. `local` puede venir en `null` en pedidos antiguos.
  factory Pedido.desdeJsonAnidado(Map<String, dynamic> json) {
    final vendedor = json['vendedor'] as Map<String, dynamic>?;
    final local = json['local'] as Map<String, dynamic>?;
    return Pedido.fromJson({
      ...json,
      'vendedorId': vendedor?['id'] ?? json['vendedorId'],
      'nombreVendedor': vendedor?['nombreNegocio'],
      'localId': local?['id'] ?? json['localId'],
      'nombreLocal': local?['nombre'],
    }
      ..remove('vendedor')
      ..remove('local'));
  }
}

/// Helpers de ubicación sobre [Pedido]. Separados del modelo Freezed para
/// no regenerar el `.freezed.dart`.
extension PedidoUbicacion on Pedido {
  /// Indica si el pedido tiene coordenadas del origen (la tienda) válidas
  /// para dibujarlo en el mapa o calcular distancias.
  bool get tieneCoordenadasOrigen =>
      latitudOrigen != null && longitudOrigen != null;

  /// Indica si el pedido tiene coordenadas del destino (el cliente) válidas.
  bool get tieneCoordenadasDestino =>
      latitudDestino != null && longitudDestino != null;
}
