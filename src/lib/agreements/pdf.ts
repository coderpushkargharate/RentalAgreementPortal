import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

// Agreement PDF writer (pure JS, no headless browser). Text-only layout:
//   "## Heading" lines → bold headings; blank line → paragraph break.
// Every page carries a status banner so a prepared draft can never be mistaken
// for a registered or notarised document.

export interface PdfInput {
  title: string;
  text: string;
  enquiryId: string;
  brandName: string;
  templateName: string;
  templateVersion: number;
  pendingLegalReview: boolean;
  generatedAt: Date;
}

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const BODY_SIZE = 10.5;
const LINE = 15;

/** Standard PDF fonts only cover WinAnsi: map common Unicode to safe text. */
export function pdfSafe(s: string): string {
  return s
    .replace(/₹/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\t/g, '    ')
    .replace(/[^\x20-\x7E\n\u00A0-\u00FF]/g, '?');
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/ +/);
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= width) cur = next;
      else {
        if (cur) lines.push(cur);
        // hard-break very long tokens
        let token = w;
        while (font.widthOfTextAtSize(token, size) > width) {
          let i = token.length;
          while (i > 1 && font.widthOfTextAtSize(token.slice(0, i), size) > width) i--;
          lines.push(token.slice(0, i));
          token = token.slice(i);
        }
        cur = token;
      }
    }
    lines.push(cur);
  }
  return lines;
}

export async function buildAgreementPdf(input: PdfInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`${input.title} - ${input.enquiryId}`));
  pdf.setAuthor(pdfSafe(input.brandName));
  pdf.setSubject('Prepared agreement draft (not registered)');
  pdf.setCreationDate(input.generatedAt);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = A4[0] - MARGIN * 2;

  const banner = input.pendingLegalReview
    ? 'PREPARED DRAFT - template pending legal review. Not e-stamped, not registered, not notarised.'
    : 'PREPARED DOCUMENT - not e-stamped, not registered, not notarised until stated otherwise.';

  let page: PDFPage = pdf.addPage(A4);
  let y = 0;
  const newPage = (first = false) => {
    if (!first) page = pdf.addPage(A4);
    y = A4[1] - MARGIN;
    page.drawRectangle({ x: MARGIN, y: y - 18, width, height: 22, color: rgb(1, 0.96, 0.85), borderColor: rgb(0.85, 0.6, 0.1), borderWidth: 0.6 });
    page.drawText(pdfSafe(banner), { x: MARGIN + 6, y: y - 11, size: 7.6, font: bold, color: rgb(0.55, 0.33, 0) });
    y -= 40;
  };
  newPage(true);

  const ensure = (h: number) => {
    if (y - h < MARGIN + 24) newPage();
  };

  // Title
  for (const l of wrap(pdfSafe(input.title.toUpperCase()), bold, 15, width)) {
    ensure(22);
    page.drawText(l, { x: MARGIN + (width - bold.widthOfTextAtSize(l, 15)) / 2, y, size: 15, font: bold, color: rgb(0.06, 0.09, 0.16) });
    y -= 22;
  }
  y -= 6;

  const blocks = pdfSafe(input.text).replace(/\r/g, '').split(/\n\s*\n/);
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('## ')) {
      const lines = wrap(trimmed.slice(3).trim(), bold, 11.5, width);
      ensure(lines.length * 16 + 10);
      y -= 4;
      for (const l of lines) {
        page.drawText(l, { x: MARGIN, y, size: 11.5, font: bold, color: rgb(0.06, 0.46, 0.43) });
        y -= 16;
      }
      continue;
    }
    for (const l of wrap(trimmed, font, BODY_SIZE, width)) {
      ensure(LINE);
      page.drawText(l, { x: MARGIN, y, size: BODY_SIZE, font, color: rgb(0.1, 0.12, 0.16) });
      y -= LINE;
    }
    y -= 7;
  }

  // Signature block
  ensure(150);
  y -= 16;
  const col = width / 2;
  const sig = (label: string, x: number, yy: number) => {
    page.drawLine({ start: { x, y: yy }, end: { x: x + col - 30, y: yy }, thickness: 0.6, color: rgb(0.4, 0.4, 0.45) });
    page.drawText(label, { x, y: yy - 12, size: 9, font, color: rgb(0.3, 0.3, 0.35) });
  };
  sig('Licensor (Owner) signature', MARGIN, y);
  sig('Licensee (Tenant) signature', MARGIN + col, y);
  y -= 60;
  sig('Witness 1 - name & signature', MARGIN, y);
  sig('Witness 2 - name & signature', MARGIN + col, y);

  // Footer on every page
  const pages = pdf.getPages();
  const stamp = input.generatedAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  pages.forEach((p, i) => {
    const t = pdfSafe(`${input.enquiryId}  |  ${input.templateName} v${input.templateVersion}  |  Generated ${stamp} IST by ${input.brandName}  |  Page ${i + 1} of ${pages.length}`);
    p.drawText(t, { x: MARGIN, y: MARGIN - 26, size: 7.5, font, color: rgb(0.45, 0.47, 0.52) });
  });

  return Buffer.from(await pdf.save());
}
