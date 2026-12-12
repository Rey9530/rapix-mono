import { HttpErrorResponse, HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { Router } from "@angular/router";

import { catchError, switchMap, throwError } from "rxjs";

import { AutenticacionServicio } from "./autenticacion.servicio";
import { rutaRetornoSegura } from "./ruta-retorno";

/**
 * En 401 intenta refrescar el token una vez (una sola renovación aunque
 * fallen varias peticiones a la vez). Si el refresh falla, limpia la sesión
 * y redirige a /iniciar-sesion con `?retorno=` para volver a la página en la
 * que estaba (p. ej. el enlace de un aviso). Si el 401 viene del propio
 * endpoint de refresh, no reintenta para evitar loop.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AutenticacionServicio);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !req.url.includes("/autenticacion/iniciar-sesion") &&
        !req.url.includes("/autenticacion/refrescar") &&
        auth.tokenRefresco
      ) {
        return auth.refrescar().pipe(
          switchMap(() => {
            const nuevoToken = auth.tokenAcceso;
            const reintento = req.clone({
              setHeaders: nuevoToken
                ? { Authorization: `Bearer ${nuevoToken}` }
                : {},
            });
            return next(reintento);
          }),
          catchError(() => {
            auth.cerrarSesion();
            const retorno = rutaRetornoSegura(router.url);
            router.navigate(
              ["/iniciar-sesion"],
              retorno ? { queryParams: { retorno } } : {},
            );
            // Se propaga el 401 original: quien hizo la petición sabe así que
            // la sesión terminó (el error del refresco suele ser un 400).
            return throwError(() => error);
          }),
        );
      }
      return throwError(() => error);
    }),
  );
};
