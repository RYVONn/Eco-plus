import { Prisma } from '../generated/prisma/client.js';

type Money = Prisma.Decimal | null;

export interface ProfitInput {
  shipmentId: number;
  supplierId: number;
  supplierName: string;
  factoryId: number | null;
  /** the pickup date, which decides the report month */
  date: Date;
  status: string;
  payableKg: Prisma.Decimal | null;
  /** invoice total of the sale, null while the shipment is not sold */
  revenue: Money;
  /** amount due to the supplier, null while there is no supplier payment */
  supplierCost: Money;
  /** null when nobody entered a transport cost: it counts as 0 and the row says so */
  transportCost: Money;
}

export interface ProfitRow {
  shipmentId: number;
  supplierId: number;
  supplierName: string;
  factoryId: number | null;
  date: string;
  month: string;
  payableKg: string | null;
  revenue: string;
  supplierCost: string;
  transportCost: string;
  transportCostMissing: boolean;
  profit: string;
  marginPct: string | null;
}

export interface IncompleteRow {
  shipmentId: number;
  supplierId: number;
  supplierName: string;
  date: string;
  status: string;
  missing: ('sale' | 'supplier_cost')[];
}

export interface Totals {
  shipments: number;
  revenue: string;
  supplierCost: string;
  transportCost: string;
  profit: string;
  marginPct: string | null;
}

export interface ProfitReport {
  shipments: ProfitRow[];
  incomplete: IncompleteRow[];
  monthly: (Totals & { month: string })[];
  total: Totals;
}

const ZERO = new Prisma.Decimal(0);
const money = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
const margin = (profit: Prisma.Decimal, revenue: Prisma.Decimal) =>
  revenue.isZero() ? null : profit.mul(100).div(revenue).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);

function totals(rows: { revenue: Prisma.Decimal; supplierCost: Prisma.Decimal; transportCost: Prisma.Decimal }[]): Totals {
  const revenue = rows.reduce((s, r) => s.add(r.revenue), ZERO);
  const supplierCost = rows.reduce((s, r) => s.add(r.supplierCost), ZERO);
  const transportCost = rows.reduce((s, r) => s.add(r.transportCost), ZERO);
  const profit = revenue.sub(supplierCost).sub(transportCost);
  return {
    shipments: rows.length,
    revenue: money(revenue),
    supplierCost: money(supplierCost),
    transportCost: money(transportCost),
    profit: money(profit),
    marginPct: margin(profit, revenue),
  };
}

/**
 * profit = revenue (invoice total) - supplier cost (amount due) - transport cost. A shipment that is not sold, or has no
 * supplier cost yet, is listed as incomplete and is NOT counted in any total. Sums use exact decimals; margin is on the
 * unrounded profit, rounded half up to 2 decimals.
 */
export function computeProfit(inputs: ProfitInput[]): ProfitReport {
  const complete: { input: ProfitInput; revenue: Prisma.Decimal; supplierCost: Prisma.Decimal; transportCost: Prisma.Decimal }[] = [];
  const incomplete: IncompleteRow[] = [];

  for (const input of [...inputs].sort((a, b) => a.date.getTime() - b.date.getTime() || a.shipmentId - b.shipmentId)) {
    if (input.revenue && input.supplierCost) {
      complete.push({ input, revenue: input.revenue, supplierCost: input.supplierCost, transportCost: input.transportCost ?? ZERO });
    } else {
      incomplete.push({
        shipmentId: input.shipmentId,
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        date: input.date.toISOString(),
        status: input.status,
        missing: [...(input.revenue ? [] : (['sale'] as const)), ...(input.supplierCost ? [] : (['supplier_cost'] as const))],
      });
    }
  }

  const shipments = complete.map(({ input, revenue, supplierCost, transportCost }): ProfitRow => {
    const profit = revenue.sub(supplierCost).sub(transportCost);
    return {
      shipmentId: input.shipmentId,
      supplierId: input.supplierId,
      supplierName: input.supplierName,
      factoryId: input.factoryId,
      date: input.date.toISOString(),
      month: input.date.toISOString().slice(0, 7),
      payableKg: input.payableKg?.toString() ?? null,
      revenue: money(revenue),
      supplierCost: money(supplierCost),
      transportCost: money(transportCost),
      transportCostMissing: input.transportCost === null,
      profit: money(profit),
      marginPct: margin(profit, revenue),
    };
  });

  const months = [...new Set(shipments.map((s) => s.month))].sort();
  const monthly = months.map((month) => ({
    month,
    ...totals(complete.filter((c) => c.input.date.toISOString().slice(0, 7) === month)),
  }));

  return { shipments, incomplete, monthly, total: totals(complete) };
}

/** One CSV field: quoted when needed, and a leading = + - @ is neutralised so a spreadsheet does not run it as a formula. */
export function csvField(value: string | number | boolean | null): string {
  if (value === null) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const HEADER = ['row_type', 'month', 'shipment_id', 'date', 'supplier', 'factory_id', 'payable_kg', 'revenue', 'supplier_cost', 'transport_cost', 'profit', 'margin_pct', 'note'];

export function profitToCsv(report: ProfitReport): string {
  const lines: (string | number | boolean | null)[][] = [HEADER];
  for (const s of report.shipments) {
    lines.push(['shipment', s.month, s.shipmentId, s.date.slice(0, 10), s.supplierName, s.factoryId, s.payableKg, s.revenue, s.supplierCost, s.transportCost, s.profit, s.marginPct, s.transportCostMissing ? 'no transport cost entered, counted as 0' : null]);
  }
  for (const i of report.incomplete) {
    lines.push(['incomplete', i.date.slice(0, 7), i.shipmentId, i.date.slice(0, 10), i.supplierName, null, null, null, null, null, null, null, `not counted: missing ${i.missing.join(' and ')}`]);
  }
  for (const m of report.monthly) {
    lines.push(['month_total', m.month, null, null, null, null, null, m.revenue, m.supplierCost, m.transportCost, m.profit, m.marginPct, `shipments: ${m.shipments}`]);
  }
  const t = report.total;
  lines.push(['grand_total', null, null, null, null, null, null, t.revenue, t.supplierCost, t.transportCost, t.profit, t.marginPct, `shipments: ${t.shipments}`]);
  return `${lines.map((l) => l.map(csvField).join(',')).join('\r\n')}\r\n`;
}
