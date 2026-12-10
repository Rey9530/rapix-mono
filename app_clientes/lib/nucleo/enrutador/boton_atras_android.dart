import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

/// Manejador para `MaterialApp.router(onNavigationNotification: …)`: le dice a
/// Android si el botón «atrás» lo atiende la app o el sistema.
///
/// Sustituye al de Flutter, que solo mira al navegador que cambió. Con
/// pestañas (cada una con su navegador) falla así: se abre un diálogo en una
/// pantalla interior, se cierra, y como el diálogo vive en el navegador raíz
/// —que se queda con una sola ruta—, Flutter avisa «no puedo retroceder».
/// Desde Android 16, que activa el «atrás predictivo» por defecto, el sistema
/// se queda entonces con el gesto y manda la app al fondo en vez de volver a
/// la pantalla anterior.
///
/// Aquí se pregunta además al enrutador, que sí recorre los navegadores de las
/// pestañas. En la pantalla raíz de una pestaña la respuesta sigue siendo
/// «no», y el sistema conserva su animación de salida.
NotificationListenerCallback<NavigationNotification> avisarAtrasAAndroid(
  GoRouter enrutador,
) {
  return (NavigationNotification aviso) {
    final estado = WidgetsBinding.instance.lifecycleState;
    // Igual que Flutter: sin la app lista no se toca la plataforma.
    if (estado == null || estado == AppLifecycleState.detached) return true;
    SystemNavigator.setFrameworkHandlesBack(
      aviso.canHandlePop || enrutador.canPop(),
    );
    return true;
  };
}
