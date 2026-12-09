import { beforeEach, describe, expect, it } from '@jest/globals';
import type {
  Local,
  PerfilVendedor,
  Usuario,
} from '../../generated/prisma/client.js';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import type { GeoServicio } from '../zonas/geo.servicio.js';
import { LocalesServicio } from './locales.servicio.js';
import {
  LIMITE_LOCALES_POR_VENDEDOR,
  NOMBRE_LOCAL_PRINCIPAL,
} from './locales.utiles.js';

const ZONA = { id: 'zona-1', codigo: 'Z1', nombre: 'Zona de prueba' };
const DENTRO = { latitud: 13.7, longitud: -89.2 };
const FUERA = { latitud: 0, longitud: 0 };

const usuario = { id: 'usuario-1', rol: 'VENDEDOR' } as Usuario;

interface PedidoFalso {
  localId: string | null;
  estado: string;
}

/** Prisma en memoria con lo justo para `LocalesServicio`. */
class PrismaFalso {
  perfilDb = {
    id: 'perfil-1',
    usuarioId: 'usuario-1',
    direccion: 'Domicilio inicial',
    latitud: DENTRO.latitud,
    longitud: DENTRO.longitud,
  } as PerfilVendedor;
  locales: Local[] = [];
  pedidos: PedidoFalso[] = [];
  private secuencia = 0;

  private coincide(l: Local, where: Record<string, unknown>): boolean {
    return Object.entries(where).every(([clave, valor]) => {
      if (clave === 'id' && typeof valor === 'object' && valor !== null) {
        return l.id !== (valor as { not: string }).not;
      }
      return (l as unknown as Record<string, unknown>)[clave] === valor;
    });
  }

  local = {
    findMany: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(
        this.locales
          .filter((l) => this.coincide(l, where))
          .sort(
            (a, b) =>
              Number(b.esPrincipal) - Number(a.esPrincipal) ||
              a.creadoEn.getTime() - b.creadoEn.getTime(),
          ),
      ),
    create: ({ data }: { data: Partial<Local> }) => {
      this.secuencia += 1;
      const local = {
        id: `local-${this.secuencia}`,
        activo: true,
        esPrincipal: false,
        creadoEn: new Date(2026, 0, 1, 0, 0, this.secuencia),
        actualizadoEn: new Date(),
        ...data,
      } as Local;
      this.locales.push(local);
      return Promise.resolve(local);
    },
    update: ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<Local>;
    }) => {
      const local = this.locales.find((l) => l.id === where.id)!;
      for (const [clave, valor] of Object.entries(data)) {
        if (valor !== undefined) {
          (local as unknown as Record<string, unknown>)[clave] = valor;
        }
      }
      return Promise.resolve(local);
    },
    updateMany: ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<Local>;
    }) => {
      const afectados = this.locales.filter((l) => this.coincide(l, where));
      afectados.forEach((l) => Object.assign(l, data));
      return Promise.resolve({ count: afectados.length });
    },
  };

  perfilVendedor = {
    findUnique: () => Promise.resolve(this.perfilDb),
    update: ({ data }: { data: Partial<PerfilVendedor> }) => {
      Object.assign(this.perfilDb, data);
      return Promise.resolve(this.perfilDb);
    },
  };

  pedido = {
    count: ({
      where,
    }: {
      where: { localId: string; estado: { in: string[] } };
    }) =>
      Promise.resolve(
        this.pedidos.filter(
          (p) =>
            p.localId === where.localId && where.estado.in.includes(p.estado),
        ).length,
      ),
  };

  $transaction = <T>(fn: (tx: this) => Promise<T>): Promise<T> => fn(this);
}

