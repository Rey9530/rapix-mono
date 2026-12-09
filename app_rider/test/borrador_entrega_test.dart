import 'dart:io';

import 'package:app_rider/features/entregas/borrador_entrega.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late Directory base;
  late AlmacenBorradorEntrega almacen;

  setUp(() async {
    base = await Directory.systemTemp.createTemp('borrador_entrega_test');
    almacen = AlmacenBorradorEntrega(directorioBase: () async => base);
  });

  tearDown(() async {
    if (await base.exists()) await base.delete(recursive: true);
  });

  Future<String> fotoDePrueba() async {
    final origen = File('${base.path}/camara.jpg');
    await origen.writeAsBytes(List<int>.filled(64, 7));
    return almacen.guardarFoto('p1', origen.path);
  }

  BorradorEntrega borrador({
    String? rutaFoto,
    bool capturando = false,
    DateTime? actualizadoEn,
  }) {
    return BorradorEntrega(
      pedidoId: 'p1',
      usuarioId: 'u1',
      rutaFoto: rutaFoto,
      recibidoPor: 'Quien recibe',
      notas: 'Portón negro',
      capturando: capturando,
      actualizadoEn: actualizadoEn ?? DateTime.now(),
    );
  }

  test('sin borrador devuelve null y arranca en recogidas', () async {
    expect(await almacen.leer(usuarioId: 'u1'), isNull);
    expect(await rutaDeInicio(almacen, 'u1'), '/inicio/recogidas');
  });

  test('guarda y recupera la entrega con su foto', () async {
    final ruta = await fotoDePrueba();
    await almacen.guardar(borrador(rutaFoto: ruta));

    final leido = await almacen.leer(usuarioId: 'u1');

    expect(leido, isNotNull);
    expect(leido!.pedidoId, 'p1');
    expect(leido.rutaFoto, ruta);
    expect(leido.recibidoPor, 'Quien recibe');
    expect(leido.notas, 'Portón negro');
    expect(await File(ruta).exists(), isTrue);
    expect(
      await rutaDeInicio(almacen, 'u1'),
      '/inicio/entregas/p1/comprobante',
    );
  });

  test('con la cámara abierta se retoma aunque aún no haya foto', () async {
    await almacen.guardar(borrador(capturando: true));

    expect(
      await rutaDeInicio(almacen, 'u1'),
      '/inicio/entregas/p1/comprobante',
    );
  });

  test('un borrador solo con texto no secuestra el arranque', () async {
    await almacen.guardar(borrador());

    expect(await almacen.leer(usuarioId: 'u1'), isNotNull);
    expect(await rutaDeInicio(almacen, 'u1'), '/inicio/recogidas');
  });

  test('el borrador de otro usuario se descarta', () async {
    await almacen.guardar(borrador(rutaFoto: await fotoDePrueba()));

    expect(await almacen.leer(usuarioId: 'otro'), isNull);
    expect(await almacen.leer(usuarioId: 'u1'), isNull);
  });

  test('un borrador vencido se descarta', () async {
    await almacen.guardar(
      borrador(
        rutaFoto: await fotoDePrueba(),
        actualizadoEn: DateTime.now().subtract(
          AlmacenBorradorEntrega.vigencia + const Duration(minutes: 1),
        ),
      ),
    );

    expect(await almacen.leer(usuarioId: 'u1'), isNull);
  });

  test('si la foto desapareció se conservan los demás datos', () async {
    final ruta = await fotoDePrueba();
    await almacen.guardar(borrador(rutaFoto: ruta));
    await File(ruta).delete();

    final leido = await almacen.leer(usuarioId: 'u1');

    expect(leido, isNotNull);
    expect(leido!.rutaFoto, isNull);
    expect(leido.recibidoPor, 'Quien recibe');
  });

  test('al reemplazar la foto se borra la anterior', () async {
    final primera = await fotoDePrueba();
    await Future<void>.delayed(const Duration(milliseconds: 5));
    final segunda = await fotoDePrueba();

    expect(segunda, isNot(primera));
    expect(await File(primera).exists(), isFalse);
    expect(await File(segunda).exists(), isTrue);
  });

  test('un archivo dañado no rompe el arranque', () async {
    final carpeta = Directory('${base.path}/borrador_entrega');
    await carpeta.create(recursive: true);
    await File('${carpeta.path}/borrador.json').writeAsString('{no es json');

    expect(await almacen.leer(usuarioId: 'u1'), isNull);
    expect(await rutaDeInicio(almacen, 'u1'), '/inicio/recogidas');
  });

  test('limpiar elimina el borrador y la foto', () async {
    final ruta = await fotoDePrueba();
    await almacen.guardar(borrador(rutaFoto: ruta));

    await almacen.limpiar();

    expect(await almacen.leer(usuarioId: 'u1'), isNull);
    expect(await File(ruta).exists(), isFalse);
  });
}
