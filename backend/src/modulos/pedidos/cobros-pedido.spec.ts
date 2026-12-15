import { describe, expect, it } from '@jest/globals';
import {
  conTotalesDeCobro,
  errorDeValorPaquete,
  montoContraEntregaDesdeValorPaquete,
  totalACobrarEntrega,
  totalACobrarRecogida,
} from './cobros-pedido.js';

const pedido = (
  metodoPago: string,
  modoFacturacion: string,
  costoEnvio: unknown,
  montoContraEntrega: unknown,
) => ({ metodoPago, modoFacturacion, costoEnvio, montoContraEntrega }) as never;

/** Imita el `Decimal` de Prisma: solo expone `toString()`. */
const decimal = (valor: string) => ({ toString: () => valor });

describe('totalACobrarEntrega', () => {
  it('contra entrega: cobra solo el monto, sin sumar el envío', () => {
    expect(
      totalACobrarEntrega(pedido('CONTRA_ENTREGA', 'POR_ENVIO', '3', '19')),
    ).toBe(19);
  });

  it('contra entrega con paquete recargado: cobra el monto', () => {
    expect(
      totalACobrarEntrega(pedido('CONTRA_ENTREGA', 'PAQUETE', '0', '12.5')),
    ).toBe(12.5);
  });

  it('prepagado: no se cobra nada aunque tenga envío o monto', () => {
    expect(
      totalACobrarEntrega(pedido('PREPAGADO', 'POR_ENVIO', '3', null)),
    ).toBe(0);
    expect(
      totalACobrarEntrega(pedido('PREPAGADO', 'POR_ENVIO', '3', '19')),
    ).toBe(0);
  });

  it('contra entrega sin monto, en cero o inválido: no se cobra nada', () => {
    expect(
      totalACobrarEntrega(pedido('CONTRA_ENTREGA', 'POR_ENVIO', '3', null)),
    ).toBe(0);
    expect(
      totalACobrarEntrega(pedido('CONTRA_ENTREGA', 'POR_ENVIO', '3', '0')),
    ).toBe(0);
    expect(
      totalACobrarEntrega(pedido('CONTRA_ENTREGA', 'POR_ENVIO', '3', 'abc')),
    ).toBe(0);
  });

  it('acepta el Decimal de Prisma', () => {
    expect(
      totalACobrarEntrega(
        pedido('CONTRA_ENTREGA', 'POR_ENVIO', decimal('3'), decimal('19.99')),
      ),
    ).toBe(19.99);
  });
});

describe('totalACobrarRecogida', () => {
  it('por envío: cobra el costo de envío al vendedor', () => {
    expect(
      totalACobrarRecogida(pedido('CONTRA_ENTREGA', 'POR_ENVIO', '3', '19')),
    ).toBe(3);
    expect(
      totalACobrarRecogida(
        pedido('PREPAGADO', 'POR_ENVIO', decimal('3'), null),
      ),
    ).toBe(3);
  });

  it('con paquete recargado no se cobra nada al recoger', () => {
    expect(
      totalACobrarRecogida(pedido('CONTRA_ENTREGA', 'PAQUETE', '3', '19')),
    ).toBe(0);
  });

  it('por envío con costo cero o nulo: no se cobra nada', () => {
    expect(
      totalACobrarRecogida(pedido('PREPAGADO', 'POR_ENVIO', '0', null)),
    ).toBe(0);
    expect(
      totalACobrarRecogida(pedido('PREPAGADO', 'POR_ENVIO', null, null)),
    ).toBe(0);
  });
});

describe('conTotalesDeCobro', () => {
  it('añade ambos totales con dos decimales y conserva el pedido', () => {
    const resultado = conTotalesDeCobro({
      id: 'p1',
      metodoPago: 'CONTRA_ENTREGA',
      modoFacturacion: 'POR_ENVIO',
      costoEnvio: decimal('3'),
      montoContraEntrega: decimal('19'),
    });
    expect(resultado.id).toBe('p1');
    expect(resultado.totalACobrarRecogida).toBe('3.00');
    expect(resultado.totalACobrarEntrega).toBe('19.00');
  });

  it('usa "0.00" cuando no se cobra nada', () => {
    const resultado = conTotalesDeCobro({
      metodoPago: 'PREPAGADO',
      modoFacturacion: 'PAQUETE',
      costoEnvio: decimal('0'),
      montoContraEntrega: null,
    });
    expect(resultado.totalACobrarRecogida).toBe('0.00');
    expect(resultado.totalACobrarEntrega).toBe('0.00');
  });
});

describe('montoContraEntregaDesdeValorPaquete', () => {
  it('por envío: suma el envío que el vendedor paga al recoger (7 + 3 = 10)', () => {
    expect(
      montoContraEntregaDesdeValorPaquete(7, {
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: '3',
      }),
    ).toBe('10.00');
  });

  it('con paquete recargado no suma nada: el envío ya está pagado', () => {
    expect(
      montoContraEntregaDesdeValorPaquete(7, {
        modoFacturacion: 'PAQUETE',
        costoEnvio: '0',
      }),
    ).toBe('7.00');
    expect(
      montoContraEntregaDesdeValorPaquete(7, {
        modoFacturacion: 'PAQUETE',
        costoEnvio: '3',
      }),
    ).toBe('7.00');
  });

  it('suma en centavos, sin errores de coma flotante', () => {
    expect(
      montoContraEntregaDesdeValorPaquete(7.1, {
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: '3',
      }),
    ).toBe('10.10');
    expect(
      montoContraEntregaDesdeValorPaquete(0.1, {
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: 0.2,
      }),
    ).toBe('0.30');
  });

  it('acepta el Decimal de Prisma como costo de envío', () => {
    expect(
      montoContraEntregaDesdeValorPaquete(7, {
        modoFacturacion: 'POR_ENVIO',
        costoEnvio: decimal('3.50'),
      }),
    ).toBe('10.50');
  });
});

describe('errorDeValorPaquete', () => {
  it('contra entrega con valor del paquete: es válido', () => {
    expect(
      errorDeValorPaquete({ metodoPago: 'CONTRA_ENTREGA', valorPaquete: 7 }),
    ).toBeNull();
  });

  it('sin valor del paquete no opina (rige la regla de siempre)', () => {
    expect(errorDeValorPaquete({ metodoPago: 'PREPAGADO' })).toBeNull();
    expect(
      errorDeValorPaquete({
        metodoPago: 'CONTRA_ENTREGA',
        montoContraEntrega: 19,
      }),
    ).toBeNull();
  });

  it('rechaza el valor del paquete y el monto a la vez', () => {
    expect(
      errorDeValorPaquete({
        metodoPago: 'CONTRA_ENTREGA',
        valorPaquete: 7,
        montoContraEntrega: 10,
      })?.codigo,
    ).toBe('PEDIDO_MONTO_DUPLICADO');
  });

  it('rechaza el valor del paquete si el pago no es contra entrega', () => {
    expect(
      errorDeValorPaquete({ metodoPago: 'PREPAGADO', valorPaquete: 7 })?.codigo,
    ).toBe('PEDIDO_VALOR_PAQUETE_SIN_CONTRA_ENTREGA');
  });
});
