"""Prueba por HTTP el mapa de cobertura con todos los locales (C4) contra el backend LOCAL.

`GET /zonas/:id/cobertura-vendedores` devuelve una fila por local activo, no
una por vendedor. Aquí se crea una zona de prueba (inactiva, para no alterar
la resolución de zonas) y, dentro de ella, una sucursal del vendedor de prueba;
se comprueba que cada local se evalúa por separado y se borra todo.

Solo usa las cuentas de prueba y datos inventados. No imprime datos de la base.

Uso:  python -I entorno-local/scripts/probar-cobertura-locales.py [--conservar | --limpiar]

  --conservar  deja la zona y la sucursal de prueba para verlas en el admin
               (`admin-cobertura-locales.mjs`)
  --limpiar    solo borra lo que dejó `--conservar`
"""

import subprocess
import sys

import requests

BASE = 'http://localhost:3100/api/v1'
CLAVE = 'Prueba123!'
POSTGRES = 'rapix-dic-postgres-1'
NOMBRE_SUCURSAL = 'Sucursal de prueba cobertura'
CODIGO_ZONA = 'ZPRUEBAC4'
MEDIO_LADO = 0.004  # grados: la zona de prueba mide unos 900 m de lado

fallos = []
sys.stdout.reconfigure(encoding='utf-8')


def comprobar(nombre, condicion, detalle=''):
    marca = 'OK ' if condicion else 'FALLO'
    print(f'  [{marca}] {nombre}' + (f' — {detalle}' if detalle and not condicion else ''))
    if not condicion:
        fallos.append(nombre)


def sesion(correo):
    r = requests.post(f'{BASE}/autenticacion/iniciar-sesion',
                      json={'email': correo, 'contrasena': CLAVE}, timeout=20)
    r.raise_for_status()
    return {'Authorization': f"Bearer {r.json()['tokenAcceso']}"}


def sql(consulta):
    return subprocess.run(
        ['docker', 'exec', POSTGRES, 'psql', '-U', 'postgres', '-d', 'rapix_dic',
         '-v', 'ON_ERROR_STOP=1', '-At', '-c', consulta],
        capture_output=True, text=True, check=True, encoding='utf-8').stdout.strip()


def cobertura(admin, zona_id):
    r = requests.get(f'{BASE}/zonas/{zona_id}/cobertura-vendedores', headers=admin, timeout=30)
    r.raise_for_status()
    return r.json()


def filas_de(datos, usuario_id):
    return [v for v in datos['vendedores'] if v['usuarioId'] == usuario_id]


admin = sesion('admin.prueba@example.com')
vendedor = sesion('vendedor.prueba@example.com')



def limpiar():
    sql(f"DELETE FROM locales WHERE nombre = '{NOMBRE_SUCURSAL}'")
    sql(f"DELETE FROM zonas WHERE codigo = '{CODIGO_ZONA}'")


CONSERVAR = '--conservar' in sys.argv
limpiar()  # restos de una corrida anterior interrumpida o de `--conservar`
if '--limpiar' in sys.argv:
    print('Datos de prueba borrados.')
    sys.exit(0)

locales = requests.get(f'{BASE}/usuarios/yo/locales', headers=vendedor, timeout=20).json()
principal = next(l for l in locales if l['esPrincipal'])
zona_a = principal['zona']['id']
usuario_id = sql(
    "SELECT pv.\"usuarioId\" FROM locales l JOIN perfiles_vendedor pv ON pv.id = l.\"vendedorId\" "
    f"WHERE l.id = '{principal['id']}'")

# Zona de prueba: un cuadrado dentro de la zona del principal que no lo contiene.
punto = sql(f"""
  WITH a AS (SELECT poligono FROM zonas WHERE id = '{zona_a}'),
       candidatos AS (SELECT (ST_Dump(ST_GeneratePoints(a.poligono, 60, 7))).geom AS g, a.poligono FROM a)
  SELECT ST_Y(g), ST_X(g) FROM candidatos
  WHERE ST_Contains(poligono, ST_Expand(g, {MEDIO_LADO}))
    AND NOT ST_Contains(ST_Expand(g, {MEDIO_LADO}),
                        ST_SetSRID(ST_MakePoint({principal['longitud']}, {principal['latitud']}), 4326))
  LIMIT 1""")
lat_b, lng_b = punto.split('|')
zona_b = sql(f"""
  INSERT INTO zonas (id, codigo, nombre, poligono, "latitudCentro", "longitudCentro", activa, "actualizadoEn")
  VALUES (gen_random_uuid(), '{CODIGO_ZONA}', 'Zona de prueba cobertura',
          ST_Expand(ST_SetSRID(ST_MakePoint({lng_b}, {lat_b}), 4326), {MEDIO_LADO}),
          {lat_b}, {lng_b}, false, now())
  RETURNING id""").splitlines()[0]

