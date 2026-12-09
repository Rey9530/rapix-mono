import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';
import 'package:intl/intl.dart';

import '../../datos/modelos/lectura_vineta.dart';
import '../../datos/modelos/local.dart';
import '../../datos/modelos/usuario.dart';
import '../../datos/repositorios/pedidos_repositorio.dart';
import '../../nucleo/almacenamiento/almacenamiento_seguro.dart';
import '../../nucleo/tema/tokens_rapix.dart';
import '../../nucleo/util/fechas.dart';
import '../autenticacion/autenticacion_controlador.dart';
import 'escaneo_vineta/escaneo_vineta.dart';
import 'escaneo_vineta/tarjeta_escanear_vineta.dart';
import 'escaneo_vineta/tutorial_escaneo_vineta.dart';
import 'pedidos_listado_controlador.dart';
import 'selector_local_pedido.dart';

final _regexUrlMapsCorta = RegExp(
  r'^https://maps\.app\.goo\.gl/[A-Za-z0-9_-]+/?(\?.*)?$',
);

/// Hora límite (7:50 am) para aceptar entregas el mismo día.
const _horaCorte = 7;
const _minutoCorte = 50;

/// Fecha mínima de entrega: hoy si aún no son las 7:50 am, mañana si ya pasó.
DateTime _fechaMinimaEntrega() {
  // La hora de corte es del negocio (El Salvador), no la del teléfono.
  final ahora = ahoraNegocio();
  final hoy = DateTime(ahora.year, ahora.month, ahora.day);
  final corte = hoy.add(
    const Duration(hours: _horaCorte, minutes: _minutoCorte),
  );
  final ahoraPared = DateTime(
    ahora.year,
    ahora.month,
    ahora.day,
    ahora.hour,
    ahora.minute,
    ahora.second,
  );
  return ahoraPared.isBefore(corte) ? hoy : hoy.add(const Duration(days: 1));
}

class CrearPedidoPantalla extends ConsumerStatefulWidget {
  const CrearPedidoPantalla({super.key});

  @override
  ConsumerState<CrearPedidoPantalla> createState() =>
      _CrearPedidoPantallaEstado();
}

class _CrearPedidoPantallaEstado extends ConsumerState<CrearPedidoPantalla> {
  final _formulario = GlobalKey<FormState>();
  final _desplazamiento = ScrollController();
  final _nombreCliente = TextEditingController();
  final _telefonoCliente = TextEditingController();
  final _direccionDestino = TextEditingController();
  final _urlMapsDestino = TextEditingController();
  final _descripcion = TextEditingController();
  final _montoContraEntrega = TextEditingController();
  final _notasDestino = TextEditingController();

  String _metodoPago = 'CONTRA_ENTREGA';

  /// Local elegido cuando el vendedor tiene varios (elección obligatoria).
  String? _localId;
  bool _faltaLocal = false;
  XFile? _foto;
  bool _enviando = false;
  final _selectorImagen = ImagePicker();

  DateTime _fechaEntrega = _fechaMinimaEntrega();

  // ─── Escanear viñeta ──────────────────────────────
  bool _escaneando = false;

  /// Campos resaltados tras el escaneo, con el texto de su aviso.
  final _avisosEscaneo = <CampoEscaneado, String>{};

  /// Lo que el escaneo dejó en cada campo: al editarlo, el aviso se quita.
  final _valoresEscaneo = <CampoEscaneado, String>{};
  String? _resumenEscaneo;

  late final _controlesEscaneo = <CampoEscaneado, TextEditingController>{
    CampoEscaneado.nombre: _nombreCliente,
    CampoEscaneado.telefono: _telefonoCliente,
    CampoEscaneado.direccion: _direccionDestino,
    CampoEscaneado.urlMapas: _urlMapsDestino,
    CampoEscaneado.monto: _montoContraEntrega,
    CampoEscaneado.notas: _notasDestino,
  };

  @override
  void initState() {
    super.initState();
    _controlesEscaneo.forEach((campo, control) {
      control.addListener(() => _alEditarCampoEscaneado(campo, control));
    });
  }

  /// En cuanto la persona corrige un campo resaltado, deja de resaltarse.
  void _alEditarCampoEscaneado(
    CampoEscaneado campo,
    TextEditingController control,
  ) {
    if (!_avisosEscaneo.containsKey(campo)) return;
    if (control.text == (_valoresEscaneo[campo] ?? '')) return;
    setState(() => _avisosEscaneo.remove(campo));
  }

  @override
  void dispose() {
    _desplazamiento.dispose();
    _nombreCliente.dispose();
    _telefonoCliente.dispose();
    _direccionDestino.dispose();
    _urlMapsDestino.dispose();
    _descripcion.dispose();
    _montoContraEntrega.dispose();
    _notasDestino.dispose();
    super.dispose();
  }

