import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { BooksVendorState, exportToCsv, exportToXlsx } from '../../lib/booksVendorDb';
import {
  AcceptanceTestResult,
  computeOverviewSummary,
  computeVendorSummaries,
  formatDateIN,
  formatINR,
  runSimplifiedFinancialVerification,
} from '../../lib/booksVendorEngine';
import { ComputedBillSummary } from '../../lib/booksVendorTypes';

interface BooksVendorOverviewProps {
  state: BooksVendorState;
  billSummaries: ComputedBillSummary[];
  academicYear: string;
  canEditFinance: boolean;
  onNavigateTab: (tab: 'overview' | 'vendors' | 'bills' | 'payments_returns' | 'ledger_reports') => void;
  onQuickAddBill: () => void;
  onOpenVendorLedger: (vendorId: string) => void;
}

export default function BooksVendorOverview({
  state,
  billSummaries,
  academicYear,
  canEditFinance,
  onNavigateTab,
  onQuickAddBill,
  onOpenVendorLedger,
}: BooksVendorOverviewProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [testResults, setTestResults] = useState<AcceptanceTestResult[] | null>(null);

  const sessionFilteredSummaries = useMemo(
    () =>
      billSummaries.filter(
        (b) =>
          (!academicYear || academicYear === 'ALL' || b.academic_year === academicYear) &&
          (!selectedVendorId || b.vendor_id === selectedVendorId)
      ),
    [billSummaries, academicYear, selectedVendorId]
  );

  const kpis = useMemo(
    () =>
      computeOverviewSummary({
        billSummaries: sessionFilteredSummaries,
        vendors: state.vendors,
        selectedVendorId: selectedVendorId || undefined,
      }),
    [sessionFilteredSummaries, state.vendors, selectedVendorId]
  );

  const vendorRows = useMemo(() => {
    const allSession = billSummaries.filter(
      (b) => !academicYear || academicYear === 'ALL' || b.academic_year === academicYear
    );
    const list = computeVendorSummaries({
      vendors: selectedVendorId
        ? state.vendors.filter((v) => v.vendor_id === selectedVendorId)
        : state.vendors,
      billSummaries: allSession,
    });
    return list.sort((a, b) => b.netOutstanding - a.netOutstanding || b.netPurchase - a.netPurchase);
  }, [billSummaries, state.vendors, academicYear, selectedVendorId]);

  const recentBills = useMemo(
    () =>
      [...sessionFilteredSummaries]
        .sort((a, b) => b.bill_date.localeCompare(a.bill_date))
        .slice(0, 8),
    [sessionFilteredSummaries]
  );

  const handleExportSummaryXlsx = async () => {
    const filePrefix = isOther ? 'Other_Vendor_Summary' : 'Books_Vendor_Summary';
    await exportToXlsx(`${filePrefix}_${academicYear || 'All'}.xlsx`, [
      {
        name: 'Vendor Summary',
        headers: [
          'Vendor Code',
          'Vendor Name',
          'Status',
          'Bills',
          'Paid',
          'Partial',
          'Unpaid',
          'Credit',
          'Gross Purchase',
          'Discount',
          'Net Purchase',
          'Return Pcs',
          'Return Amount',
          'Total Payment',
          'Net Outstanding',
        ],
        rows: vendorRows.map((r) => [
          r.vendor.vendor_code,
          r.vendor.vendor_name,
          r.vendor.is_active ? 'Active' : 'Inactive',
          r.totalBills,
          r.paidBills,
          r.partialBills,
          r.unpaidBills,
          r.creditBills,
          r.grossPurchase,
          r.totalDiscount,
          r.netPurchase,
          r.returnQty,
          r.returnAmount,
          r.totalPayments,
          r.netOutstanding,
        ]),
      },
    ]);
  };

  const handleExportSummaryCsv = () => {
    const filePrefix = isOther ? 'Other_Vendor_Summary' : 'Books_Vendor_Summary';
    exportToCsv(
      `${filePrefix}_${academicYear || 'All'}.csv`,
      [
        'Vendor Code',
        'Vendor Name',
        'Bills',
        'Gross Purchase',
        'Discount',
        'Net Purchase',
        'Return Pcs',
        'Return Amount',
        'Total Payment',
        'Net Outstanding',
      ],
      vendorRows.map((r) => [
        r.vendor.vendor_code,
        r.vendor.vendor_name,
        r.totalBills,
        r.grossPurchase,
        r.totalDiscount,
        r.netPurchase,
        r.returnQty,
        r.returnAmount,
        r.totalPayments,
        r.netOutstanding,
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* Filter & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500">
              Vendor Filter
            </label>
            <select
              value={selectedVendorId}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              className="mt-1 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
            >
              <option value="">All Vendors ({state.vendors.length})</option>
              {state.vendors.map((v) => (
                <option key={v.vendor_id} value={v.vendor_id}>
                  {v.vendor_name} {!v.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="border-l border-slate-200 pl-3 text-xs text-slate-600">
            <div>
              Session:{' '}
              <strong className="text-slate-900">
                {academicYear === 'ALL' ? 'All Academic Sessions' : academicYear}
              </strong>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {kpis.totalBills} purchase bill(s) · {kpis.activeVendors} active vendor(s)
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditFinance && (
            <button
              type="button"
              onClick={onQuickAddBill}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#143763]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Purchase Bill
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleExportSummaryXlsx()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportSummaryCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => setTestResults(runSimplifiedFinancialVerification())}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Play className="h-3.5 w-3.5 text-blue-600" /> Verify Formula Engine
          </button>
        </div>
      </div>

      {/* Primary Financial KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">Total Active Vendors</div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
            {kpis.activeVendors}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Total registered: {state.vendors.length}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">Total Gross Purchase</div>
          <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
            {formatINR(kpis.totalGrossPurchase)}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700 tabular-nums">
            Discount: {formatINR(kpis.totalDiscount)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">Net Purchase Amount</div>
          <div className="mt-1 text-xl font-extrabold text-[#0b213d] tabular-nums">
            {formatINR(kpis.netPurchase)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            Across {kpis.totalBills} bill(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">
            {isOther ? 'Total Goods Return Amount' : 'Total Book Return Amount'}
          </div>
          <div className="mt-1 text-xl font-extrabold text-indigo-700 tabular-nums">
            {formatINR(kpis.totalReturnAmount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
            {kpis.totalReturnQty.toLocaleString('en-IN')} returned pcs
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="text-[11px] font-semibold text-slate-500">Total Payment Amount</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
            {formatINR(kpis.totalPaymentAmount)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Completed installments
          </div>
        </div>
      </div>

      {/* Outstanding & Bill Status KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 sm:col-span-2">
          <div className="text-[11px] font-semibold text-rose-700">Total Outstanding Amount</div>
          <div className="mt-1 text-xl font-extrabold text-rose-700 tabular-nums">
            {formatINR(kpis.totalOutstandingAmount)}
          </div>
          <div className="mt-0.5 flex flex-wrap gap-3 text-[11px] text-slate-600 tabular-nums">
            <span>Payable Due: {formatINR(kpis.positiveReceivableDue)}</span>
            {kpis.availableCreditBalance > 0 && (
              <span className="font-semibold text-blue-700">
                Vendor Credit: {formatINR(kpis.availableCreditBalance)}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('bills')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300"
        >
          <div className="text-[11px] font-semibold text-slate-500">Fully Paid Bills</div>
          <div className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
            {kpis.paidBillsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Zero balance</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('bills')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-amber-300"
        >
          <div className="text-[11px] font-semibold text-slate-500">Partially Paid Bills</div>
          <div className="mt-1 text-xl font-extrabold text-amber-600 tabular-nums">
            {kpis.partialBillsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Installment balance open</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('bills')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-rose-300"
        >
          <div className="text-[11px] font-semibold text-slate-500">
            Unpaid Bills {kpis.creditBillsCount > 0 ? `/ Credit (${kpis.creditBillsCount})` : ''}
          </div>
          <div className="mt-1 text-xl font-extrabold text-rose-700 tabular-nums">
            {kpis.unpaidBillsCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">No payment recorded</div>
        </button>
      </div>

      {/* Formula Verification Panel */}
      {testResults && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Paise-Exact Calculation Engine Check ({testResults.filter((r) => r.passed).length}/{testResults.length} Passed)
            </div>
            <button
              type="button"
              onClick={() => setTestResults(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <div className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Test Case</th>
                  <th className="px-3 py-2">Expected</th>
                  <th className="px-3 py-2">Calculated</th>
                  <th className="px-3 py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {testResults.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2 font-mono">{r.id}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 text-slate-600">{r.expected}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">{r.actual}</td>
                    <td className="px-3 py-2 font-bold">
                      <span className={r.passed ? 'text-emerald-700' : 'text-rose-700'}>
                        {r.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Breakdown & Recent Bills */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              Vendor-wise Financial Summary
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('vendors')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Vendor Master →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Vendor</th>
                  <th className="px-3 py-2 text-right">Bills</th>
                  <th className="px-3 py-2 text-right">Net Purchase</th>
                  <th className="px-3 py-2 text-right">Returns</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Due / Credit</th>
                  <th className="px-3 py-2 text-right">Ledger</th>
                </tr>
              </thead>
              <tbody>
                {vendorRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No vendors found. Add vendors in Vendor Master or import from your Google Sheet in Purchase Bills.
                    </td>
                  </tr>
                ) : (
                  vendorRows.map((row) => (
                    <tr key={row.vendor.vendor_id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900">{row.vendor.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.vendor.vendor_code} · Disc {row.vendor.default_discount_pct}%
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{row.totalBills}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(row.netPurchase)}</td>
                      <td className="px-3 py-2 text-right text-indigo-700 tabular-nums">
                        {formatINR(row.returnAmount)}
                      </td>
                      <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">
                        {formatINR(row.totalPayments)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-bold tabular-nums ${
                          row.netOutstanding < 0
                            ? 'text-blue-700'
                            : row.netOutstanding === 0
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {formatINR(row.netOutstanding)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenVendorLedger(row.vendor.vendor_id)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Ledger
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Purchase Bills */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-bold text-slate-900">Recent Purchase Bills</div>
            <button
              type="button"
              onClick={() => onNavigateTab('bills')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              Open Register →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {recentBills.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No purchase bills recorded for this selection.
              </div>
            ) : (
              recentBills.map((b) => (
                <div key={b.bill_id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {b.vendor_name} · <span className="font-mono">{b.bill_number}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatDateIN(b.bill_date)} · Net {formatINR(b.net_bill_amount)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-bold tabular-nums ${
                        b.status === 'Paid'
                          ? 'text-emerald-700'
                          : b.status === 'Credit'
                          ? 'text-blue-700'
                          : b.status === 'Partial'
                          ? 'text-amber-600'
                          : 'text-rose-700'
                      }`}
                    >
                      {formatINR(b.due_amount)}
                    </div>
                    <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      {b.status}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
