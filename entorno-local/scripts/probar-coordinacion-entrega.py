"""Comprobación de W1 (coordinación de entrega por WhatsApp Cloud API) contra
el backend local, de punta a punta y sin que salga nada: MODO_SALIENTE=dry-run,
webhooks de Meta simulados y firmados aquí mismo, IA simulada.

Crea sus propios pedidos con datos inventados (cliente «Destinatario Prueba
W1», teléfonos 2000 01xx) y los borra al terminar. No lee ni imprime datos de
pedidos reales: solo códigos de seguimiento de los pedidos de prueba.

Requisitos: backend local levantado con COORDINACION_ENTREGA_CANAL=cloud-api y
`node entorno-local/scripts/anthropic-simulado.mjs 53111` corriendo.

Uso: python -I entorno-local/scripts/probar-coordinacion-entrega.py [--conservar | --limpiar]
  --conservar  no borra los datos de prueba al terminar (para mirarlos en el admin)
  --limpiar    solo borra los datos de prueba que hayan quedado
"""

import hashlib
import hmac
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone

import requests

sys.stdout.reconfigure(encoding="utf-8")

API = "http://127.0.0.1:3100/api/v1"
SIMULADOR = "http://127.0.0.1:53111"
CONTENEDOR = "rapix-dic-postgres-1"
BASE = "rapix_dic"
CONTRASENA = "Prueba123!"
SECRETO = "secreto-local-de-prueba"
TOKEN_WEBHOOK = "token-local-de-prueba"
CLIENTE = "Destinatario Prueba W1"
PREFIJO_TELEFONO = "200001"
LOG_RED = "entorno-local/generado/red/backend-bloqueos.log"
LOG_BACKEND = "entorno-local/generado/logs/backend.log"

EL_SALVADOR = timezone(timedelta(hours=-6))
DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
         "septiembre", "octubre", "noviembre", "diciembre"]

fallos = []
total = 0


def comprobar(nombre, condicion, detalle=""):
    global total
    total += 1
    print(f"   {'✔' if condicion else '✘'} {nombre}" + (f"  → {detalle}" if not condicion and detalle else ""))
    if not condicion:
        fallos.append(nombre)
    return condicion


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
        texto = error.read()
        try:
            return error.code, json.loads(texto) if texto else None
        except json.JSONDecodeError:
            return error.code, None


def sql(consulta):
    salida = subprocess.run(
        ["docker", "exec", CONTENEDOR, "psql", "-U", "postgres", "-d", BASE, "-At", "-F", "|", "-c", consulta],
        capture_output=True, text=True, check=True, encoding="utf-8",
    ).stdout
    return [linea.split("|") for linea in salida.splitlines() if linea]


def sesion(email):
    estado, cuerpo = pedir("POST", "/autenticacion/iniciar-sesion", cuerpo={"email": email, "contrasena": CONTRASENA})
    if estado != 200:
        sys.exit(f"No se pudo iniciar sesión como {email}: {estado}")
    return cuerpo["tokenAcceso"]


def escenario_ia(nombre):
    requests.post(f"{SIMULADOR}/__escenario", json={"nombre": nombre}, timeout=5).raise_for_status()


# ── Webhooks simulados ───────────────────────────────────────────────────────

def enviar_webhook(valor, firma="valida"):
    cuerpo = json.dumps({
        "object": "whatsapp_business_account",
        "entry": [{"id": "0", "changes": [{"field": "messages", "value": {
            "messaging_product": "whatsapp",
            "metadata": {"display_phone_number": "15550000000", "phone_number_id": "000000000000000"},
            **valor,
        }}]}],
    }).encode()
    cabeceras = {"Content-Type": "application/json"}
    if firma == "valida":
        cabeceras["X-Hub-Signature-256"] = "sha256=" + hmac.new(SECRETO.encode(), cuerpo, hashlib.sha256).hexdigest()
    elif firma == "falsa":
        cabeceras["X-Hub-Signature-256"] = "sha256=" + hmac.new(b"otro-secreto", cuerpo, hashlib.sha256).hexdigest()
    return requests.post(f"{API}/whatsapp-cloud/webhook", data=cuerpo, headers=cabeceras, timeout=20)


def entrante(telefono, contenido, wamid=None):
    """Un mensaje del destinatario, con la forma que documenta Meta."""
    mensaje = {
        "from": "503" + telefono,
        "from_user_id": "SV.PRUEBA" + telefono,
        "id": wamid or "wamid.PRUEBA" + uuid.uuid4().hex,
        "timestamp": str(int(time.time())),
        **contenido,
    }
    respuesta = enviar_webhook({"messages": [mensaje]})
    assert respuesta.status_code == 200, respuesta.status_code
    return mensaje["id"]


def texto(cuerpo):
    return {"type": "text", "text": {"body": cuerpo}}


def boton_plantilla(titulo):
    return {"type": "button", "button": {"payload": titulo, "text": titulo}}


def boton_respuesta(id_, titulo):
    return {"type": "interactive", "interactive": {"type": "button_reply", "button_reply": {"id": id_, "title": titulo}}}


def ubicacion(latitud, longitud):
    return {"type": "location", "location": {"latitude": latitud, "longitude": longitud}}


def estado_envio(wa_id, estado, codigo=None):
    valor = {"id": wa_id, "status": estado, "timestamp": str(int(time.time())), "recipient_id": "50300000000"}
    if codigo:
        valor["errors"] = [{"code": codigo, "title": "Message undeliverable"}]
    assert enviar_webhook({"statuses": [valor]}).status_code == 200


# ── Pedidos de prueba ────────────────────────────────────────────────────────

