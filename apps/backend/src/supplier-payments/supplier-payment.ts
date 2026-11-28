import { Prisma } from '../generated/prisma/client.js';

type Num = Prisma.Decimal | number | string;

/** payable kg x frozen price per kg, rounded half up to 2 decimals. */
export function computeAmountDue(payableKg: Num, pricePerKg: Num): Prisma.Decimal {
  return new Prisma.Decimal(payableKg).mul(pricePerKg).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/** The pickup date plus the contract's payment terms, counted in whole days. */
export function computeDueAt(pickedUpAt: Date, paymentTermsDays: number): Date {
  return new Date(pickedUpAt.getTime() + paymentTermsDays * 24 * 60 * 60 * 1000);
}

/** Overdue is never stored: a payment that is still due after its due date. */
export function isOverdue(payment: { status: 'due' | 'paid'; dueAt: Date }, now: Date = new Date()): boolean {
  return payment.status === 'due' && payment.dueAt.getTime() < now.getTime();
}
