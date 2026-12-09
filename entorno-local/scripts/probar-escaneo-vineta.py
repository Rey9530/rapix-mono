"""Prueba por HTTP «Escanear viñeta» (C6) contra el backend LOCAL.

No usa la API real de Anthropic: el backend debe apuntar al servidor simulado
(`node entorno-local/scripts/anthropic-simulado.mjs` y, en backend/.env,
ANTHROPIC_API_KEY=clave-simulada-local + ANTHROPIC_BASE_URL=http://127.0.0.1:53111).
Las imágenes se generan aquí mismo (no son viñetas reales) y los datos de las
respuestas simuladas son inventados.

Comprueba guardias, validación del archivo, cada tipo de lectura, la
normalización, los errores del proveedor y los límites por minuto y por día.

Uso:  python -I entorno-local/scripts/probar-escaneo-vineta.py
      (tarda ~1 min: incluye un caso de tiempo agotado de 20 s)
"""

import struct
import subprocess
import sys
import time
import zlib
from datetime import datetime, timedelta, timezone

import requests

BASE = 'http://localhost:3100/api/v1'
URL = f'{BASE}/pedidos/escanear-vineta'
SIMULADO = 'http://127.0.0.1:53111'
CLAVE = 'Prueba123!'
REDIS = 'rapix-dic-redis-1'
POSTGRES = 'rapix-dic-postgres-1'

fallos = []
sys.stdout.reconfigure(encoding='utf-8')


def comprobar(nombre, condicion, detalle=''):
    marca = 'OK ' if condicion else 'FALLO'
    print(f'  [{marca}] {nombre}' + (f' — {detalle}' if detalle and not condicion else ''))
    if not condicion:
        fallos.append(nombre)


def espera(nombre, r, estado, cod=None):
    ok = r.status_code == estado and (cod is None or cod in r.text)
    comprobar(f'{nombre} → {estado}' + (f' {cod}' if cod else ''), ok,
              f'recibido {r.status_code} {r.text[:200]}')
    return r


def sesion(correo):
    r = requests.post(f'{BASE}/autenticacion/iniciar-sesion',
                      json={'email': correo, 'contrasena': CLAVE}, timeout=20)
    r.raise_for_status()
    return {'Authorization': f"Bearer {r.json()['tokenAcceso']}"}


def redis(*argumentos):
    return subprocess.run(['docker', 'exec', REDIS, 'redis-cli', *argumentos],
                          capture_output=True, text=True, check=True).stdout.strip()


