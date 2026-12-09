import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:mapbox_maps_flutter/mapbox_maps_flutter.dart' as mb;

import '../../../datos/modelos/local.dart';
import '../../../datos/repositorios/locales_repositorio.dart';
import '../../../nucleo/tema/tokens_rapix.dart';
import 'locales_controlador.dart';

/// Alta o edición de un local. La ubicación se elige en el mapa y el backend
/// valida que esté dentro de la zona de cobertura.
class FormularioLocalPantalla extends ConsumerStatefulWidget {
  const FormularioLocalPantalla({super.key, this.localId});

  /// `null` para crear; el id del local para editarlo.
  final String? localId;

  bool get esEdicion => localId != null;

  @override
  ConsumerState<FormularioLocalPantalla> createState() =>
      _FormularioLocalPantallaEstado();
}

class _FormularioLocalPantallaEstado
    extends ConsumerState<FormularioLocalPantalla> {
  final _formulario = GlobalKey<FormState>();
  final _nombre = TextEditingController();
  final _direccion = TextEditingController();
  double? _latitud;
  double? _longitud;
  bool _esPrincipal = false;
  bool _yaEraPrincipal = false;
  bool _ubicacionCambiada = false;
  bool _faltaUbicacion = false;
  bool _precargado = false;
  bool _guardando = false;

  @override
  void dispose() {
    _nombre.dispose();
    _direccion.dispose();
    super.dispose();
  }

  void _precargar(Local local) {
    if (_precargado) return;
    _precargado = true;
    _nombre.text = local.nombre;
    _direccion.text = local.direccion;
    _latitud = local.latitud;
    _longitud = local.longitud;
    _esPrincipal = local.esPrincipal;
    _yaEraPrincipal = local.esPrincipal;
  }

  Future<void> _elegirUbicacion() async {
    final inicial = (_latitud != null && _longitud != null)
        ? mb.Point(coordinates: mb.Position(_longitud!, _latitud!))
        : null;
    final resultado = await context.push<mb.Point>(
      '/seleccionar-ubicacion',
      extra: {'titulo': 'Ubicación del local', 'inicial': inicial},
    );
    if (resultado == null || !mounted) return;
    setState(() {
      _latitud = resultado.coordinates.lat.toDouble();
      _longitud = resultado.coordinates.lng.toDouble();
      _ubicacionCambiada = true;
      _faltaUbicacion = false;
    });
  }

  Future<void> _guardar() async {
    final valido = _formulario.currentState?.validate() ?? false;
    final sinUbicacion = _latitud == null || _longitud == null;
    setState(() => _faltaUbicacion = sinUbicacion);
    if (!valido || sinUbicacion) return;

    setState(() => _guardando = true);
    final repo = ref.read(localesRepositorioProvider);
    final enviarUbicacion = !widget.esEdicion || _ubicacionCambiada;
    final datos = DatosLocal(
      nombre: _nombre.text.trim(),
      direccion: _direccion.text.trim(),
      latitud: enviarUbicacion ? _latitud : null,
      longitud: enviarUbicacion ? _longitud : null,
      // Solo se envía para marcar como principal: desmarcar no está
      // permitido (se marca otro local en su lugar).
      esPrincipal: _esPrincipal && !_yaEraPrincipal ? true : null,
    );
    try {
      if (widget.esEdicion) {
        await repo.actualizar(widget.localId!, datos);
      } else {
        await repo.crear(datos);
      }
      await refrescarTrasCambioDeLocales(ref);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            widget.esEdicion ? 'Local actualizado' : 'Local agregado',
          ),
        ),
      );
      context.pop();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(formatearErrorLocal(e))));
    } finally {
      if (mounted) setState(() => _guardando = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = tokens(context);
    final titulo = widget.esEdicion ? 'Editar local' : 'Nuevo local';

    if (widget.esEdicion && !_precargado) {
      final localesAsync = ref.watch(localesProvider);
      final cuerpo = localesAsync.when<Widget?>(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text(formatearErrorLocal(e))),
        data: (locales) {
          final encontrados = locales.where((l) => l.id == widget.localId);
          if (encontrados.isEmpty) {
            return const Center(child: Text('El local ya no existe.'));
          }
          _precargar(encontrados.first);
          return null;
        },
      );
      if (cuerpo != null) {
        return Scaffold(
          backgroundColor: t.fondo,
          appBar: AppBar(title: Text(titulo)),
          body: cuerpo,
        );
      }
    }

    final tieneUbicacion = _latitud != null && _longitud != null;

    return Scaffold(
      backgroundColor: t.fondo,
      appBar: AppBar(
        backgroundColor: t.fondo,
        elevation: 0,
        title: Text(
          titulo,
          style: GoogleFonts.inter(
            fontSize: 16,
            fontWeight: FontWeight.w700,
            color: t.tinta,
          ),
        ),
        iconTheme: IconThemeData(color: t.tinta),
      ),
      body: SafeArea(
        child: Form(
          key: _formulario,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
            children: [
              TextFormField(
                controller: _nombre,
                textCapitalization: TextCapitalization.words,
                maxLength: 60,
                decoration: const InputDecoration(
                  labelText: 'Nombre del local',
                  hintText: 'Ej. Sucursal Centro',
                ),
                validator: (v) {
                  final texto = (v ?? '').trim();
                  if (texto.length < 2) return 'Escribe un nombre';
                  return null;
                },
              ),
              const SizedBox(height: 8),
              TextFormField(
                controller: _direccion,
                textCapitalization: TextCapitalization.sentences,
                maxLength: 240,
                minLines: 2,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Dirección',
                  hintText: 'Calle, número, colonia y referencias',
                ),
                validator: (v) {
                  final texto = (v ?? '').trim();
                  if (texto.length < 5) return 'Escribe la dirección';
                  return null;
                },
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: _guardando ? null : _elegirUbicacion,
                icon: Icon(
                  tieneUbicacion ? Icons.check_circle : Icons.place_outlined,
                  color: tieneUbicacion ? TokensRapix.verde : null,
                ),
                label: Text(
                  tieneUbicacion
                      ? 'Ubicación elegida · Cambiar'
                      : 'Elegir ubicación en el mapa',
                ),
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(top: 6, left: 4),
                child: Text(
                  _faltaUbicacion
                      ? 'Elige la ubicación del local en el mapa'
                      : 'Debe estar dentro de la zona donde operamos.',
                  style: GoogleFonts.inter(
                    fontSize: 12,
                    color: _faltaUbicacion
                        ? TokensRapix.peligro
                        : t.tintaSilenciada,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (!_yaEraPrincipal)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _esPrincipal,
                  onChanged: _guardando
                      ? null
                      : (v) => setState(() => _esPrincipal = v),
                  title: const Text('Marcar como principal'),
                  subtitle: const Text(
                    'Se propone primero al crear un pedido.',
                  ),
                )
              else
                Text(
                  'Este es tu local principal.',
                  style: GoogleFonts.inter(
                    fontSize: 13,
                    color: t.tintaSilenciada,
                  ),
                ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _guardando ? null : _guardar,
                style: FilledButton.styleFrom(
                  backgroundColor: TokensRapix.verde,
                  minimumSize: const Size.fromHeight(48),
                ),
                child: _guardando
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Text('Guardar'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
