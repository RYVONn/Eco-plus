const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;

export interface TextOptions {
  size?: number;
  bold?: boolean;
}

/** PDF text strings here are plain ASCII: anything else becomes "?" and the three characters PDF treats specially are escaped. */
export function pdfText(value: string): string {
  return value
    .replace(/[^\x20-\x7E]/g, '?')
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

/** A tiny writer for text-and-lines PDFs on A4 pages, using the built-in Helvetica fonts so there is nothing to embed or load from disk. */
export class PdfDocument {
  readonly width = PAGE_WIDTH;
  readonly height = PAGE_HEIGHT;
  private readonly pages: string[][] = [[]];

  get pageCount(): number {
    return this.pages.length;
  }

  addPage(): void {
    this.pages.push([]);
  }

  /** `y` counts up from the bottom edge, as in PDF. */
  text(x: number, y: number, value: string, { size = 10, bold = false }: TextOptions = {}): void {
    this.current.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${pdfText(value)}) Tj ET`);
  }

  rule(x1: number, x2: number, y: number): void {
    this.current.push(`0.5 w ${x1} ${y} m ${x2} ${y} l S`);
  }

  build(): Buffer {
    const objects: string[] = [];
    const firstPageObject = 5;
    const kids = this.pages.map((_, i) => `${firstPageObject + i * 2} 0 R`).join(' ');
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');
    objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>`);
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    this.pages.forEach((page, i) => {
      const content = page.join('\n');
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${firstPageObject + i * 2 + 1} 0 R >>`,
      );
      objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });

    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefAt = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) out += `${String(offset).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }

  private get current(): string[] {
    return this.pages[this.pages.length - 1];
  }
}