  Future<ImageSource?> _elegirOrigenImagen() {
    return showModalBottomSheet<ImageSource>(
      context: context,
      backgroundColor: tokens(context).superficie,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 8),
            Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: tokens(context).contorno,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 8),
            ListTile(
              leading: const Icon(Icons.photo_camera_outlined),
              title: const Text('Tomar foto'),
              onTap: () => Navigator.pop(ctx, ImageSource.camera),
            ),
            ListTile(
              leading: const Icon(Icons.photo_library_outlined),
              title: const Text('Elegir de galería'),
              onTap: () => Navigator.pop(ctx, ImageSource.gallery),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _elegirFoto() async {
    final origen = await _elegirOrigenImagen();
    if (origen == null) return;
    try {
      final imagen = await _selectorImagen.pickImage(
        source: origen,
        maxWidth: 1600,
        imageQuality: 80,
      );
      if (imagen != null) {
        setState(() => _foto = imagen);
      }
    } catch (e) {
      if (!mounted) return;
      _mostrarSnack('No se pudo abrir el selector: $e');
    }
  }

  // ─── Escanear viñeta ──────────────────────────────

  Future<void> _verTutorialEscaneo() =>
      TutorialEscaneoVineta.mostrar(context, primeraVez: false);

  Future<void> _escanearVineta() async {
    if (_escaneando || _enviando) return;
    // La primera vez el tutorial es obligatorio: sin terminarlo no se escanea.
    final almacen = ref.read(almacenamientoSeguroProvider);
    if (!await almacen.tutorialEscaneoVinetaVisto()) {
      if (!mounted) return;
      final terminado = await TutorialEscaneoVineta.mostrar(
        context,
        primeraVez: true,
      );
      if (!terminado) return;
      await almacen.marcarTutorialEscaneoVinetaVisto();
    }
    if (!mounted) return;
    final origen = await _elegirOrigenImagen();
    if (origen == null) return;
    final XFile? imagen;
    try {
      // Misma compresión que la foto del paquete.
      imagen = await _selectorImagen.pickImage(
        source: origen,
        maxWidth: 1600,
        maxHeight: 1600,
        imageQuality: 80,
      );
    } catch (_) {
      if (!mounted) return;
      _mostrarSnack(
        'No se pudo abrir la cámara o la galería. Revisa los permisos de Rapix.',
      );
      return;
    }
    if (imagen == null || !mounted) return;

    setState(() => _escaneando = true);
    ExcepcionEscaneoVineta? fallo;
    try {
      final lectura = await ref
          .read(pedidosRepositorioProvider)
          .escanearVineta(imagen);
      if (!mounted) return;
      _aplicarLectura(lectura);
    } on DioException catch (e) {
      fallo = ExcepcionEscaneoVineta.desdeDio(e);
    } catch (_) {
      fallo = const ExcepcionEscaneoVineta(
        TipoFalloEscaneo.servicio,
        'No se pudo escanear la viñeta. Inténtalo de nuevo o llena el pedido '
        'a mano.',
      );
    } finally {
      if (mounted) setState(() => _escaneando = false);
    }
    // Si falla, el formulario queda tal como estaba.
    if (fallo != null && mounted) await _mostrarFalloEscaneo(fallo);
  }

  /// Vuelca la lectura en el formulario. Solo se escribe donde se leyó algo;
  /// lo que la persona ya había escrito y la viñeta no trae, se conserva.
  void _aplicarLectura(LecturaVineta lectura) {
    final avisos = <CampoEscaneado, String>{};
    final valores = <CampoEscaneado, String>{};
    for (final campo in CampoEscaneado.values) {
      final leido = lectura.campo(campo);
      if (leido.tieneValor) {
        valores[campo] = leido.valor!;
      } else if (_controlesEscaneo[campo]!.text.trim().isNotEmpty) {
        continue;
      } else {
        valores[campo] = '';
      }
      final aviso = avisoDeCampo(campo, leido);
      if (aviso != null) avisos[campo] = aviso;
    }
    // Primero el estado y después el texto: así los oyentes de los campos no
    // toman el autollenado por una corrección de la persona.
    setState(() {
      _avisosEscaneo
        ..clear()
        ..addAll(avisos);
      _valoresEscaneo
        ..clear()
        ..addAll(valores);
      if (lectura.montoContraEntrega.tieneValor) {
        _metodoPago = 'CONTRA_ENTREGA';
      }
      _resumenEscaneo = resumenDeEscaneo(avisos.length);
    });
    valores.forEach((campo, valor) {
      if (valor.isNotEmpty) _controlesEscaneo[campo]!.text = valor;
    });
    if (_desplazamiento.hasClients) {
      _desplazamiento.animateTo(
        0,
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOut,
      );
    }
  }

  Future<void> _mostrarFalloEscaneo(ExcepcionEscaneoVineta fallo) async {
    final reintentar = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(fallo.titulo),
        content: Text(fallo.mensaje),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(fallo.sePuedeReintentar ? 'Llenar a mano' : 'Entendido'),
          ),
          if (fallo.sePuedeReintentar)
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Reintentar'),
            ),
        ],
      ),
    );
    if (reintentar == true && mounted) await _escanearVineta();
  }

  Future<void> _pegarLink() async {
    final datos = await Clipboard.getData(Clipboard.kTextPlain);
    final texto = datos?.text?.trim() ?? '';
    if (texto.isEmpty) {
      _mostrarSnack('No hay texto en el portapapeles');
      return;
    }
    setState(() => _urlMapsDestino.text = texto);
    _mostrarSnack('Link pegado');
  }

  void _mostrarProximamente(String funcionalidad) {
    _mostrarSnack('$funcionalidad — próximamente');
  }

  void _mostrarSnack(String texto) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(texto)));
  }

  void _mostrarSnackConAccion(
    String texto,
    String etiquetaAccion,
    VoidCallback alPresionar,
  ) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(texto),
        action: SnackBarAction(label: etiquetaAccion, onPressed: alPresionar),
      ),
    );
  }

  /// Resuelve el contexto del vendedor reintentando si aun esta cargando.
  /// Devuelve null si hubo error de red — el caller debe mostrar snack
  /// de reintentar.
  Future<ContextoVendedor?> _resolverContextoVendedor() async {
    var asincrono = ref.read(contextoVendedorProvider);
    if (asincrono.isLoading) {
      try {
        await ref.read(contextoVendedorProvider.future);
        asincrono = ref.read(contextoVendedorProvider);
      } catch (_) {
        return null;
      }
    }
    return asincrono.value;
  }

  void _limpiarFormulario() {
    _formulario.currentState?.reset();
    _nombreCliente.clear();
    _telefonoCliente.clear();
    _direccionDestino.clear();
    _urlMapsDestino.clear();
    _descripcion.clear();
    _montoContraEntrega.clear();
    _notasDestino.clear();
    setState(() {
      _metodoPago = 'CONTRA_ENTREGA';
      _foto = null;
      _fechaEntrega = _fechaMinimaEntrega();
      _avisosEscaneo.clear();
      _valoresEscaneo.clear();
      _resumenEscaneo = null;
    });
  }

  Future<void> _enviar() async {
    if (!_formulario.currentState!.validate()) return;

    // Revalidar la fecha por si se pasó la hora de corte con la pantalla
    // abierta (p. ej. eligió "hoy" a las 7:45 y envía a las 8:05).
    final minima = _fechaMinimaEntrega();
    if (_fechaEntrega.isBefore(minima)) {
      setState(() => _fechaEntrega = minima);
      _mostrarSnack(
        'Ya pasó la hora límite (7:50 am) para entregas de hoy. '
        'La fecha de entrega se cambió a mañana.',
      );
      return;
    }

    final ctx = await _resolverContextoVendedor();
    if (!mounted) return;
    if (ctx == null) {
      _mostrarSnackConAccion(
        'No pudimos verificar los datos de tu tienda.',
        'Reintentar',
        () => ref.invalidate(contextoVendedorProvider),
      );
      return;
    }
    if (!ctx.tieneUbicacion || ctx.latitud == null || ctx.longitud == null) {
      _mostrarSnack(
        'Tu cuenta no tiene ubicación de tienda. Actualiza tu perfil.',
      );
      return;
    }

    // Con varios locales la elección es obligatoria; con uno se usa ese.
    final localId = resolverLocalDelPedido(ctx.locales, _localId);
    if (requiereElegirLocal(ctx.locales) && localId == null) {
      setState(() => _faltaLocal = true);
      _mostrarSnack('Elige de qué local sale este pedido.');
      // El selector está al inicio del formulario: se lleva al usuario a él.
      if (_desplazamiento.hasClients) {
        _desplazamiento.animateTo(
          0,
          duration: const Duration(milliseconds: 300),
          curve: Curves.easeOut,
        );
      }
      return;
    }
    final nombreLocal = requiereElegirLocal(ctx.locales)
        ? ctx.locales.firstWhere((l) => l.id == localId).nombre
        : null;

    final previewAsync = ref.read(previewCostoEnvioProvider);
    final montoEntrega = _metodoPago == 'CONTRA_ENTREGA'
        ? double.tryParse(_montoContraEntrega.text)
        : null;

    final confirmado = await _mostrarConfirmacion(
      direccion: _direccionDestino.text.trim(),
      metodoPago: _metodoPago,
      monto: montoEntrega ?? 0,
      previewAsync: previewAsync,
      nombreLocal: nombreLocal,
    );
    if (!confirmado) return;
    if (!mounted) return;

    setState(() => _enviando = true);
    try {
      final repo = ref.read(pedidosRepositorioProvider);
      final urlMaps = _urlMapsDestino.text.trim();
      final pedido = await repo.crear(
        CrearPedidoEntrada(
          nombreCliente: _nombreCliente.text.trim(),
          telefonoCliente: _telefonoCliente.text.trim(),
          localId: localId,
          direccionOrigen: ctx.direccion ?? 'Tienda',
          latitudOrigen: ctx.latitud!,
          longitudOrigen: ctx.longitud!,
          direccionDestino: _direccionDestino.text.trim(),
          urlMapasDestino: urlMaps.isEmpty ? null : urlMaps,
          programadoPara: _fechaEntrega,
          metodoPago: _metodoPago,
          descripcionPaquete: _descripcion.text.trim().isEmpty
              ? null
              : _descripcion.text.trim(),
          montoContraEntrega: montoEntrega,
          notasDestino: _notasDestino.text.trim().isEmpty
              ? null
              : _notasDestino.text.trim(),
          foto: _foto,
        ),
      );
      if (!mounted) return;
      ref.invalidate(pedidosListadoProvider);
      _limpiarFormulario();
      context.go('/pedidos/${pedido.id}');
    } on DioException catch (e) {
      if (!mounted) return;
      _mostrarSnack(_mensajeError(e));
    } finally {
      if (mounted) setState(() => _enviando = false);
    }
  }

  /// Sincroniza la cache local del Usuario (flutter_secure_storage) con
  /// el contexto fresco del backend. La fuente de verdad de este flujo
  /// es el endpoint; esto solo mantiene la cache util para otras
  /// pantallas que lean del estado de auth.
  void _sincronizarCacheUsuario(ContextoVendedor ctx) {
    if (!ctx.tieneUbicacion) return;
    final auth = ref.read(autenticacionControladorProvider);
    final usuario = auth.usuario;
    if (usuario == null) return;
    final perfilActual = usuario.perfilVendedor;
    final mismo =
        perfilActual != null &&
        perfilActual.direccion == ctx.direccion &&
        perfilActual.latitud == ctx.latitud &&
        perfilActual.longitud == ctx.longitud &&
        perfilActual.nombreNegocio == ctx.nombreNegocio &&
        perfilActual.urlLogo == ctx.urlLogo;
    if (mismo) return;
    final actualizado = Usuario(
      id: usuario.id,
      email: usuario.email,
      telefono: usuario.telefono,
      nombreCompleto: usuario.nombreCompleto,
      rol: usuario.rol,
      registroCompleto: usuario.registroCompleto,
      estado: usuario.estado,
      urlAvatar: usuario.urlAvatar,
      creadoEn: usuario.creadoEn,
      correoVerificadoEn: usuario.correoVerificadoEn,
      estadisticas: usuario.estadisticas,
      perfilVendedor: PerfilVendedor(
        nombreNegocio: ctx.nombreNegocio,
        rfc: perfilActual?.rfc,
        direccion: ctx.direccion,
        latitud: ctx.latitud,
        longitud: ctx.longitud,
        urlLogo: ctx.urlLogo,
      ),
    );
    ref
        .read(autenticacionControladorProvider.notifier)
        .actualizarUsuario(actualizado);
  }

  Future<bool> _mostrarConfirmacion({
    required String direccion,
    required String metodoPago,
    required double monto,
    required AsyncValue<PreviewCostoEnvio> previewAsync,
    String? nombreLocal,
  }) async {
    final fechaFmt = DateFormat('EEEE d MMM y', 'es').format(_fechaEntrega);
    final filas = <_FilaResumen>[
      if (nombreLocal != null) _FilaResumen('Sale de', nombreLocal),
      _FilaResumen('Cliente', _nombreCliente.text.trim()),
      _FilaResumen('Dirección', direccion.isEmpty ? '—' : direccion),
      _FilaResumen('Fecha de entrega', fechaFmt),
    ];

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('¿Confirmar pedido?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              '¿Estás seguro de que los datos del pedido son correctos?',
            ),
            const SizedBox(height: 14),
            for (final fila in filas) ...[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 110,
                    child: Text(
                      fila.etiqueta,
                      style: GoogleFonts.inter(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: tokens(ctx).tintaSilenciada,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Text(
                      fila.valor,
                      style: GoogleFonts.inter(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: tokens(ctx).tinta,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
            ],
            if (metodoPago == 'CONTRA_ENTREGA') ...[
              const SizedBox(height: 8),
              Container(height: 1, color: tokens(ctx).contorno),
              const SizedBox(height: 12),
              _ResumenCostoEnvio(monto: monto, preview: previewAsync),
            ],
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancelar'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sí, crear pedido'),
          ),
        ],
      ),
    );
    return ok ?? false;
  }

  String _mensajeError(DioException e) {
    final datos = e.response?.data;
    if (datos is Map<String, dynamic>) {
      final codigo = datos['codigo'] as String?;
      final mensaje = datos['mensaje'] ?? datos['message'];
      if (codigo == 'PEDIDO_ZONA_INVALIDA' ||
          codigo == 'PEDIDO_ZONA_INVALIDA_DESTINO') {
        return 'La dirección de destino está fuera de la zona de cobertura';
      }
      if (codigo == 'PEDIDO_URL_MAPAS_INVALIDA') {
        return 'No se pudo leer la ubicación desde la URL de Google Maps. '
            'Verifica el enlace.';
      }
      if (mensaje is String && mensaje.isNotEmpty) return mensaje;
      if (mensaje is List && mensaje.isNotEmpty)
        return mensaje.first.toString();
    }
    return 'No se pudo crear el pedido. Intenta de nuevo.';
  }

  @override
  Widget build(BuildContext context) {
    // Disparar la consulta del contexto del vendedor en paralelo con el
    // preview de costo de envio (que se observa en _BarraInferiorCrear).
    // Ambos providers son autoDispose; watch desde aqui los mantiene
    // vivos durante la vida de la pantalla.
    final locales =
        ref.watch(contextoVendedorProvider).value?.locales ?? const <Local>[];
    // Sincronizar la cache local cuando llega un contexto valido.
    ref.listen<AsyncValue<ContextoVendedor>>(contextoVendedorProvider, (
      _,
      next,
    ) {
      final ctx = next.value;
      if (ctx != null) _sincronizarCacheUsuario(ctx);
    });
    return Scaffold(
      backgroundColor: tokens(context).fondo,
      appBar: AppBar(
        title: const Text('Nuevo pedido'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, size: 22),
          onPressed: () => context.pop(),
        ),
      ),
      body: Stack(
        children: [
          _cuerpoFormulario(locales),
          if (_escaneando) const CapaLeyendoVineta(),
        ],
      ),
      bottomNavigationBar: _BarraInferiorCrear(
        cargando: _enviando,
        alPresionar: _enviando || _escaneando ? null : _enviar,
        metodoPago: _metodoPago,
        controladorMonto: _montoContraEntrega,
      ),
    );
  }

  Widget _cuerpoFormulario(List<Local> locales) {
    return SafeArea(
        bottom: false,
        child: Form(
          key: _formulario,
          child: SingleChildScrollView(
            controller: _desplazamiento,
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TarjetaEscanearVineta(
                  alEscanear: _escaneando || _enviando ? null : _escanearVineta,
                  alVerTutorial: _verTutorialEscaneo,
                  resumen: _resumenEscaneo,
                  porRevisar: _avisosEscaneo.length,
                ),
                SelectorLocalPedido(
                  locales: locales,
                  seleccionado: resolverLocalDelPedido(locales, _localId),
                  mostrarError: _faltaLocal,
                  alCambiar: (id) => setState(() {
                    _localId = id;
                    _faltaLocal = false;
                  }),
                ),
                _SeccionNumerada(
                  numero: '1',
                  titulo: 'CLIENTE',
                  hijos: [
                    _CampoFormulario(
                      etiqueta: 'NOMBRE COMPLETO',
                      icono: Icons.person_outline,
                      controlador: _nombreCliente,
                      aviso: _avisosEscaneo[CampoEscaneado.nombre],
                      capitalizacion: TextCapitalization.words,
                      validador: (v) =>
                          (v == null || v.trim().isEmpty) ? 'Requerido' : null,
                    ),
                    _CampoFormulario(
                      etiqueta: 'TELÉFONO',
                      icono: Icons.phone_outlined,
                      controlador: _telefonoCliente,
                      aviso: _avisosEscaneo[CampoEscaneado.telefono],
                      teclado: TextInputType.phone,
                      hint: '70001234',
                      ultimo: true,
                      validador: (v) {
                        final t = v?.trim() ?? '';
                        if (!RegExp(r'^[267][0-9]{7}$').hasMatch(t)) {
                          return 'Debe tener 8 dígitos y empezar con 2, 6 o 7';
                        }
                        return null;
                      },
                    ),
                  ],
                ),
                _SeccionNumerada(
                  numero: '2',
                  titulo: 'DESTINO',
                  hijos: [
                    _CampoFormulario(
                      etiqueta: 'DIRECCIÓN',
                      icono: Icons.place_outlined,
                      controlador: _direccionDestino,
                      aviso: _avisosEscaneo[CampoEscaneado.direccion],
                      multilinea: true,
                      hint: 'Calle, colonia, referencias',
                      validador: (v) =>
                          (v == null || v.trim().isEmpty) ? 'Requerido' : null,
                    ),
                    // _BarraChipsAccion(
                    //   chips: [
                    //     _ChipAccion(
                    //       icono: Icons.content_paste_outlined,
                    //       etiqueta: 'Pegar link',
                    //       alPresionar: _pegarLink,
                    //     ),
                    //     _ChipAccion(
                    //       icono: Icons.my_location,
                    //       etiqueta: 'Mi ubicación',
                    //       alPresionar: () =>
                    //           _mostrarProximamente('Selección por GPS'),
                    //     ),
                    //   ],
                    // ),
                    _CampoFormulario(
                      etiqueta: 'URL DE GOOGLE MAPS (OPCIONAL)',
                      icono: Icons.link,
                      controlador: _urlMapsDestino,
                      aviso: _avisosEscaneo[CampoEscaneado.urlMapas],
                      teclado: TextInputType.url,
                      hint: 'https://maps.app.goo.gl/...',
                      ayuda:
                          'Pega aquí la ubicación exacta del cliente compartida '
                          'desde Google Maps para mejorar la precisión de la entrega.',
                      validador: (v) {
                        final t = v?.trim() ?? '';
                        if (t.isEmpty) return null;
                        if (!_regexUrlMapsCorta.hasMatch(t)) {
                          return 'URL inválida. Comparte el sitio desde Google '
                              'Maps y pega el enlace corto';
                        }
                        return null;
                      },
                    ),
                    _CampoFormulario(
                      etiqueta: 'NOTAS PARA EL REPARTIDOR',
                      icono: Icons.sticky_note_2_outlined,
                      controlador: _notasDestino,
                      aviso: _avisosEscaneo[CampoEscaneado.notas],
                      multilinea: true,
                      hint: 'Opcional · Portón verde, tocar timbre 2 veces…',
                      ultimo: true,
                    ),
                    _FilaFechaEntrega(
                      fecha: _fechaEntrega,
                      alElegir: (nueva) =>
                          setState(() => _fechaEntrega = nueva),
                    ),
                  ],
                ),
                _SeccionNumerada(
                  numero: '3',
                  titulo: 'PAQUETE',
                  hijos: [
                    _FilaFoto(
                      foto: _foto,
                      alPresionar: _elegirFoto,
                      alQuitar: () => setState(() => _foto = null),
                    ),
                    _CampoFormulario(
                      etiqueta: 'DESCRIPCIÓN',
                      icono: Icons.inventory_2_outlined,
                      controlador: _descripcion,
                      hint: 'Opcional · ¿Qué contiene el paquete?',
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _EtiquetaSeccion('MÉTODO DE PAGO'),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: _OpcionPago(
                                  etiqueta: 'Contra entrega',
                                  icono: Icons.payments_outlined,
                                  seleccionado: _metodoPago == 'CONTRA_ENTREGA',
                                  alPresionar: () => setState(
                                    () => _metodoPago = 'CONTRA_ENTREGA',
                                  ),
                                ),
                              ),
                              const SizedBox(width: 6),
                              Expanded(
                                child: _OpcionPago(
                                  etiqueta: 'Prepagado',
                                  icono: Icons.credit_card,
                                  seleccionado: _metodoPago == 'PREPAGADO',
                                  alPresionar: () =>
                                      setState(() => _metodoPago = 'PREPAGADO'),
                                ),
                              ),
                            ],
                          ),
                          if (_metodoPago == 'CONTRA_ENTREGA') ...[
                            const SizedBox(height: 14),
                            _EtiquetaSeccion('MONTO A COBRAR'),
                            const SizedBox(height: 6),
                            _CampoMonto(
                              controlador: _montoContraEntrega,
                              aviso: _avisosEscaneo[CampoEscaneado.monto],
                              validador: (v) {
                                if (_metodoPago != 'CONTRA_ENTREGA') {
                                  return null;
                                }
                                final monto = double.tryParse(v ?? '');
                                if (monto == null || monto <= 0) {
                                  return 'Monto inválido';
                                }
                                return null;
                              },
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
    );
  }
}

class _SeccionNumerada extends StatelessWidget {
  const _SeccionNumerada({
    required this.numero,
    required this.titulo,
    required this.hijos,
  });

  final String numero;
  final String titulo;
  final List<Widget> hijos;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 0, 4, 10),
            child: Row(
              children: [
                Container(
                  width: 22,
                  height: 22,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: tokens(context).verdeSuave,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    numero,
                    style: GoogleFonts.inter(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: TokensRapix.verdeOscuro,
                      height: 1,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  titulo,
                  style: GoogleFonts.inter(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: tokens(context).tinta,
                    letterSpacing: 0.5,
                  ),
                ),
              ],
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: tokens(context).superficie,
              borderRadius: BorderRadius.circular(TokensRapix.radioLg),
              border: Border.all(color: tokens(context).contorno),
            ),
            clipBehavior: Clip.antiAlias,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: hijos,
            ),
          ),
        ],
      ),
    );
  }
}

