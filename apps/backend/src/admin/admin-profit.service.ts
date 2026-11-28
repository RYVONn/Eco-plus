import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ProfitQueryDto } from './admin-profit.schemas.js';
import { type ProfitInput, computeProfit, profitToCsv } from './profit.js';

@Injectable()
export class AdminProfitService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Shipments are placed in the report by their pickup date. Scheduled and cancelled shipments are left out; every other
   * one is either counted (sold and costed) or listed as incomplete.
   */
  async report({ from, to, supplierId, factoryId }: ProfitQueryDto) {
    const rows = await this.prisma.supplierShipment.findMany({
      where: {
        status: { notIn: ['scheduled', 'cancelled'] },
        pickedUpAt: {
          ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
          ...(to ? { lt: new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000) } : {}),
        },
        ...(supplierId ? { contract: { businessUserId: supplierId } } : {}),
        ...(factoryId ? { factoryId } : {}),
      },
      include: {
        contract: { select: { businessUserId: true, business: { select: { businessName: true } } } },
        payment: { select: { amountDue: true } },
        sale: { select: { invoice: { select: { total: true } } } },
      },
      orderBy: { id: 'asc' },
    });

    const inputs: ProfitInput[] = rows.map((s) => ({
      shipmentId: s.id,
      supplierId: s.contract.businessUserId,
      supplierName: s.contract.business.businessName,
      factoryId: s.factoryId,
      date: s.pickedUpAt!,
      status: s.status,
      payableKg: s.payableKg,
      revenue: s.sale?.invoice?.total ?? null,
      supplierCost: s.payment?.amountDue ?? null,
      transportCost: s.transportCost,
    }));
    return { range: { from: from ?? null, to: to ?? null }, ...computeProfit(inputs) };
  }

  async csv(query: ProfitQueryDto) {
    const { range: _range, ...report } = await this.report(query);
    return profitToCsv(report);
  }
}
