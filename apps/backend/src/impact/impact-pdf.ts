import type { Impact } from './impact.js';
import { PdfDocument } from './simple-pdf.js';

export interface StatementInput {
  businessName: string;
  from: string | null;
  to: string | null;
  generatedOn: string;
  impact: Impact;
}

const LEFT = 50;
const RIGHT = 545;
const COLUMNS = { weight: 270, factor: 360, co2: 470 };
const BOTTOM = 70;

const METHOD =
  'Weight is what the EcoPlus scale recorded for accepted material (for contract supply, the weight agreed on the signed weigh slips). ' +
  'The CO2 figure is an estimate: weight x the factor for that material. A material without a cited factor is shown with weight only and is left out of the CO2 total.';

/** Breaks text into lines of at most `max` characters, at spaces. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > max) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** One A4 statement for a business: period, kg and estimated CO2 per material, totals, the method and the sources. */
export function buildStatementPdf({ businessName, from, to, generatedOn, impact }: StatementInput): Buffer {
  const doc = new PdfDocument();
  let y = 790;
  const line = (value: string, opts: { size?: number; bold?: boolean; x?: number; gap?: number } = {}) => {
    const size = opts.size ?? 10;
    if (y < BOTTOM) {
      doc.addPage();
      y = 790;
    }
    doc.text(opts.x ?? LEFT, y, value, { size, bold: opts.bold });
    y -= opts.gap ?? size + 6;
  };

  line('EcoPlus - Recycling impact statement', { size: 18, bold: true, gap: 28 });
  line(/[^\x20-\x7E]/.test(businessName) ? 'Business account' : businessName, { size: 12, bold: true });
  line(`Period: ${from ?? 'start'} to ${to ?? 'today'}`);
  line(`Generated on ${generatedOn}`, { gap: 22 });

  line('ESTIMATE: CO2 figures below are estimates, not measurements.', { bold: true, gap: 20 });

  doc.text(LEFT, y, 'Material', { bold: true });
  doc.text(COLUMNS.weight, y, 'Weight (kg)', { bold: true });
  doc.text(COLUMNS.factor, y, 'Factor (kg CO2/kg)', { bold: true });
  doc.text(COLUMNS.co2, y, 'CO2 est. (kg)', { bold: true });
  y -= 6;
  doc.rule(LEFT, RIGHT, y);
  y -= 16;

  if (impact.byMaterial.length === 0) line('No accepted material in this period.');
  for (const m of impact.byMaterial) {
    if (y < BOTTOM) {
      doc.addPage();
      y = 790;
    }
    doc.text(LEFT, y, m.material);
    doc.text(COLUMNS.weight, y, m.weightKg);
    doc.text(COLUMNS.factor, y, m.co2Factor ?? 'n/a');
    doc.text(COLUMNS.co2, y, m.co2Kg ?? 'n/a');
    y -= 16;
  }

  doc.rule(LEFT, RIGHT, y + 8);
  y -= 4;
  doc.text(LEFT, y, 'Total', { bold: true });
  doc.text(COLUMNS.weight, y, impact.totals.weightKg, { bold: true });
  doc.text(COLUMNS.co2, y, impact.totals.co2Kg ?? 'n/a', { bold: true });
  y -= 18;
  if (!impact.totals.co2Complete && impact.totals.co2Kg !== null) line('The CO2 total covers only the materials that have a cited factor.', { size: 9, gap: 20 });

  line('Method', { bold: true, size: 11 });
  for (const text of wrap(METHOD, 100)) line(text, { size: 9, gap: 13 });
  y -= 8;

  line('Sources of the CO2 factors', { bold: true, size: 11 });
  const sourced = impact.byMaterial.filter((m) => m.co2Source);
  if (sourced.length === 0) line('No material in this statement has a cited factor yet, so no CO2 estimate is given.', { size: 9, gap: 13 });
  for (const m of sourced) for (const text of wrap(`${m.material}: ${m.co2Source}`, 100)) line(text, { size: 9, gap: 13 });
  const missing = impact.byMaterial.filter((m) => !m.co2Source).map((m) => m.material);
  if (missing.length > 0) for (const text of wrap(`No cited factor for: ${missing.join(', ')}.`, 100)) line(text, { size: 9, gap: 13 });

  return doc.build();
}
