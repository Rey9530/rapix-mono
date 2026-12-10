"""Comprobación del alcance de `GET /pedidos` y `GET /pedidos/:id` contra el
backend local: nadie ve pedidos que no le corresponden, use los filtros que use.

Qué comprueba (solo lee, salvo una cuenta CLIENTE inventada que crea y borra al final):
  - Repartidor: con `zonaId`, con `busqueda` y con ambos, todo lo que recibe
    está asignado a él (recogida o entrega).
  - Vendedor: con los mismos filtros, todo lo que recibe es suyo.
  - Rol CLIENTE: el registro público lo rechaza (400), y una cuenta con ese
    rol creada en la base local recibe el listado vacío y 403 en el detalle.
  - Admin: `zonaId` devuelve lo mismo que la base, y `zonaId` + `busqueda`
    exigen las dos condiciones.

No imprime datos personales: solo recuentos y códigos de seguimiento.

Uso: python -I entorno-local/scripts/probar-alcance-listado.py
"""

import json
import random
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

API = "http://127.0.0.1:3100/api/v1"
CONTENEDOR = "rapix-dic-postgres-1"
BASE = "rapix_dic"
CONTRASENA = "Prueba123!"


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
    estado, cuerpo = pedir(
        "POST",
        "/autenticacion/iniciar-sesion",
        cuerpo={"email": email, "contrasena": CONTRASENA},
    )
    if estado != 200:
        sys.exit(f"No se pudo iniciar sesión como {email}: {estado}")
    return cuerpo["tokenAcceso"]


def listar(token, **filtros):
    consulta = urllib.parse.urlencode({"limite": 500, **filtros})
    estado, cuerpo = pedir("GET", "/pedidos?" + consulta, token)
    if estado != 200:
        return estado, [], 0
    return estado, cuerpo["datos"], cuerpo["meta"]["total"]


