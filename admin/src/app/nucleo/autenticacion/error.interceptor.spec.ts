import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";

import { errorInterceptor } from "./error.interceptor";
import { environment } from "../../../environments/environment";

const BASE = environment.urlApi;
const NO_AUTORIZADO = { status: 401, statusText: "Unauthorized" };
const SESION_NUEVA = {
  tokenAcceso: "acceso-nuevo",
  tokenRefresco: "refresco-nuevo",
  usuario: { id: "u-1", rol: "ADMIN" },
};

describe("errorInterceptor", () => {
  let http: HttpClient;
  let servidor: HttpTestingController;
  let router: { url: string; navigate: jasmine.Spy };

  beforeEach(() => {
    localStorage.setItem("delivery.tokenAcceso", "acceso-viejo");
    localStorage.setItem("delivery.tokenRefresco", "refresco-viejo");
    localStorage.setItem("delivery.usuario", JSON.stringify(SESION_NUEVA.usuario));
    router = {
      url: "/coordinacion-entregas?hilo=h-1",
      navigate: jasmine.createSpy("navigate").and.resolveTo(true),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
      ],
    });
    http = TestBed.inject(HttpClient);
    servidor = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    servidor.verify();
    localStorage.removeItem("delivery.tokenAcceso");
    localStorage.removeItem("delivery.tokenRefresco");
    localStorage.removeItem("delivery.usuario");
  });

  it("con varios 401 a la vez pide un solo refresco y reintenta todos con el token nuevo", () => {
    const respuestas: unknown[] = [];
    http.get(`${BASE}/a`).subscribe((r) => respuestas.push(r));
    http.get(`${BASE}/b`).subscribe((r) => respuestas.push(r));
    servidor.expectOne(`${BASE}/a`).flush({}, NO_AUTORIZADO);
    servidor.expectOne(`${BASE}/b`).flush({}, NO_AUTORIZADO);

    const refrescos = servidor.match(`${BASE}/autenticacion/refrescar`);
    expect(refrescos.length).toBe(1);
    refrescos[0].flush(SESION_NUEVA);

    const a = servidor.expectOne(`${BASE}/a`);
    const b = servidor.expectOne(`${BASE}/b`);
    expect(a.request.headers.get("Authorization")).toBe("Bearer acceso-nuevo");
    expect(b.request.headers.get("Authorization")).toBe("Bearer acceso-nuevo");
    a.flush("A");
    b.flush("B");
    expect(respuestas).toEqual(["A", "B"]);
  });

  it("si el refresco falla, va a iniciar sesión guardando la página actual para volver", () => {
    let estado: number | undefined;
    http
      .get(`${BASE}/a`)
      .subscribe({ error: (e: { status?: number }) => (estado = e.status) });
    servidor.expectOne(`${BASE}/a`).flush({}, NO_AUTORIZADO);
    // Con un token de refresco inválido el backend responde 400.
    servidor
      .expectOne(`${BASE}/autenticacion/refrescar`)
      .flush({}, { status: 400, statusText: "Bad Request" });
    servidor.match(`${BASE}/autenticacion/cerrar-sesion`);

    expect(router.navigate).toHaveBeenCalledWith(["/iniciar-sesion"], {
      queryParams: { retorno: "/coordinacion-entregas?hilo=h-1" },
    });
    // Quien hizo la petición ve el 401 original, no el error del refresco:
    // así sabe que la sesión terminó y no actúa como si fuera otro error.
    expect(estado).toBe(401);
  });

  it("no guarda como retorno una ruta no válida", () => {
    router.url = "/iniciar-sesion";
    http.get(`${BASE}/a`).subscribe({ error: () => undefined });
    servidor.expectOne(`${BASE}/a`).flush({}, NO_AUTORIZADO);
    servidor
      .expectOne(`${BASE}/autenticacion/refrescar`)
      .flush({}, NO_AUTORIZADO);
    servidor.match(`${BASE}/autenticacion/cerrar-sesion`);

    expect(router.navigate).toHaveBeenCalledWith(["/iniciar-sesion"], {});
  });
});
