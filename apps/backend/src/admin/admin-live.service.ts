import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { governorateOf } from './governorate.js';
import type { OverviewQueryDto } from './admin-stats.schemas.js';

@Injectable()
export class AdminLiveService {
  constructor(private readonly prisma: PrismaService) {}

  /** Drivers on a route right now: where they are, where they are heading and what is on board. */
  async live() {
    const routes = await this.prisma.route.findMany({
      where: { status: 'in_progress' },
      include: {
        vehicle: { select: { plate: true } },
        driver: {
          select: {
            lastLat: true,
            lastLng: true,
            lastSeenAt: true,
            user: { select: { name: true } },
          },
        },
        stops: {
          orderBy: { stopOrder: 'asc' },
          include: {
            shipment: {
              select: {
                id: true,
                gpsLat: true,
                gpsLng: true,
                weighing: { select: { actualWeightKg: true } },
                request: {
                  select: {
                    scan: {
                      select: {
                        contentType: true,
                        user: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    return {
      items: routes.map((r) => {
        const next = r.stops.find((s) => s.collectedAt === null);
        const collected = r.stops.filter((s) => s.collectedAt !== null);
        const position =
          r.driver.lastLat !== null && r.driver.lastLng !== null
            ? { lat: r.driver.lastLat, lng: r.driver.lastLng }
            : null;
        return {
          routeId: r.id,
          driver: r.driver.user.name,
          plate: r.vehicle.plate,
          lastSeenAt: r.driver.lastSeenAt,
          position,
          governorate: position
            ? governorateOf(position.lat, position.lng)
            : null,
          stops: r.stops.length,
          collected: collected.length,
          cargoContents: [
            ...new Set(
              collected
                .map((s) => s.shipment.request.scan.contentType)
                .filter((c): c is string => !!c),
            ),
          ],
          next: next
            ? {
                lat: next.shipment.gpsLat,
                lng: next.shipment.gpsLng,
                governorate: governorateOf(
                  next.shipment.gpsLat,
                  next.shipment.gpsLng,
                ),
                customer: next.shipment.request.scan.user.name,
                content: next.shipment.request.scan.contentType,
              }
            : null,
        };
      }),
    };
  }

  /** Pickups created on the chosen Cairo days (today by default): customer, QR, driver, category, kg and status. */
  async pickups({ from, to }: OverviewQueryDto) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());
    const a = from ?? to ?? today;
    const b = to ?? from ?? today;
    const rows = await this.prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
      SELECT id FROM shipments
      WHERE (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo')::date BETWEEN ${a}::date AND ${b}::date
      ORDER BY id DESC LIMIT 200`);
    const shipments = await this.prisma.shipment.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      orderBy: { id: 'desc' },
      include: {
        weighing: {
          select: {
            actualWeightKg: true,
            materialType: { select: { name: true } },
          },
        },
        request: {
          select: {
            scan: {
              select: { contentType: true, user: { select: { name: true } } },
            },
          },
        },
        stop: {
          select: {
            route: {
              select: {
                driver: { select: { user: { select: { name: true } } } },
              },
            },
          },
        },
      },
    });
    return {
      from: a,
      to: b,
      items: shipments.map((s) => ({
        id: s.id,
        qrCode: s.qrCode,
        status: s.status,
        sourceType: s.sourceType,
        createdAt: s.createdAt,
        customer: s.request.scan.user.name,
        driver: s.stop?.route.driver.user.name ?? null,
        category: s.weighing?.materialType?.name ?? s.request.scan.contentType,
        kg: s.weighing ? Number(s.weighing.actualWeightKg) : null,
        governorate: governorateOf(s.gpsLat, s.gpsLng),
      })),
    };
  }
}