def sql(consulta):
    return subprocess.run(
        ['docker', 'exec', POSTGRES, 'psql', '-U', 'postgres', '-d', 'rapix_dic',
         '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta],
        capture_output=True, text=True, check=True, encoding='utf-8').stdout.strip()


def png(ancho=64, alto=48):
    """PNG gris liso, válido, generado sin dependencias."""
    def trozo(tipo, datos):
        cuerpo = tipo + datos
        return struct.pack('>I', len(datos)) + cuerpo + struct.pack('>I', zlib.crc32(cuerpo))
    filas = b''.join(b'\x00' + b'\xcc' * ancho for _ in range(alto))
    return (b'\x89PNG\r\n\x1a\n'
            + trozo(b'IHDR', struct.pack('>IIBBBBB', ancho, alto, 8, 0, 0, 0, 0))
            + trozo(b'IDAT', zlib.compress(filas))
            + trozo(b'IEND', b''))


def escenario(nombre):
    requests.post(f'{SIMULADO}/__escenario', json={'nombre': nombre}, timeout=5).raise_for_status()


def estado_simulado():
    return requests.get(f'{SIMULADO}/__estado', timeout=5).json()


def escanear(cabeceras, datos=None, nombre='vineta.png', tipo='image/png', espera_s=40):
    archivos = {'foto': (nombre, datos, tipo)} if datos is not None else None
    return requests.post(URL, headers=cabeceras, files=archivos, timeout=espera_s)


def claves_cupo(usuario_id):
    return [c for c in redis('KEYS', f'vineta:*:{usuario_id}:*').splitlines() if c]


def limpiar_cupo(usuario_id):
    for clave in claves_cupo(usuario_id):
        redis('DEL', clave)


def clave_dia(usuario_id):
    # Mismo cálculo que el backend: fecha UTC del inicio del día de El Salvador.
    ahora_sv = datetime.now(timezone.utc) - timedelta(hours=6)
    inicio = datetime(ahora_sv.year, ahora_sv.month, ahora_sv.day, tzinfo=timezone.utc) + timedelta(hours=6)
    return f"vineta:dia:{usuario_id}:{inicio.strftime('%Y-%m-%d')}"


def main():
    try:
        estado_simulado()
    except requests.RequestException:
        print('El servidor simulado no responde en', SIMULADO)
        sys.exit(2)

    vendedor = sesion('vendedor.prueba@example.com')
    rider = sesion('rider.prueba@example.com')
    admin = sesion('admin.prueba@example.com')
    vendedor_id = sql("select id from usuarios where email='vendedor.prueba@example.com'")
    pedidos_antes = sql('select count(*) from pedidos')
    imagen = png()
    limpiar_cupo(vendedor_id)

    try:
        print('Guardias y validación del archivo')
        escenario('impresa')
        espera('sin token', escanear({}, imagen), 401)
        espera('repartidor', escanear(rider, imagen), 403)
        espera('admin', escanear(admin, imagen), 403)
        espera('sin foto', escanear(vendedor), 400, 'VINETA_FOTO_REQUERIDA')
        espera('un PDF con nombre de imagen',
               escanear(vendedor, b'%PDF-1.7 no soy una imagen', 'vineta.jpg', 'image/jpeg'),
               415, 'VINETA_FORMATO_NO_ADMITIDO')
        grande = imagen + b'\x00' * (8 * 1024 * 1024)
        espera('foto de más de 8 MB', escanear(vendedor, grande), 413)
        comprobar('nada de lo anterior llegó a la IA', estado_simulado()['peticiones'] == 0)
        comprobar('ni gastó cupo', claves_cupo(vendedor_id) == [])

        print('Viñeta impresa')
        r = espera('lectura completa', escanear(vendedor, imagen), 200)
        cuerpo = r.json()
        campos = cuerpo.get('campos', {})
        comprobar('nombre', campos.get('nombreCliente') ==
                  {'valor': 'María Fernanda López', 'confianza': 'ALTA', 'estado': 'OK'})
        comprobar('teléfono normalizado a 8 dígitos', campos.get('telefonoCliente', {}).get('valor') == '70001234')
        comprobar('enlace de Maps con https', campos.get('urlMapasDestino', {}).get('valor') ==
                  'https://maps.app.goo.gl/Ab12Cd34Ef')
        comprobar('monto con dos decimales', campos.get('montoContraEntrega', {}).get('valor') == '25.50')
        comprobar('notas', campos.get('notasDestino', {}).get('estado') == 'OK')
        comprobar('restantes del día', cuerpo.get('restantesHoy') == 99, str(cuerpo.get('restantesHoy')))
        comprobar('solo los 6 campos del formulario', sorted(campos) == sorted(
            ['nombreCliente', 'telefonoCliente', 'direccionDestino', 'urlMapasDestino',
             'montoContraEntrega', 'notasDestino']))
        visto = estado_simulado()['ultima']
        comprobar('la petición a la IA lleva clave, imagen PNG, esquema e instrucciones',
                  visto['conClave'] and visto['tipoImagen'] == 'image/png' and visto['conEsquema']
                  and visto['conInstrucciones'], str(visto))
        comprobar('modelo Sonnet 5.5 con esfuerzo bajo',
                  visto['modelo'] == 'claude-sonnet-5-5' and visto['esfuerzo'] == 'low', str(visto))
        comprobar('la imagen llega entera', visto['bytesImagen'] in range(len(imagen) - 2, len(imagen) + 3))
        r = escanear(vendedor, imagen, 'foto.bin', 'application/octet-stream')
        comprobar('el tipo se decide por el contenido, no por el nombre',
                  r.status_code == 200 and estado_simulado()['ultima']['tipoImagen'] == 'image/png')

        print('Viñeta manuscrita e incompleta')
        escenario('manuscrita')
        campos = espera('manuscrita', escanear(vendedor, imagen), 200).json()['campos']
        comprobar('nombre dudoso → REVISAR', campos['nombreCliente']['estado'] == 'REVISAR')
        comprobar('teléfono incompleto → vacío, con lo leído',
                  campos['telefonoCliente'] == {'valor': None, 'confianza': None, 'estado': 'VACIO',
                                                'leido': '7123-45'}, str(campos['telefonoCliente']))
        comprobar('monto de baja confianza → REVISAR',
                  campos['montoContraEntrega'] == {'valor': '18.00', 'confianza': 'BAJA', 'estado': 'REVISAR'})
        escenario('incompleta')
        campos = espera('incompleta', escanear(vendedor, imagen), 200).json()['campos']
        comprobar('llena lo que hay', campos['nombreCliente']['estado'] == 'OK'
                  and campos['direccionDestino']['estado'] == 'OK')
        comprobar('lo que falta queda VACIO', all(
            campos[c] == {'valor': None, 'confianza': None, 'estado': 'VACIO'}
            for c in ('telefonoCliente', 'urlMapasDestino', 'montoContraEntrega', 'notasDestino')))

        print('Errores')
        limpiar_cupo(vendedor_id)
        escenario('ilegible')
        r = espera('foto que no es una viñeta', escanear(vendedor, imagen), 422, 'VINETA_ILEGIBLE')
        comprobar('con el mensaje para el usuario', 'Acércate y busca buena luz' in r.text)
        escenario('json-roto')
        espera('respuesta de la IA sin lectura', escanear(vendedor, imagen), 422, 'VINETA_ILEGIBLE')
        escenario('rechazo400')
        espera('la IA rechaza la imagen', escanear(vendedor, imagen), 422, 'VINETA_NO_PROCESABLE')
        cupo_antes = int(redis('GET', clave_dia(vendedor_id)) or 0)
        escenario('error500')
        espera('proveedor caído', escanear(vendedor, imagen), 503, 'ESCANEO_VINETA_NO_DISPONIBLE')
        comprobar('con un reintento', estado_simulado()['peticiones'] == 2, str(estado_simulado()['peticiones']))
        escenario('clave-invalida')
        r = espera('clave rechazada', escanear(vendedor, imagen), 503, 'ESCANEO_VINETA_NO_DISPONIBLE')
        comprobar('sin filtrar detalles del proveedor', 'authentication' not in r.text and 'clave' not in r.text.lower())
        escenario('sobrecarga-una-vez')
        espera('sobrecarga pasajera: reintenta y responde', escanear(vendedor, imagen), 200)
        comprobar('los fallos del proveedor no gastan el cupo del día',
                  int(redis('GET', clave_dia(vendedor_id)) or 0) == cupo_antes + 1,
                  f"{cupo_antes} → {redis('GET', clave_dia(vendedor_id))}")

        print('Tiempo agotado (20 s)')
        limpiar_cupo(vendedor_id)
        escenario('lento')
        inicio = time.time()
        espera('la IA no responde', escanear(vendedor, imagen, espera_s=60), 504, 'ESCANEO_VINETA_TIEMPO_AGOTADO')
        duracion = time.time() - inicio
        comprobar('corta a los ~20 s', 19 <= duracion <= 24, f'{duracion:.1f} s')
        comprobar('y no gasta el cupo del día', (redis('GET', clave_dia(vendedor_id)) or '0') == '0')

        print('Límites')
        # Se empieza en un minuto nuevo para contar con exactitud.
        time.sleep(61 - datetime.now().second)
        limpiar_cupo(vendedor_id)
        escenario('impresa')
        estados = [escanear(vendedor, imagen).status_code for _ in range(11)]
        comprobar('10 escaneos seguidos pasan y el 11.º no',
                  estados == [200] * 10 + [429], str(estados))
        r = escanear(vendedor, imagen)
        cuerpo = r.json()
        comprobar('429 con motivo MINUTO y cuándo reintentar',
                  r.status_code == 429 and cuerpo.get('codigo') == 'ESCANEO_VINETA_LIMITE'
                  and cuerpo.get('motivo') == 'MINUTO' and bool(cuerpo.get('reintentarEn')), r.text[:200])
        comprobar('el 11.º y el 12.º no llegaron a la IA', estado_simulado()['peticiones'] == 10)

        limpiar_cupo(vendedor_id)
        redis('SET', clave_dia(vendedor_id), '99', 'EX', '600')
        r = espera('escaneo n.º 100 del día', escanear(vendedor, imagen), 200)
        comprobar('restantesHoy = 0', r.json().get('restantesHoy') == 0)
        r = escanear(vendedor, imagen)
        cuerpo = r.json()
        comprobar('el n.º 101 → 429 con motivo DIA',
                  r.status_code == 429 and cuerpo.get('motivo') == 'DIA', r.text[:200])
        comprobar('y el contador no pasa de 100', redis('GET', clave_dia(vendedor_id)) == '100')

        print('Efectos')
        comprobar('ningún pedido creado', sql('select count(*) from pedidos') == pedidos_antes)
    finally:
        limpiar_cupo(vendedor_id)
        escenario('impresa')

    print()
    if fallos:
        print(f'{len(fallos)} FALLO(S):')
        for fallo in fallos:
            print('  -', fallo)
        sys.exit(1)
    print('Todas las comprobaciones pasaron.')


if __name__ == '__main__':
    main()
