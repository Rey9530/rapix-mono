import { HttpErrorResponse } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";

import { ToastrService } from "ngx-toastr";
import { Observable, of, throwError } from "rxjs";

import { ConfiguracionServicio } from "../../nucleo/datos/configuracion.servicio";
import { CoordinacionEntregaServicio } from "../../nucleo/datos/coordinacion-entrega.servicio";
import { AjustesCoordinacion } from "../../nucleo/modelos/coordinacion-entrega.modelo";
import { Configuracion } from "./configuracion";

const AJUSTES: AjustesCoordinacion = {
  whatsappActivo: false,
  telegramActivo: true,
  canalServidor: "cloud-api",
  telegramConfigurado: true,
  ultimoCambio: { whatsappActivo: null, telegramActivo: null },
};

/** Lo que pide el panel al apagar WhatsApp (texto del diseño de W2). */
const PREGUNTA =
  "Los paquetes recogidos desde ahora no recibirán mensajes y no se enviarán recordatorios. ¿Apagar?";

function crear(respuesta: Observable<AjustesCoordinacion> = of(AJUSTES)) {
  const coordinacion = {
    actualizarAjustes: jasmine
      .createSpy("actualizarAjustes")
      .and.returnValue(respuesta),
  };
  const toast = {
    success: jasmine.createSpy("success"),
    error: jasmine.createSpy("error"),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: CoordinacionEntregaServicio, useValue: coordinacion },
      { provide: ConfiguracionServicio, useValue: {} },
      { provide: ToastrService, useValue: toast },
    ],
  });
  const componente = TestBed.runInInjectionContext(() => new Configuracion());
  return { componente, coordinacion, toast };
}

/** La casilla tal como queda justo después de que el administrador la pulsa. */
function pulsar(marcada: boolean) {
  const casilla = document.createElement("input");
  casilla.type = "checkbox";
  casilla.checked = marcada;
  return { casilla, evento: { target: casilla } as unknown as Event };
}

describe("Configuracion: interruptores de la coordinación", () => {
  let confirmar: jasmine.Spy;

  beforeEach(() => {
    confirmar = spyOn(window, "confirm");
  });

  it("apagar WhatsApp pide confirmación; si se cancela no guarda y la casilla vuelve a encendida", () => {
    confirmar.and.returnValue(false);
    const { componente, coordinacion } = crear();
    const { casilla, evento } = pulsar(false);
    componente.cambiarInterruptor("whatsappActivo", evento);
    expect(confirmar).toHaveBeenCalledOnceWith(PREGUNTA);
    expect(coordinacion.actualizarAjustes).not.toHaveBeenCalled();
    expect(casilla.checked).toBeTrue();
  });

  it("apagar WhatsApp y confirmar lo guarda apagado", () => {
    confirmar.and.returnValue(true);
    const { componente, coordinacion, toast } = crear();
    const { casilla, evento } = pulsar(false);
    componente.cambiarInterruptor("whatsappActivo", evento);
    expect(coordinacion.actualizarAjustes).toHaveBeenCalledOnceWith({
      whatsappActivo: false,
    });
    expect(casilla.checked).toBeFalse();
    expect(componente.ajustes()).toEqual(AJUSTES);
    expect(toast.success).toHaveBeenCalledWith(
      "WhatsApp a destinatarios: apagado.",
    );
  });

  it("encender WhatsApp no pide confirmación", () => {
    const { componente, coordinacion } = crear();
    componente.cambiarInterruptor("whatsappActivo", pulsar(true).evento);
    expect(confirmar).not.toHaveBeenCalled();
    expect(coordinacion.actualizarAjustes).toHaveBeenCalledOnceWith({
      whatsappActivo: true,
    });
  });

  it("apagar Telegram no pide confirmación", () => {
    const { componente, coordinacion } = crear();
    componente.cambiarInterruptor("telegramActivo", pulsar(false).evento);
    expect(confirmar).not.toHaveBeenCalled();
    expect(coordinacion.actualizarAjustes).toHaveBeenCalledOnceWith({
      telegramActivo: false,
    });
  });

  it("si el servidor rechaza el cambio, la casilla vuelve a su valor y se avisa", () => {
    confirmar.and.returnValue(true);
    const { componente, toast } = crear(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { mensaje: "whatsappActivo must be a boolean value" },
          }),
      ),
    );
    const { casilla, evento } = pulsar(false);
    componente.cambiarInterruptor("whatsappActivo", evento);
    expect(casilla.checked).toBeTrue();
    expect(componente.guardandoInterruptor()).toBeNull();
    expect(toast.error).toHaveBeenCalledWith(
      "whatsappActivo must be a boolean value",
    );
  });
});
