import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { type Pagination, toPage } from '../common/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class EmployeeShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  private async requireEmployee(userId: number) {
    const e = await this.prisma.employee.findUnique({
      where: { userId },
      include: {
        warehouse: { select: { name: true } },
        user: { select: { name: true, email: true, phone: true } },
      },
    });
    if (!e)
      throw new ForbiddenException(
        'Your account is not linked to a warehouse.',
      );
    return e;
  }

  async start(userId: number) {
    await this.requireEmployee(userId);
    const open = await this.prisma.employeeShift.findFirst({
      where: { userId, endedAt: null },
    });
    if (open)
      throw new ConflictException({
        code: 'shift_open',
        message: 'You already have an open shift. Close it first.',
      });
    try {
      return await this.prisma.employeeShift.create({ data: { userId } });
    } catch (e) {
      // Two taps at once: the partial unique index lets only one through.
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException({
          code: 'shift_open',
          message: 'You already have an open shift. Close it first.',
        });
      throw e;
    }
  }

  async end(userId: number) {
    const res = await this.prisma.employeeShift.updateMany({
      where: { userId, endedAt: null },
      data: { endedAt: new Date() },
    });
    if (res.count === 0)
      throw new ConflictException({
        code: 'no_open_shift',
        message: 'You have no open shift.',
      });
    return this.prisma.employeeShift.findFirstOrThrow({
      where: { userId },
      orderBy: { id: 'desc' },
    });
  }

  /** Shifts newest first, each with how many bags and kg were weighed while it was open. */
  async history(userId: number, { limit, cursor }: Pagination) {
    const rows = await this.prisma.employeeShift.findMany({
      where: { userId },
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    const items = await Promise.all(
      page.items.map(async (sh) => {
        const agg = await this.prisma.weighingRecord.aggregate({
          where: {
            employeeId: userId,
            accepted: true,
            weighedAt: {
              gte: sh.startedAt,
              ...(sh.endedAt ? { lte: sh.endedAt } : {}),
            },
          },
          _count: true,
          _sum: { actualWeightKg: true },
        });
        return {
          ...sh,
          bags: agg._count,
          kg: Number(agg._sum.actualWeightKg ?? 0),
        };
      }),
    );
    return { ...page, items };
  }

  /** Profile with hire date and numbers for today and all time. */
  async me(userId: number) {
    const e = await this.requireEmployee(userId);
    const startOfDay = new Date(
      `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())}T00:00:00+02:00`,
    );
    const [all, today, shifts, open] = await Promise.all([
      this.prisma.weighingRecord.aggregate({
        where: { employeeId: userId, accepted: true },
        _count: true,
        _sum: { actualWeightKg: true },
      }),
      this.prisma.weighingRecord.aggregate({
        where: {
          employeeId: userId,
          accepted: true,
          weighedAt: { gte: startOfDay },
        },
        _count: true,
        _sum: { actualWeightKg: true },
      }),
      this.prisma.employeeShift.count({ where: { userId } }),
      this.prisma.employeeShift.findFirst({ where: { userId, endedAt: null } }),
    ]);
    return {
      name: e.user.name,
      email: e.user.email,
      phone: e.user.phone,
      position: e.position,
      warehouse: e.warehouse.name,
      hiredAt: e.hiredAt,
      openShift: open,
      stats: {
        bagsTotal: all._count,
        kgTotal: Number(all._sum.actualWeightKg ?? 0),
        bagsToday: today._count,
        kgToday: Number(today._sum.actualWeightKg ?? 0),
        shifts,
      },
    };
  }
}
