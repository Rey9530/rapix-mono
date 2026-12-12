/**
 * Textos que se envían al grupo de Telegram del equipo. Telegram es un
 * servicio externo: aquí nunca van el nombre, el teléfono ni la dirección del
 * destinatario, solo el código del paquete y el motivo.
 */

export const TEXTO_PRUEBA_TELEGRAM =
  '✅ Prueba de avisos de Rapix: el bot y el grupo están bien configurados.';

/** Aviso de que una coordinación necesita a una persona. */
export function textoAvisoEscalada(p: {
  codigoSeguimiento: string;
  motivo: string;
  /** Dirección del panel (`URL_PANEL_ADMIN`); vacía, se omite el enlace. */
  urlPanel: string;
  hiloId: string;
}): string {
  const lineas = [
    '🔔 Coordinación de entrega: requiere atención',
    `Paquete ${p.codigoSeguimiento} · Motivo: ${p.motivo}`,
  ];
  const urlPanel = p.urlPanel.trim().replace(/\/+$/, '');
  if (urlPanel) {
    lineas.push(
      `Abrir conversación: ${urlPanel}/coordinacion-entregas?hilo=${p.hiloId}`,
    );
  }
  return lineas.join('\n');
}
