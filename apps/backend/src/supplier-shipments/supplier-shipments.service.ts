import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ChangeStatusDto, CreateSupplierShipmentDto, ListSupplierShipmentsDto } from './supplier-shipments.schemas.js';
import { SLIP_STATUSES, canTransition } from './supplier-shipment-status.js';

export const supplierShipmentInclude = {
  contract: { select: { id: true, businessUserId: true, materialTypeId: true, tolerancePct: true, paymentTermsDays: true } },
} satisfies Prisma.SupplierShipmentInclude;

@Injectable()
export class SupplierShipmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Admin sees all. Employee and driver see only shipments they created or drive. */
  scope(user: AuthUser): Prisma.SupplierShipmentWhereInput {
    if (user.role === 'admin') return {};
    return { OR: [{ createdById: user.id }, { driverId: user.id }] };
  }

  async create(user: AuthUser, dto: CreateSupplierShipmentDto) {
    const contract = await this.prisma.supplierContract.findUnique({ where: { id: dto.contractId } });
    if (!contract) throw new UnprocessableEntityException({ code: 'contract_not_found', message: 'Contract not found.' });
    if (!contract.isActive) throw new UnprocessableEntityException({ code: 'contract_inactive', message: 'This contract is not active.' });
    if (dto.factoryId && !(await this.prisma.factory.findUnique({ where: { id: dto.factoryId } }))) {
      throw new UnprocessableEntityException({ code: 'factory_not_found', message: 'Factory not found.' });
    }
    if (dto.driverId && !(await this.prisma.driver.findUnique({ where: { userId: dto.driverId } }))) {
      throw new UnprocessableEntityException({ code: 'driver_not_found', message: 'Driver not found.' });
    }
    if (dto.vehicleId) {
      const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });
      if (!vehicle?.isActive) throw new UnprocessableEntityException({ code: 'vehicle_unavailable', message: 'Vehicle not found or not active.' });
    }
    return this.prisma.supplierShipment.create({ data: { ...dto, createdById: user.id }, include: supplierShipmentInclude });
  }

  async list(user: AuthUser, { status, contractId, limit, cursor }: ListSupplierShipmentsDto) {
    const rows = await this.prisma.supplierShipment.findMany({
      where: { AND: [this.scope(user), { ...(status ? { status } : {}), ...(contractId ? { contractId } : {}) }] },
      include: supplierShipmentInclude,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  async get(user: AuthUser, id: number) {
    const shipment = await this.prisma.supplierShipment.findFirst({ where: { AND: [{ id }, this.scope(user)] }, include: supplierShipmentInclude });
    if (!shipment) throw new NotFoundException('Supplier shipment not found.');
    return shipment;
  }

  async changeStatus(user: AuthUser, id: number, dto: ChangeStatusDto) {
    if (dto.status === 'cancelled' && user.role !== 'admin') throw new ForbiddenException('Only an admin can cancel a supplier shipment.');
    if (SLIP_STATUSES.includes(dto.status)) {
      throw new ConflictException({ code: 'set_by_slip', message: 'This status is set when the signed weigh slip is uploaded.' });
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM supplier_shipments WHERE id = ${id} FOR UPDATE`;
      const shipment = await tx.supplierShipment.findFirst({ where: { AND: [{ id }, this.scope(user)] } });
      if (!shipment) throw new NotFoundException('Supplier shipment not found.');
      if (!canTransition(shipment.status, dto.status)) {
        throw new ConflictException({ code: 'invalid_transition', message: `Cannot move from ${shipment.status} to ${dto.status}.` });
      }
      const now = new Date();
      return tx.supplierShipment.update({
        where: { id },
        data: {
          status: dto.status,
          ...(dto.status === 'picked_up' ? { pickedUpAt: now } : {}),
          ...(dto.status === 'delivered' ? { deliveredAt: now } : {}),
          ...(dto.transportCost !== undefined ? { transportCost: dto.transportCost } : {}),
        },
        include: supplierShipmentInclude,
      });
    });
  }
}