def main():
    fallos = []

    def comprobar(condicion, mensaje):
        if not condicion:
            fallos.append(mensaje)

    estado, _ = pedir("GET", "/pedidos")
    comprobar(estado == 401, f"sin token debería ser 401 y fue {estado}")

    zonas = [fila[0] for fila in consultar("select id from zonas order by codigo")]
    # Texto presente en todos los teléfonos de la copia neutralizada.
    textos = ["+503", "RPX", "a"]

    # ── Repartidor ────────────────────────────────────────────────────────
    rider = sesion("rider.prueba@example.com")
    (perfil_rider,) = consultar(
        "select r.id from perfiles_repartidor r join usuarios u on u.id = r.\"usuarioId\" "
        "where u.email = 'rider.prueba@example.com'"
    )[0]
    suyos = {
        fila[0]
        for fila in consultar(
            f"select id from pedidos where \"repartidorRecogidaId\" = '{perfil_rider}' "
            f"or \"repartidorEntregaId\" = '{perfil_rider}'"
        )
    }
    total_base = int(consultar("select count(*) from pedidos")[0][0])
    _, datos, total = listar(rider)
    comprobar(total == len(suyos), f"rider sin filtros: {total} y en la base tiene {len(suyos)}")
    print(f"Repartidor de prueba: {len(suyos)} pedidos asignados de {total_base} en la base")

    ajenos_zona = ajenos_texto = consultas_rider = 0
    for zona in zonas:
        _, datos, _ = listar(rider, zonaId=zona)
        consultas_rider += 1
        ajenos_zona += sum(1 for p in datos if p["id"] not in suyos)
        for texto in textos:
            _, datos, _ = listar(rider, zonaId=zona, busqueda=texto)
            consultas_rider += 1
            ajenos_zona += sum(1 for p in datos if p["id"] not in suyos)
    for texto in textos:
        _, datos, _ = listar(rider, busqueda=texto)
        consultas_rider += 1
        ajenos_texto += sum(1 for p in datos if p["id"] not in suyos)
    print(
        f"  {consultas_rider} consultas con zonaId y/o busqueda → pedidos ajenos recibidos: "
        f"{ajenos_zona} por zona, {ajenos_texto} por búsqueda"
    )
    comprobar(ajenos_zona == 0, f"rider: {ajenos_zona} pedidos ajenos con zonaId")
    comprobar(ajenos_texto == 0, f"rider: {ajenos_texto} pedidos ajenos con busqueda")

    ajeno = consultar(
        f"select id, \"codigoSeguimiento\" from pedidos where "
        f"coalesce(\"repartidorRecogidaId\"::text,'') <> '{perfil_rider}' and "
        f"coalesce(\"repartidorEntregaId\"::text,'') <> '{perfil_rider}' limit 1"
    )
    if ajeno:
        id_ajeno, codigo_ajeno = ajeno[0]
        _, datos, _ = listar(rider, busqueda=codigo_ajeno)
        comprobar(
            not datos,
            f"rider: buscar el código ajeno {codigo_ajeno} devolvió {len(datos)} pedidos",
        )
        estado, _ = pedir("GET", f"/pedidos/{id_ajeno}", rider)
        comprobar(estado == 403, f"rider: detalle ajeno {codigo_ajeno} dio {estado}, se esperaba 403")
        print(f"  buscar el código ajeno {codigo_ajeno}: {len(datos)} resultados; su detalle: {estado}")

    # ── Vendedor ──────────────────────────────────────────────────────────
    vendedor = sesion("vendedor.prueba@example.com")
    (perfil_vendedor,) = consultar(
        "select v.id from perfiles_vendedor v join usuarios u on u.id = v.\"usuarioId\" "
        "where u.email = 'vendedor.prueba@example.com'"
    )[0]
    ajenos_vendedor = 0
    for filtros in [{}] + [{"zonaId": z} for z in zonas] + [{"busqueda": t} for t in textos]:
        _, datos, _ = listar(vendedor, **filtros)
        ajenos_vendedor += sum(1 for p in datos if p["vendedorId"] != perfil_vendedor)
    print(f"Vendedor de prueba: pedidos ajenos recibidos: {ajenos_vendedor}")
    comprobar(ajenos_vendedor == 0, f"vendedor: {ajenos_vendedor} pedidos ajenos")

    # ── Rol CLIENTE ───────────────────────────────────────────────────────
    # El registro público ya no lo admite.
    sufijo = random.randint(100000, 999999)
    correo = f"cliente.alcance.{sufijo}@example.com"
    estado, cuerpo = pedir(
        "POST",
        "/autenticacion/registrar",
        cuerpo={
            "email": correo,
            "telefono": f"20{sufijo}",
            "contrasena": CONTRASENA,
            "nombreCompleto": "Cliente Alcance Prueba",
            "rol": "CLIENTE",
        },
    )
    print(f"Registro público con rol CLIENTE: {estado}")
    comprobar(estado == 400, f"registro CLIENTE: {estado}, se esperaba 400")
    try:
        # El rol sigue existiendo en la base. Se crea una cuenta inventada con
        # ese rol directamente en la base local (con la contraseña de las
        # cuentas de prueba) para comprobar que no alcanza ningún pedido.
        consultar(
            'insert into usuarios (id, email, "hashContrasena", "nombreCompleto", rol, estado, '
            '"registroCompleto", "correoVerificadoEn", "actualizadoEn") '
            f"select gen_random_uuid()::text, '{correo}', \"hashContrasena\", 'Cliente Alcance Prueba', "
            "'CLIENTE', 'ACTIVO', true, now(), now() from usuarios "
            "where email = 'vendedor.prueba@example.com' returning 1"
        )
        cliente = sesion(correo)
        estado_lista, datos, total = listar(cliente)
        un_pedido = consultar("select id from pedidos limit 1")[0][0]
        estado_detalle, _ = pedir("GET", f"/pedidos/{un_pedido}", cliente)
        estado_eventos, _ = pedir("GET", f"/pedidos/{un_pedido}/eventos", cliente)
        print(
            f"Cuenta con rol CLIENTE: listado {estado_lista} con {total} pedidos; "
            f"detalle de un pedido cualquiera: {estado_detalle}; sus eventos: {estado_eventos}"
        )
        comprobar(estado_eventos == 403, f"CLIENTE: los eventos dieron {estado_eventos}, se esperaba 403")
        comprobar(total == 0 and not datos, f"CLIENTE: el listado devolvió {total} pedidos")
        comprobar(estado_detalle == 403, f"CLIENTE: el detalle dio {estado_detalle}, se esperaba 403")
    finally:
        consultar(f"delete from usuarios where email = '{correo}' returning 1")

    # ── Admin ─────────────────────────────────────────────────────────────
    admin = sesion("admin.prueba@example.com")
    _, _, total = listar(admin)
    comprobar(total == total_base, f"admin sin filtros: {total} y la base tiene {total_base}")
    for zona in zonas:
        en_base = int(
            consultar(
                f"select count(*) from pedidos where \"zonaOrigenId\" = '{zona}' or \"zonaDestinoId\" = '{zona}'"
            )[0][0]
        )
        _, _, total = listar(admin, zonaId=zona)
        comprobar(total == en_base, f"admin zonaId: {total} y la base da {en_base}")
        if ajeno:
            en_base = int(
                consultar(
                    f"select count(*) from pedidos where (\"zonaOrigenId\" = '{zona}' or \"zonaDestinoId\" = '{zona}') "
                    f"and \"codigoSeguimiento\" = '{codigo_ajeno}'"
                )[0][0]
            )
            _, _, total = listar(admin, zonaId=zona, busqueda=codigo_ajeno)
            comprobar(
                total == en_base,
                f"admin zonaId + busqueda: {total} y la base da {en_base} (deben cumplirse las dos)",
            )
    print(f"Admin: {total_base} pedidos sin filtros; zonaId y zonaId + busqueda comparados con la base en {len(zonas)} zonas")

    print()
    if fallos:
        print(f"FALLOS ({len(fallos)}):")
        for fallo in fallos:
            print("  -", fallo)
        sys.exit(1)
    print("TODO CORRECTO")


if __name__ == "__main__":
    main()
