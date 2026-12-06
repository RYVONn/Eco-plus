import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { cairoRange } from '../expenses/expenses.service.js';
import type { RangeQueryDto } from '../expenses/expenses.schemas.js';
import type {
  AdjustmentDto,
  PaymentDto,
  SetPayDto,
} from './payroll.schemas.js';

const n = (v: unknown) => Number(v ?? 0);
const round = (v: number) => Number(v.toFixed(2));

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  private async staff(userId: number) {
    const u = await this.prisma.user.findFirst({
      where: { id: userId, role: { in: ['driver', 'employee'] } },
      select: { id: true, name: true, role: true },
    });
    if (!u)
      throw new NotFoundException(
        'Only drivers and employees are on the payroll.',
      );
    return u;
  }

  async setPay(admin: AuthUser, userId: number, dto: SetPayDto) {
    await this.staff(userId);
    const data = {
      mode: dto.mode,
      monthlySalary: dto.mode === 'monthly' ? dto.monthlySalary : null,
      rate: dto.mode === 'monthly' ? null : dto.rate,
    };
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.payProfile.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'pay_profile_set',
          targetUserId: userId,
          details: { mode: dto.mode },
        },
      });
      return row;
    });
  }

  async adjust(admin: AuthUser, userId: number, dto: AdjustmentDto) {
    await this.staff(userId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.payAdjustment.create({
        data: {
          userId,
          kind: dto.kind,
          amount: dto.amount,
          reason: dto.reason,
          createdById: admin.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'pay_adjusted',
          targetUserId: userId,
          details: { kind: dto.kind, amount: dto.amount },
        },
      });
      return row;
    });
  }

  async pay(admin: AuthUser, userId: number, dto: PaymentDto) {
    await this.staff(userId);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.payrollPayment.create({
        data: {
          userId,
          amount: dto.amount,
          method: dto.method,
          note: dto.note,
          receiptUrl: dto.receiptUrl,
          periodFrom: new Date(`${dto.from}T00:00:00.000Z`),
          periodTo: new Date(`${dto.to}T00:00:00.000Z`),
          createdById: admin.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'payroll_paid',
          targetUserId: userId,
          details: { amount: dto.amount, method: dto.method },
        },
      });
      return row;
    });
  }

  /** What each person earned for the days: base by their pay mode, plus bonuses, minus deductions, against what was already paid. */
  async calculate(userIds: number[] | null, q: RangeQueryDto) {
    const { a, b } = cairoRange(q);
    const people = await this.prisma.user.findMany({
      where: {
        role: { in: ['driver', 'employee'] },
        isActive: true,
        ...(userIds ? { id: { in: userIds } } : {}),
      },
      select: { id: true, name: true, role: true, payProfile: true },
      orderBy: { id: 'asc' },
    });
    const ids = people.map((p) => p.id);
    if (ids.length === 0) return { from: a, to: b, rows: [] };
    const idList = Prisma.join(ids);
    const cairo = (col: string) =>
      Prisma.raw(
        `((${col} AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo')::date`,
      );
    const [kg, empShifts, routeShifts, adj, paid] = await Promise.all([
      this.prisma.$queryRaw<{ id: number; kg: string }[]>(
        Prisma.sql`SELECT "employeeId" AS id, sum("actualWeightKg")::text AS kg FROM weighing_records WHERE accepted AND "employeeId" IN (${idList}) AND ${cairo('"weighedAt"')} BETWEEN ${a}::date AND ${b}::date GROUP BY "employeeId"`,
      ),
      this.prisma.$queryRaw<{ id: number; c: number }[]>(
        Prisma.sql`SELECT "userId" AS id, count(*)::int AS c FROM employee_shifts WHERE "endedAt" IS NOT NULL AND "userId" IN (${idList}) AND ${cairo('"startedAt"')} BETWEEN ${a}::date AND ${b}::date GROUP BY "userId"`,
      ),
      this.prisma.$queryRaw<{ id: number; c: number }[]>(
        Prisma.sql`SELECT "driverId" AS id, count(*)::int AS c FROM routes WHERE status = 'done' AND "driverId" IN (${idList}) AND "routeDate" BETWEEN ${a}::date AND ${b}::date GROUP BY "driverId"`,
      ),
      this.prisma.$queryRaw<{ id: number; kind: string; total: string }[]>(
        Prisma.sql`SELECT "userId" AS id, kind::text AS kind, sum(amount)::text AS total FROM pay_adjustments WHERE "userId" IN (${idList}) AND ${cairo('"createdAt"')} BETWEEN ${a}::date AND ${b}::date GROUP BY "userId", kind`,
      ),
      this.prisma.$queryRaw<{ id: number; total: string }[]>(
        Prisma.sql`SELECT "userId" AS id, sum(amount)::text AS total FROM payroll_payments WHERE "userId" IN (${idList}) AND "periodFrom" = ${a}::date AND "periodTo" = ${b}::date GROUP BY "userId"`,
      ),
    ]);
    const rows = people.map((p) => {
      const kgDone = n(kg.find((r) => r.id === p.id)?.kg);
      const shifts =
        n(empShifts.find((r) => r.id === p.id)?.c) +
        n(routeShifts.find((r) => r.id === p.id)?.c);
      const pay = p.payProfile;
      const base = !pay
        ? 0
        : pay.mode === 'monthly'
          ? n(pay.monthlySalary)
          : pay.mode === 'per_shift'
            ? shifts * n(pay.rate)
            : kgDone * n(pay.rate);
      const bonus = n(
        adj.find((r) => r.id === p.id && r.kind === 'bonus')?.total,
      );
      const deduction = n(
        adj.find((r) => r.id === p.id && r.kind === 'deduction')?.total,
      );
      const due = round(base + bonus - deduction);
      const paidSum = n(paid.find((r) => r.id === p.id)?.total);
      return {
        userId: p.id,
        name: p.name,
        role: p.role,
        mode: pay?.mode ?? null,
        monthlySalary: pay?.monthlySalary ? n(pay.monthlySalary) : null,
        rate: pay?.rate ? n(pay.rate) : null,
        shifts,
        kg: round(kgDone),
        base: round(base),
        bonus: round(bonus),
        deduction: round(deduction),
        due,
        paid: round(paidSum),
        remaining: round(due - paidSum),
      };
    });
    return { from: a, to: b, rows };
  }

  /** One person's pay card for the app: their terms, this month so far and the last payments. */
  async mine(userId: number) {
    const today = cairoRange({}).a;
    const from = `${today.slice(0, 8)}01`;
    const [calc, payments, adjustments, profile] = await Promise.all([
      this.calculate([userId], { from, to: today }),
      this.prisma.payrollPayment.findMany({
        where: { userId },
        orderBy: { id: 'desc' },
        take: 10,
      }),
      this.prisma.payAdjustment.findMany({
        where: { userId },
        orderBy: { id: 'desc' },
        take: 10,
      }),
      this.prisma.payProfile.findUnique({ where: { userId } }),
    ]);
    if (!calc.rows[0])
      throw new UnprocessableEntityException('No pay data for this account.');
    return { profile, thisMonth: calc.rows[0], payments, adjustments };
  }
}
