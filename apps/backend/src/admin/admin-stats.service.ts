import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  OverviewQueryDto,
  ReportQueryDto,
  StatsQueryDto,
} from './admin-stats.schemas.js';

@Injectable()
export class AdminStatsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Reads the two reporting views (see the reporting_views migration). Months are returned oldest first. */
  async monthly({ months }: ReportQueryDto) {
    const since = new Date();
    since.setUTCDate(1);
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCMonth(since.getUTCMonth() - (months - 1));
    const kg = await this.prisma.$queryRaw<
      {
        month: string;
        materialTypeId: number;
        material: string;
        weighings: number;
        kg: string;
      }[]
    >(Prisma.sql`
      SELECT to_char(month, 'YYYY-MM') AS month, "materialTypeId", material, weighings, kg::text AS kg
      FROM report_monthly_material_kg WHERE month >= ${since} ORDER BY month, "materialTypeId"`);
    const outcomes = await this.prisma.$queryRaw<
      { month: string; accepted: number; rejected: number }[]
    >(Prisma.sql`
      SELECT to_char(month, 'YYYY-MM') AS month, accepted, rejected
      FROM report_monthly_weighing_outcomes WHERE month >= ${since} ORDER BY month`);
    return {
      months,
      kgByMaterial: kg.map((r) => ({ ...r, kg: Number(r.kg) })),
      outcomes: outcomes.map((r) => ({
        ...r,
        rejectionRate:
          r.accepted + r.rejected === 0
            ? 0
            : r.rejected / (r.accepted + r.rejected),
      })),
    };
  }

  /** One day or a range (Cairo calendar days, today by default): shipments, customers, kg per material, who worked, money in and a rough profit. */
  async overview({ from, to }: OverviewQueryDto) {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
    }).format(new Date());
    const a = from ?? to ?? today;
    const b = to ?? from ?? today;
    const local = (ref: string) =>
      Prisma.raw(
        `((${ref} AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Cairo')::date`,
      );
    const inRange = (ref: string) =>
      Prisma.sql`${local(ref)} BETWEEN ${a}::date AND ${b}::date`;

    const [shipments, customers, kg, drivers, money, payouts] =
      await Promise.all([
        this.prisma.$queryRaw<{ n: number }[]>(
          Prisma.sql`SELECT count(*)::int AS n FROM shipments WHERE ${inRange('"createdAt"')}`,
        ),
        this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT count(DISTINCT sc."userId")::int AS n FROM shipments s
        JOIN pickup_requests pr ON pr.id = s."requestId" JOIN bag_scans sc ON sc.id = pr."scanId" WHERE ${inRange('s."createdAt"')}`),
        this.prisma.$queryRaw<
          { material: string | null; kg: string }[]
        >(Prisma.sql`
        SELECT m.name AS material, sum(w."actualWeightKg")::text AS kg FROM weighing_records w
        LEFT JOIN material_types m ON m.id = w."materialTypeId" WHERE w.accepted AND ${inRange('w."weighedAt"')} GROUP BY m.name ORDER BY sum(w."actualWeightKg") DESC`),
        this.prisma.$queryRaw<{ n: number }[]>(
          Prisma.sql`SELECT count(DISTINCT "driverId")::int AS n FROM routes WHERE "startedAt" IS NOT NULL AND ${inRange('"startedAt"')}`,
        ),
        this.prisma.$queryRaw<{ total: string | null }[]>(
          Prisma.sql`SELECT sum(total)::text AS total FROM invoices WHERE "paidAt" IS NOT NULL AND ${inRange('"paidAt"')}`,
        ),
        this.prisma.$queryRaw<{ total: string | null }[]>(
          Prisma.sql`SELECT sum(payout)::text AS total FROM weighing_records WHERE "paidAt" IS NOT NULL AND ${inRange('"paidAt"')}`,
        ),
      ]);
    const moneyIn = Number(money[0]?.total ?? 0);
    const moneyOut = Number(payouts[0]?.total ?? 0);
    return {
      from: a,
      to: b,
      shipments: shipments[0]?.n ?? 0,
      customers: customers[0]?.n ?? 0,
      kgByMaterial: kg.map((r) => ({
        material: r.material ?? 'Unknown',
        kg: Number(r.kg),
      })),
      totalKg: kg.reduce((s, r) => s + Number(r.kg), 0),
      driversWorked: drivers[0]?.n ?? 0,
      moneyIn,
      moneyOut,
      profit: Number((moneyIn - moneyOut).toFixed(2)),
    };
  }

  async stats({ days }: StatsQueryDto) {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (days - 1));

    const created = await this.prisma.$queryRaw<
      { day: string; n: number }[]
    >(Prisma.sql`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, count(*)::int AS n
      FROM shipments WHERE "createdAt" >= ${since} GROUP BY 1`);
    const weighed = await this.prisma.$queryRaw<
      { day: string; kg: string; accepted: number; rejected: number }[]
    >(Prisma.sql`
      SELECT to_char(date_trunc('day', "weighedAt"), 'YYYY-MM-DD') AS day,
             coalesce(sum("actualWeightKg") FILTER (WHERE accepted), 0)::text AS kg,
             count(*) FILTER (WHERE accepted)::int AS accepted,
             count(*) FILTER (WHERE NOT accepted)::int AS rejected
      FROM weighing_records WHERE "weighedAt" >= ${since} GROUP BY 1`);

    const createdBy = new Map(created.map((r) => [r.day, r.n]));
    const weighedBy = new Map(weighed.map((r) => [r.day, r]));
    const series = Array.from({ length: days }, (_, i) => {
      const d = new Date(since);
      d.setUTCDate(since.getUTCDate() + i);
      const day = d.toISOString().slice(0, 10);
      const w = weighedBy.get(day);
      return {
        day,
        shipments: createdBy.get(day) ?? 0,
        kg: Number(w?.kg ?? 0),
        accepted: w?.accepted ?? 0,
        rejected: w?.rejected ?? 0,
      };
    });

    const accepted = series.reduce((s, r) => s + r.accepted, 0);
    const rejected = series.reduce((s, r) => s + r.rejected, 0);
    return {
      days,
      totalKg: series.reduce((s, r) => s + r.kg, 0),
      totalShipments: series.reduce((s, r) => s + r.shipments, 0),
      rejectionRate:
        accepted + rejected === 0
          ? 0
          : Number((rejected / (accepted + rejected)).toFixed(3)),
      series,
    };
  }

  /** Where shipments are, for the map: open ones first, capped so the page stays light. */
  async points() {
    const rows = await this.prisma.shipment.findMany({
      select: {
        id: true,
        gpsLat: true,
        gpsLng: true,
        status: true,
        sourceType: true,
      },
      orderBy: { id: 'desc' },
      take: 500,
    });
    return { items: rows };
  }

  /** Kilograms recycled and a rough CO2 estimate. The factor is a placeholder until a real source is chosen. */
  async impact() {
    const grouped = await this.prisma.weighingRecord.groupBy({
      by: ['materialTypeId'],
      where: { accepted: true },
      _sum: { actualWeightKg: true },
    });
    const materials = await this.prisma.materialType.findMany({
      select: { id: true, name: true },
    });
    const nameById = new Map(materials.map((m) => [m.id, m.name]));
    const byMaterial = grouped.map((g) => ({
      materialTypeId: g.materialTypeId,
      material:
        g.materialTypeId === null
          ? 'Unknown'
          : (nameById.get(g.materialTypeId) ?? 'Unknown'),
      kg: Number(g._sum.actualWeightKg ?? 0),
    }));
    const totalKg = byMaterial.reduce((s, r) => s + r.kg, 0);
    const co2KgPerKg = 1.5;
    return {
      totalKg,
      co2KgPerKg,
      co2SavedKg: Number((totalKg * co2KgPerKg).toFixed(1)),
      byMaterial,
    };
  }

  /** Things an admin should look at: shipments that are not moving, cash left unpaid, and codes that could not be emailed. */
  async alerts() {
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const [
      notAssigned,
      notCollected,
      rejectedToday,
      unpaidPayouts,
      codeFailures,
    ] = await Promise.all([
      this.prisma.shipment.count({
        where: { status: 'created', createdAt: { lt: new Date(now - day) } },
      }),
      this.prisma.shipment.count({
        where: {
          status: 'assigned',
          updatedAt: { lt: new Date(now - 2 * day) },
        },
      }),
      this.prisma.weighingRecord.count({
        where: { accepted: false, weighedAt: { gte: new Date(now - day) } },
      }),
      this.prisma.weighingRecord.count({
        where: {
          payout: { not: null },
          paidAt: null,
          weighedAt: { lt: new Date(now - 7 * day) },
        },
      }),
      this.prisma.otpCode.count({
        where: { failedAt: { gte: new Date(now - 60 * 60 * 1000) } },
      }),
    ]);
    const items = [
      { type: 'not_assigned', severity: 'warn', count: notAssigned },
      { type: 'not_collected', severity: 'bad', count: notCollected },
      { type: 'rejected_today', severity: 'info', count: rejectedToday },
      { type: 'unpaid_payouts', severity: 'warn', count: unpaidPayouts },
      { type: 'code_failures', severity: 'bad', count: codeFailures },
    ].filter((a) => a.count > 0);
    return { items };
  }
}
