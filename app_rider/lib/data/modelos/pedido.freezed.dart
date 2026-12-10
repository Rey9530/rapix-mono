// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'pedido.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

T _$identity<T>(T value) => value;

final _privateConstructorUsedError = UnsupportedError(
  'It seems like you constructed your class using `MyClass._()`. This constructor is only meant to be used by freezed and you are not supposed to need it nor use it.\nPlease check the documentation here for more information: https://github.com/rrousselGit/freezed#adding-getters-and-methods-to-our-models',
);

Pedido _$PedidoFromJson(Map<String, dynamic> json) {
  return _Pedido.fromJson(json);
}

/// @nodoc
mixin _$Pedido {
  String get id => throw _privateConstructorUsedError;
  String get codigoSeguimiento => throw _privateConstructorUsedError;
  EstadoPedido get estado => throw _privateConstructorUsedError;
  String? get vendedorId => throw _privateConstructorUsedError;
  String? get nombreVendedor => throw _privateConstructorUsedError;
  String? get localId => throw _privateConstructorUsedError;
  String? get nombreLocal => throw _privateConstructorUsedError;
  String? get nombreCliente => throw _privateConstructorUsedError;
  String? get telefonoCliente => throw _privateConstructorUsedError;
  String? get emailCliente => throw _privateConstructorUsedError;
  String? get direccionOrigen => throw _privateConstructorUsedError;
  double? get latitudOrigen => throw _privateConstructorUsedError;
  double? get longitudOrigen => throw _privateConstructorUsedError;
  String? get notasOrigen => throw _privateConstructorUsedError;
  String? get direccionDestino => throw _privateConstructorUsedError;
  double? get latitudDestino => throw _privateConstructorUsedError;
  double? get longitudDestino => throw _privateConstructorUsedError;
  String? get notasDestino => throw _privateConstructorUsedError;
  String? get descripcionPaquete => throw _privateConstructorUsedError;
  String? get pesoPaqueteKg => throw _privateConstructorUsedError;
  String? get valorDeclarado => throw _privateConstructorUsedError;
  String? get urlFotoPaquete => throw _privateConstructorUsedError;
  String? get metodoPago => throw _privateConstructorUsedError;
  String? get modoFacturacion => throw _privateConstructorUsedError;
  String? get costoEnvio => throw _privateConstructorUsedError;
  String? get montoContraEntrega => throw _privateConstructorUsedError;

  /// Montos que el repartidor debe cobrar, calculados por el backend con
  /// la misma regla con la que registra la caja. Ver `cobro_pedido.dart`.
  String? get totalACobrarRecogida => throw _privateConstructorUsedError;
  String? get totalACobrarEntrega => throw _privateConstructorUsedError;
  DateTime? get recogidoEn => throw _privateConstructorUsedError;
  DateTime? get enIntercambioEn => throw _privateConstructorUsedError;
  DateTime? get entregadoEn => throw _privateConstructorUsedError;
  DateTime? get creadoEn => throw _privateConstructorUsedError;
  DateTime? get actualizadoEn => throw _privateConstructorUsedError;

  /// Coordinación de la entrega con el destinatario por WhatsApp.
  /// `entregaConfirmada`: `true` si confirmó que puede recibir, `false` si
  /// no se logró confirmar, `null` si aún no se le ha preguntado.
  bool? get entregaConfirmada => throw _privateConstructorUsedError;

  /// Nota que deja el bot para quien entrega («llama antes de ir», etc.).
  String? get notaRider => throw _privateConstructorUsedError;

  /// Lo calcula el servidor: el destinatario pidió recibir el paquete un
  /// día posterior a hoy. Puede faltar en respuestas antiguas.
  bool get noEntregarHoy => throw _privateConstructorUsedError;

  /// Día acordado para la entrega, tal como llega (ISO). Es un día de
  /// calendario: se lee con `diaCalendario` (`reprogramacion_entrega.dart`)
  /// y nunca se convierte a hora local, porque se correría un día.
  String? get entregaReprogramadaPara => throw _privateConstructorUsedError;

  /// `MANANA` | `TARDE` | `null`.
  String? get franjaEntrega => throw _privateConstructorUsedError;

  /// Motivo del cambio de fecha, en una frase.
  String? get notasCambioEntrega => throw _privateConstructorUsedError;

  /// Serializes this Pedido to a JSON map.
  Map<String, dynamic> toJson() => throw _privateConstructorUsedError;

  /// Create a copy of Pedido
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  $PedidoCopyWith<Pedido> get copyWith => throw _privateConstructorUsedError;
}

/// @nodoc
abstract class $PedidoCopyWith<$Res> {
  factory $PedidoCopyWith(Pedido value, $Res Function(Pedido) then) =
      _$PedidoCopyWithImpl<$Res, Pedido>;
  @useResult
  $Res call({
    String id,
    String codigoSeguimiento,
    EstadoPedido estado,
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
    String? totalACobrarRecogida,
    String? totalACobrarEntrega,
    DateTime? recogidoEn,
    DateTime? enIntercambioEn,
    DateTime? entregadoEn,
    DateTime? creadoEn,
    DateTime? actualizadoEn,
    bool? entregaConfirmada,
    String? notaRider,
    bool noEntregarHoy,
    String? entregaReprogramadaPara,
    String? franjaEntrega,
    String? notasCambioEntrega,
  });
}

