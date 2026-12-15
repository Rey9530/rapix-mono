#!/usr/bin/env bash
# Prueba de aceptación de R1 (app del rider): toma N fotos seguidas en el comprobante
# de entrega mientras Android destruye la app con la cámara delante, y comprueba que
# al volver la app está en el comprobante con la foto recuperada.
#
# Requisitos: emulador con la app (build de depuración) abierta en la pantalla
# "Comprobante de entrega" de un pedido EN_REPARTO.
#
# Uso: probar-foto-entrega.sh [serial] [repeticiones] [modo]
#   modo = matar         (por defecto) mata el proceso con `am kill` con la cámara delante
#                        (lo que hace Android en un teléfono con poca memoria).
#   modo = no-conservar  no mata nada: exige el ajuste de desarrollador "No conservar
#                        actividades" (always_finish_activities=1 y el dispositivo
#                        reiniciado después de activarlo) y comprueba que Android
#                        destruyó la actividad de la app con la cámara delante.
set -u
export MSYS_NO_PATHCONV=1   # Git Bash no debe reescribir las rutas del dispositivo
ADB="${ADB:-$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe}"
S="${1:-emulator-5556}"; N="${2:-10}"; MODO="${3:-matar}"; PKG=com.rapixapp.rider
BORRADOR=app_flutter/borrador_entrega/borrador.json

sh_dev() { "$ADB" -s "$S" shell "$@" | tr -d '\r'; }
al_frente() { sh_dev dumpsys activity activities | grep -m1 topResumedActivity | grep -c "$1"; }
# esperar_frente <patrón> <segundos>: espera a que esa actividad quede al frente.
esperar_frente() {
  local k
  for k in $(seq 1 "$2"); do [ "$(al_frente "$1")" = "1" ] && return 0; sleep 1; done
  return 1
}
campo_borrador() { sh_dev run-as $PKG cat $BORRADOR 2>/dev/null | grep -o "\"$1\":[^,}]*" | cut -d: -f2- | tr -d '"'; }

if [ "$MODO" = "no-conservar" ]; then
  [ "$(sh_dev settings get global always_finish_activities)" = "1" ] \
    || { echo "El ajuste 'No conservar actividades' no está activo."; exit 2; }
fi

ok=0
for i in $(seq 1 "$N"); do
  pid_antes=$(sh_dev pidof $PKG)
  foto_antes=$(campo_borrador rutaFoto)
  sh_dev input tap 300 1228                       # Capturar / Reemplazar foto
  if ! esperar_frente "camera" 20; then
    echo "foto $i: FALLO  la cámara no se abrió"; continue
  fi
  sleep 3                                         # la cámara termina de iniciar
  if [ "$MODO" = "no-conservar" ]; then
    # Android debe haber destruido la actividad de la app (state=DESTROYED).
    n=$(sh_dev dumpsys activity activities \
      | sed -n "/Hist  #0: ActivityRecord{[0-9a-f]* u0 $PKG/,/Hist  #/p" | grep -c "state=DESTROYED")
    destruida=no; [ "$n" != "0" ] && destruida=si
  else
    sh_dev am kill $PKG                           # Android mata la app en segundo plano
    sleep 1
    destruida=no; [ -z "$(sh_dev pidof $PKG)" ] && destruida=si
  fi
  sh_dev input tap 540 2238; sleep 4              # disparar
  sh_dev input tap 540 2238                       # aceptar la foto
  if ! esperar_frente "$PKG/.MainActivity" 8; then
    # El primer toque llegó antes de tiempo y el segundo fue el disparo: se acepta ahora.
    if [ "$(al_frente camera)" = "1" ]; then sleep 3; sh_dev input tap 540 2238; fi
    esperar_frente "$PKG/.MainActivity" 20
  fi
  # La app tarda un momento en arrancar, recuperar la foto y guardarla.
  foto=""
  for k in $(seq 1 25); do
    foto=$(campo_borrador rutaFoto)
    if [ -n "$foto" ] && [ "$foto" != "null" ] && [ "$foto" != "$foto_antes" ] \
       && [ "$(campo_borrador capturando)" = "false" ]; then break; fi
    sleep 1
  done
  pid=$(sh_dev pidof $PKG)
  arriba=$(al_frente "$PKG/.MainActivity")
  nueva=no; [ -n "$foto" ] && [ "$foto" != "null" ] && [ "$foto" != "$foto_antes" ] && nueva=si
  bytes=0; [ "$nueva" = "si" ] && bytes=$(sh_dev run-as $PKG stat -c %s "$foto" 2>/dev/null)
  estado=FALLO
  if [ "$destruida" = "si" ] && [ -n "$pid" ] && [ "$arriba" = "1" ] && [ "$nueva" = "si" ] \
     && [ "${bytes:-0}" -gt 0 ] && [ "$(campo_borrador capturando)" = "false" ]; then
    estado=OK; ok=$((ok+1))
  fi
  echo "foto $i: $estado  app_destruida=$destruida pid=${pid_antes:-ninguno}->${pid:-ninguno} app_al_frente=$arriba foto_nueva=$nueva foto_bytes=${bytes:-0}"
  sleep 2
done
echo "RESULTADO ($MODO): $ok de $N fotos recuperadas"
[ "$ok" = "$N" ]
