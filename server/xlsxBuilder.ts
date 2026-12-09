import { readSheet } from 'read-excel-file/node';
import { neutralizeSpreadsheetFormula } from './security';
import { buildZipArchive } from './zipBuilder';

function escapeXml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * Generates a valid OOXML (.xlsx) workbook with zero vulnerable third-party packages.
 * Applies formula-injection neutralization to all string cells.
 */
export function buildSingleSheetXlsxBuffer(sheetName: string, rows: Array<Record<string, unknown>>): Buffer {
  const safeSheetName =
    String(sheetName || 'Sheet1')
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 31) || 'Sheet1';

  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const key of Object.keys(row)) {
      if (!headerSet.has(key)) {
        headerSet.add(key);
        headers.push(key);
      }
    }
  }

  const matrix: Array<Array<string | number | boolean>> = [];
  if (headers.length > 0) {
    matrix.push(headers);
    for (const row of rows) {
      matrix.push(
        headers.map((h) => {
          const val = row?.[h];
          if (val === null || val === undefined) return '';
          if (typeof val === 'number') return Number.isFinite(val) ? val : '';
          if (typeof val === 'boolean') return val;
          return neutralizeSpreadsheetFormula(String(val));
        })
      );
    }
  }

  const rowXmlParts: string[] = [];
  for (let rIdx = 0; rIdx < matrix.length; rIdx++) {
    const rowCells = matrix[rIdx];
    const rNum = rIdx + 1;
    const cellXmlParts: string[] = [];
    for (let cIdx = 0; cIdx < rowCells.length; cIdx++) {
      const ref = `${colIndexToLetter(cIdx)}${rNum}`;
      const v = rowCells[cIdx];
      if (typeof v === 'number') {
        cellXmlParts.push(`<c r="${ref}"><v>${v}</v></c>`);
      } else if (typeof v === 'boolean') {
        cellXmlParts.push(`<c r="${ref}" t="b"><v>${v ? 1 : 0}</v></c>`);
      } else {
        const text = escapeXml(neutralizeSpreadsheetFormula(String(v)));
        cellXmlParts.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`);
      }
    }
    rowXmlParts.push(`<row r="${rNum}">${cellXmlParts.join('')}</row>`);
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(safeSheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowXmlParts.join('')}</sheetData>
</worksheet>`;

  return buildZipArchive([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ]);
}

function parseCsvRows(text: string, maxRows = 5000): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const clean = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= maxRows) break;
    } else if (ch === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= maxRows) break;
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ''));
}

export async function parseSpreadsheetUploadToObjects(
  buffer: Buffer,
  filename: string
): Promise<Array<Record<string, any>>> {
  const lower = String(filename || '').toLowerCase();
  const MAX_ROWS = 5000;

  let rawRows: Array<Array<unknown>> = [];
  if (lower.endsWith('.csv')) {
    rawRows = parseCsvRows(buffer.toString('utf8'), MAX_ROWS);
  } else {
    rawRows = await readSheet(buffer);
  }

  if (rawRows.length < 2) return [];
  const headers = rawRows[0].map((cell, idx) => {
    const h = String(cell ?? '').trim();
    return h || `Column_${idx + 1}`;
  });

  const out: Array<Record<string, any>> = [];
  for (let i = 1; i < Math.min(rawRows.length, MAX_ROWS + 1); i++) {
    const vals = rawRows[i];
    if (!vals || vals.every((v) => v === null || v === undefined || String(v).trim() === '')) continue;
    const obj: Record<string, any> = {};
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const cell = vals[c];
      obj[key] = cell === null || cell === undefined ? '' : cell;
    }
    out.push(obj);
  }
  return out;
}