/// @nodoc
class _$PedidoCopyWithImpl<$Res, $Val extends Pedido>
    implements $PedidoCopyWith<$Res> {
  _$PedidoCopyWithImpl(this._value, this._then);

  // ignore: unused_field
  final $Val _value;
  // ignore: unused_field
  final $Res Function($Val) _then;

  /// Create a copy of Pedido
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? id = null,
    Object? codigoSeguimiento = null,
    Object? estado = null,
    Object? vendedorId = freezed,
    Object? nombreVendedor = freezed,
    Object? localId = freezed,
    Object? nombreLocal = freezed,
    Object? nombreCliente = freezed,
    Object? telefonoCliente = freezed,
    Object? emailCliente = freezed,
    Object? direccionOrigen = freezed,
    Object? latitudOrigen = freezed,
    Object? longitudOrigen = freezed,
    Object? notasOrigen = freezed,
    Object? direccionDestino = freezed,
    Object? latitudDestino = freezed,
    Object? longitudDestino = freezed,
    Object? notasDestino = freezed,
    Object? descripcionPaquete = freezed,
    Object? pesoPaqueteKg = freezed,
    Object? valorDeclarado = freezed,
    Object? urlFotoPaquete = freezed,
    Object? metodoPago = freezed,
    Object? modoFacturacion = freezed,
    Object? costoEnvio = freezed,
    Object? montoContraEntrega = freezed,
    Object? totalACobrarRecogida = freezed,
    Object? totalACobrarEntrega = freezed,
    Object? recogidoEn = freezed,
    Object? enIntercambioEn = freezed,
    Object? entregadoEn = freezed,
    Object? creadoEn = freezed,
    Object? actualizadoEn = freezed,
    Object? entregaConfirmada = freezed,
    Object? notaRider = freezed,
    Object? noEntregarHoy = null,
    Object? entregaReprogramadaPara = freezed,
    Object? franjaEntrega = freezed,
    Object? notasCambioEntrega = freezed,
  }) {
    return _then(
      _value.copyWith(
            id: null == id
                ? _value.id
                : id // ignore: cast_nullable_to_non_nullable
                      as String,
            codigoSeguimiento: null == codigoSeguimiento
                ? _value.codigoSeguimiento
                : codigoSeguimiento // ignore: cast_nullable_to_non_nullable
                      as String,
            estado: null == estado
                ? _value.estado
                : estado // ignore: cast_nullable_to_non_nullable
                      as EstadoPedido,
            vendedorId: freezed == vendedorId
                ? _value.vendedorId
                : vendedorId // ignore: cast_nullable_to_non_nullable
                      as String?,
            nombreVendedor: freezed == nombreVendedor
                ? _value.nombreVendedor
                : nombreVendedor // ignore: cast_nullable_to_non_nullable
                      as String?,
            localId: freezed == localId
                ? _value.localId
                : localId // ignore: cast_nullable_to_non_nullable
                      as String?,
            nombreLocal: freezed == nombreLocal
                ? _value.nombreLocal
                : nombreLocal // ignore: cast_nullable_to_non_nullable
                      as String?,
            nombreCliente: freezed == nombreCliente
                ? _value.nombreCliente
                : nombreCliente // ignore: cast_nullable_to_non_nullable
                      as String?,
            telefonoCliente: freezed == telefonoCliente
                ? _value.telefonoCliente
                : telefonoCliente // ignore: cast_nullable_to_non_nullable
                      as String?,
            emailCliente: freezed == emailCliente
                ? _value.emailCliente
                : emailCliente // ignore: cast_nullable_to_non_nullable
                      as String?,
            direccionOrigen: freezed == direccionOrigen
                ? _value.direccionOrigen
                : direccionOrigen // ignore: cast_nullable_to_non_nullable
                      as String?,
            latitudOrigen: freezed == latitudOrigen
                ? _value.latitudOrigen
                : latitudOrigen // ignore: cast_nullable_to_non_nullable
                      as double?,
            longitudOrigen: freezed == longitudOrigen
                ? _value.longitudOrigen
                : longitudOrigen // ignore: cast_nullable_to_non_nullable
                      as double?,
            notasOrigen: freezed == notasOrigen
                ? _value.notasOrigen
                : notasOrigen // ignore: cast_nullable_to_non_nullable
                      as String?,
            direccionDestino: freezed == direccionDestino
                ? _value.direccionDestino
                : direccionDestino // ignore: cast_nullable_to_non_nullable
                      as String?,
            latitudDestino: freezed == latitudDestino
                ? _value.latitudDestino
                : latitudDestino // ignore: cast_nullable_to_non_nullable
                      as double?,
            longitudDestino: freezed == longitudDestino
                ? _value.longitudDestino
                : longitudDestino // ignore: cast_nullable_to_non_nullable
                      as double?,
            notasDestino: freezed == notasDestino
                ? _value.notasDestino
                : notasDestino // ignore: cast_nullable_to_non_nullable
                      as String?,
            descripcionPaquete: freezed == descripcionPaquete
                ? _value.descripcionPaquete
                : descripcionPaquete // ignore: cast_nullable_to_non_nullable
                      as String?,
            pesoPaqueteKg: freezed == pesoPaqueteKg
                ? _value.pesoPaqueteKg
                : pesoPaqueteKg // ignore: cast_nullable_to_non_nullable
                      as String?,
            valorDeclarado: freezed == valorDeclarado
                ? _value.valorDeclarado
                : valorDeclarado // ignore: cast_nullable_to_non_nullable
                      as String?,
            urlFotoPaquete: freezed == urlFotoPaquete
                ? _value.urlFotoPaquete
                : urlFotoPaquete // ignore: cast_nullable_to_non_nullable
                      as String?,
            metodoPago: freezed == metodoPago
                ? _value.metodoPago
                : metodoPago // ignore: cast_nullable_to_non_nullable
                      as String?,
            modoFacturacion: freezed == modoFacturacion
                ? _value.modoFacturacion
                : modoFacturacion // ignore: cast_nullable_to_non_nullable
                      as String?,
            costoEnvio: freezed == costoEnvio
                ? _value.costoEnvio
                : costoEnvio // ignore: cast_nullable_to_non_nullable
                      as String?,
            montoContraEntrega: freezed == montoContraEntrega
                ? _value.montoContraEntrega
                : montoContraEntrega // ignore: cast_nullable_to_non_nullable
                      as String?,
            totalACobrarRecogida: freezed == totalACobrarRecogida
                ? _value.totalACobrarRecogida
                : totalACobrarRecogida // ignore: cast_nullable_to_non_nullable
                      as String?,
            totalACobrarEntrega: freezed == totalACobrarEntrega
                ? _value.totalACobrarEntrega
                : totalACobrarEntrega // ignore: cast_nullable_to_non_nullable
                      as String?,
            recogidoEn: freezed == recogidoEn
                ? _value.recogidoEn
                : recogidoEn // ignore: cast_nullable_to_non_nullable
                      as DateTime?,
            enIntercambioEn: freezed == enIntercambioEn
                ? _value.enIntercambioEn
                : enIntercambioEn // ignore: cast_nullable_to_non_nullable
                      as DateTime?,
            entregadoEn: freezed == entregadoEn
                ? _value.entregadoEn
                : entregadoEn // ignore: cast_nullable_to_non_nullable
                      as DateTime?,
            creadoEn: freezed == creadoEn
                ? _value.creadoEn
                : creadoEn // ignore: cast_nullable_to_non_nullable
                      as DateTime?,
            actualizadoEn: freezed == actualizadoEn
                ? _value.actualizadoEn
                : actualizadoEn // ignore: cast_nullable_to_non_nullable
                      as DateTime?,
            entregaConfirmada: freezed == entregaConfirmada
                ? _value.entregaConfirmada
                : entregaConfirmada // ignore: cast_nullable_to_non_nullable
                      as bool?,
            notaRider: freezed == notaRider
                ? _value.notaRider
                : notaRider // ignore: cast_nullable_to_non_nullable
                      as String?,
            noEntregarHoy: null == noEntregarHoy
                ? _value.noEntregarHoy
                : noEntregarHoy // ignore: cast_nullable_to_non_nullable
                      as bool,
            entregaReprogramadaPara: freezed == entregaReprogramadaPara
                ? _value.entregaReprogramadaPara
                : entregaReprogramadaPara // ignore: cast_nullable_to_non_nullable
                      as String?,
            franjaEntrega: freezed == franjaEntrega
                ? _value.franjaEntrega
                : franjaEntrega // ignore: cast_nullable_to_non_nullable
                      as String?,
            notasCambioEntrega: freezed == notasCambioEntrega
                ? _value.notasCambioEntrega
                : notasCambioEntrega // ignore: cast_nullable_to_non_nullable
                      as String?,
          )
          as $Val,
    );
  }
}