describe('LocalesServicio', () => {
  let prisma: PrismaFalso;
  let servicio: LocalesServicio;

  beforeEach(() => {
    prisma = new PrismaFalso();
    const geo = {
      resolverZona: (latitud: number) =>
        Promise.resolve(latitud === FUERA.latitud ? null : ZONA),
    } as unknown as GeoServicio;
    servicio = new LocalesServicio(prisma as unknown as PrismaServicio, geo);
  });

  const crear = (nombre: string, extra: object = {}) =>
    servicio.crear(usuario, {
      nombre,
      direccion: `Dirección de ${nombre}`,
      ...DENTRO,
      ...extra,
    });

  it('un vendedor sin locales recibe su domicilio como local principal', async () => {
    const locales = await servicio.listar(usuario);
    expect(locales).toHaveLength(1);
    expect(locales[0]).toMatchObject({
      nombre: NOMBRE_LOCAL_PRINCIPAL,
      direccion: 'Domicilio inicial',
      esPrincipal: true,
      zona: ZONA,
    });
  });

  it('crea un segundo local sin quitar el principal', async () => {
    await servicio.listar(usuario);
    const nuevo = await crear('Sucursal Norte');
    expect(nuevo.esPrincipal).toBe(false);
    const locales = await servicio.listar(usuario);
    expect(locales.map((l) => [l.nombre, l.esPrincipal])).toEqual([
      [NOMBRE_LOCAL_PRINCIPAL, true],
      ['Sucursal Norte', false],
    ]);
  });

  it('rechaza un local fuera de cobertura', async () => {
    await expect(crear('Lejos', FUERA)).rejects.toMatchObject({
      response: { codigo: 'LOCAL_FUERA_DE_COBERTURA' },
    });
  });

  it('rechaza un nombre repetido sin distinguir mayúsculas', async () => {
    await crear('Sucursal Norte');
    await expect(crear('sucursal norte')).rejects.toMatchObject({
      response: { codigo: 'LOCAL_NOMBRE_DUPLICADO' },
    });
  });

  it('respeta el máximo de locales por vendedor', async () => {
    await servicio.listar(usuario);
    for (let i = 1; i < LIMITE_LOCALES_POR_VENDEDOR; i++) {
      await crear(`Sucursal ${i}`);
    }
    await expect(crear('Una más')).rejects.toMatchObject({
      response: { codigo: 'LIMITE_LOCALES_ALCANZADO' },
    });
  });

  it('al marcar otro local como principal deja uno solo y actualiza el perfil', async () => {
    await servicio.listar(usuario);
    const norte = await crear('Sucursal Norte');
    await servicio.actualizar(usuario, norte.id, { esPrincipal: true });

    const locales = await servicio.listar(usuario);
    expect(locales.filter((l) => l.esPrincipal).map((l) => l.nombre)).toEqual([
      'Sucursal Norte',
    ]);
    expect(prisma.perfilDb.direccion).toBe('Dirección de Sucursal Norte');
  });

  it('editar un local que no es principal no toca el perfil', async () => {
    await servicio.listar(usuario);
    const norte = await crear('Sucursal Norte');
    await servicio.actualizar(usuario, norte.id, {
      direccion: 'Nueva dirección',
    });
    expect(prisma.perfilDb.direccion).toBe('Domicilio inicial');
  });

  it('no permite desmarcar el principal si hay más locales', async () => {
    const [principal] = await servicio.listar(usuario);
    await crear('Sucursal Norte');
    await expect(
      servicio.actualizar(usuario, principal.id, { esPrincipal: false }),
    ).rejects.toMatchObject({ response: { codigo: 'DEBE_HABER_PRINCIPAL' } });
  });

  it('exige latitud y longitud juntas y valida la cobertura al mover', async () => {
    const norte = await crear('Sucursal Norte');
    await expect(
      servicio.actualizar(usuario, norte.id, { latitud: 13.71 }),
    ).rejects.toMatchObject({
      response: { codigo: 'COORDENADAS_INCOMPLETAS' },
    });
    await expect(
      servicio.actualizar(usuario, norte.id, FUERA),
    ).rejects.toMatchObject({
      response: { codigo: 'LOCAL_FUERA_DE_COBERTURA' },
    });
  });

  it('no elimina el único local, ni el principal, ni uno con pedidos en curso', async () => {
    const [principal] = await servicio.listar(usuario);
    await expect(
      servicio.eliminar(usuario, principal.id),
    ).rejects.toMatchObject({ response: { codigo: 'ULTIMO_LOCAL' } });

    const norte = await crear('Sucursal Norte');
    await expect(
      servicio.eliminar(usuario, principal.id),
    ).rejects.toMatchObject({
      response: { codigo: 'REASIGNAR_PRINCIPAL_PRIMERO' },
    });

    prisma.pedidos.push({ localId: norte.id, estado: 'ASIGNADO' });
    await expect(servicio.eliminar(usuario, norte.id)).rejects.toMatchObject({
      response: { codigo: 'LOCAL_CON_PEDIDOS_ACTIVOS' },
    });
  });

  it('elimina (borrado lógico) un local cuyos pedidos ya terminaron', async () => {
    await servicio.listar(usuario);
    const norte = await crear('Sucursal Norte');
    prisma.pedidos.push({ localId: norte.id, estado: 'ENTREGADO' });

    await servicio.eliminar(usuario, norte.id);

    expect(prisma.locales.find((l) => l.id === norte.id)?.activo).toBe(false);
    expect(await servicio.listar(usuario)).toHaveLength(1);
    await expect(servicio.eliminar(usuario, norte.id)).rejects.toMatchObject({
      response: { codigo: 'LOCAL_NO_ENCONTRADO' },
    });
  });

  describe('resolverLocalDePedido', () => {
    it('con un solo local lo usa aunque no se indique', async () => {
      const local = await servicio.resolverLocalDePedido(
        prisma.perfilDb,
        undefined,
      );
      expect(local.nombre).toBe(NOMBRE_LOCAL_PRINCIPAL);
    });

    it('con varios locales exige elegir uno', async () => {
      await servicio.listar(usuario);
      await crear('Sucursal Norte');
      await expect(
        servicio.resolverLocalDePedido(prisma.perfilDb, undefined),
      ).rejects.toMatchObject({
        response: { codigo: 'PEDIDO_LOCAL_REQUERIDO' },
      });
    });

    it('devuelve el local elegido y rechaza uno ajeno o eliminado', async () => {
      await servicio.listar(usuario);
      const norte = await crear('Sucursal Norte');
      const elegido = await servicio.resolverLocalDePedido(
        prisma.perfilDb,
        norte.id,
      );
      expect(elegido.id).toBe(norte.id);
      await expect(
        servicio.resolverLocalDePedido(prisma.perfilDb, 'local-de-otro'),
      ).rejects.toMatchObject({
        response: { codigo: 'PEDIDO_LOCAL_INVALIDO' },
      });
    });
  });

  it('un usuario que no es vendedor no puede gestionar locales', async () => {
    await expect(
      servicio.listar({ id: 'x', rol: 'REPARTIDOR' } as Usuario),
    ).rejects.toMatchObject({ response: { codigo: 'SOLO_VENDEDORES' } });
  });
});
