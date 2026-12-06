import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { type Pagination, toPage } from '../common/pagination.js';
import { factoryScope } from '../orders/factory-scope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateFactoryContractDto } from './factory-contracts.schemas.js';

const include = {
  materialType: { select: { id: true, name: true } },
  factory: { select: { id: true, name: true } },
} as const;

@Injectable()
export class FactoryContractsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin: every contract (optionally one factory). A factory login: only its own. */
  async list(
    user: AuthUser,
    { limit, cursor }: Pagination,
    factoryId?: number,
  ) {
    const scope = factoryScope(user);
    const rows = await this.prisma.factoryContract.findMany({
      where: { factoryId: scope ?? factoryId },
      include,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  async create(dto: CreateFactoryContractDto) {
    const [factory, material] = await Promise.all([
      this.prisma.factory.findUnique({ where: { id: dto.factoryId } }),
      this.prisma.materialType.findUnique({
        where: { id: dto.materialTypeId },
      }),
    ]);
    if (!factory) throw new NotFoundException('Factory not found.');
    if (!material)
      throw new UnprocessableEntityException({
        code: 'unknown_material',
        message: 'That material does not exist.',
      });
    return this.prisma.factoryContract.create({ data: dto, include });
  }

  async end(id: number) {
    const done = await this.prisma.factoryContract.updateMany({
      where: { id, isActive: true },
      data: { isActive: false, endsAt: new Date() },
    });
    if (done.count === 0)
      throw new NotFoundException('Contract not found or already ended.');
    return this.prisma.factoryContract.findUniqueOrThrow({
      where: { id },
      include,
    });
  }
}
