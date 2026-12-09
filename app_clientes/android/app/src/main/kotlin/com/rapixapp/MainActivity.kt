package com.rapixapp

import android.content.Intent
import android.os.Build
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "com.rapixapp/ajustes")
            .setMethodCallHandler { llamada, resultado ->
                if (llamada.method == "abrirAjustesCanal") {
                    resultado.success(abrirAjustesCanal(llamada.argument<String>("canal")))
                } else {
                    resultado.notImplemented()
                }
            }
    }

    /**
     * Abre los ajustes del sistema de un canal de notificaciones (sonido,
     * «No molestar»). Devuelve `false` si el sistema no lo permite.
     */
    private fun abrirAjustesCanal(canal: String?): Boolean {
        if (canal == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false
        return try {
            startActivity(
                Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    putExtra(Settings.EXTRA_CHANNEL_ID, canal)
                },
            )
            true
        } catch (e: Exception) {
            false
        }
    }
}
