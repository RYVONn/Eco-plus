import { PdfDocument } from '../impact/simple-pdf.js';

export interface ReportPdfInput {
  from: string;
  to: string;
  generatedOn: string;
  overview: {
    shipments: number;
    customers: number;
    totalKg: number;
    kgByMaterial: { material: string; kg: number }[];
  };
  finance: {
    income: number;
    costs: {
      suppliers: number;
      customers: number;
      expenses: number;
      total: number;
    };
    expensesByCategory: { category: string; total: number }[];
    profit: number;
  };
}

const LEFT = 50;
const RIGHT = 545;
const VALUE = 400;
const BOTTOM = 70;
const egp = (n: number) => n.toFixed(2);

/** One A4 report for a range of Cairo days: what was weighed, the money in and out, and the profit. Figures only, no estimates. */
export function buildReportPdf({
  from,
  to,
  generatedOn,
  overview,
  finance,
}: ReportPdfInput): Buffer {
  const doc = new PdfDocument();
  let y = 790;
  const room = () => {
    if (y < BOTTOM) {
      doc.addPage();
      y = 790;
    }
  };
  const title = (value: string, size = 11) => {
    room();
    doc.text(LEFT, y, value, { size, bold: true });
    y -= size + 8;
  };
  const row = (label: string, value: string, bold = false) => {
    room();
    doc.text(LEFT, y, label, { bold });
    doc.text(VALUE, y, value, { bold });
    y -= 16;
  };

  title('EcoPlus - Operations report', 18);
  y -= 6;
  row('Period', `${from} to ${to}`);
  row('Generated on', generatedOn);
  y -= 10;

  title('Operations');
  row('Shipments', String(overview.shipments));
  row('Customers', String(overview.customers));
  row('Weighed and accepted (kg)', overview.totalKg.toFixed(1));
  y -= 10;

  title('Kilograms per material');
  if (overview.kgByMaterial.length === 0)
    row('No accepted material in this period.', '');
  for (const m of overview.kgByMaterial) row(m.material, m.kg.toFixed(1));
  y -= 10;

  title('Money (EGP)');
  row('Income (paid invoices)', egp(finance.income));
  row('Paid to suppliers', egp(finance.costs.suppliers));
  row('Paid to customers', egp(finance.costs.customers));
  row('Operating expenses', egp(finance.costs.expenses));
  doc.rule(LEFT, RIGHT, y + 10);
  row('Total costs', egp(finance.costs.total), true);
  row('Profit', egp(finance.profit), true);
  y -= 10;

  title('Expenses by category');
  if (finance.expensesByCategory.length === 0)
    row('No expenses in this period.', '');
  for (const e of finance.expensesByCategory) row(e.category, egp(e.total));
  return doc.build();
}
