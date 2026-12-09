import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:permission_handler/permission_handler.dart';

import 'alerta_llegada.dart';
import 'manejador_deep_link.dart';

const String _canalAndroidId = 'rapix_notificaciones_default';
const String _canalAndroidNombre = 'Notificaciones Rapix';
const String _canalAndroidDescripcion =
    'Avisos sobre pedidos, paquetes y cuenta.';

class ServicioNotificaciones {
  ServicioNotificaciones();

  final FirebaseMessaging _mensajeria = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _local =
      FlutterLocalNotificationsPlugin();

  final ValueNotifier<String?> deepLinkPendiente = ValueNotifier<String?>(null);

  /// Alerta «el repartidor ya llegó» que debe mostrarse a pantalla completa
  /// (la app está abierta). `null` cuando no hay ninguna.
  final ValueNotifier<AlertaLlegada?> alertaLlegada =
      ValueNotifier<AlertaLlegada?>(null);

  static const MethodChannel _canalAjustes = MethodChannel(
    'com.rapixapp/ajustes',
  );

  bool _inicializado = false;
  bool _localListo = false;
  bool _refrescoSuscrito = false;

  Future<void> inicializar() async {
    if (_inicializado) return;
    _inicializado = true;

    await _mensajeria.requestPermission(
      alert: true,
      badge: true,
      sound: true,
    );

    await _prepararNotificacionesLocales();

    await _mensajeria.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );

    FirebaseMessaging.onMessage.listen(_alRecibirEnPrimerPlano);
    FirebaseMessaging.onMessageOpenedApp.listen(_alAbrirDesdeNotificacion);

