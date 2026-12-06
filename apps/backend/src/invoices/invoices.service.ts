import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { type Pagination, toPage } from '../common/pagination.js';
import type { Invoice } from '../generated/prisma/client.js';
import type { PaymentProofDto } from './invoices.schemas.js';
import { buildInvoicePdf } from './invoice-pdf.js';
import { factoryScope } from '../orders/factory-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** An unpaid invoice past its due date shows as "overdue" without needing a background job. */
export function withEffectiveStatus<
  T extends Pick<Invoice, 'status' | 'dueAt'>,
>(invoice: T, now = new Date()): T {
  return invoice.status === 'issued' && invoice.dueAt < now
    ? { ...invoice, status: 'overdue' }
    : invoice;
}

const include = {
  order: { select: { id: true, factoryId: true, deliveredAt: true } },
} as const;

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, { limit, cursor }: Pagination) {
    const scope = factoryScope(user);
    const rows = await this.prisma.invoice.findMany({
      where: scope !== undefined ? { order: { factoryId: scope } } : {},
      include,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    return { ...page, items: page.items.map((i) => withEffectiveStatus(i)) };
  }

  async get(user: AuthUser, id: number) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include,
    });
    const scope = factoryScope(user);
    if (!invoice || (scope !== undefined && invoice.order.factoryId !== scope))
      throw new NotFoundException('Invoice not found.');
    return withEffectiveStatus(invoice);
  }

  /** The invoice as a one-page PDF. */
  async pdf(user: AuthUser, id: number): Promise<Buffer> {
    const invoice = await this.get(user, id);
    const order = await this.prisma.factoryOrder.findUniqueOrThrow({
      where: { id: invoice.orderId },
      include: {
        factory: { select: { name: true } },
        items: {
          include: {
            materialType: { select: { name: true } },
            batch: { select: { grade: true } },
          },
        },
      },
    });
    return buildInvoicePdf({
      number: invoice.number,
      orderId: order.id,
      factoryName: order.factory.name,
      issuedAt: invoice.issuedAt,
      dueAt: invoice.dueAt,
      status: invoice.status,
      total: invoice.total.toString(),
      paymentMethod: invoice.paymentMethod,
      items: order.items.map((i) => ({
        material: i.materialType.name,
        grade: i.batch?.grade ?? null,
        quantityKg: i.quantityKg.toString(),
        unitPrice: i.unitPrice.toString(),
      })),
    });
  }

  /** The factory says how it paid. The invoice stays unpaid until staff confirm it. */
  async submitProof(user: AuthUser, id: number, dto: PaymentProofDto) {
    await this.get(user, id);
    const updated = await this.prisma.invoice.updateMany({
      where: { id, status: { not: 'paid' } },
      data: {
        paymentMethod: dto.method,
        proofUrl: dto.proofUrl ?? null,
        proofAt: new Date(),
      },
    });
    if (updated.count === 0)
      throw new ConflictException('This invoice is already paid.');
    return this.get(user, id);
  }

  /** Admin records a payment. Paying twice is refused. */
  async pay(user: AuthUser, id: number) {
    await this.get(user, id);
    const updated = await this.prisma.invoice.updateMany({
      where: { id, status: { not: 'paid' } },
      data: { status: 'paid', paidAt: new Date() },
    });
    if (updated.count === 0)
      throw new ConflictException('This invoice is already paid.');
    return this.get(user, id);
  }
}
