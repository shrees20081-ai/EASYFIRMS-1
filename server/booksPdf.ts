function cleanText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escPdf(raw: unknown): string {
  return cleanText(raw)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fmtAmt(n: number): string {
  return Number(n || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildMultiPagePdf(pagesStreams: string[]): Buffer {
  // Objects: 1=Catalog, 2=Pages, 3=FontRegular(F1), 4=FontBold(F2), then per-page [PageObj, ContentObj]
  const pageCount = Math.max(1, pagesStreams.length);
  const pageObjNums: number[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageObjNums.push(5 + i * 2);
  }

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageCount} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
  ];

  for (let i = 0; i < pageCount; i++) {
    const pageObjId = 5 + i * 2;
    const contentObjId = 6 + i * 2;
    const stream = pagesStreams[i] || '';
    const byteLen = Buffer.byteLength(stream, 'utf8');
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(`${contentObjId} 0 obj\n<< /Length ${byteLen} >>\nstream\n${stream}\nendstream\nendobj\n`);
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

export interface BooksVoucherPdfInput {
  organisationName: string;
  organisationGstin?: string;
  organisationAddress?: string;
  voucherLabel: string;
  voucherNumber: string;
  voucherDate: string;
  financialYear: string;
  partyName: string;
  partyAddress?: string;
  partyGstin?: string;
  purposeOfIssue?: string;
  items: Array<{ name: string; description?: string; qty: number; price: number; amount: number }>;
  accounts: Array<{ name: string; description?: string; debit?: number; credit?: number; amount: number }>;
  grossAmount: number;
  roundOff: number;
  totalAmount: number;
  notesHeading?: string;
  notes?: string;
  narration?: string;
}

export function generateBooksVoucherPdf(input: BooksVoucherPdfInput): Buffer {
  const ops: string[] = [];
  const H = 841.89;
  const y = (top: number) => (H - top).toFixed(2);
  const txt = (str: string, x: number, top: number, bold = false, size = 9.5, rgb: [number, number, number] = [0.07, 0.1, 0.16]) => {
    ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size.toFixed(1)} Tf 1 0 0 1 ${x.toFixed(2)} ${y(top)} Tm (${escPdf(str)}) Tj ET`);
  };
  const line = (x1: number, top1: number, x2: number, top2: number, w = 0.7) => {
    ops.push(`0.75 0.78 0.84 RG ${w.toFixed(2)} w ${x1.toFixed(2)} ${y(top1)} m ${x2.toFixed(2)} ${y(top2)} l S`);
  };
  const rect = (x: number, top: number, w: number, h: number) => {
    ops.push(`0.15 0.22 0.35 RG 0.9 w ${x.toFixed(2)} ${y(top + h)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  };
  const rtxt = (str: string, rightX: number, top: number, bold = false, size = 9.5) => {
    const clean = cleanText(str);
    const estW = clean.length * size * (bold ? 0.54 : 0.49);
    txt(clean, Math.max(34, rightX - estW), top, bold, size);
  };

  rect(28, 28, 539.28, 785.89);

  txt(input.organisationName || 'EASYFIRMS Books', 38, 48, true, 14, [0.06, 0.09, 0.16]);
  if (input.organisationGstin) {
    txt(`GSTIN: ${input.organisationGstin}`, 38, 63, false, 8.5, [0.3, 0.36, 0.45]);
  }
  if (input.organisationAddress) {
    txt(input.organisationAddress.slice(0, 78), 38, 75, false, 8.5, [0.3, 0.36, 0.45]);
  }
  rtxt(input.voucherLabel.toUpperCase(), 557, 48, true, 12);
  rtxt(`No: ${input.voucherNumber || '-'}`, 557, 63, true, 9.5);
  rtxt(`Date: ${input.voucherDate}  |  FY ${input.financialYear}`, 557, 76, false, 8.5);

  line(28, 90, 567.28, 90, 0.9);
  txt('Party / Account:', 38, 106, true, 9);
  txt(input.partyName || 'Cash / Self', 38, 120, true, 10);
  if (input.partyAddress) {
    txt(input.partyAddress.slice(0, 76), 38, 134, false, 8.5, [0.3, 0.36, 0.45]);
  }
  if (input.partyGstin) {
    txt(`Party GSTIN: ${input.partyGstin}`, 38, 146, false, 8.5, [0.3, 0.36, 0.45]);
  }
  if (input.purposeOfIssue) {
    rtxt(`Purpose: ${input.purposeOfIssue}`, 557, 108, false, 8.5);
  }

  let curY = 164;
  line(28, curY, 567.28, curY, 0.9);

  if (input.items.length > 0) {
    ops.push(`0.94 0.96 0.99 rg 28.5 ${y(curY + 20)} 538.28 19.5 re f`);
    txt('#', 36, curY + 13, true, 8.5);
    txt('ITEM / DESCRIPTION', 58, curY + 13, true, 8.5);
    rtxt('QTY', 360, curY + 13, true, 8.5);
    rtxt('RATE', 445, curY + 13, true, 8.5);
    rtxt('AMOUNT (Rs.)', 557, curY + 13, true, 8.5);
    curY += 22;
    line(28, curY, 567.28, curY, 0.7);

    input.items.forEach((it, idx) => {
      if (curY > 650) return;
      curY += 15;
      txt(String(idx + 1), 36, curY, false, 8.8);
      txt(cleanText(it.name).slice(0, 44), 58, curY, true, 8.8);
      rtxt(Number(it.qty || 0).toFixed(2), 360, curY, false, 8.8);
      rtxt(fmtAmt(it.price), 445, curY, false, 8.8);
      rtxt(fmtAmt(it.amount), 557, curY, true, 8.8);
      if (it.description) {
        curY += 11;
        txt(cleanText(it.description).slice(0, 60), 58, curY, false, 8, [0.38, 0.44, 0.52]);
      }
      curY += 5;
      line(28, curY, 567.28, curY, 0.4);
    });
  }

  if (input.accounts.length > 0) {
    curY += 8;
    ops.push(`0.94 0.96 0.99 rg 28.5 ${y(curY + 20)} 538.28 19.5 re f`);
    txt('LEDGER ACCOUNT', 38, curY + 13, true, 8.5);
    txt('DESCRIPTION', 250, curY + 13, true, 8.5);
    rtxt('AMOUNT (Rs.)', 557, curY + 13, true, 8.5);
    curY += 22;
    line(28, curY, 567.28, curY, 0.7);

    input.accounts.forEach((ac) => {
      if (curY > 680) return;
      curY += 15;
      txt(cleanText(ac.name).slice(0, 34), 38, curY, true, 8.8);
      txt(cleanText(ac.description || '').slice(0, 36), 250, curY, false, 8.5, [0.35, 0.4, 0.48]);
      const val = ac.debit || ac.credit ? (ac.debit ? `${fmtAmt(ac.debit)} Dr` : `${fmtAmt(ac.credit || 0)} Cr`) : fmtAmt(ac.amount);
      rtxt(val, 557, curY, true, 8.8);
      curY += 5;
      line(28, curY, 567.28, curY, 0.4);
    });
  }

  const summaryTop = 690;
  line(28, summaryTop, 567.28, summaryTop, 0.9);
  if (input.notesHeading || input.notes) {
    txt(cleanText(input.notesHeading || 'Notes'), 38, summaryTop + 16, true, 9);
    txt(cleanText(input.notes || '').slice(0, 56), 38, summaryTop + 30, false, 8.5, [0.3, 0.36, 0.45]);
  }
  rtxt(`Gross Amount: Rs. ${fmtAmt(input.grossAmount)}`, 557, summaryTop + 16, false, 9);
  rtxt(`Round Off: Rs. ${fmtAmt(input.roundOff)}`, 557, summaryTop + 30, false, 9);
  rtxt(`Total Amount: Rs. ${fmtAmt(input.totalAmount)}`, 557, summaryTop + 48, true, 11);

  line(28, 760, 567.28, 760, 0.8);
  txt(`Narration: ${cleanText(input.narration || '-').slice(0, 62)}`, 38, 780, false, 8.5, [0.35, 0.4, 0.48]);
  rtxt(`For ${cleanText(input.organisationName).slice(0, 36)}`, 557, 778, true, 9);
  rtxt('Authorised Signatory', 557, 800, false, 8.5);

  return buildMultiPagePdf([ops.join('\n')]);
}

export interface BooksTableReportPdfInput {
  organisationName: string;
  title: string;
  subtitle: string;
  columns: Array<{ header: string; align?: 'left' | 'right'; widthPct: number }>;
  rows: string[][];
  totalsRow?: string[];
}

export function generateBooksTableReportPdf(input: BooksTableReportPdfInput): Buffer {
  const H = 841.89;
  const left = 28;
  const totalWidth = 539.28;
  const y = (top: number) => (H - top).toFixed(2);
  const rowsPerPage = 32;
  const chunks: string[][][] = [];
  if (input.rows.length === 0) {
    chunks.push([]);
  } else {
    for (let i = 0; i < input.rows.length; i += rowsPerPage) {
      chunks.push(input.rows.slice(i, i + rowsPerPage));
    }
  }

  const colXs: number[] = [];
  let accX = left + 6;
  const colWidths = input.columns.map((c) => (totalWidth - 12) * (c.widthPct / 100));
  for (const w of colWidths) {
    colXs.push(accX);
    accX += w;
  }

  const streams = chunks.map((pageRows, pageIdx) => {
    const ops: string[] = [];
    const txt = (str: string, x: number, top: number, bold = false, size = 8.5, rgb: [number, number, number] = [0.07, 0.1, 0.16]) => {
      ops.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size.toFixed(1)} Tf 1 0 0 1 ${x.toFixed(2)} ${y(top)} Tm (${escPdf(str)}) Tj ET`);
    };
    const rtxt = (str: string, rightX: number, top: number, bold = false, size = 8.5) => {
      const clean = cleanText(str);
      const estW = clean.length * size * (bold ? 0.55 : 0.49);
      txt(clean, Math.max(left + 4, rightX - estW), top, bold, size);
    };
    const line = (x1: number, top1: number, x2: number, top2: number, w = 0.6) => {
      ops.push(`0.75 0.78 0.84 RG ${w.toFixed(2)} w ${x1.toFixed(2)} ${y(top1)} m ${x2.toFixed(2)} ${y(top2)} l S`);
    };

    ops.push(`0.15 0.22 0.35 RG 0.9 w ${left.toFixed(2)} ${y(813.89)} ${totalWidth.toFixed(2)} 785.89 re S`);
    txt(input.organisationName || 'EASYFIRMS Books', 38, 48, true, 13);
    txt(input.title, 38, 64, true, 11, [0.11, 0.3, 0.85]);
    txt(input.subtitle, 38, 78, false, 8.5, [0.35, 0.4, 0.48]);
    rtxt(`Page ${pageIdx + 1} of ${chunks.length}`, 558, 48, false, 8.5);
    line(left, 90, left + totalWidth, 90, 0.85);

    let curY = 96;
    ops.push(`0.94 0.96 0.99 rg ${(left + 0.5).toFixed(2)} ${y(curY + 20)} ${(totalWidth - 1).toFixed(2)} 19.5 re f`);
    input.columns.forEach((col, ci) => {
      const maxChars = Math.max(6, Math.floor(colWidths[ci] / 4.8));
      const label = cleanText(col.header).slice(0, maxChars);
      if (col.align === 'right') {
        rtxt(label, colXs[ci] + colWidths[ci] - 6, curY + 13, true, 8);
      } else {
        txt(label, colXs[ci], curY + 13, true, 8);
      }
    });
    curY += 22;
    line(left, curY, left + totalWidth, curY, 0.7);

    pageRows.forEach((row) => {
      curY += 16;
      row.forEach((cell, ci) => {
        const col = input.columns[ci];
        if (!col) return;
        const maxChars = Math.max(6, Math.floor(colWidths[ci] / 4.6));
        const val = cleanText(cell).slice(0, maxChars);
        if (col.align === 'right') {
          rtxt(val, colXs[ci] + colWidths[ci] - 6, curY, false, 8.2);
        } else {
          txt(val, colXs[ci], curY, false, 8.2);
        }
      });
      curY += 5;
      line(left, curY, left + totalWidth, curY, 0.35);
    });

    if (pageIdx === chunks.length - 1 && input.totalsRow) {
      curY += 4;
      ops.push(`0.95 0.97 1.00 rg ${(left + 0.5).toFixed(2)} ${y(curY + 20)} ${(totalWidth - 1).toFixed(2)} 19.5 re f`);
      input.totalsRow.forEach((cell, ci) => {
        const col = input.columns[ci];
        if (!col) return;
        const val = cleanText(cell);
        if (col.align === 'right') {
          rtxt(val, colXs[ci] + colWidths[ci] - 6, curY + 13, true, 8.5);
        } else {
          txt(val, colXs[ci], curY + 13, true, 8.5);
        }
      });
      line(left, curY + 21, left + totalWidth, curY + 21, 0.8);
    }

    return ops.join('\n');
  });

  return buildMultiPagePdf(streams);
}
