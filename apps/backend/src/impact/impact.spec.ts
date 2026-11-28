import { Prisma } from '../generated/prisma/client.js';
import { type WeightRow, computeImpact } from './impact.js';

const D = (v: string) => new Prisma.Decimal(v);
const row = (over: Partial<WeightRow> & Pick<WeightRow, 'materialTypeId' | 'material'>): WeightRow => ({
  weightKg: D('10'),
  co2Factor: null,
  co2Source: null,
  ...over,
});

describe('computeImpact', () => {
  it('multiplies weight by the factor when the factor has a source', () => {
    const impact = computeImpact([row({ materialTypeId: 1, material: 'Paper', weightKg: D('12.5'), co2Factor: D('0.9'), co2Source: 'Example study 2020, table 3' })]);
    expect(impact.byMaterial[0]).toMatchObject({ weightKg: '12.500', co2Factor: '0.9', co2Kg: '11.250', co2Source: 'Example study 2020, table 3' });
    expect(impact.totals).toEqual({ weightKg: '12.500', co2Kg: '11.250', co2Complete: true });
  });

  it('keeps weight only, and never uses the factor, when there is no source', () => {
    const impact = computeImpact([row({ materialTypeId: 1, material: 'Glass', co2Factor: D('0.3'), co2Source: null }), row({ materialTypeId: 2, material: 'Steel', co2Factor: D('0.3'), co2Source: '  ' })]);
    expect(impact.byMaterial.map((m) => m.co2Kg)).toEqual([null, null]);
    expect(impact.byMaterial.map((m) => m.co2Factor)).toEqual([null, null]);
    expect(impact.totals).toEqual({ weightKg: '20.000', co2Kg: null, co2Complete: false });
  });

  it('totals only the materials that have a factor and says the total is partial', () => {
    const impact = computeImpact([
      row({ materialTypeId: 1, material: 'PET plastic', weightKg: D('4'), co2Factor: D('1.5'), co2Source: 'Source A' }),
      row({ materialTypeId: 2, material: 'Glass', weightKg: D('6') }),
    ]);
    expect(impact.totals).toEqual({ weightKg: '10.000', co2Kg: '6.000', co2Complete: false });
  });

  it('adds rows of the same material together and sorts by name', () => {
    const impact = computeImpact([row({ materialTypeId: 2, material: 'Paper', weightKg: D('1.25') }), row({ materialTypeId: 1, material: 'Glass', weightKg: D('2') }), row({ materialTypeId: 2, material: 'Paper', weightKg: D('0.75') })]);
    expect(impact.byMaterial.map((m) => [m.material, m.weightKg])).toEqual([['Glass', '2.000'], ['Paper', '2.000']]);
  });

  it('rounds CO2 half up to three decimals', () => {
    const impact = computeImpact([row({ materialTypeId: 1, material: 'Paper', weightKg: D('0.001'), co2Factor: D('0.5'), co2Source: 'S' })]);
    expect(impact.byMaterial[0].co2Kg).toBe('0.001');
  });

  it('has nothing to report for no weight', () => {
    expect(computeImpact([])).toEqual({ byMaterial: [], totals: { weightKg: '0.000', co2Kg: null, co2Complete: true } });
  });
});
