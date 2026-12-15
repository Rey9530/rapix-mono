"""Cambios simultáneos de los interruptores de la coordinación (W2) contra el
backend local: el «Último cambio» que muestra el panel debe coincidir siempre
con el valor guardado.

En cada ronda se mandan a la vez varios PATCH con valores opuestos al mismo
interruptor y, cuando terminan, se compara en la base el valor del interruptor
con el último registro de auditoría de esa acción. Sin bloqueo, dos cambios
simultáneos leen el mismo valor anterior: uno de ellos no se audita y el panel
atribuye el valor a quien no lo puso.

No envía nada ni toca datos reales: solo los interruptores generales y el del
vendedor de prueba, que se devuelven a su valor al terminar.

Requisitos: backend local levantado (arrancar-backend.ps1) y el stack Docker.

Uso: python -I entorno-local/scripts/probar-concurrencia-interruptores.py [rondas]
"""

import json
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

sys.stdout.reconfigure(encoding="utf-8")

API = "http://127.0.0.1:3100/api/v1"
CONTENEDOR = "rapix-dic-postgres-1"
BASE = "rapix_dic"
CONTRASENA = "Prueba123!"
SIMULTANEOS = 4


def pedir(metodo, ruta, token=None, cuerpo=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    cabeceras = {"Content-Type": "application/json"}
    if token:
        cabeceras["Authorization"] = "Bearer " + token
    peticion = urllib.request.Request(API + ruta, data=datos, method=metodo, headers=cabeceras)
    try:
        with urllib.request.urlopen(peticion) as respuesta:
            texto = respuesta.read()
            return respuesta.status, json.loads(texto) if texto else None
    except urllib.error.HTTPError as error:
        return error.code, None


def sql(consulta):
    salida = subprocess.run(
        ["docker", "exec", CONTENEDOR, "psql", "-U", "postgres", "-d", BASE, "-At", "-F", "|", "-c", consulta],
        capture_output=True, text=True, check=True,
    )
    return salida.stdout.strip()


def sesion(email):
    estado, cuerpo = pedir("POST", "/autenticacion/iniciar-sesion", cuerpo={"email": email, "contrasena": CONTRASENA})
    if estado not in (200, 201):
        sys.exit(f"No se pudo iniciar sesión con {email} (HTTP {estado})")
    return cuerpo["tokenAcceso"]


def ultimo_auditado(accion, entidad_id):
    return sql(
        "select metadatos->>'activo' from registros_auditoria "
        f"where accion = '{accion}' and \"entidadId\" = '{entidad_id}' "
        "order by \"creadoEn\" desc limit 1"
    )


def rondas_de(nombre, rondas, valor_guardado, auditado, cambiar):
    """Devuelve cuántas rondas terminaron con el panel desmintiendo al valor."""
    discrepancias = 0
    errores = 0
    for ronda in range(rondas):
        valores = [indice % 2 == ronda % 2 for indice in range(SIMULTANEOS)]
        with ThreadPoolExecutor(max_workers=SIMULTANEOS) as hilos:
            estados = list(hilos.map(cambiar, valores))
        errores += sum(1 for estado in estados if estado != 200)
        valor = valor_guardado()
        ultimo = auditado()
        if ultimo != valor:
            discrepancias += 1
    print(f"   {nombre}: {rondas} rondas de {SIMULTANEOS} cambios simultáneos → "
          f"{discrepancias} con «Último cambio» distinto del valor, {errores} peticiones fallidas")
    return discrepancias + errores


def main():
    rondas = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    token = sesion("admin.prueba@example.com")
    vendedor = sql("select id from usuarios where email = 'vendedor.prueba@example.com'")
    perfil = sql(f"select id from perfiles_vendedor where \"usuarioId\" = '{vendedor}'")
    if not vendedor or not perfil:
        sys.exit("Falta el vendedor de prueba en la base local")

    _, inicial = pedir("GET", "/coordinacion-entrega/ajustes", token)
    _, inicial_vendedor = pedir("GET", f"/coordinacion-entrega/vendedores/{vendedor}", token)

    print("Cambios simultáneos de los interruptores de la coordinación")
    fallos = 0
    try:
        fallos += rondas_de(
            "WhatsApp general",
            rondas,
            lambda: sql("select \"whatsappActivo\" from ajustes_coordinacion where id = 'global'")
            .replace("t", "true").replace("f", "false"),
            lambda: ultimo_auditado("COORDINACION_WHATSAPP_GENERAL", "global"),
            lambda valor: pedir("PATCH", "/coordinacion-entrega/ajustes", token, {"whatsappActivo": valor})[0],
        )
        fallos += rondas_de(
            "WhatsApp del vendedor de prueba",
            rondas,
            lambda: sql(f"select \"coordinacionWhatsappActiva\" from perfiles_vendedor where id = '{perfil}'")
            .replace("t", "true").replace("f", "false"),
            lambda: ultimo_auditado("COORDINACION_WHATSAPP_VENDEDOR", perfil),
            lambda valor: pedir("PATCH", f"/coordinacion-entrega/vendedores/{vendedor}", token, {"activa": valor})[0],
        )
    finally:
        pedir("PATCH", "/coordinacion-entrega/ajustes", token, {"whatsappActivo": inicial["whatsappActivo"]})
        pedir("PATCH", f"/coordinacion-entrega/vendedores/{vendedor}", token, {"activa": inicial_vendedor["activa"]})

    print("RESULTADO:", "todo coincide" if fallos == 0 else f"{fallos} fallos")
    sys.exit(0 if fallos == 0 else 1)


if __name__ == "__main__":
    main()
