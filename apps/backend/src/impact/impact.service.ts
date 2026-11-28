import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { dateOnly } from '../common/dates.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildStatementPdf } from './impact-pdf.js';
import { type WeightRow, computeImpact } from './impact.js';
import type { ImpactQueryDto } from './impact.schemas.js';

const dayRange = ({ from, to }: ImpactQueryDto) => ({
  ...(from ? { gte: dateOnly(from) } : {}),
  ...(to ? { lt: new Date(dateOnly(to).getTime() + 86_400_000) } : {}),
});

const DISCLAIMER = 'CO2 figures are estimates (weight x a published factor), not measurements. A material without a cited factor shows weight only.';

@Injectable()
export class ImpactService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Accepted weight per material for one customer: bags they handed in (weighed by the warehouse) and, for a business
   * with a supply contract, the payable kg of its supplier shipments. The queries run one after another.
   */
  async forUser(userId: number, role: string, query: ImpactQueryDto) {
    const weights = new Map<number, Prisma.Decimal>();
    const add = (materialTypeId: number, kg: Prisma.Decimal) => weights.set(materialTypeId, (weights.get(materialTypeId) ?? new Prisma.Decimal(0)).plus(kg));

    const weighed = await this.prisma.weighingRecord.groupBy({
      by: ['materialTypeId'],
      where: { accepted: true, materialTypeId: { not: null }, weighedAt: dayRange(query), shipment: { request: { scan: { userId } } } },
      _sum: { actualWeightKg: true },
    });
    for (const g of weighed) if (g.materialTypeId !== null && g._sum.actualWeightKg) add(g.materialTypeId, g._sum.actualWeightKg);

    if (role === 'business') {
      const supplied = await this.prisma.supplierShipment.findMany({
        where: { payableKg: { not: null }, pickedUpAt: dayRange(query), contract: { businessUserId: userId } },
        select: { payableKg: true, contract: { select: { materialTypeId: true } } },
      });
      for (const s of supplied) add(s.contract.materialTypeId, s.payableKg!);
    }

    const materials = await this.prisma.materialType.findMany({ where: { id: { in: [...weights.keys()] } }, select: { id: true, name: true, co2KgPerKg: true, co2Source: true } });
    const rows: WeightRow[] = materials.map((m) => ({ materialTypeId: m.id, material: m.name, weightKg: weights.get(m.id)!, co2Factor: m.co2KgPerKg, co2Source: m.co2Source }));
    return { range: { from: query.from ?? null, to: query.to ?? null }, isEstimate: true, disclaimer: DISCLAIMER, ...computeImpact(rows) };
  }

  async statement(userId: number, query: ImpactQueryDto): Promise<Buffer> {
    const profile = await this.prisma.businessProfile.findUnique({ where: { userId }, select: { businessName: true } });
    if (!profile) throw new NotFoundException('Business profile not found.');
    const impact = await this.forUser(userId, 'business', query);
    return buildStatementPdf({
      businessName: profile.businessName,
      from: query.from ?? null,
      to: query.to ?? null,
      generatedOn: new Date().toISOString().slice(0, 10),
      impact,
    });
  }
}
