# Compara el historial de un pedido tal como lo muestra el ADMIN con el que
# muestra la APP DE CLIENTES en el emulador (ítem C3).
#
#   python -I entorno-local/scripts/comparar-historial.py <serial> <codigo> [<codigo> ...]
#
# Requisitos:
#   · backend (:3100) y admin (:4300) locales en marcha;
#   · `puppeteer-core` en entorno-local/generado/herramientas (ver admin-pedido.mjs);
#   · la app de clientes abierta en el emulador <serial>, con la sesión del
#     vendedor dueño de esos pedidos y en la pestaña «Pedidos».
#
# Para cada pedido lee los eventos del admin (admin-pedido.mjs) y los de la
# app (uiautomator) y comprueba que coinciden en cantidad, orden, estado y
# fecha. Solo imprime códigos de seguimiento, estados y fechas de eventos.
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

AQUI = os.path.dirname(os.path.abspath(__file__))
ADB = os.path.join(os.environ['LOCALAPPDATA'], 'Android', 'Sdk', 'platform-tools', 'adb.exe')
FECHA = re.compile('^[0-9]{1,2}/[0-9]{1,2}/[0-9]{2,4},? [0-9]{1,2}:[0-9]{2}( ?[AP]M)?$')
# Espacios duros que algunos formatos de fecha ponen antes de AM/PM.
ESPACIOS_DUROS = (chr(0x202F), chr(0x00A0))

sys.stdout.reconfigure(encoding='utf-8')
serial, codigos = sys.argv[1], sys.argv[2:]
if not codigos:
    print('Faltan códigos de seguimiento.')
    sys.exit(2)


def adb(*args):
    return subprocess.run([ADB, '-s', serial, *args], capture_output=True).stdout


def normalizar(texto):
    for espacio in ESPACIOS_DUROS:
        texto = texto.replace(espacio, ' ')
    return texto.strip()


def nodos():
    """Textos visibles con el centro de su recuadro: (x, y, texto)."""
    raiz = None
    for _ in range(3):
        adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml')
        crudo = adb('exec-out', 'cat', '/sdcard/ui.xml').decode('utf-8', 'replace')
        try:
            raiz = ET.fromstring(crudo)
            break
        except ET.ParseError:
            time.sleep(1)
    if raiz is None:
        return []
    salida = []
    for nodo in raiz.iter('node'):
        texto = nodo.get('text') or nodo.get('content-desc')
        if not texto:
            continue
        x1, y1, x2, y2 = map(int, re.findall('[0-9]+', nodo.get('bounds')))
        salida.append(((x1 + x2) // 2, (y1 + y2) // 2, texto))
    return salida


def tocar(x, y):
    adb('shell', 'input', 'tap', str(x), str(y))


def eventos_admin(codigo):
    r = subprocess.run(
        ['node', os.path.join(AQUI, 'admin-pedido.mjs'), codigo],
        capture_output=True, text=True, encoding='utf-8',
    )
    if r.returncode != 0:
        raise RuntimeError('admin-pedido.mjs falló: ' + r.stderr.strip()[-300:])
    return [
        (e['estado'].replace('_', ' '), normalizar(e['fecha']))
        for e in json.loads(r.stdout)['eventos']
    ]


def volver_a_la_lista():
    """Deja la app en la pestaña «Pedidos» y devuelve el nodo del título."""
    for _ in range(4):
        titulo = next((n for n in nodos() if n[2].startswith('Mis pedidos')), None)
        if titulo is not None:
            return titulo
        adb('shell', 'input', 'keyevent', '4')
        time.sleep(2)
    raise RuntimeError('La app no está en la pestaña «Pedidos».')


def eventos_app(codigo):
    # 1. Buscar el pedido por código y abrirlo.
    titulo = volver_a_la_lista()
    # El buscador no expone su texto a uiautomator: está justo bajo el título.
    tocar(540, titulo[1] + 148)
    time.sleep(1)
    adb('shell', 'input', 'keycombination', '113', '29')  # Ctrl+A
    adb('shell', 'input', 'keyevent', '67')               # borrar
    adb('shell', 'input', 'text', codigo)
    time.sleep(3)
    adb('shell', 'input', 'keyevent', '4')                # ocultar teclado
    time.sleep(1)
    tarjeta = next((n for n in nodos() if codigo in n[2] and n[1] > 520), None)
    if tarjeta is None:
        raise RuntimeError('La app no encontró el pedido ' + codigo)
    tocar(tarjeta[0], tarjeta[1])
    time.sleep(4)

    # 2. Bajar hasta el final y leer la línea de tiempo. Si es más alta que
    #    la pantalla se lee por partes y se unen sin repetir.
    tokens = []
    anterior = None
    for _ in range(12):
        bloque = next((n[2] for n in nodos() if n[2].startswith('LÍNEA DE TIEMPO')), None)
        if bloque is not None:
            nuevos = [normalizar(linea) for linea in bloque.splitlines()[1:]]
            if nuevos == anterior:
                break
            anterior = nuevos
            tokens = unir(tokens, nuevos)
        adb('shell', 'input', 'swipe', '540', '1800', '540', '700', '400')
        time.sleep(1.2)
    adb('shell', 'input', 'keyevent', '4')                # volver a la lista
    time.sleep(2)

    # 3. Cada evento es «ESTADO, FECHA[, NOTA]».
    return [
        (tokens[i - 1], tokens[i])
        for i in range(1, len(tokens)) if FECHA.match(tokens[i])
    ]


def unir(previos, nuevos):
    """Une dos lecturas consecutivas de la misma lista, que se solapan."""
    if not previos:
        return list(nuevos)
    for solape in range(min(len(previos), len(nuevos)), 0, -1):
        if previos[-solape:] == nuevos[:solape]:
            return previos + list(nuevos[solape:])
    return previos + list(nuevos)


total_ok = 0
for codigo in codigos:
    try:
        admin = eventos_admin(codigo)
        app = eventos_app(codigo)
    except Exception as error:  # noqa: BLE001
        print(f'{codigo} | ERROR | {error}')
        continue
    mismo_orden = [e for e, _ in admin] == [e for e, _ in app]
    mismas_fechas = [f for _, f in admin] == [f for _, f in app]
    ok = len(admin) == len(app) and mismo_orden and mismas_fechas
    total_ok += ok
    print(f'{codigo} | admin {len(admin)} eventos | app {len(app)} eventos | '
          f'orden {"igual" if mismo_orden else "DISTINTO"} | fechas {"iguales" if mismas_fechas else "DISTINTAS"} | '
          f'{"OK" if ok else "NO COINCIDE"}')
    if not ok:
        for i in range(max(len(admin), len(app))):
            a = admin[i] if i < len(admin) else ('—', '—')
            b = app[i] if i < len(app) else ('—', '—')
            marca = ' ' if a == b else '≠'
            print(f'    {marca} admin: {a[0]:<22} {a[1]:<22} | app: {b[0]:<22} {b[1]}')

print(f'\nRESULTADO: {total_ok} de {len(codigos)} pedidos coinciden con el admin')
sys.exit(0 if total_ok == len(codigos) else 1)
