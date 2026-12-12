import { rutaRetornoSegura } from "./ruta-retorno";

describe("rutaRetornoSegura", () => {
  it("acepta una ruta interna del panel", () => {
    expect(rutaRetornoSegura("/coordinacion-entregas?hilo=abc")).toBe(
      "/coordinacion-entregas?hilo=abc",
    );
  });

  it("rechaza valores vacíos", () => {
    expect(rutaRetornoSegura(null)).toBeNull();
    expect(rutaRetornoSegura("")).toBeNull();
  });

  it("rechaza rutas sin barra inicial", () => {
    expect(rutaRetornoSegura("coordinacion-entregas")).toBeNull();
  });

  it("rechaza rutas que llevan a otro sitio", () => {
    expect(rutaRetornoSegura("//otro.sitio/x")).toBeNull();
    expect(rutaRetornoSegura("/\\otro.sitio")).toBeNull();
    expect(rutaRetornoSegura("https://otro.sitio")).toBeNull();
  });

  it("rechaza volver al inicio de sesión", () => {
    expect(rutaRetornoSegura("/iniciar-sesion?retorno=/x")).toBeNull();
  });
});
