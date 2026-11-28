import { PdfDocument, pdfText } from './simple-pdf.js';

describe('pdfText', () => {
  it('escapes the characters PDF treats specially and replaces non-ASCII', () => {
    expect(pdfText('a (b) \\ c')).toBe('a \\(b\\) \\\\ c');
    expect(pdfText('café م')).toBe('caf? ?');
  });
});

describe('PdfDocument', () => {
  it('writes a file whose cross-reference table points at every object', () => {
    const doc = new PdfDocument();
    doc.text(50, 800, 'Hello (world)', { size: 14, bold: true });
    doc.rule(50, 500, 790);
    doc.addPage();
    doc.text(50, 800, 'Page two');
    const pdf = doc.build().toString('latin1');

    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(doc.pageCount).toBe(2);
    expect(pdf).toContain('/Count 2');
    expect(pdf).toContain('(Hello \\(world\\)) Tj');

    const startxref = Number(/startxref\n(\d+)\n/.exec(pdf)![1]);
    expect(pdf.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...pdf.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(8);
    entries.forEach((offset, i) => expect(pdf.slice(offset, offset + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it('declares the stream length it writes', () => {
    const doc = new PdfDocument();
    doc.text(10, 10, 'x');
    const pdf = doc.build().toString('latin1');
    const [, length, body] = /\/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(pdf)!;
    expect(body).toHaveLength(Number(length));
  });
});
