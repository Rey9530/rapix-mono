import { beforeEach, describe, expect, it } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { PrismaServicio } from '../../prisma/prisma.servicio.js';
import { ZonasServicio } from './zonas.servicio.js';

type Fila = {
  zonaId: string;
  repartidorId: string;
  esPrimaria: boolean;
  activo: boolean;
};

const ZONA = 'zona-1';
const OTRA_ZONA = 'zona-2';
const [A, B, C] = ['rider-a', 'rider-b', 'rider-c'];

/** Prisma en memoria con lo justo para `asignarRepartidores`. */
function crearPrismaFalso(filas: Fila[]) {
  const zonaRepartidor = {
    deleteMany: ({
      where,
    }: {
      where: { zonaId: string; repartidorId: { notIn: string[] } };
    }) => {
      const antes = filas.length;
      const conservadas = filas.filter(
        (f) =>
          f.zonaId !== where.zonaId ||
          where.repartidorId.notIn.includes(f.repartidorId),
      );
      filas.splice(0, filas.length, ...conservadas);
      return Promise.resolve({ count: antes - filas.length });
    },
    upsert: ({
      where,
      update,
      create,
    }: {
      where: { repartidorId_zonaId: { repartidorId: string; zonaId: string } };
      update: Partial<Fila>;
      create: Fila;
    }) => {
      const clave = where.repartidorId_zonaId;
      const fila = filas.find(
        (f) =>
          f.zonaId === clave.zonaId && f.repartidorId === clave.repartidorId,
      );
      if (fila) Object.assign(fila, update);
      else filas.push({ ...create });
      return Promise.resolve();
    },
    updateMany: ({
      where,
      data,
    }: {
      where: { zonaId: string; repartidorId: { not: string } };
      data: Partial<Fila>;
    }) => {
      for (const f of filas) {
        if (
          f.zonaId === where.zonaId &&
          f.repartidorId !== where.repartidorId.not
        )
          Object.assign(f, data);
      }
      return Promise.resolve();
    },
    count: ({ where }: { where: { zonaId: string; activo: boolean } }) =>
      Promise.resolve(
        filas.filter(
          (f) => f.zonaId === where.zonaId && f.activo === where.activo,
        ).length,
      ),
  };
  const prisma = {
    zona: {
      findUnique: ({ where }: { where: { id: string } }) =>
        Promise.resolve(
          [ZONA, OTRA_ZONA].includes(where.id) ? { id: where.id } : null,
        ),
    },
    perfilRepartidor: {
      findMany: ({ where }: { where: { id: { in: string[] } } }) =>
        Promise.resolve(
          where.id.in
            .filter((id) => [A, B, C].includes(id))
            .map((id) => ({ id })),
        ),
    },
    zonaRepartidor,
    $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ zonaRepartidor }),
  };
  return prisma as unknown as PrismaServicio;
}

describe('ZonasServicio.asignarRepartidores', () => {
  let filas: Fila[];
  let servicio: ZonasServicio;
  const deZona = (zonaId: string) =>
    filas
      .filter((f) => f.zonaId === zonaId)
      .map(
        (f) =>
          `${f.repartidorId}:${f.esPrimaria ? 'P' : '-'}:${f.activo ? 'activo' : 'inactivo'}`,
      )
      .sort();

  beforeEach(() => {
    filas = [
      { zonaId: ZONA, repartidorId: A, esPrimaria: true, activo: true },
      { zonaId: ZONA, repartidorId: B, esPrimaria: false, activo: true },
      { zonaId: OTRA_ZONA, repartidorId: B, esPrimaria: true, activo: true },
    ];
    servicio = new ZonasServicio(crearPrismaFalso(filas));
  });

  it('quita de la zona a los repartidores que ya no vienen en la lista', async () => {
    const resultado = await servicio.asignarRepartidores(ZONA, {
      repartidorIds: [A],
      repartidorPrimarioId: A,
    });

    expect(resultado).toEqual({ asignados: 1, quitados: 1, inactivos: 0 });
    expect(deZona(ZONA)).toEqual([`${A}:P:activo`]);
    // No toca la pertenencia del mismo repartidor a otras zonas.
    expect(deZona(OTRA_ZONA)).toEqual([`${B}:P:activo`]);
  });

  it('deshabilita a un repartidor sin quitarlo de la zona', async () => {
    const resultado = await servicio.asignarRepartidores(ZONA, {
      repartidorIds: [A, B],
      repartidorPrimarioId: A,
      repartidorInactivoIds: [B],
    });

    expect(resultado).toEqual({ asignados: 2, quitados: 0, inactivos: 1 });
    expect(deZona(ZONA)).toEqual([`${A}:P:activo`, `${B}:-:inactivo`]);
  });

  it('vuelve a habilitar cuando la lista de inactivos llega vacía', async () => {
    filas[1].activo = false;
    await servicio.asignarRepartidores(ZONA, {
      repartidorIds: [A, B],
      repartidorInactivoIds: [],
    });
    expect(deZona(ZONA)).toContain(`${B}:-:activo`);
  });

  it('sin lista de inactivos conserva el estado que tenía cada uno', async () => {
    filas[1].activo = false;
    await servicio.asignarRepartidores(ZONA, {
      repartidorIds: [A, B, C],
      repartidorPrimarioId: A,
    });
    expect(deZona(ZONA)).toEqual([
      `${A}:P:activo`,
      `${B}:-:inactivo`,
      `${C}:-:activo`,
    ]);
  });

  it('rechaza un inactivo que no está en la lista de la zona', async () => {
    await expect(
      servicio.asignarRepartidores(ZONA, {
        repartidorIds: [A],
        repartidorInactivoIds: [B],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(deZona(ZONA)).toHaveLength(2);
  });

  it('rechaza que el primario quede deshabilitado', async () => {
    await expect(
      servicio.asignarRepartidores(ZONA, {
        repartidorIds: [A, B],
        repartidorPrimarioId: A,
        repartidorInactivoIds: [A],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza repartidores o zonas que no existen', async () => {
    await expect(
      servicio.asignarRepartidores(ZONA, { repartidorIds: ['no-existe'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      servicio.asignarRepartidores('zona-x', { repartidorIds: [A] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
