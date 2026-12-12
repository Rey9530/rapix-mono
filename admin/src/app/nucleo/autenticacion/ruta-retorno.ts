/**
 * Ruta a la que volver tras iniciar sesión (`?retorno=`), solo si es una ruta
 * interna del panel. Rechaza lo que el navegador trataría como otro sitio
 * (`//sitio`, `/\sitio`, `https://…`) y el propio inicio de sesión, para no
 * permitir redirecciones abiertas ni bucles.
 */
export function rutaRetornoSegura(valor: string | null): string | null {
  if (!valor || !valor.startsWith("/")) return null;
  if (valor.startsWith("//") || valor.startsWith("/\\")) return null;
  if (valor === "/iniciar-sesion" || valor.startsWith("/iniciar-sesion?"))
    return null;
  return valor;
}
