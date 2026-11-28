import { buildStatementPdf, wrap } from './impact-pdf.js';
import type { Impact } from './impact.js';

const impact: Impact = {
  byMaterial: [
    { materialTypeId: 1, material: 'Paper', weightKg: '12.500', co2Factor: '0.9', co2Source: 'Example study 2020, table 3', co2Kg: '11.250' },
    { materialTypeId: 2, material: 'Glass', weightKg: '6.000', co2Factor: null, co2Source: null, co2Kg: null },
  ],
  totals: { weightKg: '18.500', co2Kg: '11.250', co2Complete: false },
};

describe('wrap', () => {
  it('breaks at spaces and never past the limit', () => {
    const lines = wrap('one two three four five six', 10);
    expect(lines).toEqual(['one two', 'three four', 'five six']);
    expect(wrap('', 10)).toEqual([]);
  });
});

describe('buildStatementPdf', () => {
  it('writes a PDF with the period, totals, estimate label, method and sources', () => {
    const pdf = buildStatementPdf({ businessName: 'Corner Cafe', from: '2026-11-01', to: '2026-11-30', generatedOn: '2026-12-01', impact }).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    for (const text of ['Corner Cafe', '2026-11-01 to 2026-11-30', 'ESTIMATE', '12.500', '11.250', 'Method', 'Example study 2020, table 3', 'No cited factor for: Glass', 'covers only the materials']) {
      expect(pdf).toContain(text);
    }
  });

  it('does not print a name it cannot draw', () => {
    const pdf = buildStatementPdf({ businessName: 'مقهى', from: null, to: null, generatedOn: '2026-12-01', impact }).toString('latin1');
    expect(pdf).toContain('(Business account)');
    expect(pdf).not.toContain('(???');
  });

  it('says so when the period is empty, and starts a second page when it runs out of room', () => {
    const empty = buildStatementPdf({ businessName: 'X', from: null, to: null, generatedOn: '2026-12-01', impact: { byMaterial: [], totals: { weightKg: '0.000', co2Kg: null, co2Complete: true } } }).toString('latin1');
    expect(empty).toContain('No accepted material in this period.');
    expect(empty).toContain('No material in this statement has a cited factor yet');

    const many: Impact = {
      byMaterial: Array.from({ length: 60 }, (_, i) => ({ materialTypeId: i, material: `Material ${i}`, weightKg: '1.000', co2Factor: null, co2Source: null, co2Kg: null })),
      totals: { weightKg: '60.000', co2Kg: null, co2Complete: false },
    };
    expect(buildStatementPdf({ businessName: 'X', from: null, to: null, generatedOn: '2026-12-01', impact: many }).toString('latin1')).toContain('/Count 2');
  });
});
