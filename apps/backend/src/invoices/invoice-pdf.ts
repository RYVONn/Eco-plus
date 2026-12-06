import { PdfDocument } from '../impact/simple-pdf.js';

export interface InvoicePdfInput {
  number: string;
  orderId: number;
  factoryName: string;
  issuedAt: Date;
  dueAt: Date;
  status: string;
  total: string;
  paymentMethod: string | null;
  items: {
    material: string;
    grade: string | null;
    quantityKg: string;
    unitPrice: string;
  }[];
}

const LEFT = 50;
const RIGHT = 545;
const day = (d: Date) => d.toISOString().slice(0, 10);
const money = (v: number) => v.toFixed(2);

/** One A4 invoice. The PDF font is plain Helvetica, so text here is English and anything else prints as "?". */
export function buildInvoicePdf(input: InvoicePdfInput): Buffer {
  const doc = new PdfDocument();
  let y = 790;
  const line = (
    value: string,
    opts: { size?: number; bold?: boolean; x?: number; gap?: number } = {},
  ) => {
    const size = opts.size ?? 10;
    doc.text(opts.x ?? LEFT, y, value, { size, bold: opts.bold });
    y -= opts.gap ?? size + 6;
  };

  line('EcoPlus', { size: 20, bold: true, gap: 26 });
  line(`Invoice ${input.number}`, { size: 14, bold: true, gap: 22 });
  line(`Customer: ${input.factoryName}`);
  line(`Order: #${input.orderId}`);
  line(`Issued: ${day(input.issuedAt)}    Due: ${day(input.dueAt)}`);
  line(
    `Status: ${input.status}${input.paymentMethod ? `    Paid by: ${input.paymentMethod}` : ''}`,
    { gap: 20 },
  );

  line('Material', { bold: true, gap: 4 });
  doc.text(300, y, 'Kg', { size: 10, bold: true });
  doc.text(380, y, 'Price/kg', { size: 10, bold: true });
  doc.text(470, y, 'Amount', { size: 10, bold: true });
  y -= 8;
  doc.rule(LEFT, RIGHT, y);
  y -= 16;
  for (const it of input.items) {
    const kg = Number(it.quantityKg);
    const price = Number(it.unitPrice);
    const name = `${it.material}${it.grade ? ` (${it.grade})` : ''}`;
    doc.text(LEFT, y, name.slice(0, 40), { size: 10 });
    doc.text(300, y, kg.toFixed(1), { size: 10 });
    doc.text(380, y, money(price), { size: 10 });
    doc.text(470, y, money(kg * price), { size: 10 });
    y -= 16;
  }
  doc.rule(LEFT, RIGHT, y + 6);
  y -= 8;
  doc.text(380, y, 'Total (EGP)', { size: 12, bold: true });
  doc.text(470, y, money(Number(input.total)), { size: 12, bold: true });
  return doc.build();
}