/// @nodoc
abstract class _$$PedidoImplCopyWith<$Res> implements $PedidoCopyWith<$Res> {
  factory _$$PedidoImplCopyWith(
    _$PedidoImpl value,
    $Res Function(_$PedidoImpl) then,
  ) = __$$PedidoImplCopyWithImpl<$Res>;
  @override
  @useResult
  $Res call({
    String id,
    String codigoSeguimiento,
    EstadoPedido estado,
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
    String? totalACobrarRecogida,
    String? totalACobrarEntrega,
    DateTime? recogidoEn,
    DateTime? enIntercambioEn,
    DateTime? entregadoEn,
    DateTime? creadoEn,
    DateTime? actualizadoEn,
    bool? entregaConfirmada,
    String? notaRider,
    bool noEntregarHoy,
    String? entregaReprogramadaPara,
    String? franjaEntrega,
    String? notasCambioEntrega,
  });
}

/// @nodoc
class __$$PedidoImplCopyWithImpl<$Res>
    extends _$PedidoCopyWithImpl<$Res, _$PedidoImpl>
    implements _$$PedidoImplCopyWith<$Res> {
  __$$PedidoImplCopyWithImpl(
    _$PedidoImpl _value,
    $Res Function(_$PedidoImpl) _then,
  ) : super(_value, _then);

  /// Create a copy of Pedido
  /// with the given fields replaced by the non-null parameter values.
  @pragma('vm:prefer-inline')
  @override
  $Res call({
    Object? id = null,
    Object? codigoSeguimiento = null,
    Object? estado = null,
    Object? vendedorId = freezed,
    Object? nombreVendedor = freezed,
    Object? localId = freezed,
    Object? nombreLocal = freezed,
    Object? nombreCliente = freezed,
    Object? telefonoCliente = freezed,
    Object? emailCliente = freezed,
    Object? direccionOrigen = freezed,
    Object? latitudOrigen = freezed,
    Object? longitudOrigen = freezed,
    Object? notasOrigen = freezed,
    Object? direccionDestino = freezed,
    Object? latitudDestino = freezed,
    Object? longitudDestino = freezed,
    Object? notasDestino = freezed,
    Object? descripcionPaquete = freezed,
    Object? pesoPaqueteKg = freezed,
    Object? valorDeclarado = freezed,
    Object? urlFotoPaquete = freezed,
    Object? metodoPago = freezed,
    Object? modoFacturacion = freezed,
    Object? costoEnvio = freezed,
    Object? montoContraEntrega = freezed,
    Object? totalACobrarRecogida = freezed,
    Object? totalACobrarEntrega = freezed,
    Object? recogidoEn = freezed,
    Object? enIntercambioEn = freezed,
    Object? entregadoEn = freezed,
    Object? creadoEn = freezed,
    Object? actualizadoEn = freezed,
    Object? entregaConfirmada = freezed,
    Object? notaRider = freezed,
    Object? noEntregarHoy = null,
    Object? entregaReprogramadaPara = freezed,
    Object? franjaEntrega = freezed,
    Object? notasCambioEntrega = freezed,
  }) {
    return _then(
      _$PedidoImpl(
        id: null == id
            ? _value.id
            : id // ignore: cast_nullable_to_non_nullable
                  as String,
        codigoSeguimiento: null == codigoSeguimiento
            ? _value.codigoSeguimiento
            : codigoSeguimiento // ignore: cast_nullable_to_non_nullable
                  as String,
        estado: null == estado
            ? _value.estado
            : estado // ignore: cast_nullable_to_non_nullable
                  as EstadoPedido,
        vendedorId: freezed == vendedorId
            ? _value.vendedorId
            : vendedorId // ignore: cast_nullable_to_non_nullable
                  as String?,
        nombreVendedor: freezed == nombreVendedor
            ? _value.nombreVendedor
            : nombreVendedor // ignore: cast_nullable_to_non_nullable
                  as String?,
        localId: freezed == localId
            ? _value.localId
            : localId // ignore: cast_nullable_to_non_nullable
                  as String?,
        nombreLocal: freezed == nombreLocal
            ? _value.nombreLocal
            : nombreLocal // ignore: cast_nullable_to_non_nullable
                  as String?,
        nombreCliente: freezed == nombreCliente
            ? _value.nombreCliente
            : nombreCliente // ignore: cast_nullable_to_non_nullable
                  as String?,
        telefonoCliente: freezed == telefonoCliente
            ? _value.telefonoCliente
            : telefonoCliente // ignore: cast_nullable_to_non_nullable
                  as String?,
        emailCliente: freezed == emailCliente
            ? _value.emailCliente
            : emailCliente // ignore: cast_nullable_to_non_nullable
                  as String?,
        direccionOrigen: freezed == direccionOrigen
            ? _value.direccionOrigen
            : direccionOrigen // ignore: cast_nullable_to_non_nullable
                  as String?,
        latitudOrigen: freezed == latitudOrigen
            ? _value.latitudOrigen
            : latitudOrigen // ignore: cast_nullable_to_non_nullable
                  as double?,
        longitudOrigen: freezed == longitudOrigen
            ? _value.longitudOrigen
            : longitudOrigen // ignore: cast_nullable_to_non_nullable
                  as double?,
        notasOrigen: freezed == notasOrigen
            ? _value.notasOrigen
            : notasOrigen // ignore: cast_nullable_to_non_nullable
                  as String?,
        direccionDestino: freezed == direccionDestino
            ? _value.direccionDestino
            : direccionDestino // ignore: cast_nullable_to_non_nullable
                  as String?,
        latitudDestino: freezed == latitudDestino
            ? _value.latitudDestino
            : latitudDestino // ignore: cast_nullable_to_non_nullable
                  as double?,
        longitudDestino: freezed == longitudDestino
            ? _value.longitudDestino
            : longitudDestino // ignore: cast_nullable_to_non_nullable
                  as double?,
        notasDestino: freezed == notasDestino
            ? _value.notasDestino
            : notasDestino // ignore: cast_nullable_to_non_nullable
                  as String?,
        descripcionPaquete: freezed == descripcionPaquete
            ? _value.descripcionPaquete
            : descripcionPaquete // ignore: cast_nullable_to_non_nullable
                  as String?,
        pesoPaqueteKg: freezed == pesoPaqueteKg
            ? _value.pesoPaqueteKg
            : pesoPaqueteKg // ignore: cast_nullable_to_non_nullable
                  as String?,
        valorDeclarado: freezed == valorDeclarado
            ? _value.valorDeclarado
            : valorDeclarado // ignore: cast_nullable_to_non_nullable
                  as String?,
        urlFotoPaquete: freezed == urlFotoPaquete
            ? _value.urlFotoPaquete
            : urlFotoPaquete // ignore: cast_nullable_to_non_nullable
                  as String?,
        metodoPago: freezed == metodoPago
            ? _value.metodoPago
            : metodoPago // ignore: cast_nullable_to_non_nullable
                  as String?,
        modoFacturacion: freezed == modoFacturacion
            ? _value.modoFacturacion
            : modoFacturacion // ignore: cast_nullable_to_non_nullable
                  as String?,
        costoEnvio: freezed == costoEnvio
            ? _value.costoEnvio
            : costoEnvio // ignore: cast_nullable_to_non_nullable
                  as String?,
        montoContraEntrega: freezed == montoContraEntrega
            ? _value.montoContraEntrega
            : montoContraEntrega // ignore: cast_nullable_to_non_nullable
                  as String?,
        totalACobrarRecogida: freezed == totalACobrarRecogida
            ? _value.totalACobrarRecogida
            : totalACobrarRecogida // ignore: cast_nullable_to_non_nullable
                  as String?,
        totalACobrarEntrega: freezed == totalACobrarEntrega
            ? _value.totalACobrarEntrega
            : totalACobrarEntrega // ignore: cast_nullable_to_non_nullable
                  as String?,
        recogidoEn: freezed == recogidoEn
            ? _value.recogidoEn
            : recogidoEn // ignore: cast_nullable_to_non_nullable
                  as DateTime?,
        enIntercambioEn: freezed == enIntercambioEn
            ? _value.enIntercambioEn
            : enIntercambioEn // ignore: cast_nullable_to_non_nullable
                  as DateTime?,
        entregadoEn: freezed == entregadoEn
            ? _value.entregadoEn
            : entregadoEn // ignore: cast_nullable_to_non_nullable
                  as DateTime?,
        creadoEn: freezed == creadoEn
            ? _value.creadoEn
            : creadoEn // ignore: cast_nullable_to_non_nullable
                  as DateTime?,
        actualizadoEn: freezed == actualizadoEn
            ? _value.actualizadoEn
            : actualizadoEn // ignore: cast_nullable_to_non_nullable
                  as DateTime?,
        entregaConfirmada: freezed == entregaConfirmada
            ? _value.entregaConfirmada
            : entregaConfirmada // ignore: cast_nullable_to_non_nullable
                  as bool?,
        notaRider: freezed == notaRider
            ? _value.notaRider
            : notaRider // ignore: cast_nullable_to_non_nullable
                  as String?,
        noEntregarHoy: null == noEntregarHoy
            ? _value.noEntregarHoy
            : noEntregarHoy // ignore: cast_nullable_to_non_nullable
                  as bool,
        entregaReprogramadaPara: freezed == entregaReprogramadaPara
            ? _value.entregaReprogramadaPara
            : entregaReprogramadaPara // ignore: cast_nullable_to_non_nullable
                  as String?,
        franjaEntrega: freezed == franjaEntrega
            ? _value.franjaEntrega
            : franjaEntrega // ignore: cast_nullable_to_non_nullable
                  as String?,
        notasCambioEntrega: freezed == notasCambioEntrega
            ? _value.notasCambioEntrega
            : notasCambioEntrega // ignore: cast_nullable_to_non_nullable
                  as String?,
      ),
    );
  }
}