class _CampoFormulario extends StatelessWidget {
  const _CampoFormulario({
    required this.etiqueta,
    required this.icono,
    required this.controlador,
    this.teclado,
    this.hint,
    this.ayuda,
    this.aviso,
    this.multilinea = false,
    this.capitalizacion,
    this.validador,
    this.ultimo = false,
  });

  final String etiqueta;
  final IconData icono;
  final TextEditingController controlador;
  final TextInputType? teclado;
  final String? hint;
  final String? ayuda;

  /// Aviso del escaneo de viñeta: resalta el campo en ámbar.
  final String? aviso;
  final bool multilinea;
  final TextCapitalization? capitalizacion;
  final String? Function(String?)? validador;
  final bool ultimo;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: aviso == null ? null : TokensRapix.ambar.withValues(alpha: 0.16),
        border: ultimo
            ? null
            : Border(bottom: BorderSide(color: tokens(context).contornoSuave)),
      ),
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 18),
            child: Icon(
              icono,
              size: 18,
              color: tokens(context).tintaSilenciada,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  etiqueta,
                  style: GoogleFonts.inter(
                    fontSize: 11,
                    fontWeight: FontWeight.w600,
                    color: tokens(context).tintaSilenciada,
                    letterSpacing: 0.4,
                  ),
                ),
                const SizedBox(height: 3),
                TextFormField(
                  controller: controlador,
                  keyboardType: teclado,
                  textCapitalization: capitalizacion ?? TextCapitalization.none,
                  maxLines: multilinea ? 3 : 1,
                  minLines: multilinea ? 1 : 1,
                  validator: validador,
                  style: GoogleFonts.inter(
                    fontSize: 15,
                    fontWeight: FontWeight.w500,
                    color: tokens(context).tinta,
                    height: 1.3,
                  ),
                  decoration: InputDecoration(
                    hintText: hint,
                    hintStyle: GoogleFonts.inter(
                      fontSize: 15,
                      fontWeight: FontWeight.w400,
                      color: tokens(context).tintaSuave,
                    ),
                    border: InputBorder.none,
                    enabledBorder: InputBorder.none,
                    focusedBorder: InputBorder.none,
                    errorBorder: InputBorder.none,
                    focusedErrorBorder: InputBorder.none,
                    isDense: true,
                    contentPadding: EdgeInsets.zero,
                    filled: false,
                    errorStyle: GoogleFonts.inter(
                      fontSize: 11,
                      color: TokensRapix.peligro,
                    ),
                  ),
                ),
                if (aviso != null) ...[
                  const SizedBox(height: 4),
                  AvisoDeCampoEscaneado(texto: aviso!),
                ],
                if (ayuda != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    ayuda!,
                    style: GoogleFonts.inter(
                      fontSize: 11,
                      fontWeight: FontWeight.w400,
                      color: tokens(context).tintaSilenciada,
                      height: 1.35,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _FilaFechaEntrega extends StatelessWidget {
  const _FilaFechaEntrega({required this.fecha, required this.alElegir});

  final DateTime fecha;
  final void Function(DateTime) alElegir;

  @override
  Widget build(BuildContext context) {
    final etiqueta = DateFormat('EEEE d MMM y', 'es').format(fecha);
    return InkWell(
      onTap: () async {
        final minima = _fechaMinimaEntrega();
        final seleccionada = await showDatePicker(
          context: context,
          initialDate: fecha.isBefore(minima) ? minima : fecha,
          firstDate: minima,
          lastDate: minima.add(const Duration(days: 365)),
          locale: const Locale('es'),
        );
        if (seleccionada != null) alElegir(seleccionada);
      },
      child: Container(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: tokens(context).contornoSuave)),
        ),
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Icon(
                Icons.event,
                size: 18,
                color: tokens(context).tintaSilenciada,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'FECHA DE ENTREGA',
                    style: GoogleFonts.inter(
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      color: tokens(context).tintaSilenciada,
                      letterSpacing: 0.5,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    etiqueta,
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      color: tokens(context).tinta,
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

class _BarraChipsAccion extends StatelessWidget {
  const _BarraChipsAccion({required this.chips});

  final List<Widget> chips;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: tokens(context).contornoSuave),
        ),
      ),
      padding: const EdgeInsets.fromLTRB(14, 8, 14, 12),
      child: Wrap(spacing: 6, runSpacing: 6, children: chips),
    );
  }
}

