import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../nucleo/red/dio_cliente.dart';
import '../../nucleo/util/fechas.dart';
import '../modelos/lectura_vineta.dart';
import '../modelos/local.dart';
import '../modelos/pedido.dart';

class CrearPedidoEntrada {
  CrearPedidoEntrada({
    required this.nombreCliente,
    required this.telefonoCliente,
    required this.direccionOrigen,
    required this.latitudOrigen,
    required this.longitudOrigen,
    required this.direccionDestino,
    required this.metodoPago,
    required this.programadoPara,
    this.localId,
    this.urlMapasDestino,
    this.latitudDestino,
    this.longitudDestino,
    this.descripcionPaquete,
    this.valorPaquete,
    this.notasOrigen,
    this.notasDestino,
    this.foto,
  });

  final String nombreCliente;
  final String telefonoCliente;

  /// Local del que sale el pedido. Obligatorio si el vendedor tiene varios.
  final String? localId;

  // El backend toma el origen del local; estos tres campos se siguen
  // enviando solo por compatibilidad con versiones anteriores del backend.
  final String direccionOrigen;
  final double latitudOrigen;
  final double longitudOrigen;
  final String direccionDestino;
  final String? urlMapasDestino;
  final double? latitudDestino;
  final double? longitudDestino;
  final DateTime programadoPara;
  final String metodoPago;
  final String? descripcionPaquete;

  /// Valor del paquete (solo contra entrega). El backend guarda como monto a
  /// cobrar el paquete + el envío que el vendedor paga al recoger.
  final double? valorPaquete;
  final String? notasOrigen;
  final String? notasDestino;
  final XFile? foto;

  Map<String, dynamic> aCamposMultipart() => {
        'nombreCliente': nombreCliente,
        'telefonoCliente': telefonoCliente,
        if (localId != null) 'localId': localId,
        'direccionOrigen': direccionOrigen,
        'latitudOrigen': latitudOrigen.toString(),
        'longitudOrigen': longitudOrigen.toString(),
        'direccionDestino': direccionDestino,
        'metodoPago': metodoPago,
        // Con desfase explícito: el día elegido es un día de El Salvador.
        'programadoPara': aIsoNegocio(programadoPara),
        if (urlMapasDestino != null && urlMapasDestino!.isNotEmpty)
          'urlMapasDestino': urlMapasDestino,
        if (latitudDestino != null) 'latitudDestino': latitudDestino.toString(),
        if (longitudDestino != null)
          'longitudDestino': longitudDestino.toString(),
        if (descripcionPaquete != null) 'descripcionPaquete': descripcionPaquete,
        if (valorPaquete != null) 'valorPaquete': valorPaquete.toString(),
        if (notasOrigen != null) 'notasOrigen': notasOrigen,
        if (notasDestino != null) 'notasDestino': notasDestino,
      };
}

class PreviewCostoEnvio {
  const PreviewCostoEnvio({
    required this.modoFacturacion,
    required this.costoEnvio,
    required this.fuente,
  });

  final String modoFacturacion;
  final double costoEnvio;
  final String fuente;

  factory PreviewCostoEnvio.desdeJson(Map<String, dynamic> json) {
    return PreviewCostoEnvio(
      modoFacturacion: json['modoFacturacion'] as String,
      costoEnvio: (json['costoEnvio'] as num).toDouble(),
      fuente: json['fuente'] as String,
    );
  }

  bool get debeMostrarse => fuente != 'PAQUETE';
}

class ContextoVendedor {
  const ContextoVendedor({
    required this.tieneUbicacion,
    this.vendedorId,
    this.nombreNegocio,
    this.direccion,
    this.latitud,
    this.longitud,
    this.urlLogo,
    this.locales = const [],
  });

  final bool tieneUbicacion;
  final String? vendedorId;
  final String? nombreNegocio;
  final String? direccion;
  final double? latitud;
  final double? longitud;
  final String? urlLogo;

  /// Locales activos del vendedor, el principal primero.
  final List<Local> locales;

  factory ContextoVendedor.desdeJson(Map<String, dynamic> json) {
    return ContextoVendedor(
      tieneUbicacion: json['tieneUbicacion'] as bool,
      vendedorId: json['vendedorId'] as String?,
      nombreNegocio: json['nombreNegocio'] as String?,
      direccion: json['direccion'] as String?,
      latitud: (json['latitud'] as num?)?.toDouble(),
      longitud: (json['longitud'] as num?)?.toDouble(),
      urlLogo: json['urlLogo'] as String?,
      locales: Local.listaDesdeJson(json['locales']),
    );
  }
}

class ActualizarPedidoEntrada {
  ActualizarPedidoEntrada({
    this.metodoPago,
    this.valorPaquete,
    this.nombreCliente,
    this.telefonoCliente,
  });