/// @nodoc
@JsonSerializable()
class _$PedidoImpl implements _Pedido {
  const _$PedidoImpl({
    required this.id,
    required this.codigoSeguimiento,
    required this.estado,
    this.vendedorId,
    this.nombreVendedor,
    this.localId,
    this.nombreLocal,
    this.nombreCliente,
    this.telefonoCliente,
    this.emailCliente,
    this.direccionOrigen,
    this.latitudOrigen,
    this.longitudOrigen,
    this.notasOrigen,
    this.direccionDestino,
    this.latitudDestino,
    this.longitudDestino,
    this.notasDestino,
    this.descripcionPaquete,
    this.pesoPaqueteKg,
    this.valorDeclarado,
    this.urlFotoPaquete,
    this.metodoPago,
    this.modoFacturacion,
    this.costoEnvio,
    this.montoContraEntrega,
    this.totalACobrarRecogida,
    this.totalACobrarEntrega,
    this.recogidoEn,
    this.enIntercambioEn,
    this.entregadoEn,
    this.creadoEn,
    this.actualizadoEn,
    this.entregaConfirmada,
    this.notaRider,
    this.noEntregarHoy = false,
    this.entregaReprogramadaPara,
    this.franjaEntrega,
    this.notasCambioEntrega,
  });

