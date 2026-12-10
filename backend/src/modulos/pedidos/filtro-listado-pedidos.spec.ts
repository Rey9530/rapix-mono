import { describe, expect, it } from '@jest/globals';
import { filtroListadoPedidos } from './filtro-listado-pedidos.js';

type Fila = Record<string, unknown>;

/**
 * Evalúa contra una fila el subconjunto de filtros de Prisma que usa el listado
 * (igualdad, `contains`, `gte`/`lte`, `AND` y `OR`). Así las pruebas describen
 * qué pedidos se ven y no la forma interna del filtro.
 */
function coincide(where: Record<string, unknown>, fila: Fila): boolean {
  return Object.entries(where).every(([clave, condicion]) => {
    if (clave === 'AND')
      return (condicion as Record<string, unknown>[]).every((c) =>
        coincide(c, fila),
      );
    if (clave === 'OR')
      return (condicion as Record<string, unknown>[]).some((c) =>
        coincide(c, fila),
      );
    const valor = fila[clave];
    if (condicion instanceof Date || typeof condicion !== 'object')
      return valor === condicion;
    const c = condicion as {
      contains?: string;
      mode?: string;
      gte?: Date;
      lte?: Date;
    };
    if (c.contains !== undefined) {
      const texto = typeof valor === 'string' ? valor : '';
      return c.mode === 'insensitive'
        ? texto.toLowerCase().includes(c.contains.toLowerCase())
        : texto.includes(c.contains);
    }
    if (c.gte && (valor as Date) < c.gte) return false;
    if (c.lte && (valor as Date) > c.lte) return false;
    return true;
  });
}

const ZONA_A = 'zona-a';
const ZONA_B = 'zona-b';

const pedido = (extra: Fila): Fila => ({
  estado: 'ASIGNADO',
  vendedorId: 'vendedor-1',
  repartidorRecogidaId: null,
  repartidorEntregaId: null,
  zonaOrigenId: ZONA_A,
  zonaDestinoId: ZONA_A,
  codigoSeguimiento: 'RPX-0001',
  nombreCliente: 'Destinatario Ficticio',
  telefonoCliente: '+50320000001',
  creadoEn: new Date('2026-12-01T12:00:00Z'),
  ...extra,
});

const mio = pedido({ repartidorEntregaId: 'rider-1' });
const deOtroRider = pedido({
  repartidorEntregaId: 'rider-2',
  codigoSeguimiento: 'RPX-0002',
});
const sinAsignar = pedido({ codigoSeguimiento: 'RPX-0003' });
const mioEnOtraZona = pedido({
  repartidorRecogidaId: 'rider-1',
  zonaOrigenId: ZONA_B,
  zonaDestinoId: ZONA_B,
  codigoSeguimiento: 'RPX-0004',
});
const todos = [mio, deOtroRider, sinAsignar, mioEnOtraZona];

const visibles = (
  alcance: Parameters<typeof filtroListadoPedidos>[0],
  filtros: Parameters<typeof filtroListadoPedidos>[1],
) => {
  const where = filtroListadoPedidos(alcance, filtros) as Record<
    string,
    unknown
  >;
  return todos
    .filter((p) => coincide(where, p))
    .map((p) => p.codigoSeguimiento);
};

const rider1 = { rol: 'REPARTIDOR', repartidorId: 'rider-1' } as const;
const admin = { rol: 'ADMIN' } as const;

describe('filtroListadoPedidos', () => {
  describe('repartidor', () => {
    it('sin filtros ve solo los pedidos que tiene asignados', () => {
      expect(visibles(rider1, {})).toEqual(['RPX-0001', 'RPX-0004']);
    });

    it('con zonaId sigue viendo solo los suyos, ahora acotados a esa zona', () => {
      expect(visibles(rider1, { zonaId: ZONA_A })).toEqual(['RPX-0001']);
    });

    it('con busqueda no alcanza pedidos de otros repartidores', () => {
      expect(visibles(rider1, { busqueda: 'RPX' })).toEqual([
        'RPX-0001',
        'RPX-0004',
      ]);
      expect(visibles(rider1, { busqueda: '+503' })).toEqual([
        'RPX-0001',
        'RPX-0004',
      ]);
      expect(visibles(rider1, { busqueda: 'RPX-0002' })).toEqual([]);
    });

    it('ignora vendedorId y repartidorId ajenos', () => {
      expect(
        visibles(rider1, { repartidorId: 'rider-2', vendedorId: 'vendedor-9' }),
      ).toEqual(['RPX-0001', 'RPX-0004']);
    });
  });

  describe('vendedor', () => {
    const vendedor2 = { rol: 'VENDEDOR', vendedorId: 'vendedor-2' } as const;

    it('no ve pedidos de otro vendedor ni con zonaId ni con busqueda', () => {
      expect(visibles(vendedor2, {})).toEqual([]);
      expect(visibles(vendedor2, { zonaId: ZONA_A })).toEqual([]);
      expect(visibles(vendedor2, { busqueda: 'RPX' })).toEqual([]);
      expect(visibles(vendedor2, { vendedorId: 'vendedor-1' })).toEqual([]);
    });

    it('ve los suyos', () => {
      expect(
        visibles({ rol: 'VENDEDOR', vendedorId: 'vendedor-1' }, {}),
      ).toHaveLength(4);
    });
  });

  describe('admin', () => {
    it('sin filtros ve todo', () => {
      expect(filtroListadoPedidos(admin, {})).toEqual({});
      expect(visibles(admin, {})).toHaveLength(4);
    });

    it('zonaId incluye origen o destino', () => {
      expect(visibles(admin, { zonaId: ZONA_B })).toEqual(['RPX-0004']);
    });

    it('zonaId y busqueda se combinan: deben cumplirse los dos', () => {
      expect(visibles(admin, { zonaId: ZONA_A, busqueda: 'RPX-0004' })).toEqual(
        [],
      );
      expect(visibles(admin, { zonaId: ZONA_A, busqueda: 'rpx-0002' })).toEqual(
        ['RPX-0002'],
      );
    });

    it('repartidorId filtra por recogida o entrega', () => {
      expect(visibles(admin, { repartidorId: 'rider-2' })).toEqual([
        'RPX-0002',
      ]);
      expect(
        visibles(admin, { repartidorId: 'rider-1', zonaId: ZONA_B }),
      ).toEqual(['RPX-0004']);
    });

    it('estado, zonaDestinoId, vendedorId y fechas siguen funcionando', () => {
      expect(visibles(admin, { estado: 'ENTREGADO' })).toEqual([]);
      expect(visibles(admin, { zonaDestinoId: ZONA_B })).toEqual(['RPX-0004']);
      expect(visibles(admin, { vendedorId: 'vendedor-9' })).toEqual([]);
      expect(visibles(admin, { desde: '2026-12-02T00:00:00Z' })).toEqual([]);
      expect(visibles(admin, { hasta: '2026-12-02T00:00:00Z' })).toHaveLength(
        4,
      );
    });
  });
});
