import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';

import '../../../datos/modelos/local.dart';
import '../../../datos/repositorios/locales_repositorio.dart';
import '../../../nucleo/tema/tokens_rapix.dart';
import 'locales_controlador.dart';

/// «Mis locales»: lista de locales (sucursales) del vendedor con alta,
/// edición, cambio de principal y baja.
class ListaLocalesPantalla extends ConsumerWidget {
  const ListaLocalesPantalla({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final localesAsync = ref.watch(localesProvider);
    final t = tokens(context);

    return Scaffold(
      backgroundColor: t.fondo,
      appBar: AppBar(
        backgroundColor: t.fondo,
        elevation: 0,
        title: Text(
          'Mis locales',
          style: GoogleFonts.inter(
            fontSize: 16,
            fontWeight: FontWeight.w700,
            color: t.tinta,
          ),
        ),
        iconTheme: IconThemeData(color: t.tinta),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push('/perfil/locales/nuevo'),
        backgroundColor: TokensRapix.verde,
        icon: const Icon(Icons.add, color: Colors.white),
        label: Text(
          'Agregar local',
          style: GoogleFonts.inter(
            color: Colors.white,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      body: localesAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  formatearErrorLocal(e),
                  textAlign: TextAlign.center,
                  style: GoogleFonts.inter(fontSize: 14, color: t.tinta),
                ),
                const SizedBox(height: 12),
                OutlinedButton(
                  onPressed: () => ref.invalidate(localesProvider),
                  child: const Text('Reintentar'),
                ),
              ],
            ),
          ),
        ),
        data: (locales) => RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(localesProvider);
            await ref.read(localesProvider.future);
          },
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
            itemCount: locales.length + 1,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (_, i) {
              if (i == 0) return const _Explicacion();
              return _TarjetaLocal(
                local: locales[i - 1],
                esUnico: locales.length == 1,
              );
            },
          ),
        ),
      ),
    );
  }
}

class _Explicacion extends StatelessWidget {
  const _Explicacion();

  @override
  Widget build(BuildContext context) {
    return Text(
      'Los locales son los puntos donde el repartidor recoge tus paquetes. '
      'Si tienes más de uno, al crear cada pedido eliges de cuál sale.',
      style: GoogleFonts.inter(
        fontSize: 13,
        color: tokens(context).tintaSilenciada,
        height: 1.4,
      ),
    );
  }
}

enum _AccionLocal { editar, principal, eliminar }

class _TarjetaLocal extends ConsumerWidget {
  const _TarjetaLocal({required this.local, required this.esUnico});

  final Local local;
  final bool esUnico;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = tokens(context);
    return Container(
      decoration: BoxDecoration(
        color: t.superficie,
        borderRadius: BorderRadius.circular(TokensRapix.radioLg),
        border: Border.all(color: t.contorno),
      ),
      padding: const EdgeInsets.fromLTRB(14, 12, 4, 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: t.verdeSuave,
              borderRadius: BorderRadius.circular(TokensRapix.radioMd),
            ),
            alignment: Alignment.center,
            child: const Icon(
              Icons.storefront_outlined,
              size: 22,
              color: TokensRapix.verdeOscuro,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        local.nombre,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: GoogleFonts.inter(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: t.tinta,
                        ),
                      ),
                    ),
                    if (local.esPrincipal) ...[
                      const SizedBox(width: 8),
                      const _Etiqueta(
                        texto: 'Principal',
                        fondo: TokensRapix.verde,
                        color: Colors.white,
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  local.direccion,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.inter(
                    fontSize: 13,
                    color: t.tintaSilenciada,
                    height: 1.35,
                  ),
                ),
                if (!local.enCobertura) ...[
                  const SizedBox(height: 8),
                  Text(
                    'Fuera de la zona de cobertura: no puedes crear pedidos '
                    'desde este local. Edita su ubicación.',
                    style: GoogleFonts.inter(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: TokensRapix.peligro,
                      height: 1.35,
                    ),
                  ),
                ],
              ],
            ),
          ),
          PopupMenuButton<_AccionLocal>(
            tooltip: 'Opciones de ${local.nombre}',
            icon: Icon(Icons.more_vert, color: t.tintaSilenciada),
            onSelected: (accion) => _alElegir(context, ref, accion),
            itemBuilder: (_) => [
              const PopupMenuItem(
                value: _AccionLocal.editar,
                child: Text('Editar'),
              ),
              if (!local.esPrincipal)
                const PopupMenuItem(
                  value: _AccionLocal.principal,
                  child: Text('Marcar como principal'),
                ),
              if (!esUnico && !local.esPrincipal)
                const PopupMenuItem(
                  value: _AccionLocal.eliminar,
                  child: Text('Eliminar'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _alElegir(
    BuildContext context,
    WidgetRef ref,
    _AccionLocal accion,
  ) async {
    switch (accion) {
      case _AccionLocal.editar:
        context.push('/perfil/locales/${local.id}/editar');
      case _AccionLocal.principal:
        await _ejecutar(
          context,
          ref,
          () => ref
              .read(localesRepositorioProvider)
              .actualizar(local.id, const DatosLocal(esPrincipal: true)),
          '«${local.nombre}» es ahora tu local principal',
        );
      case _AccionLocal.eliminar:
        final confirmado = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Eliminar local'),
            content: Text(
              '¿Eliminar «${local.nombre}»? Los pedidos ya creados '
              'conservan su dirección de recogida.',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: const Text('Cancelar'),
              ),
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: const Text(
                  'Eliminar',
                  style: TextStyle(color: TokensRapix.peligro),
                ),
              ),
            ],
          ),
        );
        if (confirmado != true || !context.mounted) return;
        await _ejecutar(
          context,
          ref,
          () => ref.read(localesRepositorioProvider).eliminar(local.id),
          'Local eliminado',
        );
    }
  }

  Future<void> _ejecutar(
    BuildContext context,
    WidgetRef ref,
    Future<Object?> Function() operacion,
    String mensajeExito,
  ) async {
    final mensajero = ScaffoldMessenger.of(context);
    try {
      await operacion();
      await refrescarTrasCambioDeLocales(ref);
      mensajero.showSnackBar(SnackBar(content: Text(mensajeExito)));
    } catch (e) {
      mensajero.showSnackBar(SnackBar(content: Text(formatearErrorLocal(e))));
    }
  }
}

class _Etiqueta extends StatelessWidget {
  const _Etiqueta({
    required this.texto,
    required this.fondo,
    required this.color,
  });

  final String texto;
  final Color fondo;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        texto,
        style: GoogleFonts.inter(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: color,
        ),
      ),
    );
  }
}
