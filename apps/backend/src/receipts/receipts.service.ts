import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReceiptsQuery, StatementQuery } from './receipts.schemas.js';

const STAFF = ['admin', 'employee'];
const NUMBER = /^RC-(\d{6,})$/;

const view = {
  id: true,
  actualWeightKg: true,
  accepted: true,
  rejectReason: true,
  payout: true,
  paidAt: true,
  weighedAt: true,
  materialType: { select: { name: true } },
  ledger: { select: { points: true } },
  shipment: {
    select: {
      qrCode: true,
      request: {
        select: {
          scan: {
            select: {
              user: {
                select: {
                  id: true,
                  name: true,
                  businessProfile: {
                    select: { businessName: true, commercialRegNo: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.WeighingRecordSelect;

type Row = Prisma.WeighingRecordGetPayload<{ select: typeof view }>;

const cairoOffsetMinutes = (at: Date) => {
  const label =
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      timeZoneName: 'longOffset',
    })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+02:00';
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(label);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 120;
};

/** The instant the given Cairo calendar day starts. */
function cairoDayStart(day: string): Date {
  const utcMidnight = new Date(`${day}T00:00:00.000Z`);
  const first = new Date(
    utcMidnight.getTime() - cairoOffsetMinutes(utcMidnight) * 60000,
  );
  return new Date(utcMidnight.getTime() - cairoOffsetMinutes(first) * 60000);
}

const nextDay = (day: string) =>
  new Date(new Date(`${day}T00:00:00.000Z`).getTime() + 86400000)
    .toISOString()
    .slice(0, 10);

/** Both ends are Cairo days and inclusive; leaving both out means no date filter. */
function weighedBetween({
  from,
  to,
}: {
  from?: string;
  to?: string;
}): Prisma.WeighingRecordWhereInput {
  if (!from && !to) return {};
  const a = from ?? to!;
  const b = to ?? from!;
  return {
    weighedAt: { gte: cairoDayStart(a), lt: cairoDayStart(nextDay(b)) },
  };
}

const cents = (v: { toString(): string } | null | undefined) =>
  v == null ? 0 : Math.round(Number(v.toString()) * 100);
const money = (c: number) => (c / 100).toFixed(2);

export const receiptNumber = (weighingId: number) =>
  `RC-${String(weighingId).padStart(6, '0')}`;

/**
 * A receipt is the weighing record shown to the customer, so it always equals the weighed value and
 * cannot be edited: there is nothing to edit, the weighing itself is the single source of truth.
 */
function shape(r: Row) {
  const number = receiptNumber(r.id);
  const customer = r.shipment.request.scan.user;
  return {
    id: r.id,
    number,
    qrPayload: `ecoplus://receipt/${number}`,
    shipmentCode: r.shipment.qrCode,
    weighedAt: r.weighedAt,
    material: r.materialType?.name ?? null,
    weightKg: r.actualWeightKg.toString(),
    accepted: r.accepted,
    rejectReason: r.rejectReason,
    points: r.ledger.reduce((a, l) => a + l.points, 0),
    payoutEgp: r.payout?.toString() ?? null,
    paidAt: r.paidAt,
    customer: {
      id: customer.id,
      name: customer.name,
      businessName: customer.businessProfile?.businessName ?? null,
      commercialRegNo: customer.businessProfile?.commercialRegNo ?? null,
    },
  };
}

@Injectable()
export class ReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  private scope(user: AuthUser): Prisma.WeighingRecordWhereInput {
    return STAFF.includes(user.role)
      ? {}
      : { shipment: { request: { scan: { userId: user.id } } } };
  }

  /** My receipts, newest first, optionally for a range of Cairo days. Staff see everyone's and can narrow to one customer. */
  async list(
    user: AuthUser,
    { limit, cursor, from, to, customerId }: ReceiptsQuery,
  ) {
    const rows = await this.prisma.weighingRecord.findMany({
      where: {
        AND: [
          this.scope(user),
          weighedBetween({ from, to }),
          STAFF.includes(user.role) && customerId
            ? { shipment: { request: { scan: { userId: customerId } } } }
            : {},
        ],
      },
      select: view,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    return { items: page.items.map(shape), nextCursor: page.nextCursor };
  }

  /**
   * One statement for a customer over a range of days: every weighing receipt in it, the payments made against them and what is
   * still owed. It is built from the receipts, so it cannot disagree with them.
   */
  async statement(user: AuthUser, { from, to, customerId }: StatementQuery) {
    const staff = STAFF.includes(user.role);
    if (staff && !customerId)
      throw new BadRequestException(
        'Pass customerId to get a customer statement.',
      );
    const ownerId = staff ? customerId! : user.id;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());
    const a = from ?? to ?? today;
    const b = to ?? from ?? today;
    const rows = await this.prisma.weighingRecord.findMany({
      where: {
        AND: [
          { shipment: { request: { scan: { userId: ownerId } } } },
          weighedBetween({ from: a, to: b }),
        ],
      },
      select: view,
      orderBy: { id: 'asc' },
      take: 500,
    });
    if (rows.length === 0 && staff) {
      const exists = await this.prisma.user.findUnique({
        where: { id: ownerId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Customer not found.');
    }
    const items = rows.map(shape);
    const accepted = rows.filter((r) => r.accepted);
    const payoutTotal = accepted.reduce((n, r) => n + cents(r.payout), 0);
    const paidTotal = accepted
      .filter((r) => r.paidAt)
      .reduce((n, r) => n + cents(r.payout), 0);
    const weightMg = accepted.reduce(
      (n, r) => n + Math.round(Number(r.actualWeightKg.toString()) * 1000),
      0,
    );
    return {
      number: `ST-${ownerId}-${a.replaceAll('-', '')}-${b.replaceAll('-', '')}`,
      qrPayload: `ecoplus://statement/${ownerId}/${a}/${b}`,
      from: a,
      to: b,
      customer: items[0]?.customer ?? null,
      receipts: items.length,
      totals: {
        weightKg: (weightMg / 1000).toFixed(3),
        points: items.reduce((n, r) => n + r.points, 0),
        payoutEgp: money(payoutTotal),
        paidEgp: money(paidTotal),
        owedEgp: money(payoutTotal - paidTotal),
      },
      payments: items
        .filter((r) => r.paidAt && r.payoutEgp)
        .map((r) => ({
          receipt: r.number,
          paidAt: r.paidAt,
          amountEgp: r.payoutEgp,
        })),
      items,
    };
  }

  /** One receipt by its number. Someone else's receipt looks like a missing one. */
  async get(user: AuthUser, number: string) {
    const match = NUMBER.exec(number);
    if (!match) throw new NotFoundException('Receipt not found.');
    const row = await this.prisma.weighingRecord.findFirst({
      where: { id: Number(match[1]), ...this.scope(user) },
      select: view,
    });
    if (!row) throw new NotFoundException('Receipt not found.');
    return shape(row);
  }
}