  factory _$PedidoImpl.fromJson(Map<String, dynamic> json) =>
      _$$PedidoImplFromJson(json);

  @override
  final String id;
  @override
  final String codigoSeguimiento;
  @override
  final EstadoPedido estado;
  @override
  final String? vendedorId;
  @override
  final String? nombreVendedor;
  @override
  final String? localId;
  @override
  final String? nombreLocal;
  @override
  final String? nombreCliente;
  @override
  final String? telefonoCliente;
  @override
  final String? emailCliente;
  @override
  final String? direccionOrigen;
  @override
  final double? latitudOrigen;
  @override
  final double? longitudOrigen;
  @override
  final String? notasOrigen;
  @override
  final String? direccionDestino;
  @override
  final double? latitudDestino;
  @override
  final double? longitudDestino;
  @override
  final String? notasDestino;
  @override
  final String? descripcionPaquete;
  @override
  final String? pesoPaqueteKg;
  @override
  final String? valorDeclarado;
  @override
  final String? urlFotoPaquete;
  @override
  final String? metodoPago;
  @override
  final String? modoFacturacion;
  @override
  final String? costoEnvio;
  @override
  final String? montoContraEntrega;

  /// Montos que el repartidor debe cobrar, calculados por el backend con
  /// la misma regla con la que registra la caja. Ver `cobro_pedido.dart`.
  @override
  final String? totalACobrarRecogida;
  @override
  final String? totalACobrarEntrega;
  @override
  final DateTime? recogidoEn;
  @override
  final DateTime? enIntercambioEn;
  @override
  final DateTime? entregadoEn;
  @override
  final DateTime? creadoEn;
  @override
  final DateTime? actualizadoEn;

