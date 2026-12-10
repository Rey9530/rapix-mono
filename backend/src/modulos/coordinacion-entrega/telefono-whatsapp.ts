/** Código de país de El Salvador, donde opera Rapix. */
const CODIGO_PAIS = '503';

/**
 * Teléfono en el formato que usa WhatsApp Cloud API: solo dígitos, con código
 * de país. Un número local de 8 dígitos se completa con el código de El
 * Salvador. Devuelve `null` si no puede ser un teléfono.
 */
export function telefonoWhatsapp(
  telefono: string | null | undefined,
): string | null {
  const digitos = (telefono ?? '').replace(/\D/g, '');
  if (digitos.length === 8) return CODIGO_PAIS + digitos;
  return digitos.length >= 10 && digitos.length <= 15 ? digitos : null;
}

/** Deja ver solo los últimos cuatro dígitos, para listados y registros. */
export function enmascararTelefono(telefono: string): string {
  return telefono.length <= 4
    ? telefono
    : `${'•'.repeat(telefono.length - 4)}${telefono.slice(-4)}`;
}
