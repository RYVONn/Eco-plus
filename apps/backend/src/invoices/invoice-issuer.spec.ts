import { Prisma } from '../generated/prisma/client.js';
import { invoiceTotal } from './invoice-issuer.js';

const line = (kg: string, price: string) => ({
  quantityKg: new Prisma.Decimal(kg),
  unitPrice: new Prisma.Decimal(price),
});

describe('invoiceTotal', () => {
  it('4950 kg at 7.50 is 37125.00', () => {
    expect(invoiceTotal([line('4950', '7.50')]).toFixed(2)).toBe('37125.00');
  });

  it('adds the lines first and rounds once, half up', () => {
    expect(
      invoiceTotal([line('1.005', '1.00'), line('0.001', '1.00')]).toFixed(2),
    ).toBe('1.01');
    expect(invoiceTotal([line('0.125', '1.00')]).toFixed(2)).toBe('0.13');
  });

  it('an empty order is 0.00', () => {
    expect(invoiceTotal([]).toFixed(2)).toBe('0.00');
  });
});
