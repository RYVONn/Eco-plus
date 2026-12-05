import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { toPage } from '../common/pagination.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QR_PATTERN } from './qr.js';
import { canTransition } from './shipment-status.js';
import type { ListShipmentsDto } from './shipments.schemas.js';

const STAFF = ['admin', 'employee'];

/** The handover code proves the customer handed the bag over, so the driver never receives it. */
function forRole<T extends { handoverCode: string | null }>(user: AuthUser, shipment: T): T {
  return user.role === 'driver' ? { ...shipment, handoverCode: null } : shipment;
}

const withDetails = {
  request: { include: { scan: { select: { id: true, userId: true, imageUrl: true, extraImageUrls: true, extraContentTypes: true, contentType: true, correctedContentType: true, fillLevel: true, notes: true } } } },
  weighing: { include: { materialType: { select: { name: true } }, ledger: { select: { points: true } } } },
} as const;

@Injectable()
export class ShipmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Customers see their own shipments; admin and employee see all. */
  async list(user: AuthUser, { limit, cursor, status }: ListShipmentsDto) {
    const rows = await this.prisma.shipment.findMany({
      where: {
        ...(status ? { status } : {}),
        ...(STAFF.includes(user.role) ? {} : { request: { scan: { userId: user.id } } }),
      },
      include: withDetails,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  async get(user: AuthUser, id: number) {
    const shipment = await this.prisma.shipment.findUnique({ where: { id }, include: withDetails });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    if (shipment.request.scan.userId !== user.id && ![...STAFF, 'driver'].includes(user.role)) {
      throw new ForbiddenException('This shipment belongs to someone else.');
    }
    return forRole(user, shipment);
  }

  /** Where the driver is, for a customer waiting for a pickup. Only while the shipment is on a route and not yet weighed. */
  async tracking(user: AuthUser, id: number) {
    const shipment = await this.prisma.shipment.findUnique({
      where: { id },
      select: {
        status: true,
        gpsLat: true,
        gpsLng: true,
        request: { select: { scan: { select: { userId: true } } } },
        stop: { select: { collectedAt: true, route: { select: { vehicle: { select: { plate: true } }, driver: { select: { lastLat: true, lastLng: true, lastSeenAt: true, user: { select: { name: true } } } } } } } },
      },
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    if (shipment.request.scan.userId !== user.id && !STAFF.includes(user.role)) {
      throw new ForbiddenException('This shipment belongs to someone else.');
    }
    const driver = shipment.stop?.route.driver;
    const live = shipment.status === 'assigned' || shipment.status === 'collected';
    return {
      status: shipment.status,
      destination: { lat: shipment.gpsLat, lng: shipment.gpsLng },
      driver: live && driver ? { name: driver.user.name.split(' ')[0], plate: shipment.stop?.route.vehicle.plate ?? null, lat: driver.lastLat, lng: driver.lastLng, seenAt: driver.lastSeenAt } : null,
    };
  }

  /** The driver app reports its position while on a route. */
  async setDriverLocation(user: AuthUser, lat: number, lng: number) {
    await this.prisma.driver.update({ where: { userId: user.id }, data: { lastLat: lat, lastLng: lng, lastSeenAt: new Date() } });
    return { ok: true };
  }

  /** Used by the employee after scanning the QR code. */
  async getByQr(user: AuthUser, code: string) {
    const normalized = code.trim().toUpperCase();
    if (!QR_PATTERN.test(normalized)) throw new NotFoundException('Shipment not found.');
    const shipment = await this.prisma.shipment.findUnique({ where: { qrCode: normalized }, include: withDetails });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    return forRole(user, shipment);
  }

  /** Staff mark a shipment as collected when no driver is involved. Shipments on a route are collected by the driver. */
  async markCollected(id: number) {
    return this.prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.findUnique({ where: { id }, include: { request: { include: { scan: { select: { userId: true } } } } } });
      if (!shipment) throw new NotFoundException('Shipment not found.');
      if (shipment.status === 'assigned') {
        throw new ConflictException({
          code: 'on_driver_route',
          message: 'This shipment is on a driver route. The driver collects it with the handover code.',
        });
      }
      if (!canTransition(shipment.status, 'collected')) {
        throw new ConflictException(`A shipment that is ${shipment.status} cannot be marked as collected.`);
      }
      await tx.pickupRequest.update({ where: { id: shipment.requestId }, data: { status: 'collected' } });
      const updated = await tx.shipment.update({ where: { id }, data: { status: 'collected' } });
      await this.notifications.notify(
        shipment.request.scan.userId,
        'Bag collected',
        `Your bag ${shipment.qrCode} was collected. You will get your points after it is weighed.`,
        tx,
        id,
      );
      return updated;
    });
  }
}
