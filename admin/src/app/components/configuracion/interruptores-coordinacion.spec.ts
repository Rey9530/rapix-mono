import { AjustesCoordinacion } from "../../nucleo/modelos/coordinacion-entrega.modelo";
import {
  PREGUNTA_APAGAR_WHATSAPP,
  estadoTelegram,
  estadoWhatsapp,
} from "./interruptores-coordinacion";

function ajustes(cambios: Partial<AjustesCoordinacion>): AjustesCoordinacion {
  return {
    whatsappActivo: true,
    telegramActivo: true,
    canalServidor: "cloud-api",
    telegramConfigurado: true,
    ultimoCambio: { whatsappActivo: null, telegramActivo: null },
    ...cambios,
  };
}

describe("interruptores de coordinación", () => {
  it("WhatsApp deshabilitado si el servidor no usa cloud-api", () => {
    expect(estadoWhatsapp(ajustes({ canalServidor: "apagado" }))).toEqual({
      deshabilitado: true,
      aviso:
        "El servidor no usa WhatsApp Cloud API (COORDINACION_ENTREGA_CANAL = apagado)",
    });
  });

  it("WhatsApp habilitado con cloud-api", () => {
    expect(estadoWhatsapp(ajustes({}))).toEqual({
      deshabilitado: false,
      aviso: null,
    });
  });

  it("prueba de Telegram deshabilitada sin configurar", () => {
    expect(estadoTelegram(ajustes({ telegramConfigurado: false }))).toEqual({
      pruebaDeshabilitada: true,
      aviso: "Falta configurar el bot en el servidor",
    });
  });

  it("prueba de Telegram habilitada con el bot configurado", () => {
    expect(estadoTelegram(ajustes({}))).toEqual({
      pruebaDeshabilitada: false,
      aviso: null,
    });
  });

  it("la pregunta al apagar es la del diseño", () => {
    expect(PREGUNTA_APAGAR_WHATSAPP).toBe(
      "Los paquetes recogidos desde ahora no recibirán mensajes y no se enviarán recordatorios. ¿Apagar?",
    );
  });
});
