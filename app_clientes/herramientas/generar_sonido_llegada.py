"""Genera el sonido del aviso «el repartidor ya llegó»: un timbre de dos
tonos en ráfagas, ~25 s. Es síntesis propia (sin material de terceros)."""
import math, struct, sys, wave

FRECUENCIA_MUESTREO = 44100
DURACION = 25.0

def rafaga(t, duracion):
    """Envolvente con ataque y caída suaves para que no chasquee."""
    ataque, caida = 0.012, 0.05
    if t < 0 or t > duracion:
        return 0.0
    if t < ataque:
        return t / ataque
    if t > duracion - caida:
        return (duracion - t) / caida
    return 1.0

# Ciclo de 2 s: tres ráfagas de 0.22 s (alternando dos tonos) y silencio.
CICLO = 2.0
RAFAGAS = [(0.00, 0.22, 988.0), (0.30, 0.22, 1319.0), (0.60, 0.22, 988.0), (0.90, 0.34, 1319.0)]

muestras = []
for i in range(int(FRECUENCIA_MUESTREO * DURACION)):
    t = i / FRECUENCIA_MUESTREO
    tc = t % CICLO
    valor = 0.0
    for inicio, dur, frecuencia in RAFAGAS:
        e = rafaga(tc - inicio, dur)
        if e:
            fase = 2 * math.pi * frecuencia * (tc - inicio)
            # Fundamental + armónicos suaves: timbre de campana, no un pitido plano.
            valor += e * (0.70 * math.sin(fase) + 0.22 * math.sin(2 * fase) + 0.08 * math.sin(3 * fase))
    # Entrada progresiva en el primer segundo para no sobresaltar de golpe.
    valor *= min(1.0, 0.35 + 0.65 * t)
    muestras.append(int(max(-1.0, min(1.0, valor * 0.85)) * 32767))

with wave.open(sys.argv[1], 'wb') as salida:
    salida.setnchannels(1)
    salida.setsampwidth(2)
    salida.setframerate(FRECUENCIA_MUESTREO)
    salida.writeframes(struct.pack('<%dh' % len(muestras), *muestras))
