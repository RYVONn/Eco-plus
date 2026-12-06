import { Injectable } from '@nestjs/common';
import { dateOnly } from '../common/dates.js';
import { type Page, toPage } from '../common/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AdminShiftsDto } from './shifts.schemas.js';

const include = {
  vehicle: { select: { id: true, plate: true, type: true } },
  driver: {
    select: { userId: true, user: { select: { name: true, phone: true } } },
  },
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
          request: {
            select: {
              scan: {
                select: {
                  contentType: true,
                  user: { select: { id: true, name: true, phone: true } },
                },
              },
            },
          },
          weighing: {
            select: {
              actualWeightKg: true,
              accepted: true,
              rejectReason: true,
              weighedAt: true,
              grade: true,
              materialType: { select: { name: true } },
              employee: { select: { user: { select: { name: true } } } },
            },
          },
        },
      },
    },
  },
};

type ShiftRow = Awaited<ReturnType<ShiftsService['fetch']>>[number];

function toView(route: ShiftRow, withDriver: boolean) {
  const stops = route.stops.map((s) => {
    const w = s.shipment.weighing;
    const scan = s.shipment.request.scan;
    return {
      stopOrder: s.stopOrder,
      shipmentId: s.shipment.id,
      qrCode: s.shipment.qrCode,
      lat: s.shipment.gpsLat,
      lng: s.shipment.gpsLng,
      customer: {
        id: scan.user.id,
        name: scan.user.name,
        phone: scan.user.phone,
      },
      material: scan.contentType,
      collectedAt: s.collectedAt,
      proofUrl: s.proofUrl,
      status:
        s.collectedAt === null
          ? ('not_collected' as const)
          : w
            ? w.accepted
              ? ('weighed' as const)
              : ('rejected' as const)
            : ('collected' as const),
      weighing: w
        ? {
            weightKg: Number(w.actualWeightKg),
            accepted: w.accepted,
            rejectReason: w.rejectReason,
            grade: w.grade,
            material: w.materialType?.name ?? null,
            weighedAt: w.weighedAt,
            weighedBy: w.employee.user.name,
          }
        : null,
    };
  });
  const collected = stops.filter((s) => s.collectedAt !== null);
  const durationMinutes =
    route.startedAt && route.finishedAt
      ? Math.round(
          (route.finishedAt.getTime() - route.startedAt.getTime()) / 60_000,
        )
      : null;
  return {
    id: route.id,
    routeDate: route.routeDate,
    status: route.status,
    startedAt: route.startedAt,
    finishedAt: route.finishedAt,
    durationMinutes,
    vehicle: route.vehicle,
    ...(withDriver
      ? {
          driver: {
            id: route.driver.userId,
            name: route.driver.user.name,
            phone: route.driver.user.phone,
          },
        }
      : {}),
    totals: {
      stops: stops.length,
      collected: collected.length,
      notCollected: stops.length - collected.length,
      weighedKg:
        Math.round(
          stops.reduce(
            (sum, s) => sum + (s.weighing?.accepted ? s.weighing.weightKg : 0),
            0,
          ) * 1000,
        ) / 1000,
    },
    stops,
  };
}

/** Shift history: every route a driver started, with when it ran, where it went and what was collected and weighed. */
@Injectable()
export class ShiftsService {
  constructor(private readonly prisma: PrismaService) {}

  fetch(args: {
    driverId?: number;
    from?: string;
    to?: string;
    limit: number;
    cursor?: number;
  }) {
    const { driverId, from, to, limit, cursor } = args;
    return this.prisma.route.findMany({
      where: {
        status: { in: ['in_progress', 'done'] },
        ...(driverId ? { driverId } : {}),
        ...(from || to
          ? {
              routeDate: {
                ...(from ? { gte: dateOnly(from) } : {}),
                ...(to ? { lte: dateOnly(to) } : {}),
              },
            }
          : {}),
      },
      include,
      orderBy: { id: 'desc' },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
  }

  async mine(driverId: number, query: Omit<AdminShiftsDto, 'driverId'>) {
    const page = toPage(await this.fetch({ ...query, driverId }), query.limit);
    return {
      items: page.items.map((r) => toView(r, false)),
      nextCursor: page.nextCursor,
    };
  }

  async all(query: AdminShiftsDto): Promise<Page<ReturnType<typeof toView>>> {
    const page = toPage(await this.fetch(query), query.limit);
    return {
      items: page.items.map((r) => toView(r, true)),
      nextCursor: page.nextCursor,
    };
  }
}