  /// Coordinación de la entrega con el destinatario por WhatsApp.
  /// `entregaConfirmada`: `true` si confirmó que puede recibir, `false` si
  /// no se logró confirmar, `null` si aún no se le ha preguntado.
  @override
  final bool? entregaConfirmada;

  /// Nota que deja el bot para quien entrega («llama antes de ir», etc.).
  @override
  final String? notaRider;

  /// Lo calcula el servidor: el destinatario pidió recibir el paquete un
  /// día posterior a hoy. Puede faltar en respuestas antiguas.
  @override
  @JsonKey()
  final bool noEntregarHoy;

  /// Día acordado para la entrega, tal como llega (ISO). Es un día de
  /// calendario: se lee con `diaCalendario` (`reprogramacion_entrega.dart`)
  /// y nunca se convierte a hora local, porque se correría un día.
  @override
  final String? entregaReprogramadaPara;

  /// `MANANA` | `TARDE` | `null`.
  @override
  final String? franjaEntrega;

  /// Motivo del cambio de fecha, en una frase.
  @override
  final String? notasCambioEntrega;

  @override
  String toString() {
    return 'Pedido(id: $id, codigoSeguimiento: $codigoSeguimiento, estado: $estado, vendedorId: $vendedorId, nombreVendedor: $nombreVendedor, localId: $localId, nombreLocal: $nombreLocal, nombreCliente: $nombreCliente, telefonoCliente: $telefonoCliente, emailCliente: $emailCliente, direccionOrigen: $direccionOrigen, latitudOrigen: $latitudOrigen, longitudOrigen: $longitudOrigen, notasOrigen: $notasOrigen, direccionDestino: $direccionDestino, latitudDestino: $latitudDestino, longitudDestino: $longitudDestino, notasDestino: $notasDestino, descripcionPaquete: $descripcionPaquete, pesoPaqueteKg: $pesoPaqueteKg, valorDeclarado: $valorDeclarado, urlFotoPaquete: $urlFotoPaquete, metodoPago: $metodoPago, modoFacturacion: $modoFacturacion, costoEnvio: $costoEnvio, montoContraEntrega: $montoContraEntrega, totalACobrarRecogida: $totalACobrarRecogida, totalACobrarEntrega: $totalACobrarEntrega, recogidoEn: $recogidoEn, enIntercambioEn: $enIntercambioEn, entregadoEn: $entregadoEn, creadoEn: $creadoEn, actualizadoEn: $actualizadoEn, entregaConfirmada: $entregaConfirmada, notaRider: $notaRider, noEntregarHoy: $noEntregarHoy, entregaReprogramadaPara: $entregaReprogramadaPara, franjaEntrega: $franjaEntrega, notasCambioEntrega: $notasCambioEntrega)';
  }

