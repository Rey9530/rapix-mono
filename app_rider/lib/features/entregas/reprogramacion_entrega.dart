import '../../data/modelos/pedido.dart';

/// Lógica de la coordinación de entrega por WhatsApp: el destinatario puede
/// pedir recibir el paquete otro día. Aquí solo hay funciones puras; los
/// widgets están en `widgets/aviso_reprogramacion.dart`.

const _diasSemana = <String>[
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];

const _diasSemanaCortos = <String>[
  'lun',
  'mar',
  'mié',
  'jue',
  'vie',
  'sáb',
  'dom',
];

const _meses = <String>[
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const _mesesCortos = <String>[
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

final _patronDia = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// Fecha en UTC del día `AAAA-MM-DD`, o `null` si no es un día real. Se usa
/// UTC solo para hacer cuentas de calendario (día de la semana); nunca se
/// convierte a hora local.
DateTime? _fechaDe(String dia) {
  final partes = _patronDia.firstMatch(dia);
  if (partes == null) return null;
  final anio = int.parse(partes[1]!);
  final mes = int.parse(partes[2]!);
  final numero = int.parse(partes[3]!);
  final fecha = DateTime.utc(anio, mes, numero);
  // `DateTime.utc(2026, 2, 31)` no falla: se desborda a marzo.
  if (fecha.year != anio || fecha.month != mes || fecha.day != numero) {
    return null;
  }
  return fecha;
}

/// El día de calendario (`AAAA-MM-DD`) de una fecha que llega del servidor
/// como ISO (`2026-12-11T00:00:00.000Z`) o ya recortada. Toma los 10
/// primeros caracteres **sin convertir a hora local**: en El Salvador
/// (UTC-6) la medianoche UTC caería en el día anterior. Devuelve `null` si
/// no hay fecha o no es válida.
String? diaCalendario(String? iso) {
  if (iso == null || iso.length < 10) return null;
  final dia = iso.substring(0, 10);
  return _fechaDe(dia) == null ? null : dia;
}

/// «por la mañana» / «por la tarde» según la franja (`MANANA` | `TARDE`), o
/// `null` si no hay franja o no se reconoce.
String? textoFranja(String? franja) {
  switch (franja) {
    case 'MANANA':
      return 'por la mañana';
    case 'TARDE':
      return 'por la tarde';
    default:
      return null;
  }
}

/// «jueves 11 de diciembre por la tarde» a partir del día (`AAAA-MM-DD` o
/// ISO) y la franja. Sin franja, solo el día. `null` si la fecha no es
/// válida.
String? formatearDiaEntrega(String? fecha, {String? franja}) {
  final dia = diaCalendario(fecha);
  if (dia == null) return null;
  final f = _fechaDe(dia)!;
  final texto =
      '${_diasSemana[f.weekday - 1]} ${f.day} de ${_meses[f.month - 1]}';
  final momento = textoFranja(franja);
  return momento == null ? texto : '$texto $momento';
}

/// Fecha corta para las etiquetas de las listas: «jue 11 dic». `null` si la
/// fecha no es válida.
String? formatearDiaCorto(String? fecha) {
  final dia = diaCalendario(fecha);
  if (dia == null) return null;
  final f = _fechaDe(dia)!;
  return '${_diasSemanaCortos[f.weekday - 1]} ${f.day} '
      '${_mesesCortos[f.month - 1]}';
}

/// El día de hoy (`AAAA-MM-DD`) en El Salvador, que es donde opera Rapix:
/// UTC-6 todo el año, sin horario de verano. No depende de la zona horaria
/// configurada en el teléfono.
String hoyEnElSalvador([DateTime? ahora]) {
  final local = (ahora ?? DateTime.now()).toUtc().subtract(
    const Duration(hours: 6),
  );
  String dos(int n) => n.toString().padLeft(2, '0');
  return '${local.year.toString().padLeft(4, '0')}-${dos(local.month)}-'
      '${dos(local.day)}';
}

/// Lo que el detalle del pedido debe avisar sobre la fecha de entrega.
class AvisoReprogramacion {
  /// `true`: el paquete **no** se entrega hoy (aviso rojo). `false`: aviso
  /// informativo, la entrega acordada ya toca.
  final bool noEntregarHoy;

  /// Primera línea: «NO ENTREGAR HOY» o «Entrega acordada para hoy por la
  /// tarde».
  final String titulo;

  /// Segunda línea, si la hay: «Reprogramado para jueves 11 de diciembre por
  /// la tarde».
  final String? detalle;

  const AvisoReprogramacion({
    required this.noEntregarHoy,
    required this.titulo,
    this.detalle,
  });
}

/// Estados en los que ya no hay entrega que coordinar.
const _estadosCerrados = <EstadoPedido>{
  EstadoPedido.ENTREGADO,
  EstadoPedido.CANCELADO,
  EstadoPedido.DEVUELTO,
};

/// `true` si el pedido debe salir de la ruta de hoy: el destinatario pidió
/// recibirlo otro día y el pedido sigue abierto. La decisión de «otro día»
/// es del servidor (`noEntregarHoy`); la app no la recalcula.
bool estaReprogramado(Pedido pedido) =>
    pedido.noEntregarHoy && !_estadosCerrados.contains(pedido.estado);

/// El aviso que corresponde a [pedido], o `null` si no hay nada que avisar.
/// [hoy] es el día actual (`AAAA-MM-DD`); ver [hoyEnElSalvador].
///
/// - Reprogramado para otro día: aviso rojo «NO ENTREGAR HOY» con la fecha.
/// - Con fecha acordada que ya llegó: aviso informativo con «hoy» o la fecha.
AvisoReprogramacion? avisoDeReprogramacion(
  Pedido pedido, {
  required String hoy,
}) {
  if (_estadosCerrados.contains(pedido.estado)) return null;

  final dia = diaCalendario(pedido.entregaReprogramadaPara);
  final franja = pedido.franjaEntrega;

  if (pedido.noEntregarHoy) {
    final cuando = formatearDiaEntrega(dia, franja: franja);
    return AvisoReprogramacion(
      noEntregarHoy: true,
      titulo: 'NO ENTREGAR HOY',
      detalle: cuando == null
          ? 'Reprogramado para otro día'
          : 'Reprogramado para $cuando',
    );
  }

  if (dia == null) return null;
  if (dia == hoy) {
    final momento = textoFranja(franja);
    return AvisoReprogramacion(
      noEntregarHoy: false,
      titulo: momento == null
          ? 'Entrega acordada para hoy'
          : 'Entrega acordada para hoy $momento',
    );
  }
  return AvisoReprogramacion(
    noEntregarHoy: false,
    titulo: 'Entrega acordada para el '
        '${formatearDiaEntrega(dia, franja: franja)}',
  );
}

/// Texto de la etiqueta roja de las listas: «No entregar hoy · jue 11 dic»,
/// o solo «No entregar hoy» si no se conoce la fecha.
String etiquetaNoEntregarHoy(Pedido pedido) {
  final corta = formatearDiaCorto(pedido.entregaReprogramadaPara);
  return corta == null ? 'No entregar hoy' : 'No entregar hoy · $corta';
}

/// Separa una lista del repartidor en lo que sí va en la ruta de hoy y lo
/// reprogramado para otro día. Cada parte conserva el orden recibido.
({List<Pedido> deHoy, List<Pedido> reprogramados}) separarReprogramados(
  Iterable<Pedido> pedidos,
) {
  final deHoy = <Pedido>[];
  final reprogramados = <Pedido>[];
  for (final pedido in pedidos) {
    (estaReprogramado(pedido) ? reprogramados : deHoy).add(pedido);
  }
  return (deHoy: deHoy, reprogramados: reprogramados);
}
