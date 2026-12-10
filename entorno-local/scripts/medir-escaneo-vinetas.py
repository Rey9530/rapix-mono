"""Mide «Escanear viñeta» (C6) con la API REAL de Anthropic: tiempo de
respuesta, tokens, costo por escaneo y cuántos campos salen claros, dudosos o
vacíos, sobre una carpeta de fotos de viñetas.

Requisitos (el script no cambia nada de esto por su cuenta):
  - backend/.env con ANTHROPIC_API_KEY real y ANTHROPIC_BASE_URL vacío;
  - backend arrancado con `arrancar-backend.ps1 -ConAnthropic`;
  - para comparar modelos, cambiar ANTHROPIC_MODELO_VINETAS y volver a arrancar.

Privacidad: las fotos pueden tener datos reales. Este script solo imprime
recuentos y números, nunca lo que se leyó. Con `--detalle <archivo>` guarda los
valores leídos para revisarlos a mano; ese archivo debe quedar FUERA de git
(por ejemplo en entorno-local/generado/, que está ignorado).

Cada foto se reduce como lo hace la app (lado mayor 1600 px, JPEG calidad 80)
antes de enviarla.

Uso:  python -I entorno-local/scripts/medir-escaneo-vinetas.py <carpeta> [--detalle <archivo.json>]
"""

import argparse
import io
import json
import re
import statistics
import sys
import time
from pathlib import Path

import requests
from PIL import Image, ImageOps

BASE = 'http://localhost:3100/api/v1'
CLAVE = 'Prueba123!'
RAIZ = Path(__file__).resolve().parents[2]
LOG_BACKEND = RAIZ / 'entorno-local' / 'generado' / 'logs' / 'backend.log'
# USD por millón de tokens (entrada, salida).
PRECIOS = {'claude-sonnet-5-5': (2.00, 10.00), 'claude-haiku-5-5': (0.10, 0.50)}
CAMPOS = ['nombreCliente', 'telefonoCliente', 'direccionDestino', 'urlMapasDestino',
          'montoContraEntrega', 'notasDestino']
# Sin el texto «Viñeta leída»: el registro que escribe PowerShell lo guarda con
# las tildes cambiadas y no coincidiría.
PATRON_LOG = re.compile(r'usuario=\S+ modelo=(\S+) ms=(\d+) tokensEntrada=(\d+) tokensSalida=(\d+)')
PAUSA_S = 6.5  # el límite es de 10 escaneos por minuto

sys.stdout.reconfigure(encoding='utf-8')


def sesion():
    r = requests.post(f'{BASE}/autenticacion/iniciar-sesion',
                      json={'email': 'vendedor.prueba@example.com', 'contrasena': CLAVE}, timeout=20)
    r.raise_for_status()
    return {'Authorization': f"Bearer {r.json()['tokenAcceso']}"}


def como_la_app(ruta):
    """JPEG con el lado mayor en 1600 px y calidad 80, respetando la orientación EXIF."""
    with Image.open(ruta) as original:
        imagen = ImageOps.exif_transpose(original).convert('RGB')
    imagen.thumbnail((1600, 1600))
    salida = io.BytesIO()
    imagen.save(salida, 'JPEG', quality=80)
    return salida.getvalue(), imagen.size


def lineas_del_log():
    try:
        return LOG_BACKEND.read_text(encoding='utf-8', errors='replace').splitlines()
    except OSError:
        return []


def percentil(valores, p):
    orden = sorted(valores)
    return orden[min(len(orden) - 1, round(p * (len(orden) - 1)))]


