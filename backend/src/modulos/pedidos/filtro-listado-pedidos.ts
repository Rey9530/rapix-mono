import type { Prisma } from '../../generated/prisma/client.js';
import type { FiltrosPedidoDto } from './dto/filtros-pedido.dto.js';

/** Qué pedidos puede ver quien consulta, ya resuelto a su perfil. */
export type AlcanceListadoPedidos =
  | { rol: 'ADMIN' }
  | { rol: 'VENDEDOR'; vendedorId: string }
  | { rol: 'REPARTIDOR'; repartidorId: string };

export type FiltrosListadoPedidos = Pick<
  FiltrosPedidoDto,
  | 'estado'
  | 'zonaId'
  | 'zonaDestinoId'
  | 'vendedorId'
  | 'repartidorId'
  | 'desde'
  | 'hasta'
  | 'busqueda'
>;

/**
 * Arma el `where` del listado de pedidos.
 *
 * Cada criterio es una condición independiente y todas deben cumplirse (`AND`).
 * Los criterios con alternativas (zona de origen o destino, texto en código,
 * nombre o teléfono) llevan su propio `OR` interno: nunca se mezclan con la
 * restricción por rol, que es la que impide ver pedidos ajenos.
 */
export function filtroListadoPedidos(
  alcance: AlcanceListadoPedidos,
  filtros: FiltrosListadoPedidos,
): Prisma.PedidoWhereInput {
  const condiciones: Prisma.PedidoWhereInput[] = [];
  const deRepartidor = (id: string): Prisma.PedidoWhereInput => ({
    OR: [{ repartidorRecogidaId: id }, { repartidorEntregaId: id }],
  });

  if (alcance.rol === 'VENDEDOR') {
    condiciones.push({ vendedorId: alcance.vendedorId });
  } else if (alcance.rol === 'REPARTIDOR') {
    condiciones.push(deRepartidor(alcance.repartidorId));
  } else {
    // Solo el admin puede acotar por un vendedor o un repartidor cualquiera.
    if (filtros.vendedorId)
      condiciones.push({ vendedorId: filtros.vendedorId });
    if (filtros.repartidorId)
      condiciones.push(deRepartidor(filtros.repartidorId));
  }

  if (filtros.estado) condiciones.push({ estado: filtros.estado });
  if (filtros.zonaId) {
    condiciones.push({
      OR: [{ zonaOrigenId: filtros.zonaId }, { zonaDestinoId: filtros.zonaId }],
    });
  }
  if (filtros.zonaDestinoId)
    condiciones.push({ zonaDestinoId: filtros.zonaDestinoId });
  if (filtros.desde || filtros.hasta) {
    const creadoEn: Prisma.DateTimeFilter = {};
    if (filtros.desde) creadoEn.gte = new Date(filtros.desde);
    if (filtros.hasta) creadoEn.lte = new Date(filtros.hasta);
    condiciones.push({ creadoEn });
  }
  if (filtros.busqueda) {
    condiciones.push({
      OR: [
        {
          codigoSeguimiento: {
            contains: filtros.busqueda,
            mode: 'insensitive',
          },
        },
        { nombreCliente: { contains: filtros.busqueda, mode: 'insensitive' } },
        { telefonoCliente: { contains: filtros.busqueda } },
      ],
    });
  }

  return condiciones.length > 0 ? { AND: condiciones } : {};
}
