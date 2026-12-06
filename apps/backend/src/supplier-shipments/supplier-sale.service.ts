import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { InvoiceIssuer } from '../invoices/invoice-issuer.js';
import { PricesService } from '../prices/prices.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SellDto } from './supplier-sale.schemas.js';

@Injectable()
export class SupplierSaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: PricesService,
    private readonly invoices: InvoiceIssuer,
  ) {}

  /**
   * Sells what the factory weighed. One delivered order with one line (factory weight x sell price at the delivery
   * date, with the factory's own price if it has one), then the invoice. A shipment can be sold once.
   */
  async sell(admin: AuthUser, shipmentId: number, dto: SellDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM supplier_shipments WHERE id = ${shipmentId} FOR UPDATE`;
      // One query at a time: several includes in one call run in parallel, which a single transaction connection does not like.
      const shipment = await tx.supplierShipment.findUnique({ where: { id: shipmentId }, include: { contract: true } });
      if (!shipment) throw new NotFoundException('Supplier shipment not found.');
      const sold = await tx.factoryOrder.findUnique({ where: { supplierShipmentId: shipmentId }, select: { id: true } });
      if (sold) throw new ConflictException({ code: 'already_sold', message: `This shipment was already sold in order ${sold.id}.` });
      const factorySlip = await tx.weighSlip.findUnique({ where: { supplierShipmentId_side: { supplierShipmentId: shipmentId, side: 'factory' } } });
      if (!factorySlip || !shipment.deliveredAt || !['weighed_at_factory', 'closed'].includes(shipment.status)) {
        throw new ConflictException({ code: 'not_weighed_at_factory', message: 'A shipment can be sold after the factory slip is saved.' });
      }

      if (!(await tx.factory.findUnique({ where: { id: dto.factoryId } }))) {
        throw new UnprocessableEntityException({ code: 'factory_not_found', message: 'Factory not found.' });
      }
      const material = await tx.materialType.findUnique({ where: { id: dto.materialTypeId } });
      if (!material?.isActive) throw new UnprocessableEntityException({ code: 'material_unavailable', message: 'Material not found or not active.' });

      const unitPrice = await this.prices.priceAt(tx, dto.materialTypeId, 'sell', shipment.deliveredAt, dto.factoryId);
      const created = await tx.factoryOrder.create({
        data: { factoryId: dto.factoryId, status: 'delivered', deliveredAt: shipment.deliveredAt, supplierShipmentId: shipmentId },
      });
      const item = await tx.orderItem.create({
        data: { orderId: created.id, materialTypeId: dto.materialTypeId, quantityKg: factorySlip.weightKg, unitPrice },
      });
      const order = { ...created, items: [item] };
      const invoice = await this.invoices.issue(tx, order.id, order.items);
      await tx.supplierShipment.update({ where: { id: shipmentId }, data: { factoryId: dto.factoryId } });
      if (shipment.stockBatchId) await tx.batch.update({ where: { id: shipment.stockBatchId }, data: { status: 'sold' } });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'supplier_shipment_sold',
          targetUserId: shipment.contract.businessUserId,
          details: {
            shipmentId,
            orderId: order.id,
            invoiceId: invoice.id,
            factoryId: dto.factoryId,
            quantityKg: factorySlip.weightKg.toString(),
            unitPrice: unitPrice.toString(),
            total: invoice.total.toString(),
          },
        },
      });
      return { order, invoice };
    });
  }
}