def main():
    argumentos = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    argumentos.add_argument('carpeta')
    argumentos.add_argument('--detalle', help='archivo JSON (fuera de git) con los valores leídos')
    opciones = argumentos.parse_args()

    fotos = sorted(p for p in Path(opciones.carpeta).iterdir()
                   if p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp'))
    if not fotos:
        print('No hay fotos en', opciones.carpeta)
        sys.exit(2)

    cabeceras = sesion()
    filas = []
    detalle = []
    print(f'{len(fotos)} fotos. Una cada {PAUSA_S} s (límite de 10 por minuto).\n')
    print(' n.º | HTTP | seg  | kB  | tokens ent/sal | USD     | claros / revisar / vacíos')
    for indice, foto in enumerate(fotos, 1):
        datos, tamano = como_la_app(foto)
        antes = len(lineas_del_log())
        inicio = time.time()
        try:
            r = requests.post(f'{BASE}/pedidos/escanear-vineta', headers=cabeceras,
                              files={'foto': ('vineta.jpg', datos, 'image/jpeg')}, timeout=60)
            estado, cuerpo = r.status_code, r.json()
        except requests.RequestException as error:
            estado, cuerpo = 0, {'codigo': type(error).__name__}
        segundos = time.time() - inicio
        time.sleep(0.4)  # deja que el backend escriba su línea de log
        uso = None
        for linea in lineas_del_log()[antes:]:
            hallado = PATRON_LOG.search(linea)
            if hallado:
                uso = hallado
        modelo = uso.group(1) if uso else None
        entrada = int(uso.group(3)) if uso else None
        salida = int(uso.group(4)) if uso else None
        precio = PRECIOS.get(modelo)
        costo = (entrada * precio[0] + salida * precio[1]) / 1_000_000 if uso and precio else None
        campos = cuerpo.get('campos', {}) if estado == 200 else {}
        estados = [campos.get(c, {}).get('estado') for c in CAMPOS] if campos else []
        filas.append({'estado': estado, 'codigo': cuerpo.get('codigo'), 'segundos': segundos,
                      'modelo': modelo, 'entrada': entrada, 'salida': salida, 'costo': costo,
                      'estados': estados})
        detalle.append({'n': indice, 'archivo': foto.name, 'tamano': tamano, 'estado': estado,
                        'respuesta': cuerpo})
        resumen = (f"{estados.count('OK')} / {estados.count('REVISAR')} / {estados.count('VACIO')}"
                   if estados else cuerpo.get('codigo', ''))
        print(f" {indice:>3} | {estado:>4} | {segundos:4.1f} | {len(datos) // 1024:>3} | "
              f"{entrada if entrada is not None else '-':>6} / {salida if salida is not None else '-':<5} | "
              f"{f'{costo:.5f}' if costo is not None else '   -   '} | {resumen}")
        if indice < len(fotos):
            time.sleep(max(0, PAUSA_S - (time.time() - inicio)))

    leidas = [f for f in filas if f['estado'] == 200]
    con_uso = [f for f in filas if f['costo'] is not None]
    print()
    print(f"Modelo: {next((f['modelo'] for f in filas if f['modelo']), 'desconocido')}")
    print(f"Leídas: {len(leidas)} de {len(filas)}"
          + ''.join(f"; {sum(1 for f in filas if f['codigo'] == c)} × {c}"
                    for c in sorted({f['codigo'] for f in filas if f['codigo']})))
    if filas:
        tiempos = [f['segundos'] for f in filas if f['estado']]
        print(f"Tiempo de respuesta: mediana {statistics.median(tiempos):.1f} s, "
              f"p95 {percentil(tiempos, 0.95):.1f} s, máximo {max(tiempos):.1f} s")
    if con_uso:
        costos = [f['costo'] for f in con_uso]
        print(f"Tokens por escaneo: entrada {statistics.mean(f['entrada'] for f in con_uso):.0f}, "
              f"salida {statistics.mean(f['salida'] for f in con_uso):.0f}")
        print(f"Costo por escaneo: medio {statistics.mean(costos):.5f} USD, máximo {max(costos):.5f} USD "
              f"(≈ {statistics.mean(costos) * 1000:.2f} USD por 1 000 escaneos)")
    else:
        print('Sin datos de tokens: no se encontró el log del backend en', LOG_BACKEND)
    if leidas:
        print('\nPor campo (claros / revisar / vacíos):')
        for i, campo in enumerate(CAMPOS):
            columna = [f['estados'][i] for f in leidas]
            print(f"  {campo:<20} {columna.count('OK'):>3} / {columna.count('REVISAR'):>3} / "
                  f"{columna.count('VACIO'):>3}")

    if opciones.detalle:
        Path(opciones.detalle).write_text(json.dumps(detalle, ensure_ascii=False, indent=2),
                                          encoding='utf-8')
        print(f'\nDetalle con los valores leídos en {opciones.detalle} — contiene datos de las '
              'viñetas: no lo subas a git.')


if __name__ == '__main__':
    main()
