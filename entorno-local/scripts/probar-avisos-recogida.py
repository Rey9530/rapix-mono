"""Prueba por HTTP los avisos de recogida del repartidor (R4) contra el
backend LOCAL: «Voy en camino» y «Ya llegué», sus límites contra repeticiones
y el registro en el historial del paquete.

Usa solo las cuentas de prueba, crea sus propios pedidos y un segundo local, y
lo borra todo al terminar. No envía nada: el backend corre en dry-run y el
push queda como una línea `[DRY-RUN]` en su log.

Uso:  python -I entorno-local/scripts/probar-avisos-recogida.py
"""

import subprocess
import sys
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import requests

BASE = 'http://localhost:3100/api/v1'
CLAVE = 'Prueba123!'
POSTGRES = 'rapix-dic-postgres-1'
REDIS = 'rapix-dic-redis-1'
CLIENTE = 'Cliente Prueba C R4'
LOCAL_2 = 'Prueba R4 Sur'
DENTRO = (13.69250, -89.21810)  # punto dentro de la zona de cobertura
URL = f'{BASE}/repartidores/yo/aviso-recogida'
URL_ANTIGUA = f'{BASE}/repartidores/yo/aviso-llegada-tienda'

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


def sql(consulta):
    salida = subprocess.run(
        ['docker', 'exec', POSTGRES, 'psql', '-U', 'postgres', '-d', 'rapix_dic',
         '-v', 'ON_ERROR_STOP=1', '-At', '-F', '|', '-c', consulta],
        capture_output=True, text=True, check=True, encoding='utf-8').stdout
    return [linea.split('|') for linea in salida.splitlines() if linea]


def redis(*argumentos):
    return subprocess.run(['docker', 'exec', REDIS, 'redis-cli', *argumentos],
                          capture_output=True, text=True, check=True).stdout.strip()


def crear_pedido(cab, local_id):
    datos = {
        'nombreCliente': CLIENTE,
        'telefonoCliente': '20000001',
        'direccionDestino': 'Destino de prueba R4',
        'latitudDestino': '13.70',
        'longitudDestino': '-89.20',
        'metodoPago': 'PREPAGADO',
        'programadoPara': datetime.now(timezone(timedelta(hours=-6))).strftime('%Y-%m-%d'),
        'localId': local_id,
    }
    r = requests.post(f'{BASE}/pedidos', headers=cab,
                      files={k: (None, str(v)) for k, v in datos.items()}, timeout=30)
    r.raise_for_status()
    return r.json()


def atrasar_avisos(tipo_evento, minutos):
    """Envejece los avisos de prueba para no tener que esperar de verdad."""
    sql(f"""update eventos_pedido set "creadoEn" = "creadoEn" - interval '{minutos} minutes'
            where tipo = '{tipo_evento}' and "pedidoId" in
              (select id from pedidos where "nombreCliente" = '{CLIENTE}')""")


def avisar(cab, pedido_id, tipo, url=URL, **extra):
    cuerpo = {'pedidoId': pedido_id, **extra}
    if tipo:
        cuerpo['tipo'] = tipo
    return requests.post(url, headers=cab, json=cuerpo, timeout=30)


def ultima_notificacion(usuario_id):
    fila = sql(f"""select titulo, cuerpo, estado, coalesce("mensajeError", ''), datos::text
                   from notificaciones where "usuarioId" = '{usuario_id}' and canal = 'PUSH'
                   order by "creadoEn" desc limit 1""")
    return fila[0] if fila else None


def limpiar(vendedor, segundo_local_id):
    sql(f"""delete from notificaciones where datos->>'pedidoId' in
              (select id from pedidos where "nombreCliente" = '{CLIENTE}');
            delete from pedidos where "nombreCliente" = '{CLIENTE}';""")
    if segundo_local_id:
        requests.delete(f'{BASE}/usuarios/yo/locales/{segundo_local_id}', headers=vendedor, timeout=20)


