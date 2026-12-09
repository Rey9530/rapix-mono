"""Comprobación de R3 contra el backend local: el total a cobrar que expone el
API coincide con lo que el backend registra en la caja del repartidor.

Recorre TODOS los pedidos de la base local (solo lee) y compara, por pedido:
  - `totalACobrarEntrega` de `GET /pedidos/:id` con el movimiento
    `COBRO_ENTREGA` registrado (si el pedido ya se entregó) y con la regla
    (monto contra entrega solo si el pago es contra entrega);
  - `totalACobrarRecogida` con el movimiento `COBRO_RECOGIDA` (si ya se
    recogió) y con la regla (envío solo si se factura por envío).

No imprime datos personales: solo códigos de seguimiento y montos.

Uso: python -I entorno-local/scripts/probar-cobros.py
"""

import json
import subprocess
import sys
import urllib.error
import urllib.request
from collections import Counter

sys.stdout.reconfigure(encoding="utf-8")

API = "http://127.0.0.1:3100/api/v1"
CONTENEDOR = "rapix-dic-postgres-1"
BASE = "rapix_dic"


def pedir(metodo, ruta, token=None, cuerpo=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    cabeceras = {"Content-Type": "application/json"}
    if token:
        cabeceras["Authorization"] = "Bearer " + token
    peticion = urllib.request.Request(
        API + ruta, data=datos, method=metodo, headers=cabeceras
    )
    try:
        with urllib.request.urlopen(peticion) as respuesta:
            return respuesta.status, json.load(respuesta)
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b"null")


def consultar(sql):
    salida = subprocess.run(
        ["docker", "exec", CONTENEDOR, "psql", "-U", "postgres", "-d", BASE, "-At", "-F", "|", "-c", sql],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return [linea.split("|") for linea in salida.splitlines() if linea]


def sesion(email):
    _, cuerpo = pedir(
        "POST",
        "/autenticacion/iniciar-sesion",
        cuerpo={"email": email, "contrasena": "Prueba123!"},
    )
    return cuerpo.get("tokenAcceso") or cuerpo.get("accessToken")


def main():
    fallos = []

    def comprobar(condicion, mensaje):
        if not condicion:
            fallos.append(mensaje)

    estado, _ = pedir("GET", "/pedidos/00000000-0000-4000-8000-000000000000")
    comprobar(estado == 401, f"sin token debería ser 401 y fue {estado}")

    admin = sesion("admin.prueba@example.com")
    filas = consultar(
        'select p.id, p."codigoSeguimiento", p.estado, p."metodoPago", p."modoFacturacion", '
        'coalesce(p."costoEnvio",0), coalesce(p."montoContraEntrega",0), '
        "coalesce((select sum(m.monto) from movimientos_caja_repartidor m "
        "where m.\"pedidoId\"=p.id and m.tipo='COBRO_ENTREGA'),-1), "
        "coalesce((select sum(m.monto) from movimientos_caja_repartidor m "
        "where m.\"pedidoId\"=p.id and m.tipo='COBRO_RECOGIDA'),-1) "
        "from pedidos p order by p.\"creadoEn\""
    )
    por_tipo = Counter()
    con_caja_entrega = con_caja_recogida = 0
    for id_, codigo, _estado, metodo, modo, envio, monto, caja_entrega, caja_recogida in filas:
        envio, monto = float(envio), float(monto)
        caja_entrega, caja_recogida = float(caja_entrega), float(caja_recogida)
        estado_http, pedido = pedir("GET", f"/pedidos/{id_}", admin)
        comprobar(estado_http == 200, f"{codigo}: GET devolvió {estado_http}")
        if estado_http != 200:
            continue
        total_entrega = float(pedido["totalACobrarEntrega"])
        total_recogida = float(pedido["totalACobrarRecogida"])
        regla_entrega = monto if metodo == "CONTRA_ENTREGA" else 0.0
        regla_recogida = envio if modo == "POR_ENVIO" else 0.0
        comprobar(
            abs(total_entrega - regla_entrega) < 0.005,
            f"{codigo}: totalACobrarEntrega={total_entrega} y la regla da {regla_entrega}",
        )
        comprobar(
            abs(total_recogida - regla_recogida) < 0.005,
            f"{codigo}: totalACobrarRecogida={total_recogida} y la regla da {regla_recogida}",
        )
        # Lo registrado en caja (cuando existe) debe ser lo mismo que se muestra.
        if caja_entrega >= 0:
            con_caja_entrega += 1
            comprobar(
                abs(total_entrega - caja_entrega) < 0.005,
                f"{codigo}: se muestra {total_entrega} pero la caja registró {caja_entrega} en la entrega",
            )
        if caja_recogida >= 0:
            con_caja_recogida += 1
            comprobar(
                abs(total_recogida - caja_recogida) < 0.005,
                f"{codigo}: se muestra {total_recogida} pero la caja registró {caja_recogida} en la recogida",
            )
        por_tipo[(metodo, modo, "cobra" if total_entrega > 0 else "no cobra")] += 1

    print(f"Pedidos revisados: {len(filas)}")
    for (metodo, modo, cobra), cantidad in sorted(por_tipo.items()):
        print(f"  {metodo} + {modo}: {cantidad} ({cobra} en la entrega)")
    print(f"Con cobro de entrega registrado en caja: {con_caja_entrega}")
    print(f"Con cobro de recogida registrado en caja: {con_caja_recogida}")

    # El repartidor recibe los mismos totales en sus listas.
    rider = sesion("rider.prueba@example.com")
    for ruta in ("recogidas-pendientes", "entregas-pendientes", "pedidos"):
        estado_http, lista = pedir("GET", f"/repartidores/yo/{ruta}", rider)
        comprobar(estado_http == 200, f"/repartidores/yo/{ruta}: {estado_http}")
        elementos = lista if isinstance(lista, list) else []
        comprobar(
            all("totalACobrarEntrega" in p and "totalACobrarRecogida" in p for p in elementos),
            f"/repartidores/yo/{ruta}: falta algún total",
        )
        print(f"/repartidores/yo/{ruta}: {len(elementos)} pedidos, todos con sus totales")

    if fallos:
        print(f"\n{len(fallos)} FALLO(S):")
        for fallo in fallos[:20]:
            print("  -", fallo)
        sys.exit(1)
    print("\nTodas las comprobaciones pasaron.")


if __name__ == "__main__":
    main()