class _ChipAccion extends StatelessWidget {
  const _ChipAccion({
    required this.icono,
    required this.etiqueta,
    required this.alPresionar,
  });

  final IconData icono;
  final String etiqueta;
  final VoidCallback alPresionar;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: alPresionar,
      borderRadius: BorderRadius.circular(TokensRapix.radioPill),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: tokens(context).superficieAlt,
          borderRadius: BorderRadius.circular(TokensRapix.radioPill),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icono, size: 13, color: tokens(context).tinta),
            const SizedBox(width: 6),
            Text(
              etiqueta,
              style: GoogleFonts.inter(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: tokens(context).tinta,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FilaFoto extends StatelessWidget {
  const _FilaFoto({
    required this.foto,
    required this.alPresionar,
    required this.alQuitar,
  });

  final XFile? foto;
  final VoidCallback alPresionar;
  final VoidCallback alQuitar;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: alPresionar,
      child: Container(
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(color: tokens(context).contornoSuave),
          ),
        ),
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: tokens(context).superficieHundida,
                borderRadius: BorderRadius.circular(TokensRapix.radioMd),
                image: foto != null
                    ? DecorationImage(
                        image: FileImage(File(foto!.path)),
                        fit: BoxFit.cover,
                      )
                    : null,
              ),
              child: foto == null
                  ? Icon(
                      Icons.photo_camera_outlined,
                      size: 20,
                      color: tokens(context).tintaSilenciada,
                    )
                  : null,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Foto del paquete',
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: tokens(context).tinta,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    foto == null
                        ? 'Opcional · Cámara o galería'
                        : 'Toca para reemplazar',
                    style: GoogleFonts.inter(
                      fontSize: 12,
                      color: tokens(context).tintaSilenciada,
                    ),
                  ),
                ],
              ),
            ),
            if (foto != null)
              IconButton(
                tooltip: 'Quitar foto',
                onPressed: alQuitar,
                icon: const Icon(Icons.close, size: 18),
                color: tokens(context).tintaSilenciada,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
              )
            else
              Icon(
                Icons.chevron_right,
                size: 18,
                color: tokens(context).tintaSuave,
              ),
          ],
        ),
      ),
    );
  }
}