def main():
    vendedor = sesion('vendedor.prueba@example.com')
    rider = sesion('rider.prueba@example.com')
    id_rider = sql("""select pr.id from perfiles_repartidor pr join usuarios u on u.id = pr."usuarioId"
                      where u.email = 'rider.prueba@example.com'""")[0][0]
    id_usuario_vendedor = sql("select id from usuarios where email = 'vendedor.prueba@example.com'")[0][0]
    locales = requests.get(f'{BASE}/usuarios/yo/locales', headers=vendedor, timeout=20).json()
    principal = next(local for local in locales if local['esPrincipal'])
    segundo = None
    try:
        print('0) Preparación: 2 pedidos en el local principal y 1 en un segundo local')
        limpiar(vendedor, None)
        r = requests.post(f'{BASE}/usuarios/yo/locales', headers=vendedor, timeout=20,
                          json={'nombre': LOCAL_2, 'direccion': 'Dirección ficticia 456',
                                'latitud': DENTRO[0], 'longitud': DENTRO[1]})
        r.raise_for_status()
        segundo = r.json()
        a1 = crear_pedido(vendedor, principal['id'])
        a2 = crear_pedido(vendedor, principal['id'])
        b1 = crear_pedido(vendedor, segundo['id'])
        sql(f"""update pedidos set estado = 'ASIGNADO', "repartidorRecogidaId" = '{id_rider}'
                where "nombreCliente" = '{CLIENTE}'""")
        ajeno = sql(f"""select id from pedidos where estado = 'ASIGNADO'
                        and "repartidorRecogidaId" is distinct from '{id_rider}' limit 1""")
        entregado = sql(f"""select id from pedidos where estado = 'ENTREGADO'
                            and "repartidorRecogidaId" = '{id_rider}' limit 1""")

        print('1) Guardias y validaciones')
        espera('sin token', requests.post(URL, json={'pedidoId': a1['id'], 'tipo': 'LLEGUE'}), 401)
        espera('con vendedor', avisar(vendedor, a1['id'], 'LLEGUE'), 403)
        espera('sin tipo', avisar(rider, a1['id'], None), 400)
        espera('tipo inválido', avisar(rider, a1['id'], 'CERCA'), 400)
        espera('pedidoId no UUID', avisar(rider, 'abc', 'LLEGUE'), 400)
        espera('pedido inexistente', avisar(rider, str(uuid.uuid4()), 'LLEGUE'), 404, 'PEDIDO_NO_ENCONTRADO')
        if ajeno:
            espera('pedido de otro repartidor', avisar(rider, ajeno[0][0], 'LLEGUE'), 403,
                   'PEDIDO_NO_ASIGNADO_A_ESTE_RIDER')
        if entregado:
            espera('pedido ya entregado', avisar(rider, entregado[0][0], 'LLEGUE'), 409, 'PEDIDO_ESTADO_INVALIDO')
        comprobar('ninguna validación fallida dejó eventos',
                  sql(f"""select count(*) from eventos_pedido e join pedidos p on p.id = e."pedidoId"
                          where p."nombreCliente" = '{CLIENTE}' and e.tipo is not null""")[0][0] == '0')

        print('2) «Voy en camino»')
        antes = datetime.now(timezone.utc)
        r = espera('primer aviso', avisar(rider, a1['id'], 'EN_CAMINO', latitud=13.7, longitud=-89.2), 200)
        cuerpo = r.json()
        comprobar('vale para los 2 paquetes de la parada', cuerpo.get('pedidos') == 2, str(cuerpo))
        comprobar('queda como ENVIADO (dry-run)', cuerpo.get('estadoNotificacion') == 'ENVIADO', str(cuerpo))
        proximo = datetime.fromisoformat(cuerpo['proximoPermitidoEn'].replace('Z', '+00:00'))
        comprobar('podrá repetirse en ~30 min', abs((proximo - antes).total_seconds() - 1800) < 30, str(cuerpo))
        comprobar('sin tope diario', cuerpo.get('restantesHoy') is None, str(cuerpo))
        eventos = sql(f"""select e."pedidoId", e.estado, e.tipo, e.notas, e."creadoEn", e.latitud
                          from eventos_pedido e join pedidos p on p.id = e."pedidoId"
                          where p."nombreCliente" = '{CLIENTE}' and e.tipo is not null""")
        comprobar('un evento AVISO_EN_CAMINO por paquete de la parada, mismo instante',
                  len(eventos) == 2 and {e[0] for e in eventos} == {a1['id'], a2['id']}
                  and all(e[1] == 'ASIGNADO' and e[2] == 'AVISO_EN_CAMINO' for e in eventos)
                  and eventos[0][4] == eventos[1][4] and eventos[0][5] == '13.7', str(eventos))
        titulo, texto, estado, error, datos = ultima_notificacion(id_usuario_vendedor)
        comprobar('texto: «va en camino a tu local «…» por 2 paquetes»',
                  titulo == 'Tu repartidor va en camino'
                  and f'va en camino a tu local «{principal["nombre"]}» por 2 paquetes.' in texto, texto)
        comprobar('aviso normal: sin canal de alarma',
                  '"tipo": "RIDER_EN_CAMINO"' in datos and 'canalAndroid' not in datos, datos)
        r = espera('repetido enseguida', avisar(rider, a2['id'], 'EN_CAMINO'), 429, 'AVISO_RECOGIDA_LIMITE')
        comprobar('dice por qué y cuándo reintentar',
                  r.json().get('motivo') == 'ESPERA' and r.json().get('reintentarEn')
                  and 'Podrás repetirlo en 30 min' in r.json().get('mensaje', ''), r.text[:200])
        r = espera('a otra parada (segundo local) sí se puede', avisar(rider, b1['id'], 'EN_CAMINO'), 200)
        comprobar('la otra parada tiene 1 paquete', r.json().get('pedidos') == 1, r.text[:200])
        _, texto, *_ = ultima_notificacion(id_usuario_vendedor)
        comprobar('texto con el nombre del segundo local y singular',
                  f'va en camino a tu local «{LOCAL_2}» por 1 paquete.' in texto, texto)
        atrasar_avisos('AVISO_EN_CAMINO', 31)
        espera('pasados 31 min se puede repetir', avisar(rider, a1['id'], 'EN_CAMINO'), 200)

        print('3) «Ya llegué»')
        r = espera('primer aviso', avisar(rider, a1['id'], 'LLEGUE'), 200)
        comprobar('quedan 2 hoy', r.json().get('restantesHoy') == 2 and r.json().get('pedidos') == 2, r.text[:200])
        titulo, texto, estado, error, datos = ultima_notificacion(id_usuario_vendedor)
        comprobar('texto: «ya llegó … y te espera afuera»',
                  titulo == 'Tu repartidor ya llegó'
                  and f'ya llegó a tu local «{principal["nombre"]}» y te espera afuera por 2 paquetes.' in texto,
                  texto)
        comprobar('pide el canal de alarma y su sonido',
                  '"canalAndroid": "rapix_llegada_repartidor"' in datos
                  and '"sonido": "llegada_repartidor"' in datos and '"tipo": "RIDER_EN_TIENDA"' in datos, datos)
        r = espera('repetido enseguida', avisar(rider, a1['id'], 'LLEGUE'), 429, 'AVISO_RECOGIDA_LIMITE')
        comprobar('motivo ESPERA (3 min)', r.json().get('motivo') == 'ESPERA'
                  and 'Podrás repetirlo en 3 min' in r.json().get('mensaje', ''), r.text[:200])
        atrasar_avisos('AVISO_LLEGADA', 4)
        r = espera('segundo, pasados 4 min', avisar(rider, a2['id'], 'LLEGUE'), 200)
        comprobar('queda 1 hoy', r.json().get('restantesHoy') == 1, r.text[:200])
        atrasar_avisos('AVISO_LLEGADA', 4)
        r = espera('tercero', avisar(rider, a1['id'], 'LLEGUE'), 200)
        comprobar('no queda ninguno y no hay próxima hora',
                  r.json().get('restantesHoy') == 0 and r.json().get('proximoPermitidoEn') is None, r.text[:200])
        atrasar_avisos('AVISO_LLEGADA', 4)
        r = espera('cuarto del día', avisar(rider, a1['id'], 'LLEGUE'), 429, 'AVISO_RECOGIDA_LIMITE')
        comprobar('motivo MAXIMO_DIARIO y sugiere llamar',
                  r.json().get('motivo') == 'MAXIMO_DIARIO' and r.json().get('reintentarEn') is None
                  and 'llámalo' in r.json().get('mensaje', ''), r.text[:200])
        r = espera('endpoint antiguo (alias de LLEGUE) en la otra parada',
                   avisar(rider, b1['id'], None, url=URL_ANTIGUA), 200)
        comprobar('el alias responde como LLEGUE', r.json().get('tipo') == 'LLEGUE'
                  and r.json().get('restantesHoy') == 2, r.text[:200])
        espera('el alias comparte el límite', avisar(rider, b1['id'], 'LLEGUE'), 429, 'AVISO_RECOGIDA_LIMITE')

        print('4) Simultáneos y cuota general')
        atrasar_avisos('AVISO_EN_CAMINO', 31)
        with ThreadPoolExecutor(max_workers=6) as grupo:
            estados = sorted(r.status_code for r in grupo.map(
                lambda _: avisar(rider, a1['id'], 'EN_CAMINO'), range(6)))
        comprobar('6 toques a la vez: solo pasa uno', estados == [200, 429, 429, 429, 429, 429], str(estados))
        clave_cuota = f'notif:cuota:{id_usuario_vendedor}'
        cuota_previa = redis('GET', clave_cuota)
        redis('SET', clave_cuota, '999', 'EX', '600')
        atrasar_avisos('AVISO_EN_CAMINO', 31)
        espera('con la cuota de 20/h agotada el aviso sale igual', avisar(rider, a1['id'], 'EN_CAMINO'), 200)
        _, _, estado, error, _ = ultima_notificacion(id_usuario_vendedor)
        comprobar('no se descartó por RATE_LIMIT', estado == 'ENVIADO' and error == '', f'{estado} {error}')
        comprobar('y no consumió cuota', redis('GET', clave_cuota) == '999')
        if cuota_previa:
            redis('SET', clave_cuota, cuota_previa, 'EX', '3600')
        else:
            redis('DEL', clave_cuota)

        print('5) Historial')
        r = espera('GET /pedidos/:id (vendedor)', requests.get(f"{BASE}/pedidos/{a1['id']}", headers=vendedor), 200)
        eventos = r.json()['eventos']
        tipos = [e.get('tipo') for e in eventos]
        comprobar('el historial trae los avisos con su tipo',
                  'AVISO_EN_CAMINO' in tipos and 'AVISO_LLEGADA' in tipos and tipos.count('AVISO_LLEGADA') == 3,
                  str(tipos))
        # (La prueba envejece los avisos, así que no se mira el orden.)
        comprobar('los cambios de estado siguen sin tipo',
                  tipos.count(None) >= 1
                  and all((e.get('tipo') is None) == ('avisó' not in (e.get('notas') or '')) for e in eventos),
                  str(tipos))
        r = espera('GET /pedidos/:id/eventos', requests.get(f"{BASE}/pedidos/{a1['id']}/eventos", headers=vendedor), 200)
        comprobar('la lista de eventos también los trae',
                  any(e.get('tipo') == 'AVISO_LLEGADA' and 'ya llegó al local' in (e.get('notas') or '')
                      for e in r.json()), r.text[:200])
        r = espera('seguimiento público', requests.get(f"{BASE}/pedidos/seguimiento/{a1['codigoSeguimiento']}"), 200)
        estados_publicos = [e['estado'] for e in r.json().get('eventos', [])]
        comprobar('el seguimiento público no muestra los avisos',
                  estados_publicos.count('ASIGNADO') <= 1 and len(estados_publicos) <= 2, str(estados_publicos))
    finally:
        limpiar(vendedor, segundo['id'] if segundo else None)
        restantes = requests.get(f'{BASE}/usuarios/yo/locales', headers=vendedor, timeout=20).json()
        comprobar('limpieza: la tienda de prueba vuelve a tener un solo local', len(restantes) == 1, str(restantes)[:200])

    print()
    if fallos:
        print(f'{len(fallos)} FALLO(S):')
        for fallo in fallos:
            print('  -', fallo)
        sys.exit(1)
    print('Todas las comprobaciones pasaron.')


if __name__ == '__main__':
    main()
