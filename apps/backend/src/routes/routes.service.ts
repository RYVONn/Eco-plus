import { randomInt } from 'node:crypto';
import { ConflictException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { dateOnly, todayIn } from '../common/dates.js';
import { distanceMeters, nearestWithin } from '../common/geo.js';
import type { Env } from '../config/env.js';
import { type Page, toPage } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PushService } from '../push/push.service.js';
import { effectiveFillLevel } from '../scans/scan-fill.js';
import { orderWithGoogle } from './google-routes.js';
import type { CreateRouteDto, ListRoutesDto, ReorderRouteDto } from './routes.schemas.js';
import { type StopPoint, nearestNeighbourOrder } from './stop-order.js';

/** Stop numbers are temporarily shifted by this much while reordering, because (route, order) is unique. */
const REORDER_OFFSET = 100_000;

const routeInclude = {
  driver: { select: { userId: true, user: { select: { name: true, phone: true } } } },
  vehicle: true,
  stops: {
    orderBy: { stopOrder: 'asc' },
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
} satisfies Prisma.RouteInclude;

export type RouteWithStops = Prisma.RouteGetPayload<{ include: typeof routeInclude }>;

const newHandoverCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0');

@Injectable()
export class RoutesService {
  private readonly logger = new Logger(RoutesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly notifications: NotificationsService,
    private readonly push: PushService,
  ) {}

  /** Admin view: the full route, including each shipment's handover code. */
  async get(id: number): Promise<RouteWithStops> {
    const route = await this.prisma.route.findUnique({ where: { id }, include: routeInclude });
    if (!route) throw new NotFoundException('Route not found.');
    return route;
  }

  async list({ limit, cursor, date, driverId, status }: ListRoutesDto): Promise<Page<RouteWithStops>> {
    const rows = await this.prisma.route.findMany({
      where: { ...(date ? { routeDate: dateOnly(date) } : {}), ...(driverId ? { driverId } : {}), ...(status ? { status } : {}) },
      include: routeInclude,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    return toPage(rows, limit);
  }

  /**
   * Puts shipments on a route for a driver and vehicle.
   * One transaction: every shipment becomes "assigned" with a fresh handover code, its request becomes
   * "scheduled" and its owner gets a notification. If any shipment is not available, nothing changes.
   */
  async create(dto: CreateRouteDto): Promise<RouteWithStops> {
    const today = todayIn(this.config.get('APP_TIMEZONE', { infer: true }));
    if (dto.routeDate < today) {
      throw new UnprocessableEntityException({ code: 'route_in_the_past', message: 'The route date cannot be in the past.' });
    }

    const driver = await this.prisma.driver.findUnique({ where: { userId: dto.driverId }, include: { user: { select: { isActive: true } } } });
    if (!driver || !driver.user.isActive) throw new NotFoundException('Driver not found or not active.');
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id: dto.vehicleId } });
    if (!vehicle?.isActive) throw new NotFoundException('Vehicle not found or not active.');

    const shipments = await this.prisma.shipment.findMany({
      where: { id: { in: dto.shipmentIds } },
      include: { request: { select: { scan: { select: { userId: true } } } } },
    });
    const byId = new Map(shipments.map((s) => [s.id, s]));
    const missing = dto.shipmentIds.filter((id) => !byId.has(id));
    if (missing.length > 0) throw new NotFoundException(`Shipments not found: ${missing.join(', ')}.`);
    const unavailable = shipments.filter((s) => s.status !== 'created').map((s) => s.id);
    if (unavailable.length > 0) {
      throw new ConflictException({
        code: 'shipments_not_available',
        message: `These shipments are not waiting for a driver: ${unavailable.join(', ')}.`,
        details: { shipmentIds: unavailable },
      });
    }

    const points: StopPoint[] = shipments.map((s) => ({ id: s.id, lat: s.gpsLat, lng: s.gpsLng }));
    const ordered = await this.orderStops(points, dto.start);

    const routeId = await this.prisma.$transaction(async (tx) => {
      const busy = await tx.route.findFirst({
        where: { driverId: dto.driverId, routeDate: dateOnly(dto.routeDate), status: { in: ['planned', 'in_progress'] } },
        select: { id: true },
      });
      if (busy) throw new ConflictException(`This driver already has route ${busy.id} on ${dto.routeDate}.`);

      // The status check inside the update is what makes two admins unable to take the same shipment.
      const claimed = await tx.shipment.updateMany({
        where: { id: { in: dto.shipmentIds }, status: 'created' },
        data: { status: 'assigned' },
      });
      if (claimed.count !== dto.shipmentIds.length) {
        throw new ConflictException({ code: 'shipments_not_available', message: 'Some shipments were taken by someone else. Reload and try again.' });
      }

      const route = await tx.route.create({
        data: {
          driverId: dto.driverId,
          vehicleId: dto.vehicleId,
          routeDate: dateOnly(dto.routeDate),
          stops: { create: ordered.map((p, i) => ({ shipmentId: p.id, stopOrder: i + 1 })) },
        },
      });

      for (const shipment of shipments) {
        const handoverCode = newHandoverCode();
        await tx.shipment.update({ where: { id: shipment.id }, data: { handoverCode } });
        await tx.pickupRequest.update({ where: { id: shipment.requestId }, data: { status: 'scheduled' } });
        await this.notifications.notify(
          shipment.request.scan.userId,
          'Pickup scheduled',
          `A driver will collect your bag ${shipment.qrCode} on ${dto.routeDate}. Give the driver this code when they arrive: ${handoverCode}.`,
          tx,
          shipment.id,
        );
      }
      return route.id;
    });

    for (const shipment of shipments) await this.push.sendToUser(shipment.request.scan.userId, 'Pickup scheduled', shipment.id);
    return this.get(routeId);
  }

  /**
   * Gives a new shipment to the nearest driver without an admin, by the driver's last seen position. Drivers never seen, seen too long ago, or farther than AUTO_ASSIGN_MAX_KM are skipped. A driver with one open route today (planned or already running) gets it as the last stop; a driver with no open route gets a new one. Does nothing when no driver or vehicle is free;
   * the shipment then waits for an admin as before. Never throws, so a request is not lost because of dispatch.
   */
  async autoAssign(shipmentId: number): Promise<void> {
    try {
      const day = dateOnly(todayIn(this.config.get('APP_TIMEZONE', { infer: true })));
      const shipment = await this.prisma.shipment.findUnique({
        where: { id: shipmentId },
        include: { request: { select: { scan: { select: { userId: true } } } } },
      });
      if (!shipment || shipment.status !== 'created') return;

      const drivers = await this.prisma.driver.findMany({
        where: { user: { isActive: true } },
        orderBy: { userId: 'asc' },
        include: { routes: { where: { routeDate: day, status: { in: ['planned', 'in_progress'] } }, include: { stops: { select: { stopOrder: true } } } } },
      });
      const maxM = this.config.get('AUTO_ASSIGN_MAX_KM', { infer: true }) * 1000;
      const freshAfter = Date.now() - this.config.get('AUTO_ASSIGN_POSITION_MAX_HOURS', { infer: true }) * 3_600_000;
      const nearest = nearestWithin(
        drivers.filter((d) => d.routes.length === 1 || (d.routes.length === 0 && d.status === 'available')),
        { lat: shipment.gpsLat, lng: shipment.gpsLng },
        maxM,
        (d) => (d.lastLat !== null && d.lastLng !== null && d.lastSeenAt !== null && d.lastSeenAt.getTime() >= freshAfter ? { lat: d.lastLat, lng: d.lastLng } : null),
      );
      const planned = nearest && nearest.routes.length === 1 ? nearest : undefined;
      const free = nearest && nearest.routes.length === 0 ? nearest : undefined;
      const handoverCode = newHandoverCode();

      await this.prisma.$transaction(async (tx) => {
        let routeId: number;
        let order: number;
        if (planned) {
          routeId = planned.routes[0]!.id;
          order = Math.max(0, ...planned.routes[0]!.stops.map((s) => s.stopOrder)) + 1;
        } else if (free) {
          const vehicle = await tx.vehicle.findFirst({ where: { isActive: true }, orderBy: { id: 'asc' } });
          if (!vehicle) return;
          routeId = (await tx.route.create({ data: { driverId: free.userId, vehicleId: vehicle.id, routeDate: day } })).id;
          order = 1;
        } else {
          return;
        }
        const claimed = await tx.shipment.updateMany({ where: { id: shipmentId, status: 'created' }, data: { status: 'assigned', handoverCode } });
        if (claimed.count !== 1) throw new ConflictException('The shipment was taken by someone else.');
        await tx.routeStop.create({ data: { routeId, shipmentId, stopOrder: order } });
        await tx.pickupRequest.update({ where: { id: shipment.requestId }, data: { status: 'scheduled' } });
        await this.notifications.notify(
          shipment.request.scan.userId,
          'Pickup scheduled',
          `A driver will collect your bag ${shipment.qrCode} today. Give the driver this code when they arrive: ${handoverCode}.`,
          tx,
          shipmentId,
        );
      });
      await this.push.sendToUser(shipment.request.scan.userId, 'Pickup scheduled', shipmentId);
    } catch (error) {
      this.logger.warn(`Auto-assign skipped for shipment ${shipmentId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The driver's position when it is known and recent enough to trust, else null. */
  private freshPosition(d: { lastLat: number | null; lastLng: number | null; lastSeenAt: Date | null }): { lat: number; lng: number } | null {
    const freshAfter = Date.now() - this.config.get('AUTO_ASSIGN_POSITION_MAX_HOURS', { infer: true }) * 3_600_000;
    return d.lastLat !== null && d.lastLng !== null && d.lastSeenAt !== null && d.lastSeenAt.getTime() >= freshAfter ? { lat: d.lastLat, lng: d.lastLng } : null;
  }

  /**
   * Pickups still waiting for a driver, within AUTO_ASSIGN_MAX_KM of this driver's recent position, nearest first.
   * Nothing that identifies the customer is shown before the driver accepts.
   */
  async offersFor(driverUserId: number) {
    const driver = await this.prisma.driver.findUnique({
      where: { userId: driverUserId },
      select: { lastLat: true, lastLng: true, lastSeenAt: true, user: { select: { isActive: true } } },
    });
    if (!driver?.user.isActive) throw new NotFoundException('Driver not found.');
    const here = this.freshPosition(driver);
    if (!here) return { items: [], locationNeeded: true };

    const maxM = this.config.get('AUTO_ASSIGN_MAX_KM', { infer: true }) * 1000;
    const ai = { threshold: this.config.get('AI_CONFIDENCE_THRESHOLD', { infer: true }), capacityKg: this.config.get('AI_BAG_CAPACITY_KG', { infer: true }) };
    const waiting = await this.prisma.shipment.findMany({
      where: { status: 'created' },
      orderBy: { id: 'asc' },
      take: 200,
      select: {
        id: true,
        gpsLat: true,
        gpsLng: true,
        createdAt: true,
        request: { select: { scan: { select: { contentType: true, fillLevel: true, aiFillLevel: true, confidence: true, source: true } } } },
      },
    });
    const items = waiting
      .map((s) => ({ s, meters: distanceMeters(here, { lat: s.gpsLat, lng: s.gpsLng }) }))
      .filter((x) => x.meters <= maxM)
      .sort((a, b) => a.meters - b.meters)
      .slice(0, 20)
      .map(({ s, meters }) => {
        const scan = s.request.scan;
        const fill = effectiveFillLevel(
          { source: scan.source, aiFillLevel: scan.aiFillLevel ?? undefined, confidence: scan.confidence ?? undefined, manualFillLevel: scan.fillLevel ?? undefined },
          ai.threshold,
        );
        return {
          shipmentId: s.id,
          distanceKm: Math.round(meters / 100) / 10,
          material: scan.contentType,
          estimatedKg: fill === null ? null : Math.round(fill * ai.capacityKg * 10) / 10,
          requestedAt: s.createdAt,
        };
      });
    return { items, locationNeeded: false };
  }

  /**
   * A driver takes a waiting pickup. The first to accept gets it (the status check in the update decides), and the
   * customer is told who is coming with the handover code. The pickup is added to the driver's open route today, or a new route.
   */
  async acceptOffer(driverUserId: number, shipmentId: number): Promise<{ shipmentId: number; routeId: number }> {
    const day = dateOnly(todayIn(this.config.get('APP_TIMEZONE', { infer: true })));
    const driver = await this.prisma.driver.findUnique({
      where: { userId: driverUserId },
      include: {
        user: { select: { isActive: true, name: true } },
        routes: { where: { routeDate: day, status: { in: ['planned', 'in_progress'] } }, orderBy: { id: 'asc' }, include: { stops: { select: { stopOrder: true } } } },
      },
    });
    if (!driver?.user.isActive) throw new NotFoundException('Driver not found.');
    const here = this.freshPosition(driver);
    if (!here) throw new ConflictException({ code: 'location_needed', message: 'Turn on your location so we know you are close.' });

    const shipment = await this.prisma.shipment.findUnique({ where: { id: shipmentId }, include: { request: { select: { scan: { select: { userId: true } } } } } });
    if (!shipment || shipment.status !== 'created') {
      throw new ConflictException({ code: 'taken', message: 'Another driver already took this pickup.' });
    }
    const maxM = this.config.get('AUTO_ASSIGN_MAX_KM', { infer: true }) * 1000;
    if (distanceMeters(here, { lat: shipment.gpsLat, lng: shipment.gpsLng }) > maxM) {
      throw new ConflictException({ code: 'too_far', message: 'This pickup is too far from you.' });
    }

    const handoverCode = newHandoverCode();
    const routeId = await this.prisma.$transaction(async (tx) => {
      const open = driver.routes[0];
      let id: number;
      let order: number;
      if (open) {
        id = open.id;
        order = Math.max(0, ...open.stops.map((s) => s.stopOrder)) + 1;
      } else {
        const vehicle = await tx.vehicle.findFirst({ where: { isActive: true }, orderBy: { id: 'asc' } });
        if (!vehicle) throw new UnprocessableEntityException({ code: 'no_vehicle', message: 'No vehicle is free. Ask an admin.' });
        id = (await tx.route.create({ data: { driverId: driverUserId, vehicleId: vehicle.id, routeDate: day } })).id;
        order = 1;
      }
      const claimed = await tx.shipment.updateMany({ where: { id: shipmentId, status: 'created' }, data: { status: 'assigned', handoverCode } });
      if (claimed.count !== 1) throw new ConflictException({ code: 'taken', message: 'Another driver already took this pickup.' });
      await tx.routeStop.create({ data: { routeId: id, shipmentId, stopOrder: order } });
      await tx.pickupRequest.update({ where: { id: shipment.requestId }, data: { status: 'scheduled' } });
      await this.notifications.notify(
        shipment.request.scan.userId,
        'A driver accepted your pickup',
        `${driver.user.name.split(' ')[0]} will collect your bag ${shipment.qrCode} today. Give the driver this code when they arrive: ${handoverCode}.`,
        tx,
        shipmentId,
      );
      return id;
    });
    await this.push.sendToUser(shipment.request.scan.userId, 'Pickup scheduled', shipmentId);
    return { shipmentId, routeId };
  }

  /** Tells the drivers close to a new pickup that it is waiting. Never throws. */
  async notifyNearbyDrivers(shipmentId: number): Promise<void> {
    try {
      const shipment = await this.prisma.shipment.findUnique({ where: { id: shipmentId }, select: { status: true, gpsLat: true, gpsLng: true } });
      if (!shipment || shipment.status !== 'created') return;
      const maxM = this.config.get('AUTO_ASSIGN_MAX_KM', { infer: true }) * 1000;
      const drivers = await this.prisma.driver.findMany({
        where: { user: { isActive: true }, lastSeenAt: { not: null } },
        select: { userId: true, lastLat: true, lastLng: true, lastSeenAt: true },
      });
      for (const d of drivers) {
        const here = this.freshPosition(d);
        if (!here) continue;
        const meters = distanceMeters(here, { lat: shipment.gpsLat, lng: shipment.gpsLng });
        if (meters > maxM) continue;
        await this.notifications.notify(d.userId, 'New pickup near you', `A pickup ${Math.round(meters / 100) / 10} km from you is waiting. Open the app to accept it.`);
      }
    } catch (error) {
      this.logger.warn(`Could not tell nearby drivers about shipment ${shipmentId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** Manual order. The list must contain exactly the shipments already on the route. Planned routes only. */
  async reorder(id: number, dto: ReorderRouteDto): Promise<RouteWithStops> {
    const route = await this.getPlanned(id);
    const current = route.stops.map((s) => s.shipmentId).sort((a, b) => a - b);
    const wanted = [...dto.shipmentIds].sort((a, b) => a - b);
    if (current.length !== wanted.length || current.some((v, i) => v !== wanted[i])) {
      throw new UnprocessableEntityException({ code: 'stops_mismatch', message: 'Send exactly the shipments that are on this route.' });
    }
    await this.prisma.$transaction((tx) => this.renumber(tx, id, dto.shipmentIds));
    return this.get(id);
  }

  /** Takes one shipment off a planned route; it goes back to waiting for a driver. */
  async removeStop(id: number, shipmentId: number): Promise<RouteWithStops | { deleted: true }> {
    const route = await this.getPlanned(id);
    if (!route.stops.some((s) => s.shipmentId === shipmentId)) throw new NotFoundException('That shipment is not on this route.');
    return this.prisma.$transaction(async (tx) => {
      await this.release(tx, [shipmentId]);
      await tx.routeStop.deleteMany({ where: { routeId: id, shipmentId } });
      const left = route.stops.filter((s) => s.shipmentId !== shipmentId).map((s) => s.shipmentId);
      if (left.length === 0) {
        await tx.route.delete({ where: { id } });
        return { deleted: true as const };
      }
      await this.renumber(tx, id, left);
      return tx.route.findUniqueOrThrow({ where: { id }, include: routeInclude });
    });
  }

  /** Cancels a planned route; all its shipments go back to waiting for a driver. */
  async remove(id: number): Promise<void> {
    const route = await this.getPlanned(id);
    await this.prisma.$transaction(async (tx) => {
      await this.release(tx, route.stops.map((s) => s.shipmentId));
      await tx.route.delete({ where: { id } });
    });
  }

  // ---------- helpers ----------

  private async getPlanned(id: number): Promise<RouteWithStops> {
    const route = await this.get(id);
    if (route.status !== 'planned') {
      throw new ConflictException({ code: 'route_not_planned', message: 'Only a route that has not started can be changed.' });
    }
    return route;
  }

  /** Google Routes API when a key is set and a start point is known; otherwise (or on any failure) nearest-neighbour. */
  private async orderStops(points: StopPoint[], start?: { lat: number; lng: number }): Promise<StopPoint[]> {
    const apiKey = this.config.get('GOOGLE_ROUTES_API_KEY', { infer: true });
    if (apiKey && start) {
      try {
        return await orderWithGoogle(apiKey, start, points);
      } catch (e) {
        this.logger.warn(`Routes API unavailable, using nearest-neighbour: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return nearestNeighbourOrder(points, start);
  }

  private async renumber(tx: Prisma.TransactionClient, routeId: number, shipmentIds: number[]): Promise<void> {
    await tx.routeStop.updateMany({ where: { routeId }, data: { stopOrder: { increment: REORDER_OFFSET } } });
    for (const [i, shipmentId] of shipmentIds.entries()) {
      await tx.routeStop.update({ where: { shipmentId }, data: { stopOrder: i + 1 } });
    }
  }

  /** Back to "waiting for a driver": shipment created, request open, handover code cleared. */
  private async release(tx: Prisma.TransactionClient, shipmentIds: number[]): Promise<void> {
    const shipments = await tx.shipment.findMany({
      where: { id: { in: shipmentIds } },
      include: { request: { select: { scan: { select: { userId: true } } } } },
    });
    await tx.shipment.updateMany({ where: { id: { in: shipmentIds } }, data: { status: 'created', handoverCode: null } });
    await tx.pickupRequest.updateMany({ where: { id: { in: shipments.map((s) => s.requestId) } }, data: { status: 'open' } });
    for (const s of shipments) {
      await this.notifications.notify(
        s.request.scan.userId,
        'Pickup rescheduled',
        `Your bag ${s.qrCode} is waiting for a new pickup time. The earlier code no longer works.`,
        tx,
        s.id,
      );
    }
  }
}
