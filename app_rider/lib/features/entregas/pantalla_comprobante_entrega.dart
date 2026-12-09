import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:signature/signature.dart';

import '../../core/network/excepciones_api.dart';
import '../../core/proveedores_globales.dart';
import '../../widgets/boton_con_carga.dart';
import '../autenticacion/controlador_autenticacion.dart';
import '../recogidas/proveedor_recogidas.dart';
import 'borrador_entrega.dart';
import 'proveedor_entregas.dart';

class PantallaComprobanteEntrega extends ConsumerStatefulWidget {
  final String pedidoId;
  const PantallaComprobanteEntrega({super.key, required this.pedidoId});

  @override
  ConsumerState<PantallaComprobanteEntrega> createState() =>
      _PantallaComprobanteEntregaEstado();
}

class _PantallaComprobanteEntregaEstado
    extends ConsumerState<PantallaComprobanteEntrega> {
  final _ctrlRecibido = TextEditingController();
  final _ctrlNotas = TextEditingController();
  final _ctrlFirma = SignatureController(
    penStrokeWidth: 3,
    penColor: Colors.black,
    exportBackgroundColor: Colors.white,
  );

  /// Lado mayor de la foto que se sube. Una foto de cámara completa pesa
  /// varios MB; a 1600 px y calidad 80 queda en unos cientos de KB.
  static const double _ladoMaximoFoto = 1600;
  static const int _calidadFoto = 80;

  File? _foto;
  bool _enviando = false;
  bool _restaurando = true;
  Timer? _guardadoPendiente;

  AlmacenBorradorEntrega get _almacen =>
      ref.read(almacenBorradorEntregaProveedor);

  String get _usuarioId =>
      ref.read(controladorAutenticacionProveedor).valueOrNull?.id ?? '';

  @override
  void initState() {
    super.initState();
    _ctrlRecibido.addListener(_programarGuardado);
    _ctrlNotas.addListener(_programarGuardado);
    unawaited(_restaurar());
  }

  @override
  void dispose() {
    _guardadoPendiente?.cancel();
    _ctrlRecibido.dispose();
    _ctrlNotas.dispose();
    _ctrlFirma.dispose();
    super.dispose();
  }

  /// Recupera la entrega que quedó a medias: los campos y la foto guardados en
  /// disco y, si Android cerró la app con la cámara abierta, la foto que la
  /// cámara alcanzó a tomar.
  Future<void> _restaurar() async {
    String? rutaFoto;
    var fotoRecuperada = false;
    try {
      final borrador = await _almacen.leer(usuarioId: _usuarioId);
      final esDeEstePedido =
          borrador != null && borrador.pedidoId == widget.pedidoId;
      if (esDeEstePedido) {
        _ctrlRecibido.text = borrador.recibidoPor;
        _ctrlNotas.text = borrador.notas;
        rutaFoto = borrador.rutaFoto;
      }
      if (esDeEstePedido && borrador.capturando && Platform.isAndroid) {
        final perdida = await ImagePicker().retrieveLostData();
        final archivo = perdida.file;
        if (!perdida.isEmpty && archivo != null) {
          rutaFoto = await _almacen.guardarFoto(widget.pedidoId, archivo.path);
          fotoRecuperada = true;
        }
      }
    } catch (_) {
      // Sin borrador utilizable: la pantalla arranca vacía.
    }
    if (!mounted) return;
    setState(() {
      _foto = rutaFoto == null ? null : File(rutaFoto);
      _restaurando = false;
    });
    await _guardarBorrador(capturando: false);
    if (fotoRecuperada && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Recuperamos la foto que acababas de tomar.'),
        ),
      );
    }
  }

  void _programarGuardado() {
    if (_restaurando) return;
    _guardadoPendiente?.cancel();
    _guardadoPendiente = Timer(
      const Duration(milliseconds: 500),
      () => unawaited(_guardarBorrador()),
    );
  }

  Future<void> _guardarBorrador({bool capturando = false}) async {
    try {
      await _almacen.guardar(
        BorradorEntrega(
          pedidoId: widget.pedidoId,
          usuarioId: _usuarioId,
          rutaFoto: _foto?.path,
          recibidoPor: _ctrlRecibido.text,
          notas: _ctrlNotas.text,
          capturando: capturando,
          actualizadoEn: DateTime.now(),
        ),
      );
    } catch (_) {
      // Sin espacio o sin permisos de escritura: la entrega sigue funcionando,
      // solo que no sobreviviría a un cierre de la app.
    }
  }

  Future<void> _capturarFoto() async {
    final messenger = ScaffoldMessenger.of(context);
    // Se deja constancia en disco ANTES de abrir la cámara: si Android cierra
    // la app mientras la cámara está delante, al volver se retoma esta entrega.
    _guardadoPendiente?.cancel();
    await _guardarBorrador(capturando: true);
    try {
      final imagen = await ImagePicker().pickImage(
        source: ImageSource.camera,
        maxWidth: _ladoMaximoFoto,
        maxHeight: _ladoMaximoFoto,
        imageQuality: _calidadFoto,
        requestFullMetadata: false,
      );
      if (imagen != null) {
        final ruta = await _almacen.guardarFoto(widget.pedidoId, imagen.path);
        if (mounted) setState(() => _foto = File(ruta));
      }
    } on PlatformException catch (e) {
      _avisarErrorCamara(messenger, e);
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(
          content: Text('No se pudo guardar la foto. Intenta de nuevo.'),
          backgroundColor: Colors.red,
        ),
      );
    } finally {
      await _guardarBorrador(capturando: false);
    }
  }

  void _avisarErrorCamara(
    ScaffoldMessengerState messenger,
    PlatformException error,
  ) {
    final sinPermiso = error.code.contains('access_denied');
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          sinPermiso
              ? 'Rapix necesita permiso para usar la cámara.'
              : 'No se pudo abrir la cámara. Intenta de nuevo.',
        ),
        backgroundColor: Colors.red,
        duration: const Duration(seconds: 6),
        action: sinPermiso
            ? SnackBarAction(
                label: 'Abrir ajustes',
                textColor: Colors.white,
                onPressed: () => unawaited(openAppSettings()),
              )
            : null,
      ),
    );
  }

  Future<void> _descartar() async {
    final confirmar = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('¿Descartar esta entrega?'),
        content: const Text(
          'Se borrarán la foto y los datos que llevas. El paquete seguirá '
          'pendiente de entrega.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Seguir aquí'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Descartar'),
          ),
        ],
      ),
    );
    if (confirmar != true) return;
    _guardadoPendiente?.cancel();
    await _almacen.limpiar();
    if (mounted) context.go('/inicio/entregas/${widget.pedidoId}');
  }

  Future<void> _enviar() async {
    final foto = _foto;
    if (foto == null || _enviando) return;
    setState(() => _enviando = true);

    final messenger = ScaffoldMessenger.of(context);
    final repo = ref.read(pedidosRepositorioProveedor);

    try {
      if (!await foto.exists()) {
        if (mounted) setState(() => _foto = null);
        throw const ExcepcionApi(
          'La foto ya no está disponible. Vuelve a tomarla.',
        );
      }

      File? archivoFirma;
      if (_ctrlFirma.isNotEmpty) {
        final Uint8List? bytes = await _ctrlFirma.toPngBytes();
        if (bytes != null) {
          final dir = await getTemporaryDirectory();
          final ruta = '${dir.path}/firma_${widget.pedidoId}.png';
          archivoFirma = await File(ruta).writeAsBytes(bytes);
        }
      }

      Position? pos;
      try {
        pos = await Geolocator.getCurrentPosition(
          locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.high,
            timeLimit: Duration(seconds: 8),
          ),
        );
      } catch (_) {
        /* sin geo */
      }

      await repo.entregar(
        id: widget.pedidoId,
        foto: foto,
        firma: archivoFirma,
        recibidoPor: _ctrlRecibido.text.trim().isEmpty
            ? null
            : _ctrlRecibido.text.trim(),
        notas: _ctrlNotas.text.trim().isEmpty ? null : _ctrlNotas.text.trim(),
        lat: pos?.latitude,
        lng: pos?.longitude,
      );
      _guardadoPendiente?.cancel();
      await _almacen.limpiar();
      ref.invalidate(entregasPendientesProveedor);
      ref.invalidate(pedidoPorIdProveedor(widget.pedidoId));
      messenger.showSnackBar(
        const SnackBar(
          content: Text('¡Entrega confirmada!'),
          backgroundColor: Colors.green,
        ),
      );
      if (mounted) context.go('/inicio/entregas');
    } on ExcepcionApi catch (e) {
      messenger.showSnackBar(
        SnackBar(content: Text(e.mensaje), backgroundColor: Colors.red),
      );
    } catch (_) {
      messenger.showSnackBar(
        const SnackBar(
          content: Text(
            'No se pudo confirmar la entrega. Tu foto sigue guardada: '
            'intenta de nuevo.',
          ),
          backgroundColor: Colors.red,
        ),
      );
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_restaurando) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    // Mientras se sube la foto no se puede salir: evita dejar el envío a medias.
    return PopScope(
      canPop: !_enviando,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Comprobante de entrega'),
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: _enviando
                ? null
                : () => context.go('/inicio/entregas/${widget.pedidoId}'),
          ),
          actions: [
            IconButton(
              tooltip: 'Descartar entrega',
              icon: const Icon(Icons.delete_outline),
              onPressed: _enviando ? null : _descartar,
            ),
          ],
        ),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _seccionFoto(),
            const SizedBox(height: 16),
            _seccionFirma(),
            const SizedBox(height: 16),
            TextField(
              controller: _ctrlRecibido,
              decoration: const InputDecoration(
                labelText: 'Recibido por',
                hintText: 'Nombre de quien recibe',
              ),
              maxLength: 120,
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _ctrlNotas,
              decoration: const InputDecoration(labelText: 'Notas (opcional)'),
              maxLines: 3,
              maxLength: 240,
            ),
            const SizedBox(height: 24),
            FilledButton.icon(
              onPressed: (_foto != null && !_enviando) ? _enviar : null,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              icon: _enviando
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.check_circle),
              label: Text(_enviando ? 'Enviando…' : 'Confirmar entrega'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _seccionFoto() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Foto del paquete entregado',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            const Text('Requerida'),
            const SizedBox(height: 12),
            if (_foto != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.file(
                  _foto!,
                  height: 200,
                  fit: BoxFit.cover,
                  // Decodificar a tamaño de miniatura: ahorra memoria en
                  // teléfonos modestos.
                  cacheHeight: 600,
                  errorBuilder: (_, _, _) => const SizedBox(
                    height: 200,
                    child: Center(child: Icon(Icons.broken_image, size: 48)),
                  ),
                ),
              )
            else
              Container(
                height: 200,
                decoration: BoxDecoration(
                  color: Colors.grey.shade200,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Center(
                  child: Icon(Icons.photo, size: 48, color: Colors.grey),
                ),
              ),
            const SizedBox(height: 12),
            BotonConCarga(
              variante: VarianteBoton.tonal,
              onPressed: _capturarFoto,
              icono: const Icon(Icons.camera_alt),
              etiqueta: Text(
                _foto == null ? 'Capturar foto' : 'Reemplazar foto',
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _seccionFirma() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Firma del receptor',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            const Text('Opcional'),
            const SizedBox(height: 12),
            Container(
              decoration: BoxDecoration(
                border: Border.all(color: Colors.grey),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Signature(
                controller: _ctrlFirma,
                height: 180,
                backgroundColor: Colors.white,
              ),
            ),
            const SizedBox(height: 8),
            TextButton.icon(
              onPressed: () => _ctrlFirma.clear(),
              icon: const Icon(Icons.refresh),
              label: const Text('Limpiar firma'),
            ),
          ],
        ),
      ),
    );
  }
}
