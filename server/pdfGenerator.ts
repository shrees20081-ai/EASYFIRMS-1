export interface PdfLineItem {
  description: string;
  subtext?: string;
  amount: number;
}

export interface CaDocumentPdfInput {
  documentKind: 'RECEIPT' | 'PAYMENT' | 'INVOICE';
  documentTitle: string;
  documentNumber: string;
  issueDate: string;
  dueDate?: string;
  status: string;
  firm: {
    name: string;
    firmType?: string;
    gstin?: string;
    pan?: string;
    city?: string;
    phone?: string;
    email?: string;
  };
  partyLabel: string;
  client: {
    name: string;
    fileNo?: string;
    pan?: string;
    gstin?: string;
    email?: string;
    mobile?: string;
    address?: string;
  };
  meta: {
    paymentMode?: string;
    referenceNo?: string;
    category?: string;
  };
  items: PdfLineItem[];
  subtotal: number;
  gstAmount?: number;
  totalAmount: number;
  balanceSummary?: {
    prevBalance: number;
    billAmount: number;
    netBalance: number;
    suffix?: 'Dr' | 'Cr';
  };
  notes?: string;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const BOX_LEFT = 28;
const BOX_RIGHT = PAGE_WIDTH - 28; // 567.28
const BOX_WIDTH = BOX_RIGHT - BOX_LEFT; // 539.28
const BOX_TOP = 28;
const BOX_BOTTOM = PAGE_HEIGHT - 28; // 813.89
const SPLIT_X = 294;
const COL_NO_RIGHT = 68;
const COL_AMT_LEFT = 468;

type PdfFont = 'F1' | 'F2' | 'F3';

function sanitizePdfText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapePdfLiteral(text: string): string {
  return sanitizePdfText(text)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatAmountNumber(amount: number): string {
  const num = Number(amount || 0);
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatInrPlain(amount: number): string {
  return `Rs. ${formatAmountNumber(amount)}`;
}

function formatDateDMonY(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return sanitizePdfText(iso);
  const day = d.getDate();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
}

function numberToIndianWords(numInput: number): string {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`.trim();
  };

  const threeDigits = (n: number): string => {
    if (n === 0) return '';
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? `${ones[h]} Hundred` : ''}${h && rem ? ' ' : ''}${twoDigits(rem)}`.trim();
  };

  const rounded = Math.round(Math.abs(Number(numInput || 0)) * 100);
  const rupees = Math.floor(rounded / 100);
  const paise = rounded % 100;

  if (rupees === 0 && paise === 0) return 'INR Zero Only';

  let rem = rupees;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));

  const rupeeStr = parts.length ? `INR ${parts.join(' ')}` : 'INR Zero';
  const paiseStr = paise ? ` and ${twoDigits(paise)} Paise` : '';
  return `${rupeeStr}${paiseStr} Only`;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function estimateTextWidth(text: string, font: PdfFont, size: number): number {
  const clean = sanitizePdfText(text);
  let units = 0;
  for (const ch of clean) {
    if ('ilIj.,:\'!| '.includes(ch)) units += 0.28;
    else if ('MW@#%&QOGCD'.includes(ch)) units += 0.72;
    else if (ch >= 'A' && ch <= 'Z') units += 0.62;
    else units += 0.51;
  }
  const boldMul = font === 'F2' ? 1.05 : 1.0;
  return units * size * boldMul;
}

class PdfCanvas {
  private ops: string[] = [];

  private yFromTop(topY: number): number {
    return PAGE_HEIGHT - topY;
  }

  setFillRgb(r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
  }

  setStrokeRgb(r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
  }

  fillRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number]) {
    this.setFillRgb(rgb[0], rgb[1], rgb[2]);
    const pdfY = this.yFromTop(topY + h);
    this.ops.push(`${x.toFixed(2)} ${pdfY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  strokeRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number], lineWidth = 0.85) {
    this.setStrokeRgb(rgb[0], rgb[1], rgb[2]);
    this.ops.push(`${lineWidth.toFixed(2)} w`);
    const pdfY = this.yFromTop(topY + h);
    this.ops.push(`${x.toFixed(2)} ${pdfY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }

  drawLine(x1: number, topY1: number, x2: number, topY2: number, rgb: [number, number, number], lineWidth = 0.75) {
    this.setStrokeRgb(rgb[0], rgb[1], rgb[2]);
    this.ops.push(`${lineWidth.toFixed(2)} w`);
    this.ops.push(`${x1.toFixed(2)} ${this.yFromTop(topY1).toFixed(2)} m ${x2.toFixed(2)} ${this.yFromTop(topY2).toFixed(2)} l S`);
  }

  drawCaMonogram(originX: number, originTopY: number, ink: [number, number, number], accentBlue: [number, number, number]) {
    // Classic clean geometric CA emblem drawn purely with vector strokes
    this.setStrokeRgb(ink[0], ink[1], ink[2]);
    this.ops.push('3.10 w 1 J 1 j');

    // Outer C curve
    const cTopX = originX + 26;
    const cTopY = this.yFromTop(originTopY + 7);
    const cLeftX = originX + 3;
    const cMidY = this.yFromTop(originTopY + 23);
    const cBotX = originX + 26;
    const cBotY = this.yFromTop(originTopY + 39);
    this.ops.push(
      `${cTopX.toFixed(2)} ${cTopY.toFixed(2)} m ` +
        `${(originX + 7).toFixed(2)} ${(cTopY + 4).toFixed(2)} ` +
        `${cLeftX.toFixed(2)} ${(cMidY + 12).toFixed(2)} ` +
        `${cLeftX.toFixed(2)} ${cMidY.toFixed(2)} c ` +
        `${cLeftX.toFixed(2)} ${(cMidY - 12).toFixed(2)} ` +
        `${(originX + 7).toFixed(2)} ${(cBotY - 4).toFixed(2)} ` +
        `${cBotX.toFixed(2)} ${cBotY.toFixed(2)} c S`
    );

    // Interlocking A
    const aApexX = originX + 36;
    const aApexY = this.yFromTop(originTopY + 6);
    const aLeftX = originX + 23;
    const aRightX = originX + 49;
    const aBaseY = this.yFromTop(originTopY + 40);
    this.ops.push(
      `${aLeftX.toFixed(2)} ${aBaseY.toFixed(2)} m ` +
        `${aApexX.toFixed(2)} ${aApexY.toFixed(2)} l ` +
        `${aRightX.toFixed(2)} ${aBaseY.toFixed(2)} l S`
    );

    // Crossbar & practitioner tick flourish
    this.setStrokeRgb(accentBlue[0], accentBlue[1], accentBlue[2]);
    this.ops.push('2.60 w');
    const barLeftX = originX + 27;
    const barRightX = originX + 53;
    const barY = this.yFromTop(originTopY + 29);
    this.ops.push(`${barLeftX.toFixed(2)} ${barY.toFixed(2)} m ${barRightX.toFixed(2)} ${(barY + 5).toFixed(2)} l S`);
    this.ops.push('0.75 w 0 J 0 j');
  }

  drawText(
    text: string,
    x: number,
    topY: number,
    opts: { font?: PdfFont; size?: number; rgb?: [number, number, number] } = {}
  ) {
    const font = opts.font || 'F1';
    const size = opts.size || 10;
    const rgb = opts.rgb || [0.05, 0.07, 0.12];
    this.setFillRgb(rgb[0], rgb[1], rgb[2]);
    const pdfY = this.yFromTop(topY);
    this.ops.push(`BT /${font} ${size.toFixed(1)} Tf 1 0 0 1 ${x.toFixed(2)} ${pdfY.toFixed(2)} Tm (${escapePdfLiteral(text)}) Tj ET`);
  }

  drawCenterText(
    text: string,
    centerX: number,
    topY: number,
    opts: { font?: PdfFont; size?: number; rgb?: [number, number, number] } = {}
  ) {
    const font = opts.font || 'F1';
    const size = opts.size || 10;
    const clean = sanitizePdfText(text);
    const estWidth = estimateTextWidth(clean, font, size);
    const startX = Math.max(BOX_LEFT + 6, centerX - estWidth / 2);
    this.drawText(clean, startX, topY, opts);
  }

  drawRightText(
    text: string,
    rightX: number,
    topY: number,
    opts: { font?: PdfFont; size?: number; rgb?: [number, number, number] } = {}
  ) {
    const font = opts.font || 'F1';
    const size = opts.size || 10;
    const clean = sanitizePdfText(text);
    const estWidth = estimateTextWidth(clean, font, size);
    this.drawText(clean, Math.max(BOX_LEFT + 4, rightX - estWidth), topY, opts);
  }

  toContentStream(): string {
    return this.ops.join('\n');
  }
}

export function generateCaDocumentPdf(input: CaDocumentPdfInput): Buffer {
  const c = new PdfCanvas();

  const inkBlack: [number, number, number] = [0.059, 0.082, 0.145];
  const subtleSlate: [number, number, number] = [0.22, 0.27, 0.34];
  const mutedGray: [number, number, number] = [0.38, 0.43, 0.5];
  const borderInk: [number, number, number] = [0.12, 0.14, 0.18];
  const ruleSoft: [number, number, number] = [0.35, 0.39, 0.45];
  const brandBlue: [number, number, number] = [0.114, 0.306, 0.847];

  // 1. Full outer document box frame
  c.strokeRect(BOX_LEFT, BOX_TOP, BOX_WIDTH, BOX_BOTTOM - BOX_TOP, borderInk, 0.95);

  // 2. Top Practice Header Row (Left CA monogram + Centered Logged-In Firm Details)
  c.drawCaMonogram(BOX_LEFT + 14, BOX_TOP + 12, inkBlack, brandBlue);

  const firmName = sanitizePdfText(input.firm.name || 'Practice Firm');
  const firmCenterX = BOX_LEFT + BOX_WIDTH / 2 + 12;
  c.drawCenterText(firmName, firmCenterX, BOX_TOP + 22, { font: 'F2', size: 16.5, rgb: inkBlack });

  const firmDesignation = sanitizePdfText(input.firm.firmType || 'CHARTERED ACCOUNTANT').toUpperCase();
  c.drawCenterText(firmDesignation, firmCenterX, BOX_TOP + 37, { font: 'F3', size: 10.5, rgb: subtleSlate });

  const locationLine = [input.firm.city, input.firm.phone ? `Ph: ${input.firm.phone}` : '']
    .filter(Boolean)
    .map((v) => sanitizePdfText(v))
    .join(' | ');
  if (locationLine) {
    c.drawCenterText(locationLine, firmCenterX, BOX_TOP + 50, { font: 'F1', size: 8.5, rgb: mutedGray });
  }

  const emailLine = input.firm.email ? `E-Mail : ${sanitizePdfText(input.firm.email)}` : '';
  if (emailLine) {
    c.drawCenterText(emailLine, firmCenterX, BOX_TOP + 62, { font: 'F1', size: 8.5, rgb: subtleSlate });
  }

  const headerBottomY = 100;
  c.drawLine(BOX_LEFT, headerBottomY, BOX_RIGHT, headerBottomY, borderInk, 0.85);

  // 3. Full-width centered Document Title Band
  const titleText =
    input.documentKind === 'INVOICE'
      ? Number(input.gstAmount || 0) > 0
        ? 'TAX INVOICE'
        : sanitizePdfText(input.documentTitle || 'TAX INVOICE').toUpperCase()
      : sanitizePdfText(input.documentTitle || 'FEE RECEIPT').toUpperCase();

  c.drawCenterText(titleText, BOX_LEFT + BOX_WIDTH / 2, headerBottomY + 16, {
    font: 'F2',
    size: 11,
    rgb: inkBlack,
  });

  const titleBottomY = headerBottomY + 23;
  c.drawLine(BOX_LEFT, titleBottomY, BOX_RIGHT, titleBottomY, borderInk, 0.85);

  // 4. Split Client / Invoice Metadata Box
  const addrLines = wrapText(input.client.address || '', 40).slice(0, 3);
  const metaBottomY = Math.max(titleBottomY + 90, titleBottomY + 58 + addrLines.length * 12);
  c.drawLine(SPLIT_X, titleBottomY, SPLIT_X, metaBottomY, borderInk, 0.75);
  c.drawLine(BOX_LEFT, metaBottomY, BOX_RIGHT, metaBottomY, borderInk, 0.85);

  // Left: To / Client Address & PAN
  let leftY = titleBottomY + 13;
  c.drawText(input.documentKind === 'PAYMENT' ? 'Paid To,' : 'To,', BOX_LEFT + 7, leftY, {
    font: 'F1',
    size: 9,
    rgb: subtleSlate,
  });
  leftY += 13;

  const clientNameLines = wrapText(input.client.name || 'Client', 38).slice(0, 2);
  for (const cl of clientNameLines) {
    c.drawText(cl, BOX_LEFT + 7, leftY, { font: 'F2', size: 9.5, rgb: inkBlack });
    leftY += 12;
  }

  for (const al of addrLines) {
    c.drawText(al, BOX_LEFT + 7, leftY, { font: 'F1', size: 8.5, rgb: subtleSlate });
    leftY += 11.5;
  }

  if (input.client.fileNo && addrLines.length === 0) {
    c.drawText(`File No : ${sanitizePdfText(input.client.fileNo)}`, BOX_LEFT + 7, leftY, {
      font: 'F1',
      size: 8.5,
      rgb: subtleSlate,
    });
    leftY += 11.5;
  }

  if (input.client.pan) {
    c.drawText(`PAN No. : ${sanitizePdfText(input.client.pan)}`, BOX_LEFT + 7, leftY, {
      font: 'F1',
      size: 8.5,
      rgb: subtleSlate,
    });
    leftY += 11.5;
  }

  if (input.client.gstin && leftY < metaBottomY - 4) {
    c.drawText(`GSTIN : ${sanitizePdfText(input.client.gstin)}`, BOX_LEFT + 7, leftY, {
      font: 'F1',
      size: 8.5,
      rgb: subtleSlate,
    });
  }

  // Right: Document Number, Date & Reference Fields
  let rightY = titleBottomY + 14;
  const rLabelX = SPLIT_X + 7;
  const rValX = SPLIT_X + 105;

  const docRows: Array<{ label: string; value: string; bold?: boolean }> =
    input.documentKind === 'INVOICE'
      ? [
          { label: 'Invoice No.', value: sanitizePdfText(input.documentNumber), bold: true },
          { label: 'Invoice Date', value: formatDateDMonY(input.issueDate), bold: true },
          ...(input.dueDate ? [{ label: 'Due Date', value: formatDateDMonY(input.dueDate) }] : []),
          { label: 'Status', value: sanitizePdfText(input.status || 'Unpaid') },
        ]
      : [
          { label: input.documentKind === 'PAYMENT' ? 'Voucher No.' : 'Receipt No.', value: sanitizePdfText(input.documentNumber), bold: true },
          { label: 'Date', value: formatDateDMonY(input.issueDate), bold: true },
          ...(input.meta.paymentMode ? [{ label: 'Payment Mode', value: sanitizePdfText(input.meta.paymentMode) }] : []),
          ...(input.meta.referenceNo ? [{ label: 'Ref / UTR No.', value: sanitizePdfText(input.meta.referenceNo) }] : []),
          { label: 'Status', value: sanitizePdfText(input.status || 'Recorded') },
        ];

  for (const row of docRows) {
    c.drawText(row.label, rLabelX, rightY, { font: 'F1', size: 9, rgb: subtleSlate });
    c.drawText(`: ${row.value.slice(0, 30)}`, rValX, rightY, {
      font: row.bold ? 'F2' : 'F1',
      size: 9,
      rgb: inkBlack,
    });
    rightY += 13;
  }

  // 5. Lead-in Statement Row
  const leadBandBottomY = metaBottomY + 24;
  const leadText =
    input.documentKind === 'INVOICE'
      ? 'Fees for Professional Services rendered as under :-'
      : input.documentKind === 'PAYMENT'
        ? 'Details of Payment Voucher recorded as under :-'
        : 'Details of Fee Receipt recorded as under :-';
  c.drawText(leadText, BOX_LEFT + 7, metaBottomY + 15.5, { font: 'F2', size: 9, rgb: inkBlack });
  c.drawLine(BOX_LEFT, leadBandBottomY, BOX_RIGHT, leadBandBottomY, borderInk, 0.85);

  // 6. Full-Height 3-Column Particulars Table (No. | Particulars | Amount (Rs.))
  const tableHeaderTopY = leadBandBottomY;
  const tableHeaderBottomY = tableHeaderTopY + 22;
  const tableBottomY = 640;
  const totalRowBottomY = 662;

  c.drawLine(BOX_LEFT, tableHeaderBottomY, BOX_RIGHT, tableHeaderBottomY, borderInk, 0.85);
  c.drawLine(COL_NO_RIGHT, tableHeaderTopY, COL_NO_RIGHT, tableBottomY, borderInk, 0.75);
  c.drawLine(COL_AMT_LEFT, tableHeaderTopY, COL_AMT_LEFT, totalRowBottomY, borderInk, 0.75);

  c.drawCenterText('No.', (BOX_LEFT + COL_NO_RIGHT) / 2, tableHeaderTopY + 14.5, { font: 'F2', size: 9.5, rgb: inkBlack });
  c.drawCenterText('Particulars', (COL_NO_RIGHT + COL_AMT_LEFT) / 2, tableHeaderTopY + 14.5, { font: 'F2', size: 9.5, rgb: inkBlack });
  c.drawCenterText('Amount (Rs.)', (COL_AMT_LEFT + BOX_RIGHT) / 2, tableHeaderTopY + 14.5, { font: 'F2', size: 9.5, rgb: inkBlack });

  // Prepare display items (if invoice has GST > 0 and line items sum matches subtotal, append CGST + SGST lines inside the table)
  const rawItems: PdfLineItem[] =
    input.items.length > 0
      ? [...input.items]
      : [{ description: 'Professional Services', amount: Number(input.subtotal || input.totalAmount || 0) }];

  const gstVal = Number(input.gstAmount || 0);
  const itemSum = rawItems.reduce((s, it) => s + Number(it.amount || 0), 0);
  if (input.documentKind === 'INVOICE' && gstVal > 0 && Math.abs(itemSum - Number(input.totalAmount || 0)) > 0.5) {
    const halfGst = Math.round((gstVal / 2) * 100) / 100;
    const otherHalf = Math.round((gstVal - halfGst) * 100) / 100;
    rawItems.push({ description: 'CGST', amount: halfGst });
    rawItems.push({ description: 'SGST', amount: otherHalf });
  }

  let rowY = tableHeaderBottomY + 18;
  rawItems.forEach((item, idx) => {
    if (rowY > tableBottomY - 20) return;
    c.drawRightText(String(idx + 1), COL_NO_RIGHT - 14, rowY, { font: 'F1', size: 9.5, rgb: subtleSlate });
    c.drawRightText(formatAmountNumber(item.amount), BOX_RIGHT - 9, rowY, {
      font: 'F1',
      size: 9.5,
      rgb: inkBlack,
    });

    const descLines = wrapText(item.description, 62).slice(0, 3);
    for (const dl of descLines) {
      c.drawText(dl, COL_NO_RIGHT + 8, rowY, { font: 'F2', size: 9.5, rgb: inkBlack });
      rowY += 13;
    }

    if (item.subtext) {
      const subLines = wrapText(item.subtext, 58).slice(0, 3);
      for (const sl of subLines) {
        c.drawText(sl, COL_NO_RIGHT + 30, rowY, { font: 'F1', size: 9, rgb: subtleSlate });
        rowY += 12;
      }
    }
    rowY += 4;
  });

  if (input.notes && sanitizePdfText(input.notes) && rowY < tableBottomY - 30) {
    const noteLines = wrapText(`Note: ${input.notes}`, 60).slice(0, 3);
    rowY += 6;
    for (const nl of noteLines) {
      c.drawText(nl, COL_NO_RIGHT + 8, rowY, { font: 'F1', size: 8.5, rgb: mutedGray });
      rowY += 11.5;
    }
  }

  // 7. Total Row
  c.drawLine(BOX_LEFT, tableBottomY, BOX_RIGHT, tableBottomY, borderInk, 0.85);
  c.drawLine(BOX_LEFT, totalRowBottomY, BOX_RIGHT, totalRowBottomY, borderInk, 0.85);
  c.drawRightText('Total', COL_AMT_LEFT - 8, tableBottomY + 14.5, { font: 'F2', size: 9.5, rgb: inkBlack });
  c.drawRightText(formatInrPlain(input.totalAmount), BOX_RIGHT - 8, tableBottomY + 14.5, {
    font: 'F2',
    size: 9.5,
    rgb: inkBlack,
  });

  // 8. Amount in Words (Left) + Prev Balance / Bill Amount / Net Balance (Right)
  const wordsBoxBottomY = 720;
  c.drawLine(SPLIT_X, totalRowBottomY, SPLIT_X, wordsBoxBottomY, borderInk, 0.75);
  c.drawLine(BOX_LEFT, wordsBoxBottomY, BOX_RIGHT, wordsBoxBottomY, borderInk, 0.85);

  c.drawText('Amount in Words (INR)', BOX_LEFT + 7, totalRowBottomY + 13, { font: 'F1', size: 8.5, rgb: subtleSlate });
  const words = numberToIndianWords(input.totalAmount);
  const wordLines = wrapText(words, 43).slice(0, 3);
  let wY = totalRowBottomY + 26;
  for (const wl of wordLines) {
    c.drawText(wl, BOX_LEFT + 7, wY, { font: 'F2', size: 9, rgb: inkBlack });
    wY += 12;
  }

  const bal = input.balanceSummary || {
    prevBalance: 0,
    billAmount: Number(input.totalAmount || 0),
    netBalance: Number(input.totalAmount || 0),
    suffix: input.documentKind === 'INVOICE' ? 'Dr' : 'Cr',
  };
  const suffix = bal.suffix || (input.documentKind === 'INVOICE' ? 'Dr' : 'Cr');
  const amtLabel = input.documentKind === 'INVOICE' ? 'Bill Amount' : 'Entry Amount';

  c.drawRightText('Prev Balance', COL_AMT_LEFT + 12, totalRowBottomY + 15, { font: 'F1', size: 8.5, rgb: subtleSlate });
  c.drawRightText(`${formatAmountNumber(bal.prevBalance)} ${suffix}`, BOX_RIGHT - 8, totalRowBottomY + 15, {
    font: 'F2',
    size: 8.8,
    rgb: inkBlack,
  });

  c.drawRightText(amtLabel, COL_AMT_LEFT + 12, totalRowBottomY + 29, { font: 'F1', size: 8.5, rgb: subtleSlate });
  c.drawRightText(`${formatAmountNumber(bal.billAmount)} ${suffix}`, BOX_RIGHT - 8, totalRowBottomY + 29, {
    font: 'F2',
    size: 8.8,
    rgb: inkBlack,
  });
  c.drawLine(COL_AMT_LEFT + 20, totalRowBottomY + 33, BOX_RIGHT - 6, totalRowBottomY + 33, ruleSoft, 0.6);

  c.drawRightText('Net Balance', COL_AMT_LEFT + 12, totalRowBottomY + 46, { font: 'F1', size: 8.5, rgb: subtleSlate });
  c.drawRightText(`${formatAmountNumber(bal.netBalance)} ${suffix}`, BOX_RIGHT - 8, totalRowBottomY + 46, {
    font: 'F2',
    size: 9,
    rgb: inkBlack,
  });
  c.drawLine(COL_AMT_LEFT + 20, totalRowBottomY + 50, BOX_RIGHT - 6, totalRowBottomY + 50, borderInk, 0.8);

  // 9. Tax Info Band (Firm PAN & GSTIN on Left; Bank Details Intentionally Omitted on Right)
  const taxBoxBottomY = 762;
  c.drawLine(SPLIT_X, wordsBoxBottomY, SPLIT_X, taxBoxBottomY, borderInk, 0.75);
  c.drawLine(BOX_LEFT, taxBoxBottomY, BOX_RIGHT, taxBoxBottomY, borderInk, 0.85);

  c.drawText('PAN No.', BOX_LEFT + 7, wordsBoxBottomY + 16, { font: 'F1', size: 8.5, rgb: subtleSlate });
  c.drawText(`: ${sanitizePdfText(input.firm.pan || 'Not Provided')}`, BOX_LEFT + 80, wordsBoxBottomY + 16, {
    font: 'F2',
    size: 8.8,
    rgb: inkBlack,
  });

  c.drawText('GSTIN No.', BOX_LEFT + 7, wordsBoxBottomY + 30, { font: 'F1', size: 8.5, rgb: subtleSlate });
  c.drawText(`: ${sanitizePdfText(input.firm.gstin || 'Unregistered / Exempt')}`, BOX_LEFT + 80, wordsBoxBottomY + 30, {
    font: 'F2',
    size: 8.8,
    rgb: inkBlack,
  });

  // Right side omits Bank Details strictly per firm instructions; show Practice Ref / Category only when relevant
  if (input.meta.category) {
    c.drawText('Category', SPLIT_X + 7, wordsBoxBottomY + 16, { font: 'F1', size: 8.5, rgb: subtleSlate });
    c.drawText(`: ${sanitizePdfText(input.meta.category).slice(0, 32)}`, SPLIT_X + 72, wordsBoxBottomY + 16, {
      font: 'F2',
      size: 8.8,
      rgb: inkBlack,
    });
  }
  if (input.meta.referenceNo) {
    c.drawText('Ref / UTR', SPLIT_X + 7, wordsBoxBottomY + 30, { font: 'F1', size: 8.5, rgb: subtleSlate });
    c.drawText(`: ${sanitizePdfText(input.meta.referenceNo).slice(0, 32)}`, SPLIT_X + 72, wordsBoxBottomY + 30, {
      font: 'F2',
      size: 8.8,
      rgb: inkBlack,
    });
  }

  // 10. Jurisdiction & Authorised Signatory Footer Row
  c.drawLine(SPLIT_X, taxBoxBottomY, SPLIT_X, BOX_BOTTOM, borderInk, 0.75);

  const cityName = sanitizePdfText(input.firm.city || 'Local').split(',')[0].trim() || 'Local';
  c.drawText(`(1) Subject to ${cityName} Jurisdiction.`, BOX_LEFT + 7, taxBoxBottomY + 14, {
    font: 'F1',
    size: 9,
    rgb: subtleSlate,
  });

  c.drawRightText(`For ${firmName.slice(0, 42)}`, BOX_RIGHT - 8, taxBoxBottomY + 14, {
    font: 'F2',
    size: 9.5,
    rgb: inkBlack,
  });

  c.drawRightText('Authorised Signatory', BOX_RIGHT - 8, BOX_BOTTOM - 9, {
    font: 'F1',
    size: 9,
    rgb: subtleSlate,
  });

  const streamContent = c.toContentStream();
  const streamByteLen = Buffer.byteLength(streamContent, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>\nendobj\n',
    `7 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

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
