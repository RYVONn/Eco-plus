import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateContractDto, ListContractsDto, UpdateContractDto } from './supplier-contracts.schemas.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class SupplierContractsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(admin: AuthUser, dto: CreateContractDto) {
    const supplier = await this.prisma.businessProfile.findUnique({ where: { userId: dto.businessUserId } });
    if (!supplier) throw new UnprocessableEntityException({ code: 'supplier_not_found', message: 'No business account with this id.' });
    const material = await this.prisma.materialType.findUnique({ where: { id: dto.materialTypeId } });
    if (!material) throw new UnprocessableEntityException({ code: 'material_not_found', message: 'Material not found.' });

    return this.prisma.$transaction(async (tx) => {
      const isActive = dto.isActive ?? true;
      if (isActive) await this.assertNoOtherActive(tx, dto.businessUserId, dto.materialTypeId);
      const contract = await tx.supplierContract.create({ data: { ...dto, isActive } });
      await tx.auditLog.create({
        data: { actorId: admin.id, action: 'supplier_contract_created', targetUserId: dto.businessUserId, details: { contractId: contract.id } },
      });
      return contract;
    });
  }

  async update(admin: AuthUser, id: number, dto: UpdateContractDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.supplierContract.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Contract not found.');
      if (dto.startsAt || dto.endsAt !== undefined) {
        const startsAt = dto.startsAt ?? current.startsAt;
        const endsAt = dto.endsAt === undefined ? current.endsAt : dto.endsAt;
        if (endsAt && endsAt <= startsAt) throw new UnprocessableEntityException({ code: 'validation_error', message: 'endsAt must be after startsAt.' });
      }
      if (dto.isActive === true && !current.isActive) await this.assertNoOtherActive(tx, current.businessUserId, current.materialTypeId, id);
      const contract = await tx.supplierContract.update({ where: { id }, data: dto });
      await tx.auditLog.create({
        data: { actorId: admin.id, action: 'supplier_contract_updated', targetUserId: current.businessUserId, details: { contractId: id, fields: Object.keys(dto) } },
      });
      return contract;
    });
  }

  async get(id: number) {
    const contract = await this.prisma.supplierContract.findUnique({ where: { id }, include: this.include });
    if (!contract) throw new NotFoundException('Contract not found.');
    return contract;
  }

  async list({ businessUserId, materialTypeId, isActive, limit, cursor }: ListContractsDto) {
    const rows = await this.prisma.supplierContract.findMany({
      where: {
        ...(businessUserId ? { businessUserId } : {}),
        ...(materialTypeId ? { materialTypeId } : {}),
        ...(isActive === undefined ? {} : { isActive }),
      },
      include: this.include,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  private readonly include = {
    business: { select: { businessName: true } },
    materialType: { select: { name: true } },
  } satisfies Prisma.SupplierContractInclude;

  /** One active contract per supplier and material. The supplier row is locked so two admins cannot both pass the check. */
  private async assertNoOtherActive(tx: Tx, businessUserId: number, materialTypeId: number, exceptId?: number) {
    await tx.$queryRaw`SELECT "userId" FROM business_profiles WHERE "userId" = ${businessUserId} FOR UPDATE`;
    const other = await tx.supplierContract.findFirst({
      where: { businessUserId, materialTypeId, isActive: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (other) {
      throw new ConflictException({ code: 'active_contract_exists', message: `Contract ${other.id} is already active for this supplier and material.` });
    }
  }
}
