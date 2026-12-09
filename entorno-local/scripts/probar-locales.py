"""Prueba por HTTP los endpoints de locales (C4) contra el backend LOCAL.

Usa solo las cuentas de prueba y deja la tienda de prueba como estaba: un
único local principal. No envía nada (el backend corre en dry-run).

Uso:  python -I entorno-local/scripts/probar-locales.py
"""

import sys
import uuid

import requests

BASE = 'http://localhost:3100/api/v1'
CLAVE = 'Prueba123!'
DENTRO = (13.70120, -89.22430)      # punto dentro de la zona de cobertura
DENTRO_2 = (13.69250, -89.21810)
FUERA = (14.62000, -90.51000)       # fuera de toda zona
PREFIJO = 'Prueba C4'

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


def codigo(r):
    try:
        cuerpo = r.json()
    except ValueError:
        return None
    if isinstance(cuerpo, dict):
        return cuerpo.get('codigo') or (cuerpo.get('error') or {}).get('codigo') \
            if isinstance(cuerpo.get('error'), dict) else cuerpo.get('codigo')
    return None


def espera(nombre, r, estado, cod=None):
    ok = r.status_code == estado and (cod is None or cod in r.text)
    comprobar(f'{nombre} → {estado}' + (f' {cod}' if cod else ''), ok,
              f'recibido {r.status_code} {r.text[:160]}')
    return r


def crear_pedido(cab, extra):
    datos = {
        'nombreCliente': 'Cliente Prueba C4',
        'telefonoCliente': '20000001',
        'direccionDestino': 'Destino de prueba',
        'latitudDestino': '13.70',
        'longitudDestino': '-89.20',
        'metodoPago': 'PREPAGADO',
        'programadoPara': '2026-12-09',
    }
    datos.update(extra)
    # multipart/form-data, como lo envía la app.
    return requests.post(f'{BASE}/pedidos', headers=cab,
                         files={k: (None, str(v)) for k, v in datos.items()}, timeout=30)


