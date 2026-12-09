/**
 * Las tareas programadas (`@Cron`) se pueden apagar con `CRON_HABILITADO=false`.
 * Se usa en entornos de prueba con datos copiados de producción, donde un cron
 * podría notificar o cambiar el estado de pedidos reales.
 */
export function tareasProgramadasHabilitadas(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.CRON_HABILITADO?.trim().toLowerCase() !== 'false';
}
