import { calculateBillLineValues, round2, toPaise } from './booksVendorEngine';
import {
  BookPurchaseBill,
  BookVendor,
  PAYMENT_MODE_OPTIONS,
  PaymentModeOption,
} from './booksVendorTypes';

export interface ParsedImportRow {
  rowIndex: number;
  vendorName: string;
  matchedVendorId: string | null;
  billDate: string; // YYYY-MM-DD or ''
  billNumber: string;
  grossAmount: number;
  discountPct: number;
  importedNetAmount: number;
  calculatedNetAmount: number;
  returnPcs: number;
  returnAmount: number;
  paymentAmount: number;
  paymentDate: string;
  paymentMode: PaymentModeOption;
  bankName: string;
  importedDueAmount: number | null;
  calculatedDueAmount: number;
  remarks: string;
  issues: string[];
  isDuplicate: boolean;
  hasMathDiscrepancy: boolean;
  useManualOverride: boolean;
  selected: boolean;
}

function splitDelimitedLine(line: string, delimiter: ',' | '\t'): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.replace(/^"|"$/g, '').trim());
  }
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseFlexibleDate(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    let y = dmy[3];
    if (y.length === 2) y = `20${y}`;
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${y}-${m}-${d}`;
    }
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return '';
}

function parseMoney(raw: string): number {
  const clean = String(raw || '')
    .replace(/[₹,\s]/g, '')
    .replace(/^\((.*)\)$/, '-$1')
    .trim();
  if (!clean || clean === '-' || clean === '—') return 0;
  const num = Number(clean);
  return Number.isFinite(num) ? round2(num) : 0;
}

function parseMode(raw: string): PaymentModeOption {
  const v = String(raw || '').trim().toLowerCase();
  if (!v) return 'Bank Transfer';
  const exact = PAYMENT_MODE_OPTIONS.find((m) => m.toLowerCase() === v);
  if (exact) return exact;
  if (v.includes('upi') || v.includes('gpay') || v.includes('phonepe') || v.includes('paytm')) return 'UPI';
  if (v.includes('neft')) return 'NEFT';
  if (v.includes('rtgs')) return 'RTGS';
  if (v.includes('imps')) return 'IMPS';
  if (v.includes('chq') || v.includes('cheque')) return 'Cheque';
  if (v.includes('cash')) return 'Cash';
  if (v.includes('bank') || v.includes('transfer')) return 'Bank Transfer';
  return 'Other';
}

function normHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Parses Google Sheets / Excel TSV or CSV matching columns:
 * Vendor Name, Bill Date, Bill Number, Bill, Discount, Amount,
 * Return Pcs, Return Amount, Payment, Date, Mode, Bank Name, Due, Remarks
 */
export function parseSpreadsheetBills(params: {
  rawText: string;
  vendors: BookVendor[];
  existingBills: BookPurchaseBill[];
  academicYear: string;
}): ParsedImportRow[] {
  const lines = params.rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return [];

  const delimiter: '\t' | ',' = lines[0].includes('\t') ? '\t' : ',';
  const headerCells = splitDelimitedLine(lines[0], delimiter);
  const normHeaders = headerCells.map(normHeader);

  const hasHeader = normHeaders.some((h) =>
    ['vendorname', 'billnumber', 'billno', 'billdate', 'grossbill', 'bill'].includes(h)
  );

  const findCol = (candidates: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    for (const c of candidates) {
      const idx = normHeaders.findIndex((h) => h === c);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  // Note: "Date" appears after "Payment", whereas "Bill Date" appears before "Bill Number".
  const idxVendor = findCol(['vendorname', 'vendor', 'partyname'], 0);
  const idxBillDate = findCol(['billdate', 'invoicedate'], 1);
  const idxBillNo = findCol(['billnumber', 'billno', 'invoiceno', 'invoicenumber'], 2);
  const idxGross = findCol(['bill', 'grossbill', 'grossamount', 'gross'], 3);
  const idxDisc = findCol(['discount', 'discountpct', 'disc', 'discountpercentage'], 4);
  const idxNet = findCol(['amount', 'netbill', 'netbillamount', 'netamount'], 5);
  const idxRetPcs = findCol(['returnpcs', 'returnqty', 'returnquantity'], 6);
  const idxRetAmt = findCol(['returnamount', 'returncredit'], 7);
  const idxPay = findCol(['payment', 'paid', 'totalpayment', 'paymentamount'], 8);
  const idxPayDate = hasHeader
    ? normHeaders.findIndex((h, i) => i > Math.max(idxBillNo, 2) && (h === 'date' || h === 'paymentdate' || h === 'lastpaymentdate'))
    : 9;
  const idxMode = findCol(['mode', 'paymentmode'], 10);
  const idxBank = findCol(['bankname', 'bank'], 11);
  const idxDue = findCol(['due', 'dueamount', 'outstanding', 'balance'], 12);
  const idxRemarks = findCol(['remarks', 'note', 'notes'], 13);

  const vendorByName = new Map(
    params.vendors.map((v) => [v.vendor_name.trim().toLowerCase(), v])
  );

  const existingKeySet = new Set(
    params.existingBills
      .filter((b) => b.record_status !== 'Cancelled')
      .map((b) => `${b.vendor_id}::${b.vendor_bill_no.trim().toLowerCase()}::${b.academic_year}`)
  );
  const seenInFile = new Set<string>();

  const startRow = hasHeader ? 1 : 0;
  const parsedRows: ParsedImportRow[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cells = splitDelimitedLine(lines[i], delimiter);
    const getCell = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx] : '');

    const vendorName = getCell(idxVendor).trim();
    const rawBillDate = getCell(idxBillDate);
    const billDate = parseFlexibleDate(rawBillDate);
    const billNumber = getCell(idxBillNo).trim();
    const grossAmount = parseMoney(getCell(idxGross));
    const rawDisc = getCell(idxDisc).replace(/%/g, '').trim();
    const discNum = parseMoney(rawDisc);
    // Support either percentage (<= 100) or flat discount if user put flat rupee value > 100
    let discountPct = discNum;
    if (discNum > 100 && grossAmount > 0) {
      discountPct = round2((discNum / grossAmount) * 100);
    }

    const lineCalc = calculateBillLineValues({ grossAmount, discountPercentage: discountPct });
    const rawNetStr = getCell(idxNet);
    const importedNetAmount = rawNetStr ? parseMoney(rawNetStr) : lineCalc.calculatedNetAmount;

    const returnPcs = Math.max(0, Math.round(parseMoney(getCell(idxRetPcs))));
    const returnAmount = Math.max(0, parseMoney(getCell(idxRetAmt)));
    const paymentAmount = Math.max(0, parseMoney(getCell(idxPay)));
    const paymentDate = parseFlexibleDate(getCell(idxPayDate)) || billDate;
    const paymentMode = parseMode(getCell(idxMode));
    const bankName = getCell(idxBank).trim();
    const rawDueStr = getCell(idxDue);
    const importedDueAmount = rawDueStr !== '' ? parseMoney(rawDueStr) : null;
    const remarks = getCell(idxRemarks).trim();

    if (!vendorName && !billNumber && grossAmount === 0 && importedNetAmount === 0) {
      continue;
    }

    const matchedVendor = vendorByName.get(vendorName.toLowerCase()) || null;
    const issues: string[] = [];

    if (!vendorName) issues.push('Missing Vendor Name');
    else if (!matchedVendor) issues.push('New vendor (will auto-register if imported)');
    if (!billDate) issues.push(rawBillDate ? `Invalid Bill Date (${rawBillDate})` : 'Missing Bill Date');
    if (!billNumber) issues.push('Missing Bill Number');

    const netDiff = Math.abs(toPaise(importedNetAmount) - toPaise(lineCalc.calculatedNetAmount));
    const netDiscrepancy = grossAmount > 0 && rawNetStr !== '' && netDiff > 100; // > ₹1 variance

    const effectiveNet = netDiscrepancy ? importedNetAmount : lineCalc.calculatedNetAmount;
    const calcDue = round2(effectiveNet - returnAmount - paymentAmount);
    const dueDiscrepancy =
      importedDueAmount !== null && Math.abs(toPaise(importedDueAmount) - toPaise(calcDue)) > 100;

    if (netDiscrepancy) {
      issues.push(
        `Net mismatch: Sheet ₹${importedNetAmount.toFixed(2)} vs Calc ₹${lineCalc.calculatedNetAmount.toFixed(2)}`
      );
    }
    if (dueDiscrepancy) {
      issues.push(
        `Due mismatch: Sheet ₹${Number(importedDueAmount).toFixed(2)} vs Calc ₹${calcDue.toFixed(2)}`
      );
    }

    const vendorKeyPart = matchedVendor ? matchedVendor.vendor_id : vendorName.toLowerCase();
    const dupKey = `${vendorKeyPart}::${billNumber.toLowerCase()}::${params.academicYear}`;
    const isDup = Boolean(billNumber && (existingKeySet.has(dupKey) || seenInFile.has(dupKey)));
    if (billNumber) seenInFile.add(dupKey);
    if (isDup) issues.push('Duplicate Bill Number for vendor');

    parsedRows.push({
      rowIndex: i + 1,
      vendorName,
      matchedVendorId: matchedVendor?.vendor_id || null,
      billDate,
      billNumber,
      grossAmount,
      discountPct,
      importedNetAmount,
      calculatedNetAmount: lineCalc.calculatedNetAmount,
      returnPcs,
      returnAmount,
      paymentAmount,
      paymentDate,
      paymentMode,
      bankName,
      importedDueAmount,
      calculatedDueAmount: calcDue,
      remarks,
      issues,
      isDuplicate: isDup,
      hasMathDiscrepancy: netDiscrepancy || dueDiscrepancy,
      useManualOverride: netDiscrepancy,
      selected: !isDup && Boolean(vendorName && billDate && billNumber),
    });
  }

  return parsedRows;
}
