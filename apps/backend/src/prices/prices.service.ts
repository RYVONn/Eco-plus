import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PriceKind } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { pickPrice } from './price-at.js';
import type { CreatePriceDto, CurrentPricesDto, ListPricesDto } from './prices.schemas.js';

type Db = PrismaService | Prisma.TransactionClient;

@Injectable()
export class PricesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Price per kg in force at `at`. Falls back to the old MaterialType.pricePerKg when no history row applies. */
  async priceAt(db: Db, materialTypeId: number, kind: PriceKind, at: Date, factoryId?: number | null): Promise<Prisma.Decimal> {
    const rows = await db.materialPrice.findMany({
      where: { materialTypeId, kind, effectiveFrom: { lte: at }, OR: factoryId ? [{ factoryId }, { factoryId: null }] : [{ factoryId: null }] },
      select: { id: true, pricePerKg: true, effectiveFrom: true, factoryId: true },
    });
    const found = pickPrice(rows, at, factoryId);
    if (found) return found;
    const material = await db.materialType.findUnique({ where: { id: materialTypeId }, select: { pricePerKg: true } });
    if (!material) throw new NotFoundException('Material not found.');
    return material.pricePerKg;
  }

  async create(admin: AuthUser, dto: CreatePriceDto) {
    const material = await this.prisma.materialType.findUnique({ where: { id: dto.materialTypeId } });
    if (!material) throw new NotFoundException('Material not found.');
    if (dto.factoryId && !(await this.prisma.factory.findUnique({ where: { id: dto.factoryId } }))) {
      throw new UnprocessableEntityException({ code: 'factory_not_found', message: 'Factory not found.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const price = await tx.materialPrice.create({
        data: {
          materialTypeId: dto.materialTypeId,
          kind: dto.kind,
          pricePerKg: dto.pricePerKg,
          effectiveFrom: dto.effectiveFrom ?? new Date(),
          factoryId: dto.factoryId ?? null,
          createdById: admin.id,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId: admin.id,
          action: 'material_price_set',
          details: {
            priceId: price.id,
            materialTypeId: price.materialTypeId,
            kind: price.kind,
            pricePerKg: price.pricePerKg.toString(),
            effectiveFrom: price.effectiveFrom.toISOString(),
            factoryId: price.factoryId,
          },
        },
      });
      return price;
    });
  }

  async list({ materialTypeId, kind, limit, cursor }: ListPricesDto) {
    const rows = await this.prisma.materialPrice.findMany({
      where: { ...(materialTypeId ? { materialTypeId } : {}), ...(kind ? { kind } : {}) },
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  /** The buy and sell price of every active material at `at` (default now). */
  async current({ at, factoryId }: CurrentPricesDto) {
    const when = at ?? new Date();
    const materials = await this.prisma.materialType.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } });
    const items = [];
    for (const m of materials) {
      items.push({
        materialTypeId: m.id,
        material: m.name,
        buyPricePerKg: await this.priceAt(this.prisma, m.id, 'buy', when, factoryId),
        sellPricePerKg: await this.priceAt(this.prisma, m.id, 'sell', when, factoryId),
      });
    }
    return { at: when, items };
  }
}
