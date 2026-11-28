import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Prisma } from '../generated/prisma/client.js';
import type { WeighSlip } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UploadsService } from '../uploads/uploads.service.js';
import { SupplierShipmentsService } from './supplier-shipments.service.js';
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
        await tx.supplierShipment.update({
          where: { id: shipmentId },
          data: { status: dto.side === 'pickup' ? 'weighed_at_pickup' : 'weighed_at_factory' },
        });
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
}