def main():
    vendedor = sesion('vendedor.prueba@example.com')
    rider = sesion('rider.prueba@example.com')
    otro_vendedor = sesion('usuario-0041@example.com')
    url = f'{BASE}/usuarios/yo/locales'

    print('1) Estado inicial y guardias')
    r = espera('GET locales (vendedor)', requests.get(url, headers=vendedor), 200)
    iniciales = r.json()
    comprobar('un solo local, principal y con zona',
              len(iniciales) == 1 and iniciales[0]['esPrincipal'] and iniciales[0]['zona'] is not None,
              str(iniciales)[:200])
    principal = iniciales[0]
    original = {k: principal[k] for k in ('nombre', 'direccion', 'latitud', 'longitud')}
    espera('GET locales sin token', requests.get(url), 401)
    espera('GET locales con repartidor', requests.get(url, headers=rider), 403)
    espera('POST local con repartidor', requests.post(url, headers=rider, json={}), 403)

    print('2) Crear')
    nuevo = {'nombre': f'{PREFIJO} Norte', 'direccion': 'Dirección ficticia 123',
             'latitud': DENTRO[0], 'longitud': DENTRO[1]}
    r = espera('POST local válido', requests.post(url, headers=vendedor, json=nuevo), 201)
    segundo = r.json()
    comprobar('el segundo local no es principal y trae zona',
              segundo.get('esPrincipal') is False and segundo.get('zona') is not None, str(segundo)[:200])
    espera('POST nombre repetido (otra capitalización)',
           requests.post(url, headers=vendedor, json={**nuevo, 'nombre': f'{PREFIJO} NORTE'.lower()}),
           409, 'LOCAL_NOMBRE_DUPLICADO')
    espera('POST fuera de cobertura',
           requests.post(url, headers=vendedor,
                         json={**nuevo, 'nombre': f'{PREFIJO} Lejos', 'latitud': FUERA[0], 'longitud': FUERA[1]}),
           400, 'LOCAL_FUERA_DE_COBERTURA')
    espera('POST nombre de 1 carácter', requests.post(url, headers=vendedor, json={**nuevo, 'nombre': 'A'}), 400)
    espera('POST latitud inválida', requests.post(url, headers=vendedor, json={**nuevo, 'nombre': 'X1', 'latitud': 200}), 400)
    espera('POST sin dirección',
           requests.post(url, headers=vendedor, json={'nombre': 'X2', 'latitud': DENTRO[0], 'longitud': DENTRO[1]}), 400)
    espera('POST con campo desconocido',
           requests.post(url, headers=vendedor, json={**nuevo, 'nombre': 'X3', 'vendedorId': str(uuid.uuid4())}), 400)

    print('3) Editar')
    r = espera('PATCH nombre y dirección',
               requests.patch(f"{url}/{segundo['id']}", headers=vendedor,
                              json={'nombre': f'{PREFIJO} Sur', 'direccion': 'Otra dirección ficticia 45'}), 200)
    comprobar('el cambio se refleja', r.json().get('nombre') == f'{PREFIJO} Sur')
    espera('PATCH solo latitud',
           requests.patch(f"{url}/{segundo['id']}", headers=vendedor, json={'latitud': DENTRO_2[0]}),
           400, 'COORDENADAS_INCOMPLETAS')
    espera('PATCH fuera de cobertura',
           requests.patch(f"{url}/{segundo['id']}", headers=vendedor,
                          json={'latitud': FUERA[0], 'longitud': FUERA[1]}),
           400, 'LOCAL_FUERA_DE_COBERTURA')
    espera('PATCH ubicación válida',
           requests.patch(f"{url}/{segundo['id']}", headers=vendedor,
                          json={'latitud': DENTRO_2[0], 'longitud': DENTRO_2[1]}), 200)
    espera('PATCH nombre del otro local',
           requests.patch(f"{url}/{segundo['id']}", headers=vendedor, json={'nombre': original['nombre']}),
           409, 'LOCAL_NOMBRE_DUPLICADO')
    espera('PATCH local de otro vendedor',
           requests.patch(f"{url}/{segundo['id']}", headers=otro_vendedor, json={'nombre': 'Ajeno'}),
           404, 'LOCAL_NO_ENCONTRADO')
    espera('PATCH id que no es UUID', requests.patch(f'{url}/abc', headers=vendedor, json={'nombre': 'Xx'}), 400)
    espera('PATCH desmarcar el principal habiendo otro',
           requests.patch(f"{url}/{principal['id']}", headers=vendedor, json={'esPrincipal': False}),
           400, 'DEBE_HABER_PRINCIPAL')

    print('4) Pedidos con varios locales')
    espera('POST pedido sin localId', crear_pedido(vendedor, {}), 400, 'PEDIDO_LOCAL_REQUERIDO')
    espera('POST pedido con localId inexistente',
           crear_pedido(vendedor, {'localId': str(uuid.uuid4())}), 400, 'PEDIDO_LOCAL_INVALIDO')
    espera('POST pedido con localId mal formado', crear_pedido(vendedor, {'localId': 'abc'}), 400)
    ajeno = requests.get(url, headers=otro_vendedor).json()[0]['id']
    espera('POST pedido con el local de otro vendedor',
           crear_pedido(vendedor, {'localId': ajeno}), 400, 'PEDIDO_LOCAL_INVALIDO')
    r = espera('POST pedido desde el segundo local (origen falso en el cuerpo)',
               crear_pedido(vendedor, {'localId': segundo['id'], 'direccionOrigen': 'Origen falso',
                                       'latitudOrigen': '13.80', 'longitudOrigen': '-89.10'}), 201)
    pedido = r.json()
    comprobar('el origen del pedido es el del local, no el enviado',
              pedido.get('localId') == segundo['id']
              and pedido.get('direccionOrigen') == 'Otra dirección ficticia 45'
              and abs(pedido.get('latitudOrigen', 0) - DENTRO_2[0]) < 1e-6,
              str({k: pedido.get(k) for k in ('localId', 'direccionOrigen', 'latitudOrigen')}))
    r = espera('GET pedido', requests.get(f"{BASE}/pedidos/{pedido['id']}", headers=vendedor), 200)
    comprobar('el detalle trae el local con su nombre',
              (r.json().get('local') or {}).get('nombre') == f'{PREFIJO} Sur', str(r.json().get('local')))
    r = espera('GET contexto-vendedor', requests.get(f'{BASE}/pedidos/contexto-vendedor', headers=vendedor), 200)
    comprobar('el contexto lista los 2 locales, principal primero',
              [l['esPrincipal'] for l in r.json().get('locales', [])] == [True, False])

    print('5) Principal y sincronización con el perfil')
    espera('PATCH marcar el segundo como principal',
           requests.patch(f"{url}/{segundo['id']}", headers=vendedor, json={'esPrincipal': True}), 200)
    lista = requests.get(url, headers=vendedor).json()
    comprobar('solo hay un principal y es el segundo',
              [l['id'] for l in lista if l['esPrincipal']] == [segundo['id']])
    ctx = requests.get(f'{BASE}/pedidos/contexto-vendedor', headers=vendedor).json()
    comprobar('el domicilio del perfil pasa a ser el del nuevo principal',
              ctx.get('direccion') == 'Otra dirección ficticia 45')
    espera('PATCH volver a marcar el primero como principal',
           requests.patch(f"{url}/{principal['id']}", headers=vendedor, json={'esPrincipal': True}), 200)
    ctx = requests.get(f'{BASE}/pedidos/contexto-vendedor', headers=vendedor).json()
    comprobar('el domicilio del perfil vuelve al original', ctx.get('direccion') == original['direccion'])
    r = espera('PATCH perfil-vendedor (dirección del negocio)',
               requests.patch(f'{BASE}/usuarios/yo/perfil-vendedor', headers=vendedor,
                              files={'direccion': (None, 'Domicilio editado de prueba')}), 200)
    lista = requests.get(url, headers=vendedor).json()
    comprobar('editar el domicilio del negocio actualiza el local principal',
              lista[0]['direccion'] == 'Domicilio editado de prueba', lista[0]['direccion'])

    print('6) Eliminar')
    espera('DELETE el principal', requests.delete(f"{url}/{principal['id']}", headers=vendedor),
           400, 'REASIGNAR_PRINCIPAL_PRIMERO')
    espera('DELETE local con un pedido en curso', requests.delete(f"{url}/{segundo['id']}", headers=vendedor),
           409, 'LOCAL_CON_PEDIDOS_ACTIVOS')
    espera('POST cancelar el pedido',
           requests.post(f"{BASE}/pedidos/{pedido['id']}/cancelar", headers=vendedor, json={'motivo': 'Prueba C4'}), 200)
    espera('DELETE local de otro vendedor', requests.delete(f"{url}/{segundo['id']}", headers=otro_vendedor),
           404, 'LOCAL_NO_ENCONTRADO')
    espera('DELETE sin token', requests.delete(f"{url}/{segundo['id']}"), 401)
    espera('DELETE local ya sin pedidos en curso', requests.delete(f"{url}/{segundo['id']}", headers=vendedor), 204)
    espera('DELETE de nuevo (ya eliminado)', requests.delete(f"{url}/{segundo['id']}", headers=vendedor),
           404, 'LOCAL_NO_ENCONTRADO')
    espera('DELETE el único local', requests.delete(f"{url}/{principal['id']}", headers=vendedor),
           400, 'ULTIMO_LOCAL')

    print('7) Un solo local: compatibilidad con la app anterior')
    r = espera('POST pedido sin localId (cuerpo de la app anterior)',
               crear_pedido(vendedor, {'direccionOrigen': 'Lo que mande la app', 'latitudOrigen': '13.80',
                                       'longitudOrigen': '-89.10'}), 201)
    viejo = r.json()
    comprobar('se usa el único local', viejo.get('localId') == principal['id']
              and viejo.get('direccionOrigen') == 'Domicilio editado de prueba')
    r = espera('GET recogidas pendientes (repartidor)',
               requests.get(f'{BASE}/repartidores/yo/recogidas-pendientes', headers=rider), 200)
    espera('POST cancelar el segundo pedido',
           requests.post(f"{BASE}/pedidos/{viejo['id']}/cancelar", headers=vendedor, json={'motivo': 'Prueba C4'}), 200)

    print('8) Restaurar la tienda de prueba')
    espera('PATCH restaurar el local principal',
           requests.patch(f"{url}/{principal['id']}", headers=vendedor, json=original), 200)
    final = requests.get(url, headers=vendedor).json()
    comprobar('queda un único local con los datos originales',
              len(final) == 1 and all(final[0][k] == v for k, v in original.items()), str(final)[:200])

    print()
    if fallos:
        print(f'{len(fallos)} comprobación(es) fallida(s):')
        for f in fallos:
            print('  -', f)
        sys.exit(1)
    print('Todas las comprobaciones pasaron.')


if __name__ == '__main__':
    main()
