import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";

import { AutenticacionServicio } from "./autenticacion.servicio";

/**
 * Bloquea acceso a rutas internas si el usuario no tiene sesión.
 * Adicionalmente exige rol ADMIN — el panel solo lo opera el rol ADMIN.
 * Sin sesión, guarda la página pedida en `?retorno=` para volver a ella tras
 * iniciar sesión (p. ej. el enlace del aviso de Telegram).
 */
export const autenticacionGuardia: CanActivateFn = (_ruta, estado) => {
  const auth = inject(AutenticacionServicio);
  const router = inject(Router);

  if (!auth.autenticado()) {
    return router.createUrlTree(["/iniciar-sesion"], {
      queryParams: { retorno: estado.url },
    });
  }
  if (!auth.esAdmin()) {
    return router.createUrlTree(["/iniciar-sesion"], {
      queryParams: { mensaje: "rol-no-autorizado" },
    });
  }
  return true;
};