  @override
  bool operator ==(Object other) {
    return identical(this, other) ||
        (other.runtimeType == runtimeType &&
            other is _$PedidoImpl &&
            (identical(other.id, id) || other.id == id) &&
            (identical(other.codigoSeguimiento, codigoSeguimiento) ||
                other.codigoSeguimiento == codigoSeguimiento) &&
            (identical(other.estado, estado) || other.estado == estado) &&
            (identical(other.vendedorId, vendedorId) ||
                other.vendedorId == vendedorId) &&
            (identical(other.nombreVendedor, nombreVendedor) ||
                other.nombreVendedor == nombreVendedor) &&
            (identical(other.localId, localId) || other.localId == localId) &&
            (identical(other.nombreLocal, nombreLocal) ||
                other.nombreLocal == nombreLocal) &&
            (identical(other.nombreCliente, nombreCliente) ||
                other.nombreCliente == nombreCliente) &&
            (identical(other.telefonoCliente, telefonoCliente) ||
                other.telefonoCliente == telefonoCliente) &&
            (identical(other.emailCliente, emailCliente) ||
                other.emailCliente == emailCliente) &&
            (identical(other.direccionOrigen, direccionOrigen) ||
                other.direccionOrigen == direccionOrigen) &&
            (identical(other.latitudOrigen, latitudOrigen) ||
                other.latitudOrigen == latitudOrigen) &&
            (identical(other.longitudOrigen, longitudOrigen) ||
                other.longitudOrigen == longitudOrigen) &&
            (identical(other.notasOrigen, notasOrigen) ||
                other.notasOrigen == notasOrigen) &&
            (identical(other.direccionDestino, direccionDestino) ||
                other.direccionDestino == direccionDestino) &&
            (identical(other.latitudDestino, latitudDestino) ||
                other.latitudDestino == latitudDestino) &&
            (identical(other.longitudDestino, longitudDestino) ||
                other.longitudDestino == longitudDestino) &&
            (identical(other.notasDestino, notasDestino) ||
                other.notasDestino == notasDestino) &&
            (identical(other.descripcionPaquete, descripcionPaquete) ||
                other.descripcionPaquete == descripcionPaquete) &&
            (identical(other.pesoPaqueteKg, pesoPaqueteKg) ||
                other.pesoPaqueteKg == pesoPaqueteKg) &&
            (identical(other.valorDeclarado, valorDeclarado) ||
                other.valorDeclarado == valorDeclarado) &&
            (identical(other.urlFotoPaquete, urlFotoPaquete) ||
                other.urlFotoPaquete == urlFotoPaquete) &&
            (identical(other.metodoPago, metodoPago) ||
                other.metodoPago == metodoPago) &&
            (identical(other.modoFacturacion, modoFacturacion) ||
                other.modoFacturacion == modoFacturacion) &&
            (identical(other.costoEnvio, costoEnvio) ||
                other.costoEnvio == costoEnvio) &&
            (identical(other.montoContraEntrega, montoContraEntrega) ||
                other.montoContraEntrega == montoContraEntrega) &&
            (identical(other.totalACobrarRecogida, totalACobrarRecogida) ||
                other.totalACobrarRecogida == totalACobrarRecogida) &&
            (identical(other.totalACobrarEntrega, totalACobrarEntrega) ||
                other.totalACobrarEntrega == totalACobrarEntrega) &&
            (identical(other.recogidoEn, recogidoEn) ||
                other.recogidoEn == recogidoEn) &&
            (identical(other.enIntercambioEn, enIntercambioEn) ||
                other.enIntercambioEn == enIntercambioEn) &&
            (identical(other.entregadoEn, entregadoEn) ||
                other.entregadoEn == entregadoEn) &&
            (identical(other.creadoEn, creadoEn) ||
                other.creadoEn == creadoEn) &&
            (identical(other.actualizadoEn, actualizadoEn) ||
                other.actualizadoEn == actualizadoEn) &&
            (identical(other.entregaConfirmada, entregaConfirmada) ||
                other.entregaConfirmada == entregaConfirmada) &&
            (identical(other.notaRider, notaRider) ||
                other.notaRider == notaRider) &&
            (identical(other.noEntregarHoy, noEntregarHoy) ||
                other.noEntregarHoy == noEntregarHoy) &&
            (identical(
                  other.entregaReprogramadaPara,
                  entregaReprogramadaPara,
                ) ||
                other.entregaReprogramadaPara == entregaReprogramadaPara) &&
            (identical(other.franjaEntrega, franjaEntrega) ||
                other.franjaEntrega == franjaEntrega) &&
            (identical(other.notasCambioEntrega, notasCambioEntrega) ||
                other.notasCambioEntrega == notasCambioEntrega));
  }

  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  int get hashCode => Object.hashAll([
    runtimeType,
    id,
    codigoSeguimiento,
    estado,
    vendedorId,
    nombreVendedor,
    localId,
    nombreLocal,
    nombreCliente,
    telefonoCliente,
    emailCliente,
    direccionOrigen,
    latitudOrigen,
    longitudOrigen,
    notasOrigen,
    direccionDestino,
    latitudDestino,
    longitudDestino,
    notasDestino,
    descripcionPaquete,
    pesoPaqueteKg,
    valorDeclarado,
    urlFotoPaquete,
    metodoPago,
    modoFacturacion,
    costoEnvio,
    montoContraEntrega,
    totalACobrarRecogida,
    totalACobrarEntrega,
    recogidoEn,
    enIntercambioEn,
    entregadoEn,
    creadoEn,
    actualizadoEn,
    entregaConfirmada,
    notaRider,
    noEntregarHoy,
    entregaReprogramadaPara,
    franjaEntrega,
    notasCambioEntrega,
  ]);

