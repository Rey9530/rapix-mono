import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';

/// Entrega a medio completar. Se guarda en disco para que sobreviva a que
/// Android cierre la app mientras la cámara está abierta (pasa en teléfonos
/// con poca memoria) o a que el repartidor la cierre sin querer.
class BorradorEntrega {
  final String pedidoId;
  final String usuarioId;
  final String? rutaFoto;
  final String recibidoPor;
  final String notas;

  /// `true` mientras la cámara está abierta. Si la app arranca con esta marca
  /// puesta, es que Android la cerró a mitad de la captura.
  final bool capturando;
  final DateTime actualizadoEn;

  const BorradorEntrega({
    required this.pedidoId,
    required this.usuarioId,
    required this.actualizadoEn,
    this.rutaFoto,
    this.recibidoPor = '',
    this.notas = '',
    this.capturando = false,
  });

  /// Al arrancar la app solo se retoma un borrador con foto o con la cámara abierta.
  bool get debeRetomarse => rutaFoto != null || capturando;

  BorradorEntrega copiarCon({
    String? rutaFoto,
    String? recibidoPor,
    String? notas,
    bool? capturando,
  }) {
    return BorradorEntrega(
      pedidoId: pedidoId,
      usuarioId: usuarioId,
      rutaFoto: rutaFoto ?? this.rutaFoto,
      recibidoPor: recibidoPor ?? this.recibidoPor,
      notas: notas ?? this.notas,
      capturando: capturando ?? this.capturando,
      actualizadoEn: DateTime.now(),
    );
  }

  Map<String, dynamic> aJson() => {
    'pedidoId': pedidoId,
    'usuarioId': usuarioId,
    'rutaFoto': rutaFoto,
    'recibidoPor': recibidoPor,
    'notas': notas,
    'capturando': capturando,
    'actualizadoEn': actualizadoEn.toUtc().toIso8601String(),
  };

  static BorradorEntrega? desdeJson(Map<String, dynamic> json) {
    final pedidoId = json['pedidoId'];
    final usuarioId = json['usuarioId'];
    final fecha = DateTime.tryParse('${json['actualizadoEn']}');
    if (pedidoId is! String || usuarioId is! String || fecha == null) {
      return null;
    }
    return BorradorEntrega(
      pedidoId: pedidoId,
      usuarioId: usuarioId,
      rutaFoto: json['rutaFoto'] as String?,
      recibidoPor: (json['recibidoPor'] as String?) ?? '',
      notas: (json['notas'] as String?) ?? '',
      capturando: json['capturando'] == true,
      actualizadoEn: fecha,
    );
  }
}

/// Guarda un único borrador de entrega (el repartidor entrega de a un paquete
/// por vez) y su foto dentro del directorio de documentos de la app.
class AlmacenBorradorEntrega {
  /// Pasado este tiempo el borrador se descarta: la entrega ya no es vigente.
  static const vigencia = Duration(hours: 24);

  final Future<Directory> Function() _directorioBase;

  AlmacenBorradorEntrega({Future<Directory> Function()? directorioBase})
    : _directorioBase = directorioBase ?? getApplicationDocumentsDirectory;

  Future<Directory> _carpeta() async {
    final base = await _directorioBase();
    final carpeta = Directory('${base.path}/borrador_entrega');
    if (!await carpeta.exists()) await carpeta.create(recursive: true);
    return carpeta;
  }

  Future<File> _archivo() async =>
      File('${(await _carpeta()).path}/borrador.json');

  /// Devuelve el borrador vigente, o `null` si no hay, está dañado o venció.
  /// Si se indica [usuarioId], un borrador de otro usuario se descarta.
  Future<BorradorEntrega?> leer({String? usuarioId}) async {
    try {
      final archivo = await _archivo();
      if (!await archivo.exists()) return null;
      final json = jsonDecode(await archivo.readAsString());
      if (json is! Map<String, dynamic>) {
        await limpiar();
        return null;
      }
      final borrador = BorradorEntrega.desdeJson(json);
      final vencido =
          borrador == null ||
          DateTime.now().difference(borrador.actualizadoEn) > vigencia;
      final ajeno =
          borrador != null &&
          usuarioId != null &&
          borrador.usuarioId != usuarioId;
      if (vencido || ajeno) {
        await limpiar();
        return null;
      }
      final ruta = borrador.rutaFoto;
      if (ruta != null && !await File(ruta).exists()) {
        // La foto se perdió (por ejemplo, la borró el sistema): se conserva el
        // resto del formulario y se vuelve a pedir la foto.
        return BorradorEntrega(
          pedidoId: borrador.pedidoId,
          usuarioId: borrador.usuarioId,
          recibidoPor: borrador.recibidoPor,
          notas: borrador.notas,
          capturando: borrador.capturando,
          actualizadoEn: borrador.actualizadoEn,
        );
      }
      return borrador;
    } catch (_) {
      return null;
    }
  }

  Future<void> guardar(BorradorEntrega borrador) async {
    final archivo = await _archivo();
    await archivo.writeAsString(jsonEncode(borrador.aJson()), flush: true);
  }

  /// Copia la foto capturada a la carpeta del borrador (la cámara la deja en
  /// la caché, que el sistema puede vaciar) y devuelve la ruta definitiva.
  Future<String> guardarFoto(String pedidoId, String rutaOrigen) async {
    final carpeta = await _carpeta();
    final marca = DateTime.now().millisecondsSinceEpoch;
    final nombre = 'foto_${pedidoId}_$marca.jpg';
    final destino = '${carpeta.path}/$nombre';
    await File(rutaOrigen).copy(destino);
    await for (final entrada in carpeta.list()) {
      // Se compara por nombre: el separador de la ruta varía según el sistema.
      final nombreEntrada = entrada.uri.pathSegments.last;
      final esFotoVieja =
          entrada is File &&
          nombreEntrada.endsWith('.jpg') &&
          nombreEntrada != nombre;
      if (esFotoVieja) {
        try {
          await entrada.delete();
        } catch (_) {
          /* mejor esfuerzo */
        }
      }
    }
    return destino;
  }

  Future<void> limpiar() async {
    try {
      final carpeta = await _carpeta();
      if (await carpeta.exists()) await carpeta.delete(recursive: true);
    } catch (_) {
      /* mejor esfuerzo */
    }
  }
}

final almacenBorradorEntregaProveedor = Provider<AlmacenBorradorEntrega>((ref) {
  return AlmacenBorradorEntrega();
});

/// Ruta a la que va el repartidor al abrir la app con sesión iniciada: el
/// comprobante de la entrega que dejó a medias, o la lista de recogidas.
Future<String> rutaDeInicio(
  AlmacenBorradorEntrega almacen,
  String usuarioId,
) async {
  final borrador = await almacen.leer(usuarioId: usuarioId);
  if (borrador != null && borrador.debeRetomarse) {
    return '/inicio/entregas/${borrador.pedidoId}/comprobante';
  }
  return '/inicio/recogidas';
}