  final String? metodoPago;

  /// Valor del paquete; el backend recalcula el monto a cobrar con el envío
  /// guardado en el pedido.
  final double? valorPaquete;
  final String? nombreCliente;
  final String? telefonoCliente;

  Map<String, dynamic> aJson() => {
        if (metodoPago != null) 'metodoPago': metodoPago,
        if (valorPaquete != null) 'valorPaquete': valorPaquete,
        if (nombreCliente != null) 'nombreCliente': nombreCliente,
        if (telefonoCliente != null) 'telefonoCliente': telefonoCliente,
      };
}

class FiltrosListadoPedidos {
  FiltrosListadoPedidos({this.estado, this.desde, this.hasta});

  final String? estado;
  final DateTime? desde;
  final DateTime? hasta;

  Map<String, dynamic> aQuery() => {
        if (estado != null) 'estado': estado,
        if (desde != null) 'desde': aIsoNegocio(desde!),
        if (hasta != null) 'hasta': aIsoNegocio(hasta!),
      };
}

class PedidosRepositorio {
  PedidosRepositorio(this._dio);

  final Dio _dio;

  Future<Pedido> crear(CrearPedidoEntrada entrada) async {
    final campos = entrada.aCamposMultipart();
    if (entrada.foto != null) {
      final foto = entrada.foto!;
      campos['foto'] = await MultipartFile.fromFile(
        foto.path,
        filename: foto.name,
      );
    }
    final respuesta = await _dio.post<Map<String, dynamic>>(
      '/pedidos',
      data: FormData.fromMap(campos),
    );
    return Pedido.desdeJson(respuesta.data!);
  }

  /// «Escanear viñeta»: sube la foto y devuelve lo que la IA leyó en ella,
  /// para autollenar el formulario. No crea ningún pedido.
  Future<LecturaVineta> escanearVineta(XFile foto) async {
    final respuesta = await _dio.post<Map<String, dynamic>>(
      '/pedidos/escanear-vineta',
      data: FormData.fromMap({
        'foto': await MultipartFile.fromFile(foto.path, filename: foto.name),
      }),
    );
    return LecturaVineta.desdeJson(respuesta.data ?? const {});
  }

  Future<List<Pedido>> listarMios({FiltrosListadoPedidos? filtros}) async {
    final respuesta = await _dio.get<dynamic>(
      '/pedidos',
      queryParameters: filtros?.aQuery(),
    );
    final datos = respuesta.data;
    final lista = datos is List
        ? datos
        : (datos is Map<String, dynamic>
            ? (datos['datos'] ?? datos['items'] ?? datos['data']) as List? ?? []
            : []);
    return lista
        .map((e) => Pedido.desdeJson(e as Map<String, dynamic>))
        .toList();
  }

  Future<Pedido> actualizar(String id, ActualizarPedidoEntrada entrada) async {
    final respuesta = await _dio.patch<Map<String, dynamic>>(
      '/pedidos/$id',
      data: entrada.aJson(),
    );
    return Pedido.desdeJson(respuesta.data!);
  }

  Future<Pedido> obtenerPorId(String id) async {
    final respuesta =
        await _dio.get<Map<String, dynamic>>('/pedidos/$id');
    return Pedido.desdeJson(respuesta.data!);
  }

  Future<Pedido> obtenerPorCodigoPublico(String codigo) async {
    final respuesta = await _dio.get<Map<String, dynamic>>(
      '/pedidos/seguimiento/$codigo',
      options: Options(extra: {'omitirAuth': true}),
    );
    return Pedido.desdeJson(respuesta.data!);
  }

  Future<PreviewCostoEnvio> previewCostoEnvio() async {
    final respuesta = await _dio.get<Map<String, dynamic>>(
      '/pedidos/preview-costo-envio',
    );
    return PreviewCostoEnvio.desdeJson(respuesta.data!);
  }

  Future<ContextoVendedor> obtenerContextoVendedor() async {
    final respuesta = await _dio.get<Map<String, dynamic>>(
      '/pedidos/contexto-vendedor',
    );
    return ContextoVendedor.desdeJson(respuesta.data!);
  }
}

final pedidosRepositorioProvider = Provider<PedidosRepositorio>((ref) {
  return PedidosRepositorio(ref.watch(dioClienteProvider));
});

final previewCostoEnvioProvider =
    FutureProvider.autoDispose<PreviewCostoEnvio>((ref) async {
  final repo = ref.watch(pedidosRepositorioProvider);
  return repo.previewCostoEnvio();
});

final contextoVendedorProvider =
    FutureProvider.autoDispose<ContextoVendedor>((ref) async {
  final repo = ref.watch(pedidosRepositorioProvider);
  return repo.obtenerContextoVendedor();
});