    final inicial = await _mensajeria.getInitialMessage();
    if (inicial != null) {
      _alAbrirDesdeNotificacion(inicial);
    }
  }

  /// Inicializa el plugin de notificaciones locales y crea los canales de
  /// Android. No depende de Firebase, así que también sirve para «Probar
  /// alarma» aunque el registro del push haya fallado.
  Future<void> _prepararNotificacionesLocales() async {
    if (_localListo) return;
    _localListo = true;

    const inicializacionAndroid = AndroidInitializationSettings(
      '@mipmap/ic_launcher',
    );
    const inicializacionIos = DarwinInitializationSettings();
    await _local.initialize(
      const InitializationSettings(
        android: inicializacionAndroid,
        iOS: inicializacionIos,
      ),
      onDidReceiveNotificationResponse: (respuesta) {
        final payload = respuesta.payload;
        if (payload == null || payload.isEmpty) return;
        deepLinkPendiente.value = payload;
      },
    );

    if (Platform.isAndroid) {
      final canal = _local
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >();
      await canal?.createNotificationChannel(
        const AndroidNotificationChannel(
          _canalAndroidId,
          _canalAndroidNombre,
          description: _canalAndroidDescripcion,
          importance: Importance.high,
        ),
      );
      // Canal del aviso «el repartidor ya llegó»: importancia máxima, sonido
      // propio y volumen de alarma. Cuando la app está cerrada o en segundo
      // plano, el sistema muestra el push directamente en este canal.
      await canal?.createNotificationChannel(
        AndroidNotificationChannel(
          canalLlegadaId,
          canalLlegadaNombre,
          description: canalLlegadaDescripcion,
          importance: Importance.max,
          sound: const RawResourceAndroidNotificationSound(sonidoLlegada),
          audioAttributesUsage: AudioAttributesUsage.alarm,
          enableVibration: true,
          vibrationPattern: _vibracionLlegada,
          enableLights: true,
        ),
      );
    }
  }

  // ── Aviso «el repartidor ya llegó» ────────────────────────

  static final Int64List _vibracionLlegada = Int64List.fromList(
    <int>[0, 700, 300, 700, 300, 700, 1200],
  );

  /// Muestra la alerta de llegada con la app abierta: notificación en el
  /// canal de alarma que **repite sonido y vibración hasta que se atienda**
  /// (`FLAG_INSISTENT`) y pantalla completa dentro de la app.
  Future<void> _mostrarAlertaLlegada(AlertaLlegada alerta) async {
    await _prepararNotificacionesLocales();
    alertaLlegada.value = alerta;
    await _local.show(
      idNotificacionLlegada,
      alerta.titulo,
      alerta.cuerpo,
      NotificationDetails(
        android: AndroidNotificationDetails(
          canalLlegadaId,
          canalLlegadaNombre,
          channelDescription: canalLlegadaDescripcion,
          importance: Importance.max,
          priority: Priority.max,
          category: AndroidNotificationCategory.alarm,
          visibility: NotificationVisibility.public,
          sound: const RawResourceAndroidNotificationSound(sonidoLlegada),
          audioAttributesUsage: AudioAttributesUsage.alarm,
          vibrationPattern: _vibracionLlegada,
          // 4 = Notification.FLAG_INSISTENT: repite hasta que se cancele.
          additionalFlags: Int32List.fromList(<int>[4]),
          icon: '@mipmap/ic_launcher',
        ),
        iOS: const DarwinNotificationDetails(
          presentSound: true,
          interruptionLevel: InterruptionLevel.timeSensitive,
        ),
      ),
      payload: alerta.ruta,
    );
  }

  /// El vendedor atendió la alerta: deja de sonar y se cierra.
  Future<void> silenciarAlertaLlegada() async {
    alertaLlegada.value = null;
    try {
      await _local.cancel(idNotificacionLlegada);
    } catch (e) {
      if (kDebugMode) debugPrint('[alerta llegada] error al cancelar: $e');
    }
  }

  /// `true` si el sistema deja a Rapix mostrar notificaciones. Sin eso el
  /// aviso de llegada no suena ni aparece con la app cerrada.
  Future<bool> notificacionesPermitidas() async {
    if (!Platform.isAndroid) return true;
    await _prepararNotificacionesLocales();
    final android = _local
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >();
    return await android?.areNotificationsEnabled() ?? true;
  }

  /// Pide el permiso de notificaciones. Si el sistema ya no muestra el
  /// diálogo (se negó antes), abre los ajustes de la app. Devuelve si
  /// quedaron permitidas.
  Future<bool> pedirPermisoDeNotificaciones() async {
    if (!Platform.isAndroid) return true;
    await _prepararNotificacionesLocales();
    final android = _local
        .resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin
        >();
    final concedido = await android?.requestNotificationsPermission() ?? true;
    if (!concedido) await openAppSettings();
    return concedido;
  }

  /// «Probar alarma»: dispara la alerta tal como llegaría, sin ningún push.
  /// Con [retraso] da tiempo a salir de la app o bloquear el teléfono para
  /// comprobar cómo suena en segundo plano.
  Future<void> probarAlertaLlegada({Duration retraso = Duration.zero}) async {
    await _prepararNotificacionesLocales();
    if (retraso > Duration.zero) {
      Timer(retraso, () => _mostrarAlertaLlegada(AlertaLlegada.deEjemplo));
      return;
    }
    await _mostrarAlertaLlegada(AlertaLlegada.deEjemplo);
  }

  /// Abre los ajustes del sistema del canal de llegada (sonido, «No
  /// molestar»). Si no se puede, abre los ajustes generales de la app.
  Future<void> abrirAjustesAlertaLlegada() async {
    await _prepararNotificacionesLocales();
    if (Platform.isAndroid) {
      try {
        final abierto = await _canalAjustes.invokeMethod<bool>(
          'abrirAjustesCanal',
          <String, String>{'canal': canalLlegadaId},
        );
        if (abierto ?? false) return;
      } catch (e) {
        if (kDebugMode) debugPrint('[alerta llegada] ajustes del canal: $e');
      }
    }
    await openAppSettings();
  }

  Future<String?> obtenerToken() async {
    try {
      return await _mensajeria.getToken();
    } catch (e) {
      if (kDebugMode) debugPrint('[FCM] error al obtener token: $e');
      return null;
    }
  }

  void escucharRefresco(void Function(String token) callback) {
    if (_refrescoSuscrito) return;
    _refrescoSuscrito = true;
    _mensajeria.onTokenRefresh.listen(callback);
  }

  Future<void> eliminarToken() async {
    try {
      await _mensajeria.deleteToken();
    } catch (e) {
      if (kDebugMode) debugPrint('[FCM] error al eliminar token: $e');
    }
  }

  Future<void> _alRecibirEnPrimerPlano(RemoteMessage mensaje) async {
    final notificacion = mensaje.notification;
    if (esAvisoDeLlegada(mensaje.data)) {
      await _mostrarAlertaLlegada(
        AlertaLlegada.desdePush(
          titulo: notificacion?.title,
          cuerpo: notificacion?.body,
          datos: mensaje.data,
        ),
      );
      return;
    }
    if (notificacion == null) return;

    final ruta = rutaDesdePayload(mensaje.data);
    await _local.show(
      mensaje.hashCode,
      notificacion.title,
      notificacion.body,
      const NotificationDetails(
        android: AndroidNotificationDetails(
          _canalAndroidId,
          _canalAndroidNombre,
          channelDescription: _canalAndroidDescripcion,
          importance: Importance.high,
          priority: Priority.high,
          icon: '@mipmap/ic_launcher',
        ),
        iOS: DarwinNotificationDetails(),
      ),
      payload: ruta,
    );
  }

  void _alAbrirDesdeNotificacion(RemoteMessage mensaje) {
    final ruta = rutaDesdePayload(mensaje.data);
    if (ruta != null) {
      deepLinkPendiente.value = ruta;
    }
  }
}

final servicioNotificacionesProvider = Provider<ServicioNotificaciones>((ref) {
  return ServicioNotificaciones();
});
