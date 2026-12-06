import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { dateOnly, todayIn } from '../common/dates.js';
import type { Env } from '../config/env.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../push/push.service.js';
import { effectiveFillLevel } from '../scans/scan-fill.js';
import type { RouteWithStops } from './routes.service.js';

/**
 * What a driver may see of a route: where to go and who to meet, never the handover code.
 * The code is what proves the customer handed the bag over, so only the customer (and admin) hold it.
 */
function toDriverView(route: RouteWithStops, ai: { threshold: number; capacityKg: number }) {
  return {
    id: route.id,
    routeDate: route.routeDate,
    status: route.status,
    vehicle: { id: route.vehicle.id, plate: route.vehicle.plate, type: route.vehicle.type },
    stops: route.stops.map((s) => {
      const scan = s.shipment.request.scan;
      const fill = effectiveFillLevel(
        { source: scan.source, aiFillLevel: scan.aiFillLevel ?? undefined, confidence: scan.confidence ?? undefined, manualFillLevel: scan.fillLevel ?? undefined },
        ai.threshold,
      );
      return {
        stopOrder: s.stopOrder,
        shipmentId: s.shipment.id,
        status: s.shipment.status,
        collectedAt: s.collectedAt,
        proofUrl: s.proofUrl,
        lat: s.shipment.gpsLat,
        lng: s.shipment.gpsLng,
        qrCode: s.shipment.qrCode,
        note: scan.notes,
        fillLevel: fill,
        material: scan.contentType,
        photoUrl: scan.imageUrl,
        extraPhotoUrls: scan.extraImageUrls,
        extraPhotoTypes: scan.extraContentTypes,
        estimatedKg: fill === null ? null : Math.round(fill * ai.capacityKg * 10) / 10,
        customer: scan.user,
      };
    }),
  };
}

