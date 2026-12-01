import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { type Pagination, toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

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
      request: { select: { scan: { select: { user: { select: { id: true, name: true, businessProfile: { select: { businessName: true, commercialRegNo: true } } } } } } } },
    },
  },
} satisfies Prisma.WeighingRecordSelect;

type Row = Prisma.WeighingRecordGetPayload<{ select: typeof view }>;

export const receiptNumber = (weighingId: number) => `RC-${String(weighingId).padStart(6, '0')}`;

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
    customer: { id: customer.id, name: customer.name, businessName: customer.businessProfile?.businessName ?? null, commercialRegNo: customer.businessProfile?.commercialRegNo ?? null },
  };
}

@Injectable()
export class ReceiptsService {
  constructor(private readonly prisma: PrismaService) {}

  private scope(user: AuthUser): Prisma.WeighingRecordWhereInput {
    return STAFF.includes(user.role) ? {} : { shipment: { request: { scan: { userId: user.id } } } };
  }

  /** My receipts, newest first. Staff see everyone's. */
  async list(user: AuthUser, { limit, cursor }: Pagination) {
    const rows = await this.prisma.weighingRecord.findMany({
      where: this.scope(user),
      select: view,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    return { items: page.items.map(shape), nextCursor: page.nextCursor };
  }

  /** One receipt by its number. Someone else's receipt looks like a missing one. */
  async get(user: AuthUser, number: string) {
    const match = NUMBER.exec(number);
    if (!match) throw new NotFoundException('Receipt not found.');
    const row = await this.prisma.weighingRecord.findFirst({ where: { id: Number(match[1]), ...this.scope(user) }, select: view });
    if (!row) throw new NotFoundException('Receipt not found.');
    return shape(row);
  }
}
