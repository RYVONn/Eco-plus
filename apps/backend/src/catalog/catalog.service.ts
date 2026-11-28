import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import { PricesService } from '../prices/prices.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateMaterialDto, UpdateMaterialDto } from './catalog.schemas.js';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly prices: PricesService,
  ) {}

  /** Keeps the price history in step with the material's own price column. */
  private recordSellPrice(tx: Prisma.TransactionClient, admin: AuthUser, materialTypeId: number, pricePerKg: number | Prisma.Decimal) {
    return tx.materialPrice.create({ data: { materialTypeId, kind: 'sell', pricePerKg, effectiveFrom: new Date(), createdById: admin.id } });
  }

  listMaterials() {
    return this.prisma.materialType.findMany({ orderBy: { id: 'asc' } });
  }

  async createMaterial(admin: AuthUser, dto: CreateMaterialDto) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const material = await tx.materialType.create({ data: dto });
        await this.recordSellPrice(tx, admin, material.id, material.pricePerKg);
        return material;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('A material with this name already exists.');
      }
      throw e;
    }
  }

  /**
   * Changing a price or point factor only affects future orders and weighings:
   * order items keep the price they were ordered at.
   */
  async updateMaterial(admin: AuthUser, id: number, dto: UpdateMaterialDto) {
    const exists = await this.prisma.materialType.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw new NotFoundException('Material not found.');
    try {
      return await this.prisma.$transaction(async (tx) => {
        const before = await tx.materialType.findUniqueOrThrow({ where: { id }, select: { pricePerKg: true } });
        const material = await tx.materialType.update({ where: { id }, data: dto });
        if (dto.pricePerKg !== undefined && !before.pricePerKg.equals(material.pricePerKg)) {
          await this.recordSellPrice(tx, admin, id, material.pricePerKg);
        }
        return material;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('A material with this name already exists.');
      }
      throw e;
    }
  }

  /** What a factory can order now: stock that is in the warehouse and not reserved, per material and grade. */
  async catalog(factoryId?: number) {
    const grouped = await this.prisma.batch.groupBy({
      by: ['materialTypeId', 'grade'],
      where: { status: 'in_stock', materialType: { isActive: true } },
      _sum: { weightKg: true },
      orderBy: [{ materialTypeId: 'asc' }, { grade: 'asc' }],
    });
    const materials = await this.prisma.materialType.findMany({ where: { isActive: true } });
    const byId = new Map(materials.map((m) => [m.id, m]));
    const now = new Date();
    const prices = new Map<number, Prisma.Decimal>();
    for (const m of materials) prices.set(m.id, await this.prices.priceAt(this.prisma, m.id, 'sell', now, factoryId));
    const items = grouped
      .filter((g) => (g._sum.weightKg ?? new Prisma.Decimal(0)).gt(0))
      .map((g) => {
        const m = byId.get(g.materialTypeId)!;
        return {
          materialTypeId: m.id,
          material: m.name,
          grade: g.grade,
          availableKg: g._sum.weightKg!,
          pricePerKg: prices.get(m.id)!,
        };
      });
    return { items };
  }
}