class Entorno:
    def __init__(self):
        self.admin = sesion("admin.prueba@example.com")
        self.vendedor = sesion("vendedor.prueba@example.com")
        self.rider = sesion("rider.prueba@example.com")
        self.id_rider = sql("""select pr.id from perfiles_repartidor pr join usuarios u on u.id = pr."usuarioId"
                               where u.email = 'rider.prueba@example.com'""")[0][0]
        self.id_usuario_vendedor = sql("select id from usuarios where email = 'vendedor.prueba@example.com'")[0][0]
        zonas = sql("""select id, ST_Y(ST_PointOnSurface(poligono)), ST_X(ST_PointOnSurface(poligono))
                       from zonas where activa and poligono is not null and codigo <> 'ZPRUEBAW1' order by codigo limit 1""")
        if not zonas:
            sys.exit("Hace falta una zona activa con polígono en la base local.")
        self.zona_a = zonas[0][0]
        self.punto_a = (float(zonas[0][1]), float(zonas[0][2]))
        # Segunda zona, inventada y lejos de la real (mar adentro), para probar
        # una ubicación que cae «en otra zona». Se borra al terminar.
        self.punto_b = (12.505, -87.005)
        sql("""insert into zonas (id, codigo, nombre, poligono, "latitudCentro", "longitudCentro", activa, "actualizadoEn")
               values (gen_random_uuid(), 'ZPRUEBAW1', 'Zona de prueba W1',
                       ST_GeomFromText('POLYGON((-87.01 12.50, -87.00 12.50, -87.00 12.51, -87.01 12.51, -87.01 12.50))', 4326),
                       12.505, -87.005, true, now())
               on conflict (codigo) do nothing""")
        self.secuencia = 0

    def telefono(self):
        self.secuencia += 1
        return f"{PREFIJO_TELEFONO}{self.secuencia:02d}"

    def crear_pedido(self, telefono, con_ubicacion=True, recoger=True):
        datos = {
            "nombreCliente": CLIENTE,
            "telefonoCliente": telefono,
            "direccionDestino": "Dirección inventada 123",
            "metodoPago": "PREPAGADO",
            "programadoPara": datetime.now(EL_SALVADOR).strftime("%Y-%m-%d"),
        }
        if con_ubicacion:
            datos["latitudDestino"], datos["longitudDestino"] = self.punto_a
        r = requests.post(f"{API}/pedidos", headers={"Authorization": "Bearer " + self.vendedor},
                          files={k: (None, str(v)) for k, v in datos.items()}, timeout=30)
        if r.status_code != 201:
            sys.exit(f"No se pudo crear el pedido de prueba: {r.status_code} {r.text[:300]}")
        pedido = r.json()
        if recoger:
            self.recoger(pedido["id"])
        return pedido

    def recoger(self, pedido_id):
        estado, cuerpo = pedir("POST", f"/pedidos/{pedido_id}/asignar", self.admin, {"repartidorRecogidaId": self.id_rider})
        if estado not in (200, 201):
            sys.exit(f"No se pudo asignar el pedido de prueba: {estado} {cuerpo}")
        estado, cuerpo = pedir("POST", f"/pedidos/{pedido_id}/recoger", self.rider, {})
        if estado not in (200, 201):
            sys.exit(f"No se pudo recoger el pedido de prueba: {estado} {cuerpo}")

    def hilo(self, pedido_id):
        estado, cuerpo = pedir("GET", f"/coordinacion-entrega/pedidos/{pedido_id}", self.admin)
        return cuerpo if estado == 200 else None

    def esperar(self, pedido_id, condicion, segundos=15):
        """Los mensajes se atienden después de responder al webhook: se sondea."""
        limite = time.time() + segundos
        hilo = None
        while time.time() < limite:
            hilo = self.hilo(pedido_id)
            if hilo and condicion(hilo):
                return hilo
            time.sleep(0.25)
        return hilo

    def esperar_estado(self, pedido_id, estado):
        return self.esperar(pedido_id, lambda h: h["estado"] == estado and atendido(h))

    def pedido(self, pedido_id):
        return pedir("GET", f"/pedidos/{pedido_id}", self.admin)[1]


def atendido(hilo):
    return all(m["intencion"] is not None for m in hilo["mensajes"] if m["direccion"] == "ENTRANTE")


def salientes(hilo):
    return [m for m in hilo["mensajes"] if m["direccion"] == "SALIENTE"]


def ultima_notificacion(usuario_id, clave):
    filas = sql(f"""select cuerpo, datos->>'pedidoId' from notificaciones
                    where "usuarioId" = '{usuario_id}' and datos->>'plantillaClave' = '{clave}'
                    order by "creadoEn" desc limit 1""")
    return filas[0] if filas else None


def limpiar():
    sql(f"""delete from notificaciones where datos->>'pedidoId' in (select id from pedidos where "nombreCliente" = '{CLIENTE}');
            delete from notificaciones where datos->>'hiloId' in
              (select id from coordinacion_entrega_hilos where telefono like '503{PREFIJO_TELEFONO}%');
            delete from coordinacion_entrega_hilos where telefono like '503{PREFIJO_TELEFONO}%';
            delete from bajas_whatsapp where telefono like '503{PREFIJO_TELEFONO}%';
            delete from pedidos where "nombreCliente" = '{CLIENTE}';""")


def borrar_zona_de_prueba():
    sql("delete from zonas where codigo = 'ZPRUEBAW1'")


def bloqueos_de_red():
    try:
        with open(LOG_RED, encoding="utf-8", errors="replace") as archivo:
            return sum(1 for linea in archivo if "BLOQUEADO" in linea.upper() and "GUARDIA_ACTIVA" not in linea)
    except FileNotFoundError:
        return 0


def log_desde(posicion):
    """Lo que el backend escribió en su log desde `posicion` (bytes)."""
    with open(LOG_BACKEND, "rb") as archivo:
        archivo.seek(posicion)
        return archivo.read().decode("utf-8", errors="replace")


def escalar_por_audios(e):
    """Un paquete nuevo cuya conversación pasa a una persona: confirma la
    dirección y luego manda dos audios, que el bot no entiende."""
    tel = e.telefono()
    p = e.crear_pedido(tel)
    e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
    entrante(tel, boton_plantilla("Sí, es correcto"))
    e.esperar_estado(p["id"], "ESPERANDO_DISPONIBILIDAD")
    entrante(tel, {"type": "audio", "audio": {"id": "audio-1"}})
    e.esperar(p["id"], lambda h: atendido(h) and salientes(h)[-1]["texto"].startswith("Disculpa"))
    entrante(tel, {"type": "audio", "audio": {"id": "audio-2"}})
    return tel, e.esperar_estado(p["id"], "ESCALADA")