print('Guardias y validación')
url = f'{BASE}/zonas/{zona_a}/cobertura-vendedores'
comprobar('sin token → 401', requests.get(url, timeout=20).status_code == 401)
comprobar('VENDEDOR → 403', requests.get(url, headers=vendedor, timeout=20).status_code == 403)
comprobar('id que no es UUID → 400',
          requests.get(f'{BASE}/zonas/no-es-uuid/cobertura-vendedores', headers=admin, timeout=20).status_code == 400)
comprobar('zona inexistente → 404',
          requests.get(f'{BASE}/zonas/00000000-0000-4000-8000-000000000000/cobertura-vendedores',
                       headers=admin, timeout=20).status_code == 404)

print('Con un solo local')
antes = cobertura(admin, zona_a)
activos = int(sql(
    "SELECT count(*) FROM locales l JOIN perfiles_vendedor pv ON pv.id = l.\"vendedorId\" "
    "JOIN usuarios u ON u.id = pv.\"usuarioId\" WHERE l.activo AND u.rol = 'VENDEDOR'"))
comprobar('una fila por local activo', len(antes['vendedores']) == activos,
          f"{len(antes['vendedores'])} filas, {activos} locales")
campos = {'usuarioId', 'perfilVendedorId', 'localId', 'nombreLocal', 'esPrincipal', 'nombreCompleto',
          'email', 'telefono', 'estado', 'nombreNegocio', 'direccion', 'latitud', 'longitud',
          'dentroDeZona', 'distanciaAlCentroMetros'}
comprobar('cada fila trae los campos del local',
          all(campos <= set(v) for v in antes['vendedores']))
comprobar('ningún local repetido',
          len({v['localId'] for v in antes['vendedores']}) == len(antes['vendedores']))
mias = filas_de(antes, usuario_id)
comprobar('el vendedor de prueba sale una vez, con su principal dentro',
          len(mias) == 1 and mias[0]['localId'] == principal['id']
          and mias[0]['esPrincipal'] is True and mias[0]['dentroDeZona'] is True)
comprobar('en la zona de prueba sale «fuera»',
          [v['dentroDeZona'] for v in filas_de(cobertura(admin, zona_b), usuario_id)] == [False])

print('Con una sucursal dentro de la zona de prueba')
r = requests.post(f'{BASE}/usuarios/yo/locales', headers=vendedor, timeout=20, json={
    'nombre': NOMBRE_SUCURSAL, 'direccion': 'Calle Inventada 123, dirección de prueba',
    'latitud': float(lat_b), 'longitud': float(lng_b), 'esPrincipal': False})
comprobar('crear la sucursal → 201', r.status_code == 201, f'{r.status_code} {r.text[:200]}')
sucursal_id = r.json().get('id') if r.status_code == 201 else None

try:
    en_a = {v['localId']: v for v in filas_de(cobertura(admin, zona_a), usuario_id)}
    en_b = {v['localId']: v for v in filas_de(cobertura(admin, zona_b), usuario_id)}
    comprobar('el vendedor sale dos veces, una por local',
              set(en_a) == {principal['id'], sucursal_id} and set(en_b) == set(en_a))
    comprobar('zona del principal (contiene a la de prueba): los dos locales dentro',
              en_a[principal['id']]['dentroDeZona'] is True
              and en_a[sucursal_id]['dentroDeZona'] is True)
    comprobar('zona de prueba: sucursal dentro, principal fuera',
              en_b[sucursal_id]['dentroDeZona'] is True
              and en_b[principal['id']]['dentroDeZona'] is False)
    s = en_b[sucursal_id]
    comprobar('la fila de la sucursal lleva su nombre, dirección y ubicación',
              s['nombreLocal'] == NOMBRE_SUCURSAL and s['esPrincipal'] is False
              and s['direccion'].startswith('Calle Inventada')
              and abs(s['latitud'] - float(lat_b)) < 1e-9 and abs(s['longitud'] - float(lng_b)) < 1e-9)
    comprobar('la distancia al centro se calcula por local',
              en_b[sucursal_id]['distanciaAlCentroMetros'] < en_b[principal['id']]['distanciaAlCentroMetros'])
finally:
    if sucursal_id and not CONSERVAR:
        r = requests.delete(f'{BASE}/usuarios/yo/locales/{sucursal_id}', headers=vendedor, timeout=20)
        comprobar('eliminar la sucursal → 204', r.status_code == 204, f'{r.status_code} {r.text[:200]}')
        comprobar('un local eliminado ya no sale en el mapa',
                  [v['localId'] for v in filas_de(cobertura(admin, zona_b), usuario_id)] == [principal['id']])
    if not CONSERVAR:
        limpiar()

print()
if fallos:
    print(f'{len(fallos)} comprobación(es) fallida(s):')
    for f in fallos:
        print('  -', f)
    sys.exit(1)
print('Todo correcto.' + (f' Quedan la zona {CODIGO_ZONA} y «{NOMBRE_SUCURSAL}»; bórralas con --limpiar.'
                          if CONSERVAR else ''))
