import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PricesService } from '../prices/prices.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeAmountDue, computeDueAt, isOverdue } from './supplier-payment.js';
import type { ListPaymentsDto, PayPaymentDto } from './supplier-payments.schemas.js';

type Tx = Prisma.TransactionClient;

const include = {
  business: { select: { businessName: true } },
  supplierShipment: { select: { id: true, status: true, pickedUpAt: true } },
} satisfies Prisma.SupplierPaymentInclude;

type PaymentRow = Prisma.SupplierPaymentGetPayload<{ include: typeof include }>;
const view = (p: PaymentRow) => ({ ...p, overdue: isOverdue(p) });

@Injectable()
export class SupplierPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: PricesService,
  ) {}

  /**
   * Called inside the transaction that makes the payable weight known (within tolerance, or an admin decision).
   * The price is frozen here: the contract's own buy price, else the buy price list at the pickup date.
   * A shipment with no payable weight (flagged and undecided) never gets a row, so it cannot be paid.
   */
  async createForShipment(tx: Tx, shipmentId: number) {
    const shipment = await tx.supplierShipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { contract: true } });
    if (!shipment.payableKg) return null;
    const existing = await tx.supplierPayment.findUnique({ where: { supplierShipmentId: shipmentId } });
    if (existing) return existing;

    const pickedUpAt = shipment.pickedUpAt ?? shipment.plannedDate;
    const pricePerKg = shipment.contract.buyPricePerKg ?? (await this.prices.priceAt(tx, shipment.contract.materialTypeId, 'buy', pickedUpAt));
    return tx.supplierPayment.create({
      data: {
        supplierShipmentId: shipmentId,
        businessUserId: shipment.contract.businessUserId,
        payableKg: shipment.payableKg,
        pricePerKg,
        amountDue: computeAmountDue(shipment.payableKg, pricePerKg),
        dueAt: computeDueAt(pickedUpAt, shipment.contract.paymentTermsDays),
      },
    });
  }

  async list({ status, supplierId, limit, cursor }: ListPaymentsDto) {
    const now = new Date();
    const where: Prisma.SupplierPaymentWhereInput = {
      ...(supplierId ? { businessUserId: supplierId } : {}),
      ...(status === 'paid' ? { status: 'paid' } : {}),
      ...(status === 'due' ? { status: 'due' } : {}),
      ...(status === 'overdue' ? { status: 'due', dueAt: { lt: now } } : {}),
    };
    const rows = await this.prisma.supplierPayment.findMany({
      where,
      include,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = toPage(rows, limit);
    return { ...page, items: page.items.map(view) };
  }

  /** Marks a payment as paid, once. The amount cannot change. */
  async pay(admin: AuthUser, id: number, dto: PayPaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      const marked = await tx.supplierPayment.updateMany({
        where: { id, status: 'due' },
        data: { status: 'paid', paidAt: new Date(), paidById: admin.id, method: dto.method, reference: dto.reference ?? null },
      });
      if (marked.count === 0) {
        const exists = await tx.supplierPayment.findUnique({ where: { id }, select: { id: true } });
        if (!exists) throw new NotFoundException('Payment not found.');
        throw new ConflictException({ code: 'already_paid', message: 'This payment was already marked as paid.' });
      }
      const payment = await tx.supplierPayment.findUniqueOrThrow({ where: { id }, include });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'supplier_payment_paid',
          targetUserId: payment.businessUserId,
          details: { paymentId: id, shipmentId: payment.supplierShipmentId, amountEgp: payment.amountDue.toString(), method: dto.method, reference: dto.reference ?? null },
        },
      });
      return view(payment);
    });
  }
}
