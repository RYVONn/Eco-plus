import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateExpenseDto, RangeQueryDto } from './expenses.schemas.js';

/** The Cairo calendar day a range starts and ends on; both ends are inclusive and default to today. */
export function cairoRange({ from, to }: RangeQueryDto): {
  a: string;
  b: string;
} {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
  }).format(new Date());
  return { a: from ?? to ?? today, b: to ?? from ?? today };
}

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(admin: AuthUser, dto: CreateExpenseDto) {
    const spentOn = dto.spentOn ?? cairoRange({}).a;
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.expense.create({
        data: {
          ...dto,
          spentOn: new Date(`${spentOn}T00:00:00.000Z`),
          createdById: admin.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'expense_added',
          details: {
            expenseId: row.id,
            category: row.category,
            amount: dto.amount,
          },
        },
      });
      return row;
    });
  }

  async list(q: RangeQueryDto) {
    const { a, b } = cairoRange(q);
    const items = await this.prisma.expense.findMany({
      where: {
        spentOn: {
          gte: new Date(`${a}T00:00:00.000Z`),
          lte: new Date(`${b}T00:00:00.000Z`),
        },
      },
      orderBy: [{ spentOn: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    return { from: a, to: b, items };
  }

  /** Money in, money out and the rough profit for the days: paid invoices against expenses, supplier payments and cash paid to customers. */
  async finance(q: RangeQueryDto) {
    const { a, b } = cairoRange(q);
    const local = (ref: string) =>
      Prisma.raw(
        `((${ref} AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo')::date`,
      );
    const between = (ref: string) =>
      Prisma.sql`${local(ref)} BETWEEN ${a}::date AND ${b}::date`;
    const [invoices, supplier, payouts, expenses] = await Promise.all([
      this.prisma.$queryRaw<{ total: string | null }[]>(
        Prisma.sql`SELECT sum(total)::text AS total FROM invoices WHERE "paidAt" IS NOT NULL AND ${between('"paidAt"')}`,
      ),
      this.prisma.$queryRaw<{ total: string | null }[]>(
        Prisma.sql`SELECT sum("amountDue")::text AS total FROM supplier_payments WHERE "paidAt" IS NOT NULL AND ${between('"paidAt"')}`,
      ),
      this.prisma.$queryRaw<{ total: string | null }[]>(
        Prisma.sql`SELECT sum(payout)::text AS total FROM weighing_records WHERE "paidAt" IS NOT NULL AND ${between('"paidAt"')}`,
      ),
      this.prisma.$queryRaw<{ category: string; total: string }[]>(
        Prisma.sql`SELECT category::text AS category, sum(amount)::text AS total FROM expenses WHERE "spentOn" BETWEEN ${a}::date AND ${b}::date GROUP BY category ORDER BY sum(amount) DESC`,
      ),
    ]);
    const income = Number(invoices[0]?.total ?? 0);
    const supplierPaid = Number(supplier[0]?.total ?? 0);
    const customersPaid = Number(payouts[0]?.total ?? 0);
    const spent = expenses.reduce((s, r) => s + Number(r.total), 0);
    return {
      from: a,
      to: b,
      income,
      costs: {
        suppliers: supplierPaid,
        customers: customersPaid,
        expenses: spent,
        total: Number((supplierPaid + customersPaid + spent).toFixed(2)),
      },
      expensesByCategory: expenses.map((r) => ({
        category: r.category,
        total: Number(r.total),
      })),
      profit: Number(
        (income - supplierPaid - customersPaid - spent).toFixed(2),
      ),
    };
  }
}