def interruptores_y_telegram(e):
    """W2: interruptores del panel y aviso por Telegram (simulado)."""
    ajustes = "/coordinacion-entrega/ajustes"
    del_vendedor = f"/coordinacion-entrega/vendedores/{e.id_usuario_vendedor}"
    _, previos = pedir("GET", ajustes, e.admin)
    _, vendedor_previo = pedir("GET", del_vendedor, e.admin)
    try:
        estado, a = pedir("GET", ajustes, e.admin)
        comprobar("GET ajustes → 200 con los interruptores y el canal del servidor",
                  estado == 200 and isinstance(a["whatsappActivo"], bool) and isinstance(a["telegramActivo"], bool)
                  and a["canalServidor"] == "cloud-api" and a["telegramConfigurado"] is False, f"{estado} {a}")
        rutas = [("GET", ajustes, None), ("PATCH", ajustes, {"telegramActivo": True}),
                 ("POST", ajustes + "/telegram/prueba", None), ("GET", del_vendedor, None),
                 ("PATCH", del_vendedor, {"activa": True})]
        comprobar("sin sesión → 401 en los cinco endpoints", all(pedir(m, r, None, c)[0] == 401 for m, r, c in rutas))
        comprobar("con rol VENDEDOR → 403 en los cinco endpoints", all(pedir(m, r, e.vendedor, c)[0] == 403 for m, r, c in rutas))
        estado, r = pedir("PATCH", ajustes, e.admin, {})
        comprobar("PATCH ajustes sin ningún interruptor → 400 SIN_CAMBIOS", estado == 400 and (r or {}).get("codigo") == "SIN_CAMBIOS", f"{estado} {r}")
        comprobar("PATCH ajustes con un valor no booleano → 400", pedir("PATCH", ajustes, e.admin, {"whatsappActivo": "no"})[0] == 400)
        id_admin, nombre_admin = sql("""select id, "nombreCompleto" from usuarios where email = 'admin.prueba@example.com'""")[0]
        estado, r = pedir("GET", f"/coordinacion-entrega/vendedores/{id_admin}", e.admin)
        comprobar("usuario que no es vendedor → 404 PERFIL_VENDEDOR_NO_ENCONTRADO",
                  estado == 404 and (r or {}).get("codigo") == "PERFIL_VENDEDOR_NO_ENCONTRADO", f"{estado} {r}")
        comprobar("id de vendedor que no es UUID → 400", pedir("GET", "/coordinacion-entrega/vendedores/abc", e.admin)[0] == 400)

        contar = "select count(*) from registros_auditoria where accion = 'COORDINACION_TELEGRAM_GENERAL'"
        antes = int(sql(contar)[0][0])
        nuevo = not a["telegramActivo"]
        pedir("PATCH", ajustes, e.admin, {"telegramActivo": nuevo})
        pedir("PATCH", ajustes, e.admin, {"telegramActivo": nuevo})
        comprobar("dos PATCH con el mismo valor se auditan una sola vez", int(sql(contar)[0][0]) == antes + 1)
        _, a = pedir("GET", ajustes, e.admin)
        cambio = a["ultimoCambio"]["telegramActivo"] or {}
        comprobar("el último cambio lleva el nombre del administrador", cambio.get("usuario") == nombre_admin, str(cambio))

        # WhatsApp general apagado
        pedir("PATCH", ajustes, e.admin, {"whatsappActivo": False})
        p = e.crear_pedido(e.telefono())
        time.sleep(5)
        comprobar("WhatsApp apagado: un paquete recogido no abre conversación", e.hilo(p["id"]) is None)
        estado, r = pedir("POST", f"/coordinacion-entrega/pedidos/{p['id']}/iniciar", e.admin, {})
        comprobar("WhatsApp apagado: el inicio manual → 409 COORDINACION_PAUSADA",
                  estado == 409 and (r or {}).get("codigo") == "COORDINACION_PAUSADA", f"{estado} {r}")

        pedir("PATCH", ajustes, e.admin, {"whatsappActivo": True})
        p = e.crear_pedido(e.telefono())
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        enviados = len(salientes(h))
        sql(f"""update coordinacion_entrega_hilos set "recordatorioEn" = now() - interval '1 minute' where id = '{h['id']}'""")
        pedir("PATCH", ajustes, e.admin, {"whatsappActivo": False})
        pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin, {})
        marcado = sql(f"""select "recordatorioEnviadoEn" is not null from coordinacion_entrega_hilos where id = '{h['id']}'""")[0][0]
        comprobar("WhatsApp apagado: el recordatorio se da por hecho sin enviarse",
                  marcado == "t" and len(salientes(e.hilo(p["id"]))) == enviados, f"marcado={marcado}")
        pedir("PATCH", ajustes, e.admin, {"whatsappActivo": True})
        pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin, {})
        comprobar("al volver a encender no sale el recordatorio atrasado", len(salientes(e.hilo(p["id"]))) == enviados)

        # Vendedor apagado
        pedir("PATCH", del_vendedor, e.admin, {"activa": False})
        p = e.crear_pedido(e.telefono())
        time.sleep(5)
        comprobar("vendedor apagado: un paquete recogido no abre conversación", e.hilo(p["id"]) is None)
        estado, r = pedir("POST", f"/coordinacion-entrega/pedidos/{p['id']}/iniciar", e.admin, {})
        comprobar("vendedor apagado: el inicio manual → 409 VENDEDOR_PAUSADO",
                  estado == 409 and (r or {}).get("codigo") == "VENDEDOR_PAUSADO", f"{estado} {r}")
        estado, v = pedir("GET", del_vendedor, e.admin)
        comprobar("apagar al vendedor no cambia su consentimiento",
                  estado == 200 and v["activa"] is False and v["consentimiento"]["autorizado"] is True, f"{estado} {v}")
        pedir("PATCH", del_vendedor, e.admin, {"activa": True})

        # Aviso por Telegram (simulado: MODO_SALIENTE=dry-run y sin bot)
        pedir("PATCH", ajustes, e.admin, {"telegramActivo": True})
        inicio = os.path.getsize(LOG_BACKEND)
        tel, h = escalar_por_audios(e)
        time.sleep(1)
        nuevas = log_desde(inicio)
        lineas = [l for l in nuevas.splitlines() if "canal=TELEGRAM" in l]
        comprobar("Telegram encendido: la escalada deja el aviso simulado en el log",
                  bool(h) and h["estado"] == "ESCALADA" and any("accion=escalada" in l and h["id"] in l for l in lineas),
                  f"{h and h['estado']} · {len(lineas)} líneas")
        comprobar("el aviso no lleva el teléfono del destinatario", not any(tel in l for l in lineas))
        pedir("PATCH", ajustes, e.admin, {"telegramActivo": False})
        inicio = os.path.getsize(LOG_BACKEND)
        _, h = escalar_por_audios(e)
        time.sleep(1)
        comprobar("Telegram apagado: la escalada no avisa",
                  bool(h) and h["estado"] == "ESCALADA" and "canal=TELEGRAM" not in log_desde(inicio), h and h["estado"])
        estado, r = pedir("POST", ajustes + "/telegram/prueba", e.admin)
        comprobar("aviso de prueba → 200 simulado aunque los avisos estén apagados",
                  estado == 200 and r == {"enviado": False, "motivo": "SIMULADO"}, f"{estado} {r}")
    finally:
        if previos:
            pedir("PATCH", ajustes, e.admin, {"whatsappActivo": previos["whatsappActivo"], "telegramActivo": previos["telegramActivo"]})
        if vendedor_previo:
            pedir("PATCH", del_vendedor, e.admin, {"activa": vendedor_previo["activa"]})


