import 'package:intl/intl.dart';

/// Rapix opera en El Salvador: UTC-6 todo el año, sin horario de verano.
///
/// Todas las fechas que muestra la app se expresan en esa hora (la «hora del
/// negocio»), no en la del teléfono ni en UTC, para que coincidan con las del
/// panel de administración.
const Duration kDesfaseNegocio = Duration(hours: -6);

/// Sufijo ISO 8601 de la hora del negocio.
const String kDesfaseNegocioIso = '-06:00';

/// Hora de pared del negocio para un instante.
///
/// El resultado es un `DateTime` marcado como UTC cuyos componentes (día,
/// hora…) son los de El Salvador. Sirve solo para mostrar o para comparar
/// días; nunca debe enviarse al backend.
DateTime aHoraNegocio(DateTime fecha) => fecha.toUtc().add(kDesfaseNegocio);

/// Hora de pared del negocio en este momento.
DateTime ahoraNegocio([DateTime? ahora]) =>
    aHoraNegocio(ahora ?? DateTime.now());

/// Instante en que empezó el día en curso en la hora del negocio.
DateTime inicioDelDiaNegocio([DateTime? ahora]) {
  final pared = ahoraNegocio(ahora);
  return DateTime.utc(pared.year, pared.month, pared.day)
      .subtract(kDesfaseNegocio);
}

/// Texto ISO 8601 con el desfase del negocio para una fecha elegida en un
/// selector (se usan sus componentes tal cual: «16 de noviembre» es el 16 de
/// noviembre en El Salvador aunque el teléfono esté en otra zona).
String aIsoNegocio(DateTime elegida) {
  String dos(int n) => n.toString().padLeft(2, '0');
  final dia = '${elegida.year.toString().padLeft(4, '0')}-'
      '${dos(elegida.month)}-${dos(elegida.day)}';
  final hora = '${dos(elegida.hour)}:${dos(elegida.minute)}:'
      '${dos(elegida.second)}';
  return '${dia}T$hora$kDesfaseNegocioIso';
}

/// Fecha y hora de un evento, en el mismo formato que el historial del panel
/// de administración: `16/11/2026, 1:16 PM`.
String fechaHoraNegocio(DateTime? fecha) {
  if (fecha == null) return 'Fecha no disponible';
  return DateFormat('dd/MM/yyyy, h:mm a', 'en_US').format(aHoraNegocio(fecha));
}

/// Solo el día: `16/11/2026`.
String fechaCortaNegocio(DateTime? fecha) {
  if (fecha == null) return 'Fecha no disponible';
  return DateFormat('dd/MM/yyyy').format(aHoraNegocio(fecha));
}

/// El día escrito con todas sus letras: `9 de diciembre de 2026`.
String fechaLargaNegocio(DateTime fecha) {
  return DateFormat("d 'de' MMMM 'de' y", 'es').format(aHoraNegocio(fecha));
}

/// «Hoy 1:16 PM», «Ayer 1:16 PM» o `16/11, 1:16 PM`, para listas compactas.
String fechaRelativaCorta(DateTime? fecha, {DateTime? ahora}) {
  if (fecha == null) return 'Sin fecha';
  final inicioHoy = inicioDelDiaNegocio(ahora);
  final inicioAyer = inicioHoy.subtract(const Duration(days: 1));
  final pared = aHoraNegocio(fecha);
  final hora = DateFormat('h:mm a', 'en_US').format(pared);
  if (!fecha.isBefore(inicioHoy)) return 'Hoy $hora';
  if (!fecha.isBefore(inicioAyer)) return 'Ayer $hora';
  return '${DateFormat('dd/MM').format(pared)}, $hora';
}

String fechaLegible(DateTime fecha) {
  return DateFormat('d MMM y, h:mm a', 'es').format(aHoraNegocio(fecha));
}

/// Fecha programada de un pedido. El vendedor elige solo el día, así que la
/// hora se muestra únicamente cuando alguien fijó una distinta de medianoche.
String fechaProgramada(DateTime fecha) {
  final pared = aHoraNegocio(fecha);
  final soloDia = pared.hour == 0 && pared.minute == 0;
  return DateFormat(soloDia ? 'd MMM y' : 'd MMM y, h:mm a', 'es')
      .format(pared);
}

String tiempoRelativo(DateTime fecha, {DateTime? ahora}) {
  final diferencia = (ahora ?? DateTime.now()).difference(fecha);
  if (diferencia.inSeconds.abs() < 60) return 'hace un momento';
  if (diferencia.inMinutes.abs() < 60) {
    final m = diferencia.inMinutes.abs();
    return 'hace $m ${m == 1 ? 'minuto' : 'minutos'}';
  }
  if (diferencia.inHours.abs() < 24) {
    final h = diferencia.inHours.abs();
    return 'hace $h ${h == 1 ? 'hora' : 'horas'}';
  }
  if (diferencia.inDays.abs() < 7) {
    final d = diferencia.inDays.abs();
    return 'hace $d ${d == 1 ? 'día' : 'días'}';
  }
  return fechaLegible(fecha);
}

/// Devuelve "miembro desde {mes abreviado} {año}" en español.
String miembroDesde(DateTime fecha) {
  return 'miembro desde ${DateFormat('MMM y', 'es').format(aHoraNegocio(fecha))}';
}
