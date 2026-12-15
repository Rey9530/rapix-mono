"""Prueba por HTTP el «valor del paquete» contra el backend LOCAL (ajuste a R3,
15 dic 2026): el vendedor da el valor del paquete y el backend guarda como
monto contra entrega el paquete + el envío que el vendedor paga al recoger
(7 + 3 = 10). Caja y depósitos no cambian: se cobran 3 al recoger, 10 al
entregar, y al vendedor se le deben 10.

Usa solo las cuentas de prueba, crea sus propios pedidos (cliente «Cliente
Prueba C VP») y un paquete recargado temporal, y lo borra todo al terminar.
No envía nada: el backend corre en dry-run.

Uso:  python -I entorno-local/scripts/probar-valor-paquete.py
"""

import struct
import subprocess
import sys
import zlib
from datetime import datetime, timedelta, timezone

import requests

BASE = 'http://localhost:3100/api/v1'
CLAVE = 'Prueba123!'
POSTGRES = 'rapix-dic-postgres-1'
CLIENTE = 'Cliente Prueba C VP'
PAQUETE_PRUEBA = 'Paquete prueba VP'
DESTINO = (13.70, -89.20)  # dentro de la zona de cobertura local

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


def igual(nombre, real, esperado):
    comprobar(f'{nombre} = {esperado:.2f}', real is not None and abs(float(real) - esperado) < 0.005,
              f'recibido {real}')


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


def png_minimo():
    """PNG válido de 1×1 para la foto de entrega."""
    def bloque(tipo, datos):
        return (struct.pack('>I', len(datos)) + tipo + datos
                + struct.pack('>I', zlib.crc32(tipo + datos) & 0xFFFFFFFF))
    return (b'\x89PNG\r\n\x1a\n'
            + bloque(b'IHDR', struct.pack('>IIBBBBB', 1, 1, 8, 2, 0, 0, 0))
            + bloque(b'IDAT', zlib.compress(b'\x00\xff\xff\xff'))
            + bloque(b'IEND', b''))


class Prueba:
    def __init__(self):
        self.vendedor = sesion('vendedor.prueba@example.com')
        self.admin = sesion('admin.prueba@example.com')
        self.rider = sesion('rider.prueba@example.com')
        self.id_rider = sql("""select pr.id from perfiles_repartidor pr join usuarios u on u.id = pr."usuarioId"
                               where u.email = 'rider.prueba@example.com'""")[0][0]
        self.id_vendedor = sql("""select pv.id from perfiles_vendedor pv join usuarios u on u.id = pv."usuarioId"
                                  where u.email = 'vendedor.prueba@example.com'""")[0][0]
        self.entregados = 0
        contexto = requests.get(f'{BASE}/pedidos/contexto-vendedor', headers=self.vendedor, timeout=20).json()
        locales = contexto.get('locales') or []
        self.local_id = locales[0]['id'] if locales else None

    def preview(self):
        return requests.get(f'{BASE}/pedidos/preview-costo-envio', headers=self.vendedor, timeout=20).json()

    def crear(self, cab=None, **campos):
        datos = {
            'nombreCliente': CLIENTE,
            'telefonoCliente': '20009101',
            'direccionDestino': 'Destino de prueba VP',
            'latitudDestino': DESTINO[0],
            'longitudDestino': DESTINO[1],
            'metodoPago': 'CONTRA_ENTREGA',
            'programadoPara': datetime.now(timezone(timedelta(hours=-6))).strftime('%Y-%m-%d'),
            **campos,
        }
        if self.local_id:
            datos['localId'] = self.local_id
        datos = {k: v for k, v in datos.items() if v is not None}
        # Multipart, como lo manda la app del cliente.
        return requests.post(f'{BASE}/pedidos', headers=cab if cab is not None else self.vendedor,
                             files={k: (None, str(v)) for k, v in datos.items()}, timeout=30)

    def detalle(self, pedido_id):
        return requests.get(f'{BASE}/pedidos/{pedido_id}', headers=self.vendedor, timeout=20).json()

    def editar(self, pedido_id, cuerpo, cab=None):
        return requests.patch(f'{BASE}/pedidos/{pedido_id}', headers=cab or self.vendedor,
                              json=cuerpo, timeout=20)

    def saldo_pendiente(self):
        r = requests.get(f'{BASE}/vendedores/yo/saldo-pendiente', headers=self.vendedor, timeout=20)
        r.raise_for_status()
        return float(r.json()['totalPendiente'])

    def ciclo_completo(self, pedido_id):
        pasos = [
            # El repartidor de prueba hace la recogida y la entrega: así la
            # asignación automática no le da la entrega a otro.
            ('asignar', self.admin, {'repartidorRecogidaId': self.id_rider,
                                     'repartidorEntregaId': self.id_rider}),
            ('recoger', self.rider, {}),
            ('en-transito', self.rider, {}),
            ('llegar-intercambio', self.rider, {}),
            ('tomar-entrega', self.rider, {}),
        ]
        for paso, cab, cuerpo in pasos:
            r = requests.post(f'{BASE}/pedidos/{pedido_id}/{paso}', headers=cab, json=cuerpo, timeout=30)
            if r.status_code not in (200, 201):
                comprobar(f'ciclo: {paso}', False, f'{r.status_code} {r.text[:200]}')
                return False
        r = requests.post(f'{BASE}/pedidos/{pedido_id}/entregar', headers=self.rider,
                          files={'foto': ('entrega.png', png_minimo(), 'image/png'),
                                 'recibidoPor': (None, 'Prueba')}, timeout=30)
        if r.status_code != 200:
            comprobar('ciclo: entregar', False, f'{r.status_code} {r.text[:200]}')
            return False
        self.entregados += 1
        return True

    def caja(self, pedido_id):
        filas = sql(f"""select tipo, monto from movimientos_caja_repartidor
                        where "pedidoId" = '{pedido_id}' order by tipo""")
        return {tipo: float(monto) for tipo, monto in filas}

    def limpiar(self):
        sql(f"""begin;
                delete from movimientos_caja_repartidor where "pedidoId" in
                  (select id from pedidos where "nombreCliente" = '{CLIENTE}');
                delete from notificaciones where datos->>'pedidoId' in
                  (select id from pedidos where "nombreCliente" = '{CLIENTE}');
                delete from pedidos where "nombreCliente" = '{CLIENTE}';
                delete from paquetes_recargados where nombre = '{PAQUETE_PRUEBA}'
                  and "vendedorId" = '{self.id_vendedor}';
                update perfiles_repartidor set "totalEntregas" = "totalEntregas" - {self.entregados}
                  where id = '{self.id_rider}';
                commit;""")
        self.entregados = 0


