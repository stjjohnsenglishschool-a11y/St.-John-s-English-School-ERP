import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  appendAuditLog,
  exportToCsv,
  generateUuid,
  saveBillPaymentRecord,
  saveBillReturnRecord,
  savePurchaseBillRecord,
  saveVendorRecord,
} from '../../lib/booksVendorDb';
import { calculateBillLineValues, formatDateIN, formatINR } from '../../lib/booksVendorEngine';
import { ParsedImportRow, parseSpreadsheetBills } from '../../lib/booksVendorImport';
import { BookBillPayment, BookBillReturn, BookPurchaseBill, BookVendor } from '../../lib/booksVendorTypes';

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  academicYear: string;
  currentUserName: string;
  currentUserRole: string;
  setToast: (msg: string) => void;
}

const SAMPLE_HEADERS = [
  'Vendor Name',
  'Bill Date',
  'Bill Number',
  'Bill',
  'Discount',
  'Amount',
  'Return Pcs',
  'Return Amount',
  'Payment',
  'Date',
  'Mode',
  'Bank Name',
  'Due',
  'Remarks',
];

const SAMPLE_ROWS = [
  [
    'Oxford Book House',
    '10/04/2026',
    'OXF-2026-001',
    100000,
    25,
    75000,
    10,
    2500,
    50000,
    '20/04/2026',
    'NEFT',
    'SBI Dankuni',
    22500,
    'Primary Section Textbooks',
  ],
  [
    'S. Chand Publishing',
    '14/04/2026',
    'SC-8821',
    50000,
    20,
    40000,
    0,
    0,
    40000,
    '22/04/2026',
    'UPI',
    'HDFC Bank',
    0,
    'Full settlement',
  ],
];

