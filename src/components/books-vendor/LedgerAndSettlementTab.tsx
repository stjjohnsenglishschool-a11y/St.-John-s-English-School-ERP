import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  FileCheck2,
  Printer,
  Scale,
  Upload,
} from 'lucide-react';
import { BooksVendorState, exportToCsv } from '../../lib/booksVendorDb';
import {
  computeVendorFinancialSummary,
  formatDateIN,
  formatINR,
  round2,
} from '../../lib/booksVendorEngine';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface LedgerAndSettlementTabProps {
  state: BooksVendorState;
  academicYear: string;
  selectedVendorId: string;
  onSelectVendorId: (id: string) => void;
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

interface ReconRow {
  ref_no: string;
  vendor_amount: number;
  erp_amount: number;
  difference: number;
  status: 'Matched' | 'Mismatch' | 'Missing in ERP';
}

export default function LedgerAndSettlementTab({
  state,
  academicYear,
  selectedVendorId,
  onSelectVendorId,
  onPrint,
  setToast,
}: LedgerAndSettlementTabProps) {
  const [subView, setSubView] = useState<'ledger' | 'reconciliation' | 'settlement'>('ledger');
  const [vendorReportedTotal, setVendorReportedTotal] = useState<string>('');
  const [reconRows, setReconRows] = useState<ReconRow[]>([]);
  const [noDuesConfirmed, setNoDuesConfirmed] = useState<Record<string, boolean>>({});

  const activeVendorId = selectedVendorId || state.vendors[0]?.vendor_id || '';
  const activeVendor = state.vendors.find((v) => v.vendor_id === activeVendorId);

  const vendorBills = useMemo(
    () =>
      state.bills
        .filter(
          (b) =>
            b.vendor_id === activeVendorId &&
            (!academicYear || b.academic_year === academicYear)
        )
        .sort((a, b) => a.bill_date.localeCompare(b.bill_date)),
    [state.bills, activeVendorId, academicYear]
  );

  const summary = useMemo(
    () =>
      computeVendorFinancialSummary({
        vendorId: activeVendorId,
        bills: vendorBills,
        installments: state.installments,
        payments: state.payments.filter((p) => !academicYear || p.academic_year === academicYear),
        returns: state.returns.filter((r) => !academicYear || r.academic_year === academicYear),
        refunds: state.refunds,
      }),
    [activeVendorId, vendorBills, state.installments, state.payments, state.returns, state.refunds, academicYear]
  );

  const runningLedger = useMemo(() => {
    const entries = state.vendorLedger
      .filter((l) => l.vendor_id === activeVendorId)
      .sort((a, b) => a.entry_date.localeCompare(b.entry_date));
    let bal = 0;
    return entries.map((e) => {
      bal = round2(bal + (e.credit_amount || 0) - (e.debit_amount || 0));
      return { ...e, computed_balance: bal };
    });
  }, [state.vendorLedger, activeVendorId]);

  const handleExportLedger = () => {
    if (!activeVendor) return;
    exportToCsv(
      `Vendor_Ledger_${activeVendor.vendor_code}_${academicYear}.csv`,
      ['Date', 'Doc Type', 'Doc No', 'Ref No', 'Narration', 'Debit (INR)', 'Credit (INR)', 'Running Balance (INR)'],
      runningLedger.map((e) => [
        e.entry_date,
        e.doc_type,
        e.doc_no,
        e.reference_no || '',
        e.narration,
        e.debit_amount,
        e.credit_amount,
        e.computed_balance,
      ])
    );
  };

  const handleStatementCsvUpload = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setToast('Upload a CSV with headers (BillNo, Amount) and at least one data row.');
      return;
    }

    const parsed: ReconRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 2) continue;
      const refNo = cols[0];
      const vAmt = round2(Number(cols[1].replace(/[^0-9.-]/g, '')) || 0);
      const matchBill = vendorBills.find(
        (b) => b.vendor_bill_no.toLowerCase() === refNo.toLowerCase()
      );
      if (!matchBill) {
        parsed.push({
          ref_no: refNo,
          vendor_amount: vAmt,
          erp_amount: 0,
          difference: vAmt,
          status: 'Missing in ERP',
        });
      } else {
        const erpAmt = round2(matchBill.net_bill_amount);
        const diff = round2(vAmt - erpAmt);
        parsed.push({
          ref_no: refNo,
          vendor_amount: vAmt,
          erp_amount: erpAmt,
          difference: diff,
          status: Math.abs(diff) < 0.01 ? 'Matched' : 'Mismatch',
        });
      }
    }
    setReconRows(parsed);
    setToast(`Reconciled ${parsed.length} vendor statement row(s) against ERP bills.`);
  };

  return (
    <div className="space-y-4">
      {/* Vendor 360 Selector & Sub-views */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Vendor 360° Workspace
            </label>
            <select
              value={activeVendorId}
              onChange={(e) => {
                onSelectVendorId(e.target.value);
                setReconRows([]);
              }}
              className="mt-0.5 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
            >
              {state.vendors.length === 0 ? (
                <option value="">No vendors added</option>
              ) : (
                state.vendors.map((v) => (
                  <option key={v.vendor_id} value={v.vendor_id}>
                    {v.vendor_code} · {v.vendor_name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubView('ledger')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                subView === 'ledger' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Vendor Ledger ({runningLedger.length})
            </button>
            <button
              type="button"
              onClick={() => setSubView('reconciliation')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                subView === 'reconciliation' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              Statement Reconciliation
            </button>
            <button
              type="button"
              onClick={() => setSubView('settlement')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                subView === 'settlement' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Annual Settlement &amp; No-Dues
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportLedger}
            disabled={!activeVendor}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> Export Ledger CSV
          </button>
          {activeVendor && (
            <button
              type="button"
              onClick={() =>
                onPrint({
                  type: 'settlement',
                  vendor: activeVendor,
                  academicYear,
                  summary,
                  bills: vendorBills,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#12375d]"
            >
              <Printer className="h-3.5 w-3.5" /> Print Settlement Statement
            </button>
          )}
        </div>
      </div>

      {/* Vendor 360 KPI Strip */}
      {activeVendor && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Net Bills</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
              {formatINR(summary.netPurchase)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Total Paid</div>
            <div className="mt-0.5 text-sm font-extrabold text-emerald-700 tabular-nums">
              {formatINR(summary.totalPayments)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Approved Returns</div>
            <div className="mt-0.5 text-sm font-extrabold text-indigo-700 tabular-nums">
              {formatINR(summary.approvedReturnCredit)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Adjusted Credit</div>
            <div className="mt-0.5 text-sm font-extrabold text-slate-900 tabular-nums">
              {formatINR(summary.adjustedCredit)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Avail. Vendor Credit</div>
            <div className="mt-0.5 text-sm font-extrabold text-blue-700 tabular-nums">
              {formatINR(summary.availableVendorCredit)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500">Closing Payable</div>
            <div className="mt-0.5 text-sm font-extrabold text-rose-700 tabular-nums">
              {formatINR(summary.outstandingPayable)}
            </div>
          </div>
        </div>
      )}

      {/* Sub-view A: Chronological Vendor Ledger */}
      {subView === 'ledger' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Doc Type</th>
                  <th className="px-3 py-2.5">Voucher / Bill No</th>
                  <th className="px-3 py-2.5">Narration</th>
                  <th className="px-3 py-2.5 text-right">Debit (Paid/Credit)</th>
                  <th className="px-3 py-2.5 text-right">Credit (Billed/Rev)</th>
                  <th className="px-3 py-2.5 text-right">Running Payable</th>
                </tr>
              </thead>
              <tbody>
                {runningLedger.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No financial ledger postings recorded yet for this vendor.
                    </td>
                  </tr>
                ) : (
                  runningLedger.map((entry) => (
                    <tr key={entry.ledger_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 tabular-nums">{formatDateIN(entry.entry_date)}</td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{entry.doc_type}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">{entry.doc_no}</td>
                      <td className="px-3 py-2.5 text-slate-600">{entry.narration}</td>
                      <td className="px-3 py-2.5 text-right font-medium text-emerald-700 tabular-nums">
                        {entry.debit_amount > 0 ? formatINR(entry.debit_amount, true) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-rose-700 tabular-nums">
                        {entry.credit_amount > 0 ? formatINR(entry.credit_amount, true) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                        {formatINR(entry.computed_balance, true)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-view B: Statement Reconciliation */}
      {subView === 'reconciliation' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-bold text-slate-900">Quick Closing Balance Reconciliation</div>
              <p className="mt-1 text-slate-600">
                Compare the vendor&apos;s statement closing balance against ERP net payable balance ({formatINR(summary.outstandingPayable)}).
              </p>
              <div className="mt-3 flex items-center gap-3">
                <input
                  type="number"
                  step="0.01"
                  value={vendorReportedTotal}
                  onChange={(e) => setVendorReportedTotal(e.target.value)}
                  placeholder="Enter Vendor Statement Balance (₹)"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 tabular-nums"
                />
                {vendorReportedTotal !== '' && (
                  <div
                    className={`font-bold tabular-nums ${
                      Math.abs(round2(Number(vendorReportedTotal) - summary.outstandingPayable)) < 0.01
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    Variance: {formatINR(round2(Number(vendorReportedTotal) - summary.outstandingPayable), true)}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div className="font-bold text-slate-900">Line-by-Line Statement CSV Match</div>
              <p className="mt-1 text-slate-600">
                Upload a 2-column CSV (<code>BillNo,Amount</code>) from the vendor statement to flag mismatches automatically.
              </p>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                Upload Vendor Statement CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    void handleStatementCsvUpload(e.target.files?.[0]);
                    e.currentTarget.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {reconRows.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className="px-3 py-2">Vendor Bill No</th>
                    <th className="px-3 py-2 text-right">Vendor Stmt Amt</th>
                    <th className="px-3 py-2 text-right">ERP Net Bill Amt</th>
                    <th className="px-3 py-2 text-right">Difference</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {reconRows.map((r, i) => (
                    <tr key={i} className="border-b border-slate-100">
                      <td className="px-3 py-2 font-mono font-bold">{r.ref_no}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(r.vendor_amount, true)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(r.erp_amount, true)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(r.difference, true)}</td>
                      <td className="px-3 py-2 font-bold">
                        <span
                          className={
                            r.status === 'Matched'
                              ? 'text-emerald-700'
                              : r.status === 'Mismatch'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-view C: Annual Vendor Settlement & No-Dues */}
      {subView === 'settlement' && activeVendor && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Annual Settlement &amp; No-Dues Summary · {activeVendor.vendor_name} ({academicYear})
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Pending Credit Claims: {formatINR(summary.pendingCreditClaim)} · Unadjusted Credit Carry-Forward:{' '}
                {formatINR(summary.availableVendorCredit)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {summary.outstandingPayable === 0 && summary.availableVendorCredit === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setNoDuesConfirmed((prev) => ({ ...prev, [activeVendor.vendor_id]: true }));
                    setToast(`Confirmed Annual No-Dues Settlement for ${activeVendor.vendor_name}.`);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {noDuesConfirmed[activeVendor.vendor_id] ? 'No-Dues Confirmed' : 'Confirm Annual No-Dues'}
                </button>
              ) : (
                <span className="text-xs font-semibold text-amber-700">
                  Clear open payables ({formatINR(summary.outstandingPayable)}) &amp; unadjusted credits ({formatINR(summary.availableVendorCredit)}) to issue No-Dues
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Bill No</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2 text-right">Net Bill</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Credit Adjusted</th>
                  <th className="px-3 py-2 text-right">Closing Outstanding</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {vendorBills.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No bills posted for {activeVendor.vendor_name} in {academicYear}.
                    </td>
                  </tr>
                ) : (
                  vendorBills.map((b) => (
                    <tr key={b.bill_id} className="border-b border-slate-100">
                      <td className="px-3 py-2 font-mono font-bold">{b.vendor_bill_no}</td>
                      <td className="px-3 py-2 tabular-nums">{formatDateIN(b.bill_date)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(b.net_bill_amount)}</td>
                      <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{formatINR(b.paid_amount)}</td>
                      <td className="px-3 py-2 text-right text-indigo-700 tabular-nums">{formatINR(b.credit_adjusted_amount)}</td>
                      <td className="px-3 py-2 text-right font-bold text-rose-700 tabular-nums">{formatINR(b.outstanding_amount)}</td>
                      <td className="px-3 py-2 font-semibold">{b.payment_status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