  /// Create a copy of Pedido
  /// with the given fields replaced by the non-null parameter values.
  @JsonKey(includeFromJson: false, includeToJson: false)
  @override
  @pragma('vm:prefer-inline')
  _$$PedidoImplCopyWith<_$PedidoImpl> get copyWith =>
      __$$PedidoImplCopyWithImpl<_$PedidoImpl>(this, _$identity);

  @override
  Map<String, dynamic> toJson() {
    return _$$PedidoImplToJson(this);
  }
}

abstract class _Pedido implements Pedido {
  const factory _Pedido({
    required final String id,
    required final String codigoSeguimiento,
    required final EstadoPedido estado,
    final String? vendedorId,
    final String? nombreVendedor,
    final String? localId,
    final String? nombreLocal,
    final String? nombreCliente,
    final String? telefonoCliente,
    final String? emailCliente,
    final String? direccionOrigen,
    final double? latitudOrigen,
    final double? longitudOrigen,
    final String? notasOrigen,
    final String? direccionDestino,
    final double? latitudDestino,
    final double? longitudDestino,
    final String? notasDestino,
    final String? descripcionPaquete,
    final String? pesoPaqueteKg,
    final String? valorDeclarado,
    final String? urlFotoPaquete,
    final String? metodoPago,
    final String? modoFacturacion,
    final String? costoEnvio,
    final String? montoContraEntrega,
    final String? totalACobrarRecogida,
    final String? totalACobrarEntrega,
    final DateTime? recogidoEn,
    final DateTime? enIntercambioEn,
    final DateTime? entregadoEn,
    final DateTime? creadoEn,
    final DateTime? actualizadoEn,
    final bool? entregaConfirmada,
    final String? notaRider,
    final bool noEntregarHoy,
    final String? entregaReprogramadaPara,
    final String? franjaEntrega,
    final String? notasCambioEntrega,
  }) = _$PedidoImpl;

  factory _Pedido.fromJson(Map<String, dynamic> json) = _$PedidoImpl.fromJson;

  @override
  String get id;
  @override
  String get codigoSeguimiento;
  @override
  EstadoPedido get estado;
  @override
  String? get vendedorId;
  @override
  String? get nombreVendedor;
  @override
  String? get localId;
  @override
  String? get nombreLocal;
  @override
  String? get nombreCliente;
  @override
  String? get telefonoCliente;
  @override
  String? get emailCliente;
  @override
  String? get direccionOrigen;
  @override
  double? get latitudOrigen;
  @override
  double? get longitudOrigen;
  @override
  String? get notasOrigen;
  @override
  String? get direccionDestino;
  @override
  double? get latitudDestino;
  @override
  double? get longitudDestino;
  @override
  String? get notasDestino;
  @override
  String? get descripcionPaquete;
  @override
  String? get pesoPaqueteKg;
  @override
  String? get valorDeclarado;
  @override
  String? get urlFotoPaquete;
  @override
  String? get metodoPago;
  @override
  String? get modoFacturacion;
  @override
  String? get costoEnvio;
  @override
  String? get montoContraEntrega;

  /// Montos que el repartidor debe cobrar, calculados por el backend con
  /// la misma regla con la que registra la caja. Ver `cobro_pedido.dart`.
  @override
  String? get totalACobrarRecogida;
  @override
  String? get totalACobrarEntrega;
  @override
  DateTime? get recogidoEn;
  @override
  DateTime? get enIntercambioEn;
  @override
  DateTime? get entregadoEn;
  @override
  DateTime? get creadoEn;
  @override
  DateTime? get actualizadoEn;

  /// Coordinación de la entrega con el destinatario por WhatsApp.
  /// `entregaConfirmada`: `true` si confirmó que puede recibir, `false` si
  /// no se logró confirmar, `null` si aún no se le ha preguntado.
  @override
  bool? get entregaConfirmada;

  /// Nota que deja el bot para quien entrega («llama antes de ir», etc.).
  @override
  String? get notaRider;

  /// Lo calcula el servidor: el destinatario pidió recibir el paquete un
  /// día posterior a hoy. Puede faltar en respuestas antiguas.
  @override
  bool get noEntregarHoy;

  /// Día acordado para la entrega, tal como llega (ISO). Es un día de
  /// calendario: se lee con `diaCalendario` (`reprogramacion_entrega.dart`)
  /// y nunca se convierte a hora local, porque se correría un día.
  @override
  String? get entregaReprogramadaPara;

  /// `MANANA` | `TARDE` | `null`.
  @override
  String? get franjaEntrega;

  /// Motivo del cambio de fecha, en una frase.
  @override
  String? get notasCambioEntrega;

  /// Create a copy of Pedido
  /// with the given fields replaced by the non-null parameter values.
  @override
  @JsonKey(includeFromJson: false, includeToJson: false)
  _$$PedidoImplCopyWith<_$PedidoImpl> get copyWith =>
      throw _privateConstructorUsedError;
}
