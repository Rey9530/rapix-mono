import { describe, expect, it } from '@jest/globals';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ActualizarAjustesCoordinacionDto } from './coordinacion-entrega.dto.js';

/** Igual que el `ValidationPipe` global de `main.ts`. */
const tuberia = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const validar = (cuerpo: unknown) =>
  tuberia.transform(cuerpo, {
    type: 'body',
    metatype: ActualizarAjustesCoordinacionDto,
  });

describe('ActualizarAjustesCoordinacionDto', () => {
  it.each([
    { whatsappActivo: null },
    { telegramActivo: null },
    { whatsappActivo: false, telegramActivo: null },
  ])('rechaza null con 400: %j', async (cuerpo) => {
    await expect(validar(cuerpo)).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([{}, { whatsappActivo: false }, { telegramActivo: true }])(
    'acepta campos ausentes o booleanos: %j',
    async (cuerpo) => {
      await expect(validar(cuerpo)).resolves.toEqual(cuerpo);
    },
  );
});
