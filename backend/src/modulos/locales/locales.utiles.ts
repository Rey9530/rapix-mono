import type { Local, Prisma } from '../../generated/prisma/client.js';

/** Nombre que recibe el primer local de un vendedor. */
export const NOMBRE_LOCAL_PRINCIPAL = 'Local principal';

/** Máximo de locales activos por vendedor. */
export const LIMITE_LOCALES_POR_VENDEDOR = 20;

/**
 * Estados en los que un pedido todavía depende de su local de origen: falta
 * recogerlo o podría volver al local (devolución).
 */
export const ESTADOS_PEDIDO_QUE_USAN_LOCAL = [
  'PENDIENTE_ASIGNACION',
  'ASIGNADO',
  'RECOGIDO',
  'EN_TRANSITO',
  'EN_PUNTO_INTERCAMBIO',
  'EN_REPARTO',
  'FALLIDO',
] as const;

interface DomicilioVendedor {
  id: string;
  direccion: string;
  latitud: number;
  longitud: number;
}

/**
 * Garantiza que el vendedor tiene un local principal y que coincide con el
 * domicilio de su perfil. Se llama al crear el perfil y cada vez que cambia
 * su dirección, para que `PerfilVendedor` y el local principal no diverjan.
 *
 * - Sin locales activos: crea «Local principal» con el domicilio del perfil.
 * - Con locales pero sin principal: marca el más antiguo como principal.
 * - Con principal: copia en él la dirección y las coordenadas del perfil.
 */
export async function sincronizarLocalPrincipal(
  tx: Prisma.TransactionClient,
  perfil: DomicilioVendedor,
): Promise<Local> {
  const activos = await tx.local.findMany({
    where: { vendedorId: perfil.id, activo: true },
    orderBy: [{ esPrincipal: 'desc' }, { creadoEn: 'asc' }],
  });

  if (activos.length === 0) {
    return tx.local.create({
      data: {
        vendedorId: perfil.id,
        nombre: NOMBRE_LOCAL_PRINCIPAL,
        direccion: perfil.direccion,
        latitud: perfil.latitud,
        longitud: perfil.longitud,
        esPrincipal: true,
      },
    });
  }

  const principal = activos[0];
  return tx.local.update({
    where: { id: principal.id },
    data: {
      esPrincipal: true,
      direccion: perfil.direccion,
      latitud: perfil.latitud,
      longitud: perfil.longitud,
    },
  });
}

/**
 * Copia en el perfil del vendedor el domicilio de su local principal. Se
 * llama cuando se edita el local principal o se elige otro como principal.
 */
export async function copiarLocalAlPerfil(
  tx: Prisma.TransactionClient,
  local: Pick<Local, 'vendedorId' | 'direccion' | 'latitud' | 'longitud'>,
): Promise<void> {
  await tx.perfilVendedor.update({
    where: { id: local.vendedorId },
    data: {
      direccion: local.direccion,
      latitud: local.latitud,
      longitud: local.longitud,
    },
  });
}
