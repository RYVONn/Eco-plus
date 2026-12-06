import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import type { WeighSlip } from '../generated/prisma/client.js';
import { SupplierPaymentsService } from '../supplier-payments/supplier-payments.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';
import { checkTolerance } from './tolerance.js';
import type { CreateSlipDto } from './weigh-slips.schemas.js';

/** What the API returns: the stored key is replaced by the download path that checks who may see the shipment. */
export function slipView(slip: WeighSlip) {
  return { ...slip, fileUrl: `/supplier-shipments/${slip.supplierShipmentId}/slips/${slip.id}/file` };
}

@Injectable()
export class WeighSlipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shipments: SupplierShipmentsService,
    private readonly uploads: UploadsService,
    private readonly notifications: NotificationsService,
    private readonly payments: SupplierPaymentsService,
  ) {}

  async create(user: AuthUser, shipmentId: number, dto: CreateSlipDto, file: { buffer: Buffer } | undefined) {
    const shipment = await this.shipments.get(user, shipmentId);
    const needed = dto.side === 'pickup' ? 'picked_up' : 'delivered';
    if (shipment.status !== needed) {
      throw new ConflictException({ code: 'wrong_status', message: `A ${dto.side} slip is accepted while the shipment is ${needed}, not ${shipment.status}.` });
    }
    if (await this.prisma.weighSlip.findUnique({ where: { supplierShipmentId_side: { supplierShipmentId: shipmentId, side: dto.side } } })) {
      throw new ConflictException({ code: 'slip_exists', message: `This shipment already has a ${dto.side} slip.` });
    }

    const weight = new Prisma.Decimal(dto.weightKg);
    if (weight.lte(0)) throw new UnprocessableEntityException({ code: 'validation_error', message: 'weightKg must be more than 0.' });
    if (dto.grossKg && dto.tareKg && !new Prisma.Decimal(dto.grossKg).sub(dto.tareKg).equals(weight)) {
      throw new UnprocessableEntityException({ code: 'weights_do_not_add_up', message: 'grossKg minus tareKg must equal weightKg.' });
    }

    const { key } = await this.uploads.saveSlipFile(file);
    try {
      const slip = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM supplier_shipments WHERE id = ${shipmentId} FOR UPDATE`;
        const fresh = await tx.supplierShipment.findUniqueOrThrow({ where: { id: shipmentId } });
        if (fresh.status !== needed) throw new ConflictException({ code: 'wrong_status', message: 'The shipment changed while the slip was uploading.' });
        const created = await tx.weighSlip.create({
          data: {
            supplierShipmentId: shipmentId,
            side: dto.side,
            weightKg: dto.weightKg,
            grossKg: dto.grossKg ?? null,
            tareKg: dto.tareKg ?? null,
            signedByName: dto.signedByName,
            signedByRole: dto.signedByRole,
            slipNumber: dto.slipNumber ?? null,
            fileUrl: key,
            createdById: user.id,
          },
        });
        if (dto.side === 'pickup') {
          const contract = await tx.supplierContract.findUniqueOrThrow({ where: { id: fresh.contractId } });
          // Bought into a warehouse: the weighed goods enter stock now, no manual step.
          const batch = fresh.warehouseId ? await tx.batch.create({ data: { warehouseId: fresh.warehouseId, materialTypeId: contract.materialTypeId, weightKg: dto.weightKg, grade: 'A' } }) : null;
          await tx.supplierShipment.update({ where: { id: shipmentId }, data: { status: 'weighed_at_pickup', ...(batch ? { stockBatchId: batch.id } : {}) } });
        } else {
          await this.applyTolerance(tx, user, shipmentId, weight);
        }
        return created;
      });
      return slipView(slip);
    } catch (e) {
      await this.uploads.removeSlipFile(key);
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ code: 'slip_exists', message: `This shipment already has a ${dto.side} slip.` });
      }
      throw e;
    }
  }

  async list(user: AuthUser, shipmentId: number) {
    await this.shipments.get(user, shipmentId);
    const slips = await this.prisma.weighSlip.findMany({ where: { supplierShipmentId: shipmentId }, orderBy: { id: 'asc' } });
    return { items: slips.map(slipView) };
  }

  async file(user: AuthUser, shipmentId: number, slipId: number) {
    await this.shipments.get(user, shipmentId);
    const slip = await this.prisma.weighSlip.findFirst({ where: { id: slipId, supplierShipmentId: shipmentId } });
    if (!slip) throw new NotFoundException('Slip not found.');
    return this.uploads.openSlipFile(slip.fileUrl);
  }

  /** Runs when the factory slip is saved: stores the difference and either fixes the payable weight or flags the shipment. */
  private async applyTolerance(tx: Prisma.TransactionClient, user: AuthUser, shipmentId: number, factoryKg: Prisma.Decimal) {
    const shipment = await tx.supplierShipment.findUniqueOrThrow({ where: { id: shipmentId }, include: { contract: true } });
    const pickup = await tx.weighSlip.findUniqueOrThrow({ where: { supplierShipmentId_side: { supplierShipmentId: shipmentId, side: 'pickup' } } });
    const result = checkTolerance(pickup.weightKg, factoryKg, shipment.contract.tolerancePct);

    await tx.supplierShipment.update({
      where: { id: shipmentId },
      data: {
        status: 'weighed_at_factory',
        diffKg: result.diffKg,
        diffPct: result.diffPct,
        withinTolerance: result.withinTolerance,
        ...(result.withinTolerance ? { payableKg: pickup.weightKg, payableBasis: 'pickup' } : { flagged: true }),
      },
    });
    if (result.withinTolerance) {
      await this.payments.createForShipment(tx, shipmentId);
      return;
    }

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: 'supplier_shipment_flagged',
        targetUserId: shipment.contract.businessUserId,
        details: { shipmentId, diffKg: result.diffKg.toString(), diffPct: result.diffPct.toString(), tolerancePct: shipment.contract.tolerancePct.toString() },
      },
    });
    const admins = await tx.user.findMany({ where: { role: 'admin', isActive: true }, select: { id: true } });
    for (const a of admins) {
      await this.notifications.notify(
        a.id,
        'Supplier shipment needs a decision',
        `Supplier shipment ${shipmentId} differs by ${result.diffPct.toString()}% (${result.diffKg.toString()} kg), more than the ${shipment.contract.tolerancePct.toString()}% allowed. Decide the payable weight.`,
        tx,
      );
    }
  }
}