def proximo_dia_habil(desde, dias):
    """Un día a `dias` de hoy que no sea domingo, con su nombre de semana."""
    dia = desde + timedelta(days=dias)
    if dia.weekday() == 6:
        dia += timedelta(days=1)
    return dia


def main():
    if "--limpiar" in sys.argv:
        limpiar()
        borrar_zona_de_prueba()
        print("Datos de prueba borrados.")
        return
    conservar = "--conservar" in sys.argv
    e = Entorno()
    estado, consentimiento_previo = pedir("GET", "/vendedores/yo/consentimiento-whatsapp", e.vendedor)
    bloqueos_antes = bloqueos_de_red()
    limpiar()
    escenario_ia("impresa")
    hoy = datetime.now(EL_SALVADOR).date()
    try:
        print("1) Webhook: verificación y firma")
        r = requests.get(f"{API}/whatsapp-cloud/webhook", timeout=10, params={
            "hub.mode": "subscribe", "hub.verify_token": TOKEN_WEBHOOK, "hub.challenge": "reto-123"})
        comprobar("verificación con el token correcto devuelve el reto", r.status_code == 200 and r.text == "reto-123", f"{r.status_code} {r.text[:80]}")
        r = requests.get(f"{API}/whatsapp-cloud/webhook", timeout=10, params={
            "hub.mode": "subscribe", "hub.verify_token": "otro", "hub.challenge": "reto-123"})
        comprobar("token incorrecto → 403", r.status_code == 403, str(r.status_code))
        comprobar("POST sin firma → 403", enviar_webhook({"messages": []}, firma=None).status_code == 403)
        comprobar("POST con firma de otro secreto → 403", enviar_webhook({"messages": []}, firma="falsa").status_code == 403)
        comprobar("POST firmado, sin mensajes → 200", enviar_webhook({}).status_code == 200)
        r = entrante("20000199", texto("hola"))
        comprobar("mensaje de un número sin coordinación: 200 y se ignora",
                  sql("select count(*) from coordinacion_entrega_hilos where telefono = '50320000199'")[0][0] == "0")

        print("2) Permisos y consentimiento del vendedor")
        comprobar("sin token → 401", pedir("GET", "/coordinacion-entrega")[0] == 401)
        comprobar("repartidor → 403", pedir("GET", "/coordinacion-entrega", e.rider)[0] == 403)
        comprobar("vendedor → 403", pedir("GET", "/coordinacion-entrega", e.vendedor)[0] == 403)
        comprobar("admin no declara por el vendedor → 403",
                  pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.admin, {"autorizado": True})[0] == 403)
        comprobar("cuerpo inválido → 400",
                  pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.vendedor, {"autorizado": "si"})[0] == 400)
        estado, c = pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.vendedor, {"autorizado": False})
        comprobar("retirar la declaración", estado == 200 and c == {"autorizado": False, "autorizadoEn": None}, str(c))
        sin_permiso = e.crear_pedido(e.telefono())
        time.sleep(1.5)
        comprobar("vendedor sin declaración: al recoger no se abre coordinación",
                  pedir("GET", f"/coordinacion-entrega/pedidos/{sin_permiso['id']}", e.admin)[0] == 404)
        estado, c = pedir("POST", f"/coordinacion-entrega/pedidos/{sin_permiso['id']}/iniciar", e.admin)
        comprobar("iniciar a mano → SIN_CONSENTIMIENTO", estado == 200 and c == {"resultado": "SIN_CONSENTIMIENTO"}, str(c))
        estado, c = pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.vendedor, {"autorizado": True})
        comprobar("declarar", estado == 200 and c["autorizado"] is True and c["autorizadoEn"], str(c))
        estado, c2 = pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.vendedor, {"autorizado": True})
        comprobar("repetir la declaración conserva la fecha", c2 == c, str(c2))

        print("3) Con ubicación: confirma el lugar y que puede recibir hoy")
        tel = e.telefono()
        p = e.crear_pedido(tel)
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        saludo = h["mensajes"][0] if h else {}
        comprobar("al pasar a RECOGIDO se abre el hilo en SALUDO_ENVIADO", bool(h) and h["estado"] == "SALUDO_ENVIADO", str(h and h["estado"]))
        comprobar("saludo: plantilla con ubicación, simulada (no salió)",
                  saludo.get("plantilla") == "coordinacion_entrega_con_ubicacion" and saludo.get("estadoEnvio") == "SIMULADO", str(saludo.get("plantilla")))
        comprobar("el saludo nombra al negocio, lleva el enlace del mapa y el pie de BAJA",
                  "https://maps.google.com/?q=" in saludo.get("texto", "") and "Responde BAJA" in saludo["texto"]
                  and CLIENTE in saludo["texto"])
        estado_envio(saludo["waId"], "delivered")
        estado_envio(saludo["waId"], "read")
        estado_envio(saludo["waId"], "delivered")
        h = e.hilo(p["id"])
        comprobar("avisos de entrega: queda LEIDO y no retrocede", h["mensajes"][0]["estadoEnvio"] == "LEIDO", h["mensajes"][0]["estadoEnvio"])
        wamid = entrante(tel, boton_plantilla("Sí, es correcto"))
        h = e.esperar_estado(p["id"], "ESPERANDO_DISPONIBILIDAD")
        comprobar("botón «Sí, es correcto» → pregunta si puede recibir hoy",
                  h["estado"] == "ESPERANDO_DISPONIBILIDAD" and "¿Puedes recibir el paquete" in salientes(h)[-1]["texto"], h["estado"])
        comprobar("la ventana de 24 h queda abierta", h["ventanaAbierta"] is True)
        entrante(tel, boton_plantilla("Sí, es correcto"), wamid=wamid)
        time.sleep(1)
        comprobar("el mismo webhook repetido no se atiende dos veces", len(e.hilo(p["id"])["mensajes"]) == len(h["mensajes"]))
        entrante(tel, boton_respuesta("PUEDE_HOY", "Sí, puedo"))
        h = e.esperar_estado(p["id"], "CONFIRMADA")
        pedido = e.pedido(p["id"])
        comprobar("botón «Sí, puedo» → CONFIRMADA y hilo cerrado", h["estado"] == "CONFIRMADA" and h["cerradoEn"], h["estado"])
        comprobar("mensaje final exacto",
                  salientes(h)[-1]["texto"] == "¡Gracias! El rider se comunicará contigo para hacer una entrega exitosa.", salientes(h)[-1]["texto"])
        comprobar("pedido: entregaConfirmada y nota para el rider",
                  pedido["entregaConfirmada"] is True and pedido["notaRider"] == "Confirmó por WhatsApp que puede recibir hoy", str(pedido["notaRider"]))
        aviso = ultima_notificacion(e.id_usuario_vendedor, "PEDIDO_DESTINATARIO_CONFIRMO_VENDEDOR")
        comprobar("aviso al vendedor con el texto acordado",
                  bool(aviso) and aviso[1] == p["id"] and aviso[0] == f"{CLIENTE} nos confirmó que puede recibir el paquete.", str(aviso))
        entrante(tel, texto("Muchas gracias 🙏"))
        h = e.esperar(p["id"], atendido)
        comprobar("un «gracias» posterior no molesta a nadie", h["estado"] == "CONFIRMADA" and h["mensajes"][-1]["intencion"] == "CORTESIA", h["mensajes"][-1]["intencion"])
        entrante(tel, texto("¿A qué hora pasan? Tengo que salir"))
        h = e.esperar_estado(p["id"], "ESCALADA")
        comprobar("una pregunta posterior pasa a un agente (RESPUESTA_TARDIA)",
                  h["estado"] == "ESCALADA" and h["motivoEscalada"] == "RESPUESTA_TARDIA" and h["cerradoEn"] is None
                  and salientes(h)[-1]["texto"] == "Un agente te escribirá en breve.", f"{h['estado']} {h['motivoEscalada']}")
        aviso = ultima_notificacion(sql("select id from usuarios where email = 'admin.prueba@example.com'")[0][0], "COORDINACION_ESCALADA_ADMIN")
        comprobar("aviso al administrador con el código del paquete", bool(aviso) and p["codigoSeguimiento"] in aviso[0], str(aviso))
        comprobar("el pedido confirmado sigue confirmado", e.pedido(p["id"])["entregaConfirmada"] is True)
        estado, m = pedir("POST", f"/coordinacion-entrega/{h['id']}/mensajes", e.admin, {"texto": "  Pasamos entre 2 y 4 de la tarde.  "})
        comprobar("el agente responde dentro de la ventana", estado == 201 and m["autor"] == "AGENTE" and m["estadoEnvio"] == "SIMULADO"
                  and m["texto"] == "Pasamos entre 2 y 4 de la tarde.", f"{estado} {m}")
        comprobar("texto vacío → 400", pedir("POST", f"/coordinacion-entrega/{h['id']}/mensajes", e.admin, {"texto": "   "})[0] == 400)
        comprobar("resolver REPROGRAMADA sin día → 400",
                  pedir("POST", f"/coordinacion-entrega/{h['id']}/resolver", e.admin, {"resultado": "REPROGRAMADA"})[0] == 400)
        estado, r = pedir("POST", f"/coordinacion-entrega/{h['id']}/resolver", e.admin, {"resultado": "CONFIRMADA"})
        comprobar("el agente cierra como CONFIRMADA", estado == 200 and r["estado"] == "CONFIRMADA" and r["cerradoEn"], f"{estado}")
        comprobar("cerrar otra vez → 409",
                  pedir("POST", f"/coordinacion-entrega/{h['id']}/resolver", e.admin, {"resultado": "CONFIRMADA"})[0] == 409)

        print("4) Sin ubicación: la comparte y pide otro día con texto libre")
        tel = e.telefono()
        p = e.crear_pedido(tel, con_ubicacion=False)
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        comprobar("saludo: plantilla sin ubicación", bool(h) and h["mensajes"][0]["plantilla"] == "coordinacion_entrega_sin_ubicacion")
        entrante(tel, texto("si puedo recibirlo"))
        h = e.esperar(p["id"], lambda h: atendido(h) and len(salientes(h)) == 2)
        comprobar("un «sí» al saludo sin ubicación: se le pide la ubicación",
                  h["estado"] == "ESPERANDO_UBICACION" and h["mensajes"][-1]["tipo"] == "SOLICITUD_UBICACION", f"{h['estado']} {h['mensajes'][-1]['tipo']}")
        entrante(tel, texto("no, mejor otro día"))
        h = e.esperar(p["id"], lambda h: atendido(h) and len(salientes(h)) == 3)
        comprobar("con la ubicación pendiente, otra cosa se repregunta con disculpa",
                  h["estado"] == "ESPERANDO_UBICACION" and salientes(h)[-1]["texto"].startswith("Disculpa, no logré entenderte."), salientes(h)[-1]["texto"][:60])
        entrante(tel, boton_respuesta("PUEDE_HOY", "Sí, puedo"))
        h = e.esperar(p["id"], lambda h: atendido(h) and len(salientes(h)) == 4)
        comprobar("«Sí, puedo» con la ubicación pendiente: se anota y se sigue pidiendo la ubicación",
                  h["estado"] == "ESPERANDO_UBICACION" and salientes(h)[-1]["tipo"] == "SOLICITUD_UBICACION", h["estado"])
        entrante(tel, ubicacion(*e.punto_a))
        h = e.esperar_estado(p["id"], "CONFIRMADA")
        pedido = e.pedido(p["id"])
        comprobar("ubicación nativa dentro de zona → CONFIRMADA (ya había dicho que puede)", h["estado"] == "CONFIRMADA", h["estado"])
        comprobar("el pedido guarda las coordenadas y la zona",
                  abs(pedido["latitudDestino"] - e.punto_a[0]) < 1e-6 and pedido["zonaDestino"]["id"] == e.zona_a, str(pedido.get("zonaDestino")))

        tel = e.telefono()
        p = e.crear_pedido(tel)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        dia = proximo_dia_habil(hoy, 2)
        nombre_dia = DIAS[dia.weekday()]
        entrante(tel, texto(f"Hoy no puedo porque trabajo hasta tarde, mejor el {nombre_dia} por la tarde"))
        h = e.esperar_estado(p["id"], "CONFIRMANDO_FECHA")
        esperado = f"{nombre_dia} {dia.day} de {MESES[dia.month - 1]} por la tarde"
        comprobar("texto libre con día y franja → pide confirmar la fecha exacta",
                  h["estado"] == "CONFIRMANDO_FECHA" and esperado in salientes(h)[-1]["texto"], f"{h['estado']} · {salientes(h)[-1]['texto'][:90]}")
        entrante(tel, texto("no, mejor en la mañana"))
        h = e.esperar(p["id"], lambda h: atendido(h) and "por la mañana, ¿correcto?" in salientes(h)[-1]["texto"])
        comprobar("corrige la franja y se vuelve a confirmar", h["estado"] == "CONFIRMANDO_FECHA" and h["franjaPropuesta"] == "MANANA", f"{h['estado']} {h['franjaPropuesta']}")
        entrante(tel, texto("Sí"))
        h = e.esperar_estado(p["id"], "REPROGRAMADA")
        pedido = e.pedido(p["id"])
        comprobar("«Sí» → REPROGRAMADA", h["estado"] == "REPROGRAMADA" and h["cerradoEn"], h["estado"])
        comprobar("pedido: día, franja y notas del cambio",
                  (pedido["entregaReprogramadaPara"] or "")[:10] == dia.isoformat() and pedido["franjaEntrega"] == "MANANA"
                  and pedido["notasCambioEntrega"] == "Dijo que hoy no puede recibirlo.", f"{pedido['entregaReprogramadaPara']} {pedido['franjaEntrega']} {pedido['notasCambioEntrega']}")
        comprobar("el detalle del pedido dice noEntregarHoy", pedido["noEntregarHoy"] is True)
        evento = sql(f"""select notas from eventos_pedido where "pedidoId" = '{p["id"]}' and tipo = 'ENTREGA_REPROGRAMADA'""")
        comprobar("queda en el historial del paquete", len(evento) == 1 and "reprogramada para el" in evento[0][0], str(evento))
        estado, lista = pedir("GET", "/repartidores/yo/activos-en-curso", e.rider)
        del_rider = next((x for x in (lista or []) if x["id"] == p["id"]), None)
        comprobar("la lista del rider trae noEntregarHoy", bool(del_rider) and del_rider["noEntregarHoy"] is True, f"{estado}")

        print("   Reprogramación manual del administrador")
        ruta = f"/coordinacion-entrega/pedidos/{p['id']}/reprogramacion"
        estado, r = pedir("DELETE", ruta, e.admin)
        comprobar("quitar la reprogramación", estado == 200 and r["entregaReprogramadaPara"] is None and e.pedido(p["id"])["noEntregarHoy"] is False, str(estado))
        comprobar("quitarla dos veces → 409", pedir("DELETE", ruta, e.admin)[0] == 409)
        domingo = hoy + timedelta(days=(6 - hoy.weekday()) % 7 or 7)
        estado, r = pedir("PUT", ruta, e.admin, {"dia": domingo.isoformat(), "franja": "TARDE"})
        comprobar("domingo → 400 FECHA_NO_VALIDA", estado == 400 and r.get("motivo") == "DOMINGO", f"{estado} {r}")
        estado, r = pedir("PUT", ruta, e.admin, {"dia": hoy.isoformat(), "franja": "TARDE"})
        comprobar("hoy → 400 NO_FUTURA", estado == 400 and r.get("motivo") == "NO_FUTURA", f"{estado} {r}")
        comprobar("franja inválida → 400", pedir("PUT", ruta, e.admin, {"dia": dia.isoformat(), "franja": "NOCHE"})[0] == 400)
        comprobar("un vendedor no puede reprogramar → 403", pedir("PUT", ruta, e.vendedor, {"dia": dia.isoformat(), "franja": "TARDE"})[0] == 403)
        estado, r = pedir("PUT", ruta, e.admin, {"dia": dia.isoformat(), "franja": "TARDE", "notas": "Acordado por teléfono"})
        comprobar("fecha válida → 200", estado == 200 and r["franjaEntrega"] == "TARDE" and r["notasCambioEntrega"] == "Acordado por teléfono", f"{estado} {r}")

        print("5) Dos paquetes para la misma persona, no se entiende, y BAJA")
        tel = e.telefono()
        p1 = e.crear_pedido(tel)
        e.esperar(p1["id"], lambda h: len(h["mensajes"]) == 1)
        p2 = e.crear_pedido(tel)
        h = e.esperar(p2["id"], lambda h: len(h["pedidos"]) == 2)
        comprobar("el segundo paquete se suma al mismo hilo", bool(h) and len(h["pedidos"]) == 2 and h["id"] == e.hilo(p1["id"])["id"])
        comprobar("sin ventana abierta no se envía un segundo saludo", len(salientes(h)) == 1, str(len(salientes(h))))
        entrante(tel, boton_plantilla("Sí, es correcto"))
        h = e.esperar_estado(p1["id"], "ESPERANDO_DISPONIBILIDAD")
        comprobar("la pregunta habla de «los paquetes»", "recibir los paquetes" in salientes(h)[-1]["texto"], salientes(h)[-1]["texto"][:70])
        p3 = e.crear_pedido(tel)
        h = e.esperar(p3["id"], lambda h: len(h["pedidos"]) == 3 and "otro paquete para ti" in salientes(h)[-1]["texto"])
        comprobar("con la ventana abierta se le avisa del tercer paquete", bool(h) and "otro paquete para ti" in salientes(h)[-1]["texto"])
        entrante(tel, texto("jajaja que es esto"))
        h = e.esperar(p1["id"], lambda h: atendido(h) and salientes(h)[-1]["texto"].startswith("Disculpa"))
        comprobar("primera vez que no se entiende: repregunta", h["estado"] == "ESPERANDO_DISPONIBILIDAD" and salientes(h)[-1]["texto"].startswith("Disculpa, no logré entenderte."))
        entrante(tel, {"type": "audio", "audio": {"id": "x"}})
        h = e.esperar_estado(p1["id"], "ESCALADA")
        comprobar("segunda vez (un audio): pasa a un agente", h["estado"] == "ESCALADA" and h["motivoEscalada"] == "NO_ENTENDIDO", f"{h['estado']} {h['motivoEscalada']}")
        comprobar("los tres pedidos quedan con la nota para el rider",
                  all(e.pedido(x["id"])["notaRider"] == "Coordinación pendiente con un agente; llama antes de ir" for x in (p1, p2, p3)))
        estado, lista = pedir("GET", "/coordinacion-entrega?estado=ESCALADA&limite=100", e.admin)
        comprobar("aparece en la bandeja de escaladas, con sus tres códigos",
                  estado == 200 and any(x["id"] == h["id"] and len(x["pedidos"]) == 3 for x in lista["datos"]) and lista["totalesPorEstado"].get("ESCALADA", 0) >= 1, str(estado))
        comprobar("estado inválido → 400", pedir("GET", "/coordinacion-entrega?estado=OTRO", e.admin)[0] == 400)
        entrante(tel, texto("BAJA"))
        h = e.esperar_estado(p1["id"], "BAJA")
        comprobar("BAJA: se confirma y el hilo se cierra",
                  h["estado"] == "BAJA" and h["cerradoEn"] and h["destinatarioDeBaja"] is True
                  and salientes(h)[-1]["texto"] == "Listo, no volverás a recibir estos mensajes de Rapix.", h["estado"])
        estado, bajas = pedir("GET", "/coordinacion-entrega/bajas", e.admin)
        baja = next((b for b in bajas if b["telefono"] == "503" + tel), None)
        comprobar("el teléfono queda en la lista de bajas", estado == 200 and baja is not None)
        comprobar("el agente no puede escribirle → 409 DESTINATARIO_DE_BAJA",
                  pedir("POST", f"/coordinacion-entrega/{h['id']}/mensajes", e.admin, {"texto": "hola"})[1].get("codigo") == "DESTINATARIO_DE_BAJA")
        p4 = e.crear_pedido(tel)
        time.sleep(1.5)
        comprobar("un paquete nuevo para ese teléfono no abre coordinación",
                  pedir("GET", f"/coordinacion-entrega/pedidos/{p4['id']}", e.admin)[0] == 404
                  and e.pedido(p4["id"])["notaRider"] == "Pidió no recibir mensajes de WhatsApp; llama antes de ir")
        comprobar("revertir la baja", pedir("DELETE", f"/coordinacion-entrega/bajas/{baja['id']}", e.admin)[0] == 200)
        comprobar("revertirla dos veces → 404", pedir("DELETE", f"/coordinacion-entrega/bajas/{baja['id']}", e.admin)[0] == 404)

        print("6) Tiempos: recordatorio a los 30 min, cierre a los 60, número sin WhatsApp")
        tel = e.telefono()
        p = e.crear_pedido(tel)
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        minutos = (datetime.fromisoformat(h["recordatorioEn"].replace("Z", "+00:00")) - datetime.fromisoformat(h["creadoEn"].replace("Z", "+00:00"))).total_seconds() / 60
        cierre = (datetime.fromisoformat(h["cierreEn"].replace("Z", "+00:00")) - datetime.fromisoformat(h["creadoEn"].replace("Z", "+00:00"))).total_seconds() / 60
        comprobar("recordatorio programado a 30 min y cierre a 60", abs(minutos - 30) < 0.1 and abs(cierre - 60) < 0.1, f"{minutos:.1f} / {cierre:.1f}")
        comprobar("el agente no puede escribir con la ventana cerrada → 409 VENTANA_CERRADA",
                  pedir("POST", f"/coordinacion-entrega/{h['id']}/mensajes", e.admin, {"texto": "hola"})[1].get("codigo") == "VENTANA_CERRADA")
        estado, r = pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin)
        comprobar("antes de tiempo no pasa nada", estado == 200 and len(e.hilo(p["id"])["mensajes"]) == 1, str(r))
        sql(f"""update coordinacion_entrega_hilos set "recordatorioEn" = now() - interval '1 minute' where id = '{h["id"]}'""")
        estado, r = pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin)
        h = e.hilo(p["id"])
        comprobar("a los 30 min: plantilla de recordatorio", r["recordatorios"] >= 1 and salientes(h)[-1]["plantilla"] == "coordinacion_entrega_recordatorio"
                  and h["estado"] == "ESPERANDO_DISPONIBILIDAD", f"{r} {h['estado']}")
        sql(f"""update coordinacion_entrega_hilos set "recordatorioEn" = now() - interval '1 minute' where id = '{h["id"]}'""")
        pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin)
        comprobar("el recordatorio se envía una sola vez", len(salientes(e.hilo(p["id"]))) == 2)
        sql(f"""update coordinacion_entrega_hilos set "cierreEn" = now() - interval '1 minute' where id = '{h["id"]}'""")
        estado, r = pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin)
        h = e.hilo(p["id"])
        pedido = e.pedido(p["id"])
        comprobar("a los 60 min: SIN_RESPUESTA, sin escribirle más", r["cerrados"] >= 1 and h["estado"] == "SIN_RESPUESTA" and len(salientes(h)) == 2, f"{r} {h['estado']}")
        comprobar("pedido: no confirmado, con la nota acordada y SIN cambiar de estado",
                  pedido["entregaConfirmada"] is False and pedido["notaRider"] == "No se logró confirmar; llama antes de ir" and pedido["estado"] == "RECOGIDO", f"{pedido['notaRider']} {pedido['estado']}")

        tel = e.telefono()
        p = e.crear_pedido(tel)
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, boton_plantilla("No, es otro lugar"))
        e.esperar_estado(p["id"], "ESPERANDO_UBICACION")
        sql(f"""update coordinacion_entrega_hilos set "recordatorioEn" = now() - interval '1 minute' where id = '{h["id"]}'""")
        pedir("POST", "/coordinacion-entrega/vencimientos/procesar", e.admin)
        h = e.hilo(p["id"])
        comprobar("si ya había escrito, el recordatorio repite la pregunta pendiente (sin plantilla)",
                  salientes(h)[-1]["tipo"] == "SOLICITUD_UBICACION" and salientes(h)[-1]["plantilla"] is None and h["estado"] == "ESPERANDO_UBICACION", salientes(h)[-1]["tipo"])

        tel = e.telefono()
        p = e.crear_pedido(tel)
        h = e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        estado_envio(h["mensajes"][0]["waId"], "failed", 131026)
        h = e.esperar_estado(p["id"], "NO_CONTACTABLE")
        pedido = e.pedido(p["id"])
        comprobar("saludo no entregable (131026) → NO_CONTACTABLE con nota para el rider",
                  h["estado"] == "NO_CONTACTABLE" and h["mensajes"][0]["errorEnvio"] == "META_131026"
                  and pedido["notaRider"] == "No se le pudo escribir por WhatsApp; llama antes de ir" and pedido["estado"] == "RECOGIDO", f"{h['estado']} {pedido['notaRider']}")

        print("7) Ubicaciones fuera de zona, pedir una persona e IA caída")
        tel = e.telefono()
        p = e.crear_pedido(tel)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, texto("Es aquí https://www.google.com/maps/place/X/@0.5000000,0.5000000,17z gracias"))
        h = e.esperar_estado(p["id"], "ESCALADA")
        comprobar("enlace de Maps fuera de cobertura → agente (FUERA_DE_COBERTURA)",
                  h["motivoEscalada"] == "FUERA_DE_COBERTURA" and "fuera de la zona de entrega" in salientes(h)[-1]["texto"], str(h["motivoEscalada"]))
        comprobar("y la ubicación del pedido no cambia", abs(e.pedido(p["id"])["latitudDestino"] - e.punto_a[0]) < 1e-6)

        tel = e.telefono()
        p = e.crear_pedido(tel)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, ubicacion(*e.punto_b))
        h = e.esperar_estado(p["id"], "ESCALADA")
        comprobar("ubicación en otra zona → agente (OTRA_ZONA), sin mover el pedido",
                  h["motivoEscalada"] == "OTRA_ZONA" and e.pedido(p["id"])["zonaDestino"]["id"] == e.zona_a, str(h["motivoEscalada"]))
        dia_lejano = hoy + timedelta(days=20)
        estado, r = pedir("POST", f"/coordinacion-entrega/{h['id']}/resolver", e.admin,
                          {"resultado": "REPROGRAMADA", "dia": proximo_dia_habil(hoy, 20).isoformat(), "franja": "MANANA", "notas": "Se va de viaje"})
        comprobar("el agente resuelve reprogramando (puede pasar de 7 días)", estado == 200 and r["estado"] == "REPROGRAMADA"
                  and r["pedidos"][0]["notasCambioEntrega"] == "Se va de viaje", f"{estado} {dia_lejano}")

        tel = e.telefono()
        p = e.crear_pedido(tel, con_ubicacion=False)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, boton_plantilla("Hablar con una persona"))
        h = e.esperar_estado(p["id"], "ESCALADA")
        comprobar("botón «Hablar con una persona» → agente (PIDE_PERSONA)", h["motivoEscalada"] == "PIDE_PERSONA", str(h["motivoEscalada"]))
        estado, r = pedir("POST", f"/coordinacion-entrega/{h['id']}/resolver", e.admin, {"resultado": "SIN_RESPUESTA"})
        comprobar("el agente cierra como SIN_RESPUESTA", estado == 200 and r["estado"] == "SIN_RESPUESTA"
                  and r["pedidos"][0]["notaRider"] == "No se logró confirmar; llama antes de ir", str(estado))

        tel = e.telefono()
        p = e.crear_pedido(tel)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, texto("Hoy no voy a estar, regreso dentro de un mes"))
        h = e.esperar(p["id"], lambda h: atendido(h) and len(salientes(h)) == 2)
        comprobar("fecha a más de 7 días: se explica la regla y se pide otra",
                  h["estado"] == "ESPERANDO_NUEVA_FECHA" and "dentro de los próximos 7 días" in salientes(h)[-1]["texto"], f"{h['estado']} · {salientes(h)[-1]['texto'][:70]}")

        estado_ia = requests.get(f"{SIMULADOR}/__estado", timeout=5).json()
        escenario_ia("error500")
        tel = e.telefono()
        p = e.crear_pedido(tel)
        e.esperar(p["id"], lambda h: len(h["mensajes"]) == 1)
        entrante(tel, boton_plantilla("Sí, es correcto"))
        e.esperar_estado(p["id"], "ESPERANDO_DISPONIBILIDAD")
        entrante(tel, texto("claro que sí, aquí voy a estar todo el día"))
        h = e.esperar_estado(p["id"], "CONFIRMADA")
        comprobar("con la IA caída un «sí» claro se entiende igual", h["estado"] == "CONFIRMADA", h["estado"])
        escenario_ia("impresa")

        print("7b) Interruptores y aviso por Telegram (W2)")
        interruptores_y_telegram(e)

        print("8) Nada salió de la máquina")
        no_simulados = sql(f"""select count(*) from coordinacion_entrega_mensajes m join coordinacion_entrega_hilos h on h.id = m."hiloId"
                               where h.telefono like '503{PREFIJO_TELEFONO}%' and m.direccion = 'SALIENTE' and m."estadoEnvio" not in ('SIMULADO','LEIDO','FALLIDO')""")[0][0]
        enviados = sql(f"""select count(*) from coordinacion_entrega_mensajes m join coordinacion_entrega_hilos h on h.id = m."hiloId"
                           where h.telefono like '503{PREFIJO_TELEFONO}%' and m.direccion = 'SALIENTE'""")[0][0]
        comprobar(f"los {enviados} mensajes salientes quedaron simulados", no_simulados == "0", no_simulados)
        reales = sql(f"""select count(*) from coordinacion_entrega_mensajes where "waId" is not null and direccion = 'SALIENTE' and "waId" not like 'simulado.%'""")[0][0]
        comprobar("ningún mensaje saliente tiene identificador real de WhatsApp", reales == "0", reales)
        comprobar("la guardia de red no registró intentos de salida nuevos", bloqueos_de_red() == bloqueos_antes, f"{bloqueos_antes} → {bloqueos_de_red()}")
        comprobar("la IA simulada recibió clasificaciones con el modelo Haiku y esfuerzo medio",
                  estado_ia["clasificaciones"] >= 4 and estado_ia["ultima"]["modelo"] == "claude-haiku-5-5" and estado_ia["ultima"]["esfuerzo"] == "medium", str(estado_ia))
    finally:
        escenario_ia("impresa")
        if conservar:
            print("\nDatos de prueba conservados. Para borrarlos: --limpiar")
        else:
            limpiar()
        borrar_zona_de_prueba()
        if consentimiento_previo is not None:
            pedir("PUT", "/vendedores/yo/consentimiento-whatsapp", e.vendedor, {"autorizado": bool(consentimiento_previo.get("autorizado"))})

    print()
    if fallos:
        print(f"FALLARON {len(fallos)} de {total} comprobaciones:")
        for nombre in fallos:
            print("  - " + nombre)
        sys.exit(1)
    print(f"OK: {total} comprobaciones.")


if __name__ == "__main__":
    main()