@Injectable()
export class DriverRoutesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly notifications: NotificationsService,
    private readonly push: PushService,
  ) {}

  private include = {
    vehicle: true,
    driver: { select: { userId: true, user: { select: { name: true, phone: true } } } },
    stops: {
      orderBy: { stopOrder: 'asc' as const },
      include: {
        shipment: {
          select: {
            id: true,
            qrCode: true,
            status: true,
            gpsLat: true,
            gpsLng: true,
            handoverCode: true,
            request: { select: { scan: { select: { notes: true, fillLevel: true, imageUrl: true, extraImageUrls: true, extraContentTypes: true, contentType: true, aiFillLevel: true, confidence: true, source: true, user: { select: { name: true, phone: true } } } } } },
          },
        },
      },
    },
  };

  /** The driver's routes for a day (today in the app time zone by default). */
  async mine(driverId: number, date?: string) {
    const day = date ?? todayIn(this.config.get('APP_TIMEZONE', { infer: true }));
    const routes = await this.prisma.route.findMany({
      where: { driverId, routeDate: dateOnly(day) },
      include: this.include,
      orderBy: { id: 'asc' },
    });
    return { date: day, routes: routes.map((r) => toDriverView(r, this.aiView())) };
  }

  /** Planned -> in progress. A driver can run one route at a time. */
  async start(driverId: number, routeId: number) {
    const route = await this.prisma.route.findUnique({ where: { id: routeId }, select: { driverId: true, status: true, routeDate: true } });
    if (!route) throw new NotFoundException('Route not found.');
    if (route.driverId !== driverId) throw new ForbiddenException('This route belongs to another driver.');
    const today = todayIn(this.config.get('APP_TIMEZONE', { infer: true }));
    if (route.routeDate.toISOString().slice(0, 10) !== today) {
      throw new UnprocessableEntityException({ code: 'not_today', message: 'A route can only be started on its own day.' });
    }

    await this.prisma.$transaction(async (tx) => {
      const running = await tx.route.findFirst({ where: { driverId, status: 'in_progress' }, select: { id: true } });
      if (running) throw new ConflictException(`Finish route ${running.id} before starting another.`);
      const started = await tx.route.updateMany({ where: { id: routeId, status: 'planned' }, data: { status: 'in_progress', startedAt: new Date() } });
      if (started.count === 0) throw new ConflictException('This route was already started.');
      await tx.driver.update({ where: { userId: driverId }, data: { status: 'on_route' } });
    });
    return this.one(routeId);
  }

  /**
   * The customer shows a 6 digit code; the driver types it. Only a right code on a stop of the
   * driver's own running route marks the bag as collected.
   */
  async collect(driverId: number, shipmentId: number, handoverCode: string) {
    const stop = await this.prisma.routeStop.findUnique({
      where: { shipmentId },
      include: {
        route: { select: { id: true, driverId: true, status: true } },
        shipment: { include: { request: { select: { scan: { select: { userId: true } } } } } },
      },
    });
    if (!stop) throw new NotFoundException('This shipment is not on a route.');
    if (stop.route.driverId !== driverId) throw new ForbiddenException('This stop belongs to another driver.');
    if (stop.route.status !== 'in_progress') {
      throw new ConflictException({ code: 'route_not_started', message: 'Start the route before collecting.' });
    }
    if (stop.shipment.handoverCode === null || stop.shipment.handoverCode !== handoverCode) {
      throw new UnprocessableEntityException({ code: 'wrong_handover_code', message: 'The code does not match. Ask the customer to check it in the app.' });
    }

    const routeFinished = await this.prisma.$transaction(async (tx) => {
      // Only one request can win this: the status check is part of the update.
      const moved = await tx.shipment.updateMany({ where: { id: shipmentId, status: 'assigned' }, data: { status: 'collected' } });
      if (moved.count === 0) throw new ConflictException('This bag was already collected.');
      await tx.pickupRequest.update({ where: { id: stop.shipment.requestId }, data: { status: 'collected' } });
      await tx.routeStop.update({ where: { shipmentId }, data: { collectedAt: new Date() } });
      await this.notifications.notify(
        stop.shipment.request.scan.userId,
        'Bag collected',
        `Your bag ${stop.shipment.qrCode} was collected. You will get your points after it is weighed.`,
        tx,
        shipmentId,
      );

      const remaining = await tx.routeStop.count({ where: { routeId: stop.route.id, collectedAt: null } });
      if (remaining > 0) return false;
      await tx.route.update({ where: { id: stop.route.id }, data: { status: 'done' } });
      await tx.driver.update({ where: { userId: driverId }, data: { status: 'available' } });
      return true;
    });

    await this.push.sendToUser(stop.shipment.request.scan.userId, 'Bag collected', shipmentId);
    return { shipmentId, status: 'collected' as const, routeFinished };
  }

  /**
   * Ends the shift. Stops that were not collected (nobody home, no bags) leave the route and wait for a new pickup
   * time, with their old code cancelled. The driver is free for the next route.
   */
  async finish(driverId: number, routeId: number) {
    const route = await this.prisma.route.findUnique({ where: { id: routeId }, include: { stops: { select: { shipmentId: true, collectedAt: true } } } });
    if (!route) throw new NotFoundException('Route not found.');
    if (route.driverId !== driverId) throw new ForbiddenException('This route belongs to another driver.');
    if (route.status !== 'in_progress') throw new ConflictException({ code: 'route_not_running', message: 'Only a running route can be finished.' });
    const open = route.stops.filter((s) => s.collectedAt === null).map((s) => s.shipmentId);

    const customers = await this.prisma.$transaction(async (tx) => {
      const waiting = open.length
        ? await tx.shipment.findMany({ where: { id: { in: open } }, include: { request: { select: { scan: { select: { userId: true } } } } } })
        : [];
      if (open.length) {
        await tx.routeStop.deleteMany({ where: { routeId, shipmentId: { in: open } } });
        await tx.shipment.updateMany({ where: { id: { in: open } }, data: { status: 'created', handoverCode: null } });
        await tx.pickupRequest.updateMany({ where: { id: { in: waiting.map((w) => w.requestId) } }, data: { status: 'open' } });
        for (const w of waiting) {
          await this.notifications.notify(
            w.request.scan.userId,
            'Pickup rescheduled',
            `The driver could not collect your bag ${w.qrCode} today. It is waiting for a new pickup time. The earlier code no longer works.`,
            tx,
            w.id,
          );
        }
      }
      await tx.route.update({ where: { id: routeId }, data: { status: 'done', finishedAt: new Date() } });
      await tx.driver.update({ where: { userId: driverId }, data: { status: 'available' } });
      return waiting;
    });

    for (const w of customers) await this.push.sendToUser(w.request.scan.userId, 'Pickup rescheduled', w.id);
    return { routeId, status: 'done' as const, released: open.length };
  }

  /** Attach the photo of the bag to a stop the driver has already collected. */
  async addProof(driverId: number, shipmentId: number, imageUrl: string) {
    const stop = await this.prisma.routeStop.findUnique({ where: { shipmentId }, include: { route: { select: { driverId: true } } } });
    if (!stop) throw new NotFoundException('This shipment is not on a route.');
    if (stop.route.driverId !== driverId) throw new ForbiddenException('This stop belongs to another driver.');
    if (stop.collectedAt === null) throw new ConflictException({ code: 'not_collected', message: 'Collect the bag before adding a photo.' });
    await this.prisma.routeStop.update({ where: { shipmentId }, data: { proofUrl: imageUrl } });
    return { shipmentId, proofUrl: imageUrl };
  }

  private async one(routeId: number) {
    const route = await this.prisma.route.findUniqueOrThrow({ where: { id: routeId }, include: this.include });
    return toDriverView(route, this.aiView());
  }

  /** Bags this driver collected that nobody has weighed yet, newest first, so weighing can happen later. */
  async toWeigh(driverId: number) {
    const stops = await this.prisma.routeStop.findMany({
      where: { collectedAt: { not: null }, route: { driverId }, shipment: { status: 'collected' } },
      orderBy: { collectedAt: 'desc' },
      take: 50,
      select: {
        collectedAt: true,
        shipment: { select: { id: true, qrCode: true, request: { select: { scan: { select: { imageUrl: true, extraImageUrls: true, extraContentTypes: true, contentType: true } } } } } },
      },
    });
    return stops.map((x) => ({
      shipmentId: x.shipment.id,
      qrCode: x.shipment.qrCode,
      collectedAt: x.collectedAt,
      photoUrl: x.shipment.request.scan.imageUrl,
      extraPhotoUrls: x.shipment.request.scan.extraImageUrls,
      extraPhotoTypes: x.shipment.request.scan.extraContentTypes,
      material: x.shipment.request.scan.contentType,
    }));
  }

  private aiView() {
    return { threshold: this.config.get('AI_CONFIDENCE_THRESHOLD', { infer: true }), capacityKg: this.config.get('AI_BAG_CAPACITY_KG', { infer: true }) };
  }
}