def main():
    p = Prueba()
    p.limpiar()  # restos de una pasada anterior interrumpida
    vista = p.preview()
    if vista.get('fuente') == 'PAQUETE':
        sys.exit('El vendedor de prueba tiene un paquete recargado activo: '
                 'la prueba necesita que facture por envío.')
    envio = float(vista['costoEnvio'])
    print(f'Envío del vendedor de prueba: {envio:.2f} ({vista["fuente"]})')
    try:
        print('\n1. Crear con valorPaquete')
        espera('sin token', requests.post(f'{BASE}/pedidos', timeout=20), 401)
        espera('con rol repartidor', p.crear(cab=p.rider, valorPaquete=7), 403)
        r = espera('valorPaquete 7', p.crear(valorPaquete=7), 201)
        pedido = r.json()
        igual('montoContraEntrega guardado', pedido.get('montoContraEntrega'), 7 + envio)
        comprobar('modoFacturacion POR_ENVIO', pedido.get('modoFacturacion') == 'POR_ENVIO')
        comprobar('la respuesta no trae valorPaquete', 'valorPaquete' not in pedido)
        d = p.detalle(pedido['id'])
        igual('GET totalACobrarEntrega', d.get('totalACobrarEntrega'), 7 + envio)
        igual('GET totalACobrarRecogida', d.get('totalACobrarRecogida'), envio)

        r = espera('valorPaquete 7.10 (centavos)', p.crear(valorPaquete=7.1), 201)
        igual('montoContraEntrega', r.json().get('montoContraEntrega'), 7.1 + envio)

        print('\n2. Validaciones al crear')
        espera('valorPaquete y montoContraEntrega a la vez', p.crear(valorPaquete=7, montoContraEntrega=10),
               400, 'PEDIDO_MONTO_DUPLICADO')
        espera('valorPaquete con PREPAGADO', p.crear(metodoPago='PREPAGADO', valorPaquete=7),
               400, 'PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA')
        espera('valorPaquete negativo', p.crear(valorPaquete=-1), 400, 'valorPaquete')
        espera('valorPaquete cero', p.crear(valorPaquete=0), 400, 'valorPaquete')
        espera('valorPaquete no numérico', p.crear(valorPaquete='abc'), 400, 'valorPaquete')
        espera('contra entrega sin ningún monto', p.crear(), 400, 'valorPaquete')

        print('\n3. Compatibilidad: montoContraEntrega como siempre (admin, apps anteriores)')
        r = espera('montoContraEntrega 19', p.crear(montoContraEntrega=19), 201)
        igual('montoContraEntrega guardado sin sumar nada', r.json().get('montoContraEntrega'), 19)
        prepagado = espera('prepagado sin monto', p.crear(metodoPago='PREPAGADO'), 201).json()

        print('\n4. Editar con valorPaquete')
        r = espera('PATCH valorPaquete 8', p.editar(pedido['id'], {'valorPaquete': 8}), 200)
        igual('montoContraEntrega', r.json().get('montoContraEntrega'), 8 + envio)
        igual('GET totalACobrarEntrega', p.detalle(pedido['id']).get('totalACobrarEntrega'), 8 + envio)
        espera('PATCH valorPaquete y montoContraEntrega', p.editar(pedido['id'], {'valorPaquete': 8, 'montoContraEntrega': 11}),
               400, 'PEDIDO_MONTO_DUPLICADO')
        espera('PATCH pasar a PREPAGADO con valorPaquete', p.editar(pedido['id'], {'metodoPago': 'PREPAGADO', 'valorPaquete': 8}),
               400, 'PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA')
        espera('PATCH valorPaquete a un prepagado', p.editar(prepagado['id'], {'valorPaquete': 5}),
               400, 'PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA')
        r = espera('PATCH prepagado → contra entrega con valorPaquete 5',
                   p.editar(prepagado['id'], {'metodoPago': 'CONTRA_ENTREGA', 'valorPaquete': 5}), 200)
        igual('montoContraEntrega', r.json().get('montoContraEntrega'), 5 + envio)
        espera('PATCH sin token', requests.patch(f'{BASE}/pedidos/{pedido["id"]}', json={'valorPaquete': 9}, timeout=20), 401)
        espera('PATCH con rol repartidor', p.editar(pedido['id'], {'valorPaquete': 9}, cab=p.rider), 403)
        espera('PATCH valorPaquete negativo', p.editar(pedido['id'], {'valorPaquete': -2}), 400, 'valorPaquete')
        r = espera('PATCH del admin con montoContraEntrega 30 (sin cambios)',
                   p.editar(prepagado['id'], {'montoContraEntrega': 30}, cab=p.admin), 200)
        igual('montoContraEntrega', r.json().get('montoContraEntrega'), 30)
        auditoria = sql(f"""select count(*) from eventos_pedido where "pedidoId" = '{pedido['id']}'
                            and notas ilike '%monto contra entrega%'""")
        comprobar('el cambio queda en el historial como «monto contra entrega»', int(auditoria[0][0]) >= 1)

        print('\n5. Ciclo completo: caja y depósito')
        antes = p.saldo_pendiente()
        if p.ciclo_completo(pedido['id']):
            caja = p.caja(pedido['id'])
            igual('caja COBRO_RECOGIDA (el vendedor paga el envío)', caja.get('COBRO_RECOGIDA'), envio)
            igual('caja COBRO_ENTREGA (el cliente paga paquete + envío)', caja.get('COBRO_ENTREGA'), 8 + envio)
            igual('saldo pendiente de depósito del vendedor sube', p.saldo_pendiente() - antes, 8 + envio)
            neto = (p.saldo_pendiente() - antes) - caja.get('COBRO_RECOGIDA', 0)
            igual('neto del vendedor (depósito − envío pagado)', neto, 8)

        print('\n6. Con paquete recargado: no se suma envío')
        regla = sql('select id from reglas_tarifa limit 1')[0][0]
        sql(f"""insert into paquetes_recargados (id, "vendedorId", "reglaTarifaId", nombre, "enviosTotales",
                  "enviosRestantes", precio, estado, "actualizadoEn")
                values (gen_random_uuid(), '{p.id_vendedor}', '{regla}', '{PAQUETE_PRUEBA}', 1, 1, 0, 'ACTIVO', now())""")
        comprobar('preview con fuente PAQUETE', p.preview().get('fuente') == 'PAQUETE')
        r = espera('valorPaquete 7 con paquete', p.crear(valorPaquete=7), 201)
        con_paquete = r.json()
        comprobar('modoFacturacion PAQUETE', con_paquete.get('modoFacturacion') == 'PAQUETE')
        igual('montoContraEntrega', con_paquete.get('montoContraEntrega'), 7)
        d = p.detalle(con_paquete['id'])
        igual('GET totalACobrarRecogida', d.get('totalACobrarRecogida'), 0)
        igual('GET totalACobrarEntrega', d.get('totalACobrarEntrega'), 7)
        r = espera('PATCH valorPaquete 9 con paquete', p.editar(con_paquete['id'], {'valorPaquete': 9}), 200)
        igual('montoContraEntrega', r.json().get('montoContraEntrega'), 9)
    finally:
        p.limpiar()
        quedan = sql(f"""select (select count(*) from pedidos where "nombreCliente" = '{CLIENTE}'),
                                (select count(*) from paquetes_recargados where nombre = '{PAQUETE_PRUEBA}')""")[0]
        print(f'\nLimpieza: pedidos de prueba {quedan[0]}, paquetes de prueba {quedan[1]}')

    if fallos:
        print(f'\n{len(fallos)} FALLO(S):')
        for fallo in fallos:
            print('  -', fallo)
        sys.exit(1)
    print('\nTodas las comprobaciones pasaron.')


if __name__ == '__main__':
    main()
