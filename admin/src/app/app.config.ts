import { DATE_PIPE_DEFAULT_OPTIONS, DecimalPipe } from "@angular/common";
import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from "@angular/common/http";
import {
  ApplicationConfig,
  importProvidersFrom,
  provideZoneChangeDetection,
} from "@angular/core";
import { provideAnimations } from "@angular/platform-browser/animations";
import { provideRouter, withInMemoryScrolling } from "@angular/router";

import { TranslateLoader, TranslateModule } from "@ngx-translate/core";
import { TranslateHttpLoader } from "@ngx-translate/http-loader";
import { provideToastr } from "ngx-toastr";

import { routes } from "./app.routes";
import { autenticacionInterceptor } from "./nucleo/autenticacion/autenticacion.interceptor";
import { errorInterceptor } from "./nucleo/autenticacion/error.interceptor";

export function HttpLoaderFactory(http: HttpClient) {
  return new TranslateHttpLoader(http, "./assets/i18n/", ".json");
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideAnimations(),
    DecimalPipe,
    // Todas las fechas del panel se muestran en la hora del negocio
    // (El Salvador, UTC-6 todo el año), sin depender de la zona del navegador.
    {
      provide: DATE_PIPE_DEFAULT_OPTIONS,
      useValue: { timezone: "-0600" },
    },
    provideHttpClient(
      withInterceptors([autenticacionInterceptor, errorInterceptor]),
    ),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({
        scrollPositionRestoration: "top",
      }),
    ),
    provideToastr(),
    importProvidersFrom(
      TranslateModule.forRoot({
        loader: {
          provide: TranslateLoader,
          useFactory: HttpLoaderFactory,
          deps: [HttpClient],
        },
      }),
    ),
  ],
};