export default function BulkImportModal({
  open,
  onClose,
  state,
  setState,
  academicYear,
  currentUserName,
  currentUserRole,
  setToast,
}: BulkImportModalProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [rawText, setRawText] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [autoRegisterVendors, setAutoRegisterVendors] = useState(true);
  const [importing, setImporting] = useState(false);

  const effectiveSession = academicYear && academicYear !== 'ALL' ? academicYear : '2026-27';

  const summaryStats = useMemo(() => {
    const selectedCount = rows.filter((r) => r.selected).length;
    const duplicateCount = rows.filter((r) => r.isDuplicate).length;
    const mismatchCount = rows.filter((r) => r.hasMathDiscrepancy).length;
    const newVendorNames = Array.from(
      new Set(rows.filter((r) => r.selected && !r.matchedVendorId && r.vendorName).map((r) => r.vendorName.trim()))
    );
    return { selectedCount, duplicateCount, mismatchCount, newVendorCount: newVendorNames.length };
  }, [rows]);

  if (!open) return null;

  const handleParseText = (txt: string) => {
    setRawText(txt);
    if (!txt.trim()) {
      setRows([]);
      return;
    }
    const parsed = parseSpreadsheetBills({
      rawText: txt,
      vendors: state.vendors,
      existingBills: state.bills,
      academicYear: effectiveSession,
    });
    setRows(parsed);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleParseText(text);
    e.target.value = '';
  };

  const toggleRowSelect = (rowIndex: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIndex ? { ...r, selected: !r.selected } : r))
    );
  };

  const toggleRowOverride = (rowIndex: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowIndex === rowIndex ? { ...r, useManualOverride: !r.useManualOverride } : r))
    );
  };

  const handleConfirmImport = async () => {
    const toImport = rows.filter((r) => r.selected);
    if (toImport.length === 0) {
      setToast('Select at least one valid row to import.');
      return;
    }

    setImporting(true);
    try {
      let curVendors = [...state.vendors];
      let curBills = [...state.bills];
      let curPayments = [...state.payments];
      let curReturns = [...state.returns];
      let curLogs = [...state.auditLogs];

      let importedBillsCount = 0;
      let skippedCount = 0;

      for (const row of toImport) {
        if (!row.vendorName || !row.billDate || !row.billNumber || row.isDuplicate) {
          skippedCount++;
          continue;
        }

        let vendor = curVendors.find(
          (v) => v.vendor_name.trim().toLowerCase() === row.vendorName.trim().toLowerCase()
        );

        if (!vendor) {
          if (!autoRegisterVendors) {
            skippedCount++;
            continue;
          }
          const newV: BookVendor = {
            vendor_id: generateUuid(),
            vendor_code: `${isOther ? 'OV' : 'BV'}-${String(curVendors.length + 1).padStart(4, '0')}`,
            vendor_name: row.vendorName.trim(),
            vendor_type: isOther ? 'Exercise Books' : 'Distributor',
            contact_person: '',
            mobile: '',
            default_discount_pct: row.discountPct,
            bank_name: row.bankName || '',
            status: 'Active',
            is_active: true,
          };
          const vRes = await saveVendorRecord(newV, curVendors, state.moduleKey);
          curVendors = vRes.list;
          vendor = curVendors.find((x) => x.vendor_id === newV.vendor_id) || newV;
        }

        const line = calculateBillLineValues({
          grossAmount: row.grossAmount,
          discountPercentage: row.discountPct,
          manualNetOverride: row.useManualOverride,
          manualNetAmount: row.useManualOverride ? row.importedNetAmount : null,
        });

        const newBill: BookPurchaseBill = {
          bill_id: generateUuid(),
          internal_bill_no: `IMP-${Date.now().toString().slice(-5)}-${row.rowIndex}`,
          vendor_bill_no: row.billNumber.trim(),
          bill_date: row.billDate,
          academic_year: effectiveSession,
          vendor_id: vendor.vendor_id,
          vendor_name: vendor.vendor_name,
          gross_amount: line.grossAmount,
          discount_percentage: line.discountPercentage,
          discount_amount: line.discountAmount,
          net_bill_amount: line.netBillAmount,
          manual_net_override: row.useManualOverride,
          manual_net_amount: row.useManualOverride ? row.importedNetAmount : null,
          override_reason: row.useManualOverride
            ? 'Imported historical invoice amount from Google Sheet'
            : undefined,
          override_by: row.useManualOverride ? currentUserName : undefined,
          override_at: row.useManualOverride ? new Date().toISOString() : undefined,
          remarks: row.remarks || undefined,
          record_status: 'Active',
          created_by: currentUserName,
        };

        const bRes = await savePurchaseBillRecord(
          newBill,
          curBills,
          {
            vendors: curVendors,
            payments: curPayments,
            returns: curReturns,
            creditAdjustments: state.creditAdjustments,
          },
          state.moduleKey
        );
        curBills = bRes.list;
        importedBillsCount++;

        if (row.returnPcs > 0 || row.returnAmount > 0) {
          const ret: BookBillReturn = {
            return_id: generateUuid(),
            bill_id: newBill.bill_id,
            vendor_id: vendor.vendor_id,
            academic_year: effectiveSession,
            return_date: row.billDate,
            return_quantity: row.returnPcs,
            gross_return_amount: row.returnAmount,
            return_discount_percentage: 0,
            return_credit_amount: row.returnAmount,
            credit_note_number: `IMP-RET-${row.billNumber}`,
            return_reason: 'Imported from historical purchase sheet',
            approval_status: 'Approved',
            approved_by: currentUserName,
            approved_at: new Date().toISOString(),
            remarks: row.remarks || undefined,
            is_imported: true,
            created_by: currentUserName,
          };
          const rRes = await saveBillReturnRecord(
            ret,
            curReturns,
            {
              bills: curBills,
              vendors: curVendors,
              payments: curPayments,
              creditAdjustments: state.creditAdjustments,
            },
            state.moduleKey
          );
          curReturns = rRes.returns;
          curBills = rRes.bills;
        }

        if (row.paymentAmount > 0) {
          const pay: BookBillPayment = {
            payment_id: generateUuid(),
            bill_id: newBill.bill_id,
            vendor_id: vendor.vendor_id,
            academic_year: effectiveSession,
            installment_no: 1,
            payment_date: row.paymentDate || row.billDate,
            payment_amount: row.paymentAmount,
            payment_mode: row.paymentMode,
            bank_name: row.bankName || vendor.bank_name || '',
            reference_no: `IMP-${row.billNumber}`,
            remarks: row.remarks ? `Imported payment (${row.remarks})` : 'Imported historical payment',
            status: 'Completed',
            is_imported: true,
            created_by: currentUserName,
          };
          const pRes = await saveBillPaymentRecord(
            pay,
            curPayments,
            {
              bills: curBills,
              vendors: curVendors,
              returns: curReturns,
              creditAdjustments: state.creditAdjustments,
            },
            state.moduleKey
          );
          curPayments = pRes.payments;
          curBills = pRes.bills;
        }
      }

      curLogs = await appendAuditLog(
        {
          entity_type: 'import',
          entity_id: effectiveSession,
          action: 'BULK_SHEET_IMPORT',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          reason: `Imported ${importedBillsCount} bills (${skippedCount} skipped) for session ${effectiveSession}`,
          new_values: { importedBillsCount, skippedCount },
        },
        curLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        vendors: curVendors,
        bills: curBills,
        payments: curPayments,
        returns: curReturns,
        auditLogs: curLogs,
      }));
      setToast(`Imported ${importedBillsCount} purchase bill(s) successfully.`);
      setRawText('');
      setRows([]);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Bulk Import Purchase Sheet (Google Sheets / Excel CSV / TSV)
              </h3>
              <p className="text-[11px] text-slate-500">
                Target Session: <strong>{effectiveSession}</strong> · Supports your exact columns: Vendor Name, Bill Date, Bill Number, Bill, Discount, Amount, Return Pcs, Return Amount, Payment, Date, Mode, Bank Name, Due, Remarks
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-500 hover:text-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Upload CSV / TSV File
                <input
                  type="file"
                  accept=".csv,.tsv,.txt"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    isOther ? 'Other_Vendor_Import_Template.csv' : 'Books_Vendor_Import_Template.csv',
                    SAMPLE_HEADERS,
                    SAMPLE_ROWS
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Download Sample Template
              </button>
            </div>

            <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={autoRegisterVendors}
                onChange={(e) => setAutoRegisterVendors(e.target.checked)}
                className="rounded border-slate-300"
              />
              Auto-register new vendors in Vendor Master (non-duplicate)
            </label>
          </div>

          <div>
            <label className="block font-semibold text-slate-700">
              Or paste rows directly copied from Google Sheets / Excel:
            </label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder="Paste Google Sheets cells (Ctrl+V) including header row..."
              className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 font-mono text-[11px]"
            />
          </div>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2">
                <span>
                  Parsed Rows: <strong>{rows.length}</strong>
                </span>
                <span className="text-emerald-700">
                  Selected for Import: <strong>{summaryStats.selectedCount}</strong>
                </span>
                {summaryStats.newVendorCount > 0 && (
                  <span className="text-blue-700">
                    New Vendors: <strong>{summaryStats.newVendorCount}</strong>
                  </span>
                )}
                {summaryStats.duplicateCount > 0 && (
                  <span className="text-rose-700">
                    Duplicates Flagged: <strong>{summaryStats.duplicateCount}</strong>
                  </span>
                )}
                {summaryStats.mismatchCount > 0 && (
                  <span className="text-amber-700">
                    Math Discrepancies: <strong>{summaryStats.mismatchCount}</strong>
                  </span>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-200 bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-2 py-2">Use</th>
                      <th className="px-2 py-2">Row</th>
                      <th className="px-2 py-2">Vendor</th>
                      <th className="px-2 py-2">Bill Date</th>
                      <th className="px-2 py-2">Bill No</th>
                      <th className="px-2 py-2 text-right">Gross</th>
                      <th className="px-2 py-2 text-right">Disc %</th>
                      <th className="px-2 py-2 text-right">Sheet Net</th>
                      <th className="px-2 py-2 text-right">Ret (Pcs/₹)</th>
                      <th className="px-2 py-2 text-right">Paid</th>
                      <th className="px-2 py-2">Mode / Bank</th>
                      <th className="px-2 py-2">Override</th>
                      <th className="px-2 py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.rowIndex}
                        className={`border-b border-slate-100 ${
                          r.isDuplicate
                            ? 'bg-rose-50/50'
                            : r.hasMathDiscrepancy
                            ? 'bg-amber-50/40'
                            : ''
                        }`}
                      >
                        <td className="px-2 py-1.5">
                          <input
                            type="checkbox"
                            checked={r.selected}
                            disabled={r.isDuplicate || !r.vendorName || !r.billDate || !r.billNumber}
                            onChange={() => toggleRowSelect(r.rowIndex)}
                          />
                        </td>
                        <td className="px-2 py-1.5 font-mono text-slate-500">{r.rowIndex}</td>
                        <td className="px-2 py-1.5 font-semibold text-slate-900">{r.vendorName || '—'}</td>
                        <td className="px-2 py-1.5 tabular-nums">{formatDateIN(r.billDate)}</td>
                        <td className="px-2 py-1.5 font-mono">{r.billNumber || '—'}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{formatINR(r.grossAmount)}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{r.discountPct}%</td>
                        <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                          {formatINR(r.importedNetAmount)}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {r.returnPcs} / {formatINR(r.returnAmount)}
                        </td>
                        <td className="px-2 py-1.5 text-right font-semibold text-emerald-700 tabular-nums">
                          {formatINR(r.paymentAmount)}
                        </td>
                        <td className="px-2 py-1.5">
                          {r.paymentAmount > 0 ? `${r.paymentMode} (${r.bankName || '—'})` : '—'}
                        </td>
                        <td className="px-2 py-1.5">
                          {r.hasMathDiscrepancy ? (
                            <button
                              type="button"
                              onClick={() => toggleRowOverride(r.rowIndex)}
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                r.useManualOverride
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {r.useManualOverride ? 'Sheet Net' : 'Use Calc'}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          {r.issues.length === 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> OK
                            </span>
                          ) : (
                            <div className="space-y-0.5">
                              {r.issues.map((iss, idx) => (
                                <div
                                  key={idx}
                                  className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800"
                                >
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                                  {iss}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <span className="text-slate-500">
            Duplicate Bill Numbers for the same vendor &amp; session are blocked automatically.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || summaryStats.selectedCount === 0}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 font-bold text-white hover:bg-[#143763] disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {importing ? 'Importing...' : `Import ${summaryStats.selectedCount} Selected Bill(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
