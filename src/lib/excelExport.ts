import { jsPDF } from 'jspdf';
import { createZipBlob } from './zipBuilder';

export interface ExcelSheetSpec {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(indexZero: number): string {
  let col = '';
  let n = indexZero + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function sanitizeSheetName(raw: string, fallbackIndex: number): string {
  const cleaned = raw.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31);
  return cleaned || `Sheet${fallbackIndex + 1}`;
}

function buildWorksheetXml(sheet: ExcelSheetSpec): string {
  const allRows = [sheet.headers, ...sheet.rows];
  const colWidths = sheet.headers.map((h, ci) => {
    let maxLen = String(h || '').length;
    for (const r of sheet.rows) {
      const len = String(r[ci] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(44, Math.max(10, maxLen + 3));
  });

  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const rowsXml = allRows
    .map((row, rowIdx) => {
      const rNum = rowIdx + 1;
      const isHeader = rowIdx === 0;
      const cellsXml = row
        .map((val, colIdx) => {
          const ref = `${colLetter(colIdx)}${rNum}`;
          if (isHeader) {
            return `<c r="${ref}" t="inlineStr" s="1"><is><t>${escapeXml(String(val ?? ''))}</t></is></c>`;
          }
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}" t="n" s="2"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="0"><is><t>${escapeXml(String(val ?? ''))}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

/**
 * Generates and downloads a real Office Open XML (.xlsx) workbook using pure TypeScript + createZipBlob.
 */
export async function exportToXlsx(filename: string, sheets: ExcelSheetSpec[]): Promise<void> {
  const encoder = new TextEncoder();
  const safeSheets = sheets.map((s, idx) => ({
    ...s,
    safeName: sanitizeSheetName(s.name, idx),
  }));

  const contentTypesOverrides = safeSheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${contentTypesOverrides}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookSheetsXml = safeSheets
    .map((s, i) => `<sheet name="${escapeXml(s.safeName)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${workbookSheetsXml}</sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${safeSheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('')}
  <Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="1">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
  </numFmts>
  <fonts count="2">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B213D"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD1D5DB"/></left>
      <right style="thin"><color rgb="FFD1D5DB"/></right>
      <top style="thin"><color rgb="FFD1D5DB"/></top>
      <bottom style="thin"><color rgb="FFD1D5DB"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
</styleSheet>`;

  const entries = [
    { filename: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { filename: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { filename: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { filename: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { filename: 'xl/styles.xml', data: encoder.encode(stylesXml) },
    ...safeSheets.map((s, i) => ({
      filename: `xl/worksheets/sheet${i + 1}.xml`,
      data: encoder.encode(buildWorksheetXml(s)),
    })),
  ];

  const zipBlob = await createZipBlob(entries);
  const xlsxBlob = new Blob([zipBlob], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(xlsxBlob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | undefined | null)[][]
) {
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Generates a crisp landscape A4 PDF report using jsPDF.
 */
export function exportReportToPdf(params: {
  filename: string;
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  totalsRow?: (string | number | null | undefined)[];
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 28;
  const usableWidth = pageWidth - margin * 2;
  const colCount = Math.max(1, params.headers.length);
  const colW = usableWidth / colCount;

  const drawHeader = (pageNum: number) => {
    doc.setFillColor(11, 33, 61);
    doc.rect(margin, 24, usableWidth, 42, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text("ST. JOHN'S ENGLISH SCHOOL — BOOKS VENDOR ACCOUNTS", margin + 12, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`${params.title} | ${params.subtitle}`, margin + 12, 57);
    doc.text(`Page ${pageNum}`, pageWidth - margin - 48, 46);
  };

  const drawTableHeader = (y: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, usableWidth, 20, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, usableWidth, 20, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    params.headers.forEach((h, idx) => {
      const txt = String(h || '').slice(0, 18);
      doc.text(txt, margin + idx * colW + 4, y + 13);
    });
    return y + 20;
  };

  let pageNum = 1;
  drawHeader(pageNum);
  let y = drawTableHeader(78);

  const allRows = params.totalsRow ? [...params.rows, params.totalsRow] : params.rows;

  allRows.forEach((row, rIdx) => {
    const isTotal = Boolean(params.totalsRow && rIdx === allRows.length - 1);
    if (y + 18 > pageHeight - 32) {
      doc.addPage();
      pageNum++;
      drawHeader(pageNum);
      y = drawTableHeader(78);
    }

    if (isTotal) {
      doc.setFillColor(226, 232, 240);
      doc.rect(margin, y, usableWidth, 18, 'F');
      doc.setFont('helvetica', 'bold');
    } else {
      if (rIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableWidth, 17, 'F');
      }
      doc.setFont('helvetica', 'normal');
    }

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + 17, margin + usableWidth, y + 17);
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);

    row.forEach((cell, cIdx) => {
      const raw = cell === null || cell === undefined ? '' : String(cell);
      const maxChars = Math.max(8, Math.floor(colW / 4.2));
      const trimmed = raw.length > maxChars ? `${raw.slice(0, maxChars - 1)}…` : raw;
      doc.text(trimmed, margin + cIdx * colW + 4, y + 12);
    });

    y += 17;
  });

  doc.save(params.filename.endsWith('.pdf') ? params.filename : `${params.filename}.pdf`);
}
