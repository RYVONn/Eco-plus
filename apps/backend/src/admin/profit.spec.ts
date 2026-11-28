import { Prisma } from '../generated/prisma/client.js';
import { type ProfitInput, computeProfit, csvField, profitToCsv } from './profit.js';

const D = (v: string | number) => new Prisma.Decimal(v);
const shipment = (over: Partial<ProfitInput> = {}): ProfitInput => ({
  shipmentId: 1,
  supplierId: 10,
  supplierName: 'Defacto',
  factoryId: 3,
  date: new Date('2027-03-10T08:00:00Z'),
  status: 'weighed_at_factory',
  payableKg: D(5000),
  revenue: D('37125.00'),
  supplierCost: D('30000.00'),
  transportCost: D('600.00'),
  ...over,
});

describe('computeProfit', () => {
  it('worked example: 5000 kg bought at 6.00, 4950 kg sold at 7.50, transport 600', () => {
    const r = computeProfit([shipment()]);
    expect(r.shipments).toHaveLength(1);
    expect(r.shipments[0]).toMatchObject({ revenue: '37125.00', supplierCost: '30000.00', transportCost: '600.00', profit: '6525.00', marginPct: '17.58', month: '2027-03' });
    expect(r.total).toEqual({ shipments: 1, revenue: '37125.00', supplierCost: '30000.00', transportCost: '600.00', profit: '6525.00', marginPct: '17.58' });
    expect(r.incomplete).toEqual([]);
  });

  it('lists unsold or uncosted shipments as incomplete and counts none of their numbers', () => {
    const r = computeProfit([
      shipment({ shipmentId: 1 }),
      shipment({ shipmentId: 2, revenue: null }),
      shipment({ shipmentId: 3, supplierCost: null }),
      shipment({ shipmentId: 4, revenue: null, supplierCost: null }),
    ]);
    expect(r.incomplete.map((i) => [i.shipmentId, i.missing])).toEqual([
      [2, ['sale']],
      [3, ['supplier_cost']],
      [4, ['sale', 'supplier_cost']],
    ]);
    expect(r.total.shipments).toBe(1);
    expect(r.total.profit).toBe('6525.00');
  });

  it('groups by month and the grand total is the sum of the months', () => {
    const r = computeProfit([
      shipment({ shipmentId: 1, date: new Date('2027-03-10T00:00:00Z') }),
      shipment({ shipmentId: 2, date: new Date('2027-03-25T00:00:00Z'), revenue: D('1000'), supplierCost: D('400'), transportCost: D('100') }),
      shipment({ shipmentId: 3, date: new Date('2027-04-02T00:00:00Z'), revenue: D('2000'), supplierCost: D('2500'), transportCost: D('0') }),
    ]);
    expect(r.monthly.map((m) => [m.month, m.shipments, m.profit])).toEqual([
      ['2027-03', 2, '7025.00'],
      ['2027-04', 1, '-500.00'],
    ]);
    expect(r.total.profit).toBe('6525.00');
    expect(r.total.revenue).toBe('40125.00');
    expect(r.monthly[1]!.marginPct).toBe('-25.00');
  });

  it('a missing transport cost counts as 0 and the row says so', () => {
    const r = computeProfit([shipment({ transportCost: null })]);
    expect(r.shipments[0]).toMatchObject({ transportCost: '0.00', transportCostMissing: true, profit: '7125.00' });
  });

  it('zero revenue has no margin instead of dividing by zero', () => {
    const r = computeProfit([shipment({ revenue: D(0), supplierCost: D(10), transportCost: D(0) })]);
    expect(r.shipments[0]).toMatchObject({ profit: '-10.00', marginPct: null });
  });

  it('rounds the margin half up on the exact profit', () => {
    // profit 1 on revenue 8 = 12.5 %, profit 1 on revenue 16 = 6.25 % -> 6.25
    expect(computeProfit([shipment({ revenue: D(8), supplierCost: D(7), transportCost: D(0) })]).total.marginPct).toBe('12.50');
    expect(computeProfit([shipment({ revenue: D('0.07'), supplierCost: D('0.04'), transportCost: D(0) })]).total.marginPct).toBe('42.86');
  });

  it('an empty report is all zeros', () => {
    const r = computeProfit([]);
    expect(r.total).toEqual({ shipments: 0, revenue: '0.00', supplierCost: '0.00', transportCost: '0.00', profit: '0.00', marginPct: null });
    expect(r.monthly).toEqual([]);
  });

  it('adds decimals exactly (no 0.1 + 0.2 drift)', () => {
    const r = computeProfit([
      shipment({ shipmentId: 1, revenue: D('0.10'), supplierCost: D('0'), transportCost: D('0') }),
      shipment({ shipmentId: 2, revenue: D('0.20'), supplierCost: D('0'), transportCost: D('0') }),
    ]);
    expect(r.total.revenue).toBe('0.30');
  });
});

describe('CSV', () => {
  it('quotes fields with commas, quotes and line breaks', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('two\nlines')).toBe('"two\nlines"');
    expect(csvField(null)).toBe('');
    expect(csvField(12)).toBe('12');
  });

  it('neutralises a leading formula character but keeps negative numbers', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+1')).toBe("'+1");
    expect(csvField('@sum')).toBe("'@sum");
    expect(csvField('-500.00')).toBe('-500.00');
  });

  it('has a header, one row per shipment, the incomplete ones, month totals and a grand total', () => {
    const csv = profitToCsv(computeProfit([shipment(), shipment({ shipmentId: 2, revenue: null, supplierName: 'Acme, Ltd' })]));
    const lines = csv.trimEnd().split('\r\n');
    expect(lines[0]).toBe('row_type,month,shipment_id,date,supplier,factory_id,payable_kg,revenue,supplier_cost,transport_cost,profit,margin_pct,note');
    expect(lines[1]).toBe('shipment,2027-03,1,2027-03-10,Defacto,3,5000,37125.00,30000.00,600.00,6525.00,17.58,');
    expect(lines[2]).toBe('incomplete,2027-03,2,2027-03-10,"Acme, Ltd",,,,,,,,not counted: missing sale');
    expect(lines[3]).toBe('month_total,2027-03,,,,,,37125.00,30000.00,600.00,6525.00,17.58,shipments: 1');
    expect(lines[4]).toBe('grand_total,,,,,,,37125.00,30000.00,600.00,6525.00,17.58,shipments: 1');
  });
});