class _EtiquetaSeccion extends StatelessWidget {
  const _EtiquetaSeccion(this.texto);

  final String texto;

  @override
  Widget build(BuildContext context) {
    return Text(
      texto,
      style: GoogleFonts.inter(
        fontSize: 11,
        fontWeight: FontWeight.w600,
        color: tokens(context).tintaSilenciada,
        letterSpacing: 0.4,
      ),
    );
  }
}

class _OpcionPago extends StatelessWidget {
  const _OpcionPago({
    required this.etiqueta,
    required this.icono,
    required this.seleccionado,
    required this.alPresionar,
  });

  final String etiqueta;
  final IconData icono;
  final bool seleccionado;
  final VoidCallback alPresionar;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: alPresionar,
      borderRadius: BorderRadius.circular(TokensRapix.radioMd),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: seleccionado
              ? tokens(context).verdeSuave
              : tokens(context).superficie,
          borderRadius: BorderRadius.circular(TokensRapix.radioMd),
          border: Border.all(
            color: seleccionado ? TokensRapix.verde : tokens(context).contorno,
            width: seleccionado ? 1.5 : 1,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              icono,
              size: 20,
              color: seleccionado
                  ? TokensRapix.verdeOscuro
                  : tokens(context).tintaSilenciada,
            ),
            const SizedBox(height: 4),
            Text(
              etiqueta,
              style: GoogleFonts.inter(
                fontSize: 12,
                fontWeight: seleccionado ? FontWeight.w700 : FontWeight.w600,
                color: seleccionado
                    ? TokensRapix.verdeOscuro
                    : tokens(context).tintaSilenciada,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CampoMonto extends StatelessWidget {
  const _CampoMonto({
    required this.controlador,
    required this.validador,
    this.aviso,
  });

  final TextEditingController controlador;
  final String? Function(String?)? validador;

  /// Aviso del escaneo de viñeta: resalta el monto en ámbar.
  final String? aviso;

  @override
  Widget build(BuildContext context) {
    final campo = _campo(context);
    if (aviso == null) return campo;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        campo,
        const SizedBox(height: 6),
        AvisoDeCampoEscaneado(texto: aviso!),
      ],
    );
  }

  Widget _campo(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: aviso == null
            ? tokens(context).superficieAlt
            : TokensRapix.ambar.withValues(alpha: 0.16),
        borderRadius: BorderRadius.circular(TokensRapix.radioMd),
        border: aviso == null ? null : Border.all(color: TokensRapix.ambar),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        children: [
          Text(
            r'$',
            style: GoogleFonts.inter(
              fontSize: 18,
              fontWeight: FontWeight.w600,
              color: tokens(context).tintaSilenciada,
            ),
          ),
          const SizedBox(width: 4),
          Expanded(
            child: TextFormField(
              controller: controlador,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              validator: validador,
              style: GoogleFonts.inter(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                color: tokens(context).tinta,
                letterSpacing: -0.5,
                height: 1.1,
              ),
              decoration: InputDecoration(
                hintText: '0.00',
                hintStyle: GoogleFonts.inter(
                  fontSize: 22,
                  fontWeight: FontWeight.w700,
                  color: tokens(context).tintaSuave,
                  letterSpacing: -0.5,
                ),
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
                errorBorder: InputBorder.none,
                focusedErrorBorder: InputBorder.none,
                isDense: true,
                contentPadding: EdgeInsets.zero,
                filled: false,
                errorStyle: GoogleFonts.inter(
                  fontSize: 11,
                  color: TokensRapix.peligro,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _BarraInferiorCrear extends ConsumerWidget {
  const _BarraInferiorCrear({
    required this.cargando,
    required this.alPresionar,
    required this.metodoPago,
    required this.controladorMonto,
  });

  final bool cargando;
  final VoidCallback? alPresionar;
  final String metodoPago;
  final TextEditingController controladorMonto;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final preview = ref.watch(previewCostoEnvioProvider);
    return Container(
      decoration: BoxDecoration(
        color: tokens(context).superficie,
        border: Border(top: BorderSide(color: tokens(context).contorno)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (metodoPago == 'CONTRA_ENTREGA') ...[
                ValueListenableBuilder<TextEditingValue>(
                  valueListenable: controladorMonto,
                  builder: (context, valor, _) {
                    final monto = double.tryParse(valor.text) ?? 0;
                    return _ResumenCostoEnvio(monto: monto, preview: preview);
                  },
                ),
                const SizedBox(height: 12),
              ],
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: alPresionar,
                  style: FilledButton.styleFrom(
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    minimumSize: Size.zero,
                  ),
                  child: cargando
                      ? const SizedBox(
                          height: 20,
                          width: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Text('Crear pedido'),
                            SizedBox(width: 6),
                            Icon(Icons.chevron_right, size: 18),
                          ],
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ResumenCostoEnvio extends StatelessWidget {
  const _ResumenCostoEnvio({required this.monto, required this.preview});

  final double monto;
  final AsyncValue<PreviewCostoEnvio> preview;

  @override
  Widget build(BuildContext context) {
    final formato = NumberFormat.currency(
      locale: 'es',
      symbol: r'$',
      decimalDigits: 2,
    );
    final datosPreview = preview.value;
    final envioAplica = datosPreview?.debeMostrarse ?? false;
    final cargandoEnvio = preview.isLoading;
    final errorEnvio = preview.hasError;
    final costoEnvio = envioAplica ? datosPreview!.costoEnvio : 0.0;

    // El repartidor cobra al destinatario solo el monto contra entrega (es
    // lo que registra el backend y lo que se deposita al vendedor). El envío
    // lo paga el vendedor al recoger: por eso no se suman en un «total».
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _FilaResumenCosto(
          etiqueta: 'Cobramos a tu cliente',
          valor: formato.format(monto),
          esTotal: true,
        ),
        if (envioAplica || cargandoEnvio || errorEnvio) ...[
          const SizedBox(height: 8),
          Container(height: 1, color: tokens(context).contorno),
          const SizedBox(height: 8),
          _FilaResumenCosto(
            etiqueta: 'Envío (lo pagas tú)',
            valor: cargandoEnvio
                ? 'Calculando…'
                : errorEnvio
                ? 'No disponible'
                : formato.format(costoEnvio),
            silenciado: cargandoEnvio || errorEnvio,
          ),
        ],
        if (envioAplica) ...[
          const SizedBox(height: 10),
          const _NotaEnvioAlRecoger(),
        ],
      ],
    );
  }
}

class _FilaResumenCosto extends StatelessWidget {
  const _FilaResumenCosto({
    required this.etiqueta,
    required this.valor,
    this.esTotal = false,
    this.silenciado = false,
  });

  final String etiqueta;
  final String valor;
  final bool esTotal;
  final bool silenciado;

  @override
  Widget build(BuildContext context) {
    final colorTinta = silenciado
        ? tokens(context).tintaSilenciada
        : tokens(context).tinta;
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          etiqueta,
          style: GoogleFonts.inter(
            fontSize: esTotal ? 13 : 12,
            fontWeight: esTotal ? FontWeight.w600 : FontWeight.w500,
            color: esTotal
                ? tokens(context).tinta
                : tokens(context).tintaSilenciada,
          ),
        ),
        Text(
          valor,
          style: GoogleFonts.inter(
            fontSize: esTotal ? 20 : 14,
            fontWeight: esTotal ? FontWeight.w700 : FontWeight.w600,
            color: colorTinta,
            letterSpacing: esTotal ? -0.3 : 0,
          ),
        ),
      ],
    );
  }
}

class _NotaEnvioAlRecoger extends StatelessWidget {
  const _NotaEnvioAlRecoger();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: TokensRapix.ambar.withValues(alpha: 0.12),
        border: Border.all(color: TokensRapix.ambar.withValues(alpha: 0.5)),
        borderRadius: BorderRadius.circular(TokensRapix.radioMd),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.info_outline, size: 16, color: TokensRapix.ambar),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'El envío se lo pagas al repartidor cuando recoge el paquete. '
              'No se le cobra a tu cliente: si quieres que lo pague él, '
              'súmalo al monto a cobrar.',
              style: GoogleFonts.inter(
                fontSize: 11,
                fontWeight: FontWeight.w500,
                color: tokens(context).tinta,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _FilaResumen {
  const _FilaResumen(this.etiqueta, this.valor);
  final String etiqueta;
  final String valor;
}
