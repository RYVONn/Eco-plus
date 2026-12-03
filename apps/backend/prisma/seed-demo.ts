/**
 * Demo data: named accounts for every role plus a large, consistent history (citizens, businesses, drivers, employees,
 * scans, pickups, weighings, batches, points ledger, notifications).
 *
 * Points follow the real rule (weight x material factor x level multiplier), added in date order, so levels and
 * totals match what weighing would have produced. points_ledger is append-only, so this data cannot be undone
 * with a delete: run it on a throwaway database or a Neon branch unless you want it kept.
 *
 * Run: DEMO_PASSWORD='...' DEMO_CONFIRM=yes DATABASE_URL=... npm run db:seed-demo   (run db:seed-ref first)
 * Safe to run twice: demo accounts are matched by email and the bulk history is skipped when it already exists.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, type Role } from '../src/generated/prisma/client.js';
import { calculatePoints, levelForPoints } from '../src/points/points.js';
import { generateQrCode } from '../src/shipments/qr.js';

const password = process.env.DEMO_PASSWORD;
if (process.env.DEMO_CONFIRM !== 'yes') throw new Error('Set DEMO_CONFIRM=yes to add demo data.');
if (!password || password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new Error('DEMO_PASSWORD needs 8+ characters with a letter and a number.');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

let seed = 20261203;
function rnd(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}
const between = (a: number, b: number) => a + rnd() * (b - a);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);

const FIRST = ['Ahmed', 'Mohamed', 'Mahmoud', 'Omar', 'Youssef', 'Karim', 'Hassan', 'Ali', 'Mostafa', 'Khaled', 'Tarek', 'Sara', 'Nour', 'Mariam', 'Salma', 'Hana', 'Yasmin', 'Laila', 'Dina', 'Rania', 'Aya', 'Mona', 'Nada', 'Farida', 'Jana'];
const LAST = ['Hassan', 'Ibrahim', 'Mansour', 'Saleh', 'Farouk', 'Nasser', 'Abdelrahman', 'Samir', 'Fathy', 'Gamal', 'Zaki', 'Adel', 'Shawky', 'Rizk', 'Helmy', 'Soliman', 'Badr', 'Lotfy'];
const SHOPS = ['Cafe', 'Coffee House', 'Bistro', 'Bakery', 'Restaurant', 'Hotel', 'Juice Bar', 'Roastery'];
const AREAS = ['Nasr City', 'Maadi', 'Heliopolis', 'Dokki', 'Zamalek', 'New Cairo', 'Ismailia', 'Giza'];
const STAMP_MATERIALS = ['PET plastic', 'HDPE plastic', 'Cardboard', 'Paper', 'Glass', 'Aluminium', 'Steel'];
const CONTENT: Record<string, string> = { 'PET plastic': 'plastic', 'HDPE plastic': 'plastic', Cardboard: 'cardboard', Paper: 'paper', Glass: 'glass', Aluminium: 'metal', Steel: 'metal' };

type Plan = { email: string; name: string; phone: string; role: Role; extra?: string };

const NAMED: Plan[] = [
  { email: 'demo.citizen@demo.ecoplus.test', name: 'Sara Hassan', phone: '+201900000001', role: 'citizen' },
  { email: 'demo.cafe@demo.ecoplus.test', name: 'Bleu Cafe', phone: '+201900000002', role: 'business' },
  { email: 'demo.driver@demo.ecoplus.test', name: 'Karim Driver', phone: '+201900000003', role: 'driver' },
  { email: 'demo.employee@demo.ecoplus.test', name: 'Mona Employee', phone: '+201900000004', role: 'employee' },
  { email: 'demo.admin@demo.ecoplus.test', name: 'Demo Admin', phone: '+201900000006', role: 'admin' },
  { email: 'demo.factory@demo.ecoplus.test', name: 'Nile Plastics Buyer', phone: '+201900000005', role: 'factory', extra: 'Nile Plastics' },
];

async function main() {
  const passwordHash = await bcrypt.hash(password!, 10);
  const levels = await prisma.level.findMany();
  const materials = await prisma.materialType.findMany();
  const warehouse = await prisma.warehouse.findFirst({ where: { name: 'Main warehouse' } });
  if (levels.length === 0 || materials.length === 0 || !warehouse) throw new Error('Run db:seed-ref first.');
  const bronze = levelForPoints(0, levels);
  const mat = (name: string) => materials.find((m) => m.name === name)!;

  const factoryIds = new Map<string, number>();
  async function factoryId(name: string) {
    const known = factoryIds.get(name);
    if (known) return known;
    const f = (await prisma.factory.findFirst({ where: { name } })) ?? (await prisma.factory.create({ data: { name, contact: `${name.toLowerCase().replace(/\s+/g, '.')}@demo.ecoplus.test`, address: pick(AREAS) } }));
    factoryIds.set(name, f.id);
    return f.id;
  }

  async function ensureUser(p: Plan) {
    const existing = await prisma.user.findUnique({ where: { email: p.email } });
    if (existing) return { id: existing.id, fresh: false };
    const phoneTaken = await prisma.user.findUnique({ where: { phone: p.phone } });
    const user = await prisma.user.create({
      data: { name: p.name, email: p.email, phone: phoneTaken ? null : p.phone, role: p.role, passwordHash, factoryId: p.role === 'factory' ? await factoryId(p.extra ?? `${p.name} Factory`) : null },
    });
    if (p.role === 'citizen') await prisma.citizenProfile.create({ data: { userId: user.id, levelId: bronze.id, address: `${Math.floor(between(1, 90))} ${pick(AREAS)}`, lat: between(29.95, 30.12), lng: between(31.2, 31.45) } });
    if (p.role === 'business') await prisma.businessProfile.create({ data: { userId: user.id, businessName: p.name, businessType: /Hotel/.test(p.name) ? 'hotel' : /Restaurant/.test(p.name) ? 'restaurant' : 'cafe', commercialRegNo: `CR-${Math.floor(between(100000, 999999))}`, lat: between(29.95, 30.12), lng: between(31.2, 31.45) } });
    if (p.role === 'driver') await prisma.driver.create({ data: { userId: user.id, licenseNo: `LIC-${Math.floor(between(100000, 999999))}` } });
    if (p.role === 'employee') await prisma.employee.create({ data: { userId: user.id, warehouseId: warehouse!.id, position: 'Weighing clerk' } });
    return { id: user.id, fresh: true };
  }

  const named = new Map<Role, number>();
  for (const p of NAMED) named.set(p.role, (await ensureUser(p)).id);

  const vehicle = (await prisma.vehicle.findFirst()) ?? (await prisma.vehicle.create({ data: { plate: 'DEMO-100', type: 'pickup truck', capacityKg: 1000 } }));

  /** One pickup on the road for this customer, so the live tracking screen has something to show. Safe to repeat. */
  async function ensureLive(customerId: number, driverId: number, material: string) {
    const today = new Date(new Date().toISOString().slice(0, 10));
    let shipment = await prisma.shipment.findFirst({ where: { status: 'assigned', request: { scan: { userId: customerId } } }, include: { stop: true } });
    if (!shipment) {
      const lat = between(30.03, 30.08);
      const lng = between(31.2, 31.3);
      const scan = await prisma.bagScan.create({ data: { userId: customerId, contentType: CONTENT[material]!, fillLevel: 0.8, contamination: 0.05, confidence: 0.9, source: 'ai', lat, lng } });
      const request = await prisma.pickupRequest.create({ data: { scanId: scan.id, decision: 'ready', status: 'scheduled', reward: 'points', createdById: customerId } });
      shipment = await prisma.shipment.create({ data: { requestId: request.id, qrCode: generateQrCode(), gpsLat: lat, gpsLng: lng, sourceType: customerId === named.get('business') ? 'business' : 'household', status: 'assigned', handoverCode: String(Math.floor(between(1000, 9999))) }, include: { stop: true } });
    }
    const route = (await prisma.route.findFirst({ where: { driverId, routeDate: today, status: 'in_progress' } })) ?? (await prisma.route.create({ data: { driverId, vehicleId: vehicle.id, routeDate: today, status: 'in_progress' } }));
    if (!shipment.stop) await prisma.routeStop.create({ data: { routeId: route.id, shipmentId: shipment.id, stopOrder: (await prisma.routeStop.count({ where: { routeId: route.id } })) + 1 } });
    await prisma.driver.update({ where: { userId: driverId }, data: { status: 'on_route', lastLat: shipment.gpsLat + 0.02, lastLng: shipment.gpsLng - 0.026, lastSeenAt: new Date() } });
  }
  await ensureLive(named.get('citizen')!, named.get('driver')!, 'PET plastic');
  await ensureLive(named.get('business')!, named.get('driver')!, 'Cardboard');

  const alreadyBulk = (await prisma.user.count({ where: { email: { startsWith: 'bulk.' } } })) > 0;
  if (alreadyBulk) {
    console.log('Bulk demo history already exists. Named accounts are ready.');
    return;
  }

  const phoneBase = 1_910_000_000;
  const citizens: number[] = [named.get('citizen')!];
  const businesses: number[] = [named.get('business')!];
  const drivers: number[] = [named.get('driver')!];
  const employees: number[] = [named.get('employee')!];
  let n = 0;
  const mk = async (role: Role, name: string, bucket: number[]) => {
    n += 1;
    const u = await ensureUser({ email: `bulk.${role}.${n}@demo.ecoplus.test`, name, phone: `+20${phoneBase + n}`, role });
    bucket.push(u.id);
  };
  for (let i = 0; i < 140; i++) await mk('citizen', `${pick(FIRST)} ${pick(LAST)}`, citizens);
  for (let i = 0; i < 22; i++) await mk('business', `${pick(LAST)} ${pick(SHOPS)} ${pick(AREAS)}`, businesses);
  for (let i = 0; i < 5; i++) await mk('driver', `${pick(FIRST)} ${pick(LAST)}`, drivers);
  for (let i = 0; i < 3; i++) await mk('employee', `${pick(FIRST)} ${pick(LAST)}`, employees);
  for (const f of ['Delta Recycling', 'Canal Paper Mills']) await ensureUser({ email: `bulk.factory.${f.split(' ')[0]!.toLowerCase()}@demo.ecoplus.test`, name: `${f} Buyer`, phone: `+20${phoneBase + 900 + factoryIds.size}`, role: 'factory', extra: f });

  // Events per customer in date order, so the level (and so the multiplier) grows the way it would in real use.
  type Ev = { userId: number; business: boolean; when: Date; material: string; kg: number; status: 'weighed' | 'rejected' | 'collected' | 'assigned' | 'created' };
  const events: Ev[] = [];
  const mine = (id: number) => id === named.get('citizen') || id === named.get('business');
  for (const userId of [...citizens, ...businesses]) {
    const business = businesses.includes(userId);
    const count = mine(userId) ? 40 : business ? Math.floor(between(6, 26)) : Math.floor(between(1, 22));
    for (let i = 0; i < count; i++) {
      const roll = rnd();
      const age = between(0, 90);
      const status: Ev['status'] = age < 3 && roll < 0.5 ? pick(['created', 'assigned', 'collected'] as const) : roll < 0.06 ? 'rejected' : 'weighed';
      const material = business ? pick(['PET plastic', 'Cardboard', 'Glass', 'Aluminium', 'Paper']) : pick(STAMP_MATERIALS);
      events.push({ userId, business, when: daysAgo(age), material, kg: Number((business ? between(8, 70) : between(0.6, 7)).toFixed(2)), status });
    }
  }
  events.sort((a, b) => a.when.getTime() - b.when.getTime());

  const totals = new Map<number, { points: number; levelId: number; multiplier: Prisma.Decimal }>();
  for (const id of citizens) totals.set(id, { points: 0, levelId: bronze.id, multiplier: bronze.multiplier });
  const batches = new Map<string, number>();
  const todays: number[] = [];
  let weighed = 0;

  for (const ev of events) {
    const m = mat(ev.material);
    const scan = await prisma.bagScan.create({
      data: { userId: ev.userId, contentType: CONTENT[ev.material]!, fillLevel: Number(between(0.6, 1).toFixed(2)), contamination: Number(between(0, 0.25).toFixed(2)), confidence: Number(between(0.7, 0.97).toFixed(2)), source: 'ai', lat: between(29.95, 30.12), lng: between(31.2, 31.45), scannedAt: ev.when },
    });
    const cash = ev.business && rnd() < 0.5;
    const request = await prisma.pickupRequest.create({
      data: { scanId: scan.id, decision: 'ready', status: ev.status === 'created' ? 'open' : ev.status === 'assigned' ? 'scheduled' : 'collected', reward: cash ? 'cash' : 'points', createdById: ev.userId, requestedAt: ev.when },
    });
    const shipment = await prisma.shipment.create({
      data: { requestId: request.id, qrCode: generateQrCode(), gpsLat: between(29.95, 30.12), gpsLng: between(31.2, 31.45), sourceType: ev.business ? 'business' : 'household', status: ev.status, handoverCode: ev.status === 'assigned' || ev.status === 'collected' ? String(Math.floor(between(1000, 9999))) : null, createdAt: ev.when, updatedAt: ev.when },
    });
    if (ev.status === 'assigned' || ev.status === 'collected') todays.push(shipment.id);
    if (ev.status !== 'weighed' && ev.status !== 'rejected') continue;

    const weigherId = pick(employees);
    const weighedAt = new Date(ev.when.getTime() + 6 * 3_600_000);
    if (ev.status === 'rejected') {
      await prisma.weighingRecord.create({ data: { shipmentId: shipment.id, employeeId: weigherId, materialTypeId: m.id, actualWeightKg: ev.kg, accepted: false, rejectReason: pick(['Too much food waste', 'Wet cardboard', 'Mixed materials']), weighedAt } });
      await prisma.notification.create({ data: { userId: ev.userId, title: 'Bag could not be accepted', body: `Your bag ${shipment.qrCode} was not accepted. No points were added.`, sentAt: weighedAt, isRead: rnd() < 0.7 } });
      continue;
    }

    const key = m.id;
    let batchId = batches.get(String(key));
    if (batchId) await prisma.batch.update({ where: { id: batchId }, data: { weightKg: { increment: ev.kg } } });
    else {
      batchId = (await prisma.batch.create({ data: { warehouseId: warehouse.id, materialTypeId: m.id, weightKg: ev.kg, grade: 'A', createdAt: ev.when } })).id;
      batches.set(String(key), batchId);
    }
    const payout = cash ? new Prisma.Decimal(ev.kg).mul(m.pricePerKg).toDecimalPlaces(2) : null;
    const w = await prisma.weighingRecord.create({ data: { shipmentId: shipment.id, employeeId: weigherId, materialTypeId: m.id, batchId, actualWeightKg: ev.kg, grade: 'A', accepted: true, payout, paidAt: payout && rnd() < 0.6 ? weighedAt : null, weighedAt } });
    weighed += 1;

    let earned = 0;
    const t = totals.get(ev.userId);
    if (t && !cash) {
      earned = calculatePoints(ev.kg, m.pointFactor, t.multiplier);
      if (earned > 0) {
        await prisma.pointsLedger.create({ data: { userId: ev.userId, weighingId: w.id, points: earned, reason: 'earned', createdAt: weighedAt } });
        t.points += earned;
        const target = levelForPoints(t.points, levels);
        t.levelId = target.id;
        t.multiplier = target.multiplier;
      }
    }
    await prisma.notification.create({
      data: { userId: ev.userId, title: 'Bag weighed', body: `Your bag ${shipment.qrCode} weighed ${ev.kg} kg (${m.name}).${payout ? ` Payout due: ${payout} EGP.` : earned > 0 ? ` You earned ${earned} points.` : ''}`, sentAt: weighedAt, isRead: rnd() < 0.6, shipmentId: shipment.id },
    });
  }

  for (const [userId, t] of totals) await prisma.citizenProfile.update({ where: { userId }, data: { totalPoints: t.points, levelId: t.levelId } });

  // Today's route for each driver with the pickups still on the road.
  const perDriver = Math.ceil(todays.length / drivers.length);
  for (let i = 0; i < drivers.length; i++) {
    const slice = todays.slice(i * perDriver, (i + 1) * perDriver);
    if (slice.length === 0) continue;
    const route = await prisma.route.create({ data: { driverId: drivers[i]!, vehicleId: vehicle.id, routeDate: new Date(), status: 'in_progress' } });
    for (const [k, shipmentId] of slice.entries()) await prisma.routeStop.create({ data: { routeId: route.id, shipmentId, stopOrder: k + 1 } });
  }

  const top = await prisma.citizenProfile.findMany({ orderBy: { totalPoints: 'desc' }, take: 3, include: { user: { select: { name: true } }, level: { select: { name: true } } } });
  console.log('Demo data ready: %d citizens, %d businesses, %d drivers, %d employees, %d shipments (%d weighed).', citizens.length, businesses.length, drivers.length, employees.length, events.length, weighed);
  console.log('Top citizens:', top.map((c) => `${c.user.name} ${c.totalPoints} (${c.level.name})`).join(', '));
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
