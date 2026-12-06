import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';

/** Sum of quantity x unit price, rounded half up to 2 decimals. */
export function invoiceTotal(
  items: { quantityKg: Prisma.Decimal; unitPrice: Prisma.Decimal }[],
): Prisma.Decimal {
  return items
    .reduce(
      (sum, i) => sum.add(i.quantityKg.mul(i.unitPrice)),
      new Prisma.Decimal(0),
    )
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** The one place that numbers and issues an invoice, used by normal orders and by supplier-shipment sales. */
@Injectable()
export class InvoiceIssuer {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async issue(
    tx: Prisma.TransactionClient,
    orderId: number,
    items: { quantityKg: Prisma.Decimal; unitPrice: Prisma.Decimal }[],
  ) {
    const total = invoiceTotal(items);
    // Take the id first so the invoice number can contain it without a second write.
    const [{ id }] = await tx.$queryRaw<
      { id: bigint }[]
    >`SELECT nextval(pg_get_serial_sequence('invoices', 'id')) AS id`;
    const dueDays = this.config.get('INVOICE_DUE_DAYS', { infer: true });
    const now = new Date();
    return tx.invoice.create({
      data: {
        id: Number(id),
        orderId,
        number: `ECO-INV-${now.getUTCFullYear()}-${String(id).padStart(6, '0')}`,
        total,
        dueAt: new Date(now.getTime() + dueDays * 86_400_000),
      },
    });
  }
}
