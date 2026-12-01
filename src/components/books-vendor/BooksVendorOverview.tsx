import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Play,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { BooksVendorState, exportToCsv } from '../../lib/booksVendorDb';
import {
  AcceptanceTestResult,
  computeVendorFinancialSummary,
  formatDateIN,
  formatINR,
  round2,
  runMandatoryAcceptanceTests,
  todayISO,
} from '../../lib/booksVendorEngine';

interface BooksVendorOverviewProps {
  state: BooksVendorState;
  academicYear: string;
  onNavigateTab: (tab: string) => void;
  onSelectVendorWorkspace: (vendorId: string) => void;
  onOpenSqlModal: () => void;
}

export default function BooksVendorOverview({
  state,
  academicYear,
  onNavigateTab,
  onSelectVendorWorkspace,
  onOpenSqlModal,
}: BooksVendorOverviewProps) {
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [testResults, setTestResults] = useState<AcceptanceTestResult[] | null>(null);

  const filteredBills = useMemo(
    () =>
      state.bills.filter(
        (b) =>
          (!academicYear || b.academic_year === academicYear) &&
          (!selectedVendorId || b.vendor_id === selectedVendorId)
      ),
    [state.bills, academicYear, selectedVendorId]
  );

  const filteredPayments = useMemo(
    () =>
      state.payments.filter(
        (p) =>
          (!academicYear || p.academic_year === academicYear) &&
          (!selectedVendorId || p.vendor_id === selectedVendorId)
      ),
    [state.payments, academicYear, selectedVendorId]
  );

  const filteredReturns = useMemo(
    () =>
      state.returns.filter(
        (r) =>
          (!academicYear || r.academic_year === academicYear) &&
          (!selectedVendorId || r.vendor_id === selectedVendorId)
      ),
    [state.returns, academicYear, selectedVendorId]
  );

  const filteredInstallments = useMemo(
    () =>
      state.installments.filter(
        (i) => !selectedVendorId || i.vendor_id === selectedVendorId
      ),
    [state.installments, selectedVendorId]
  );

  const summary = useMemo(
    () =>
      computeVendorFinancialSummary({
        vendorId: selectedVendorId || undefined,
        bills: filteredBills,
        installments: filteredInstallments,
        payments: filteredPayments,
        returns: filteredReturns,
        refunds: state.refunds.filter((f) => !selectedVendorId || f.vendor_id === selectedVendorId),
      }),
    [selectedVendorId, filteredBills, filteredInstallments, filteredPayments, filteredReturns, state.refunds]
  );

  const today = todayISO();
  const upcomingInsts = useMemo(
    () =>
      filteredInstallments
        .filter((i) => round2(i.outstanding_amount) > 0)
        .sort((a, b) => a.due_date.localeCompare(b.due_date))
        .slice(0, 8),
    [filteredInstallments]
  );

  const totalStockUnits = useMemo(
    () => state.books.reduce((s, b) => s + (b.current_stock || 0), 0),
    [state.books]
  );
  const totalDamagedUnits = useMemo(
    () => state.books.reduce((s, b) => s + (b.damaged_stock || 0), 0),
    [state.books]
  );
  const totalReturnedUnits = useMemo(
    () => filteredReturns.reduce((s, r) => s + (r.total_return_qty || 0), 0),
    [filteredReturns]
  );

  const vendorBreakdown = useMemo(() => {
    return state.vendors.map((v) => {
      const s = computeVendorFinancialSummary({
        vendorId: v.vendor_id,
        bills: state.bills.filter((b) => !academicYear || b.academic_year === academicYear),
        installments: state.installments,
        payments: state.payments.filter((p) => !academicYear || p.academic_year === academicYear),
        returns: state.returns.filter((r) => !academicYear || r.academic_year === academicYear),
        refunds: state.refunds,
      });
      return { vendor: v, ...s };
    });
  }, [state, academicYear]);

  const handleExportSummary = () => {
    exportToCsv(
      `Books_Vendor_Summary_${academicYear}.csv`,
      [
        'Vendor Code',
        'Vendor Name',
        'Gross Purchase (INR)',
        'Discount (INR)',
        'Net Purchase (INR)',
        'Payments Made (INR)',
        'Approved Return Credit (INR)',
        'Adjusted Credit (INR)',
        'Available Credit (INR)',
        'Outstanding Payable (INR)',
        'Overdue (INR)',
      ],
      vendorBreakdown.map((v) => [
        v.vendor.vendor_code,
        v.vendor.vendor_name,
        v.grossPurchase,
        v.totalDiscount,
        v.netPurchase,
        v.totalPayments,
        v.approvedReturnCredit,
        v.adjustedCredit,
        v.availableVendorCredit,
        v.outstandingPayable,
        v.overduePayable,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Filter & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500">
              Filter by Book Vendor
            </label>
            <select
              value={selectedVendorId}
              onChange={(e) => setSelectedVendorId(e.target.value)}
              className="mt-1 h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
            >
              <option value="">All Book Vendors ({state.vendors.length})</option>
              {state.vendors.map((v) => (
                <option key={v.vendor_id} value={v.vendor_id}>
                  {v.vendor_code} · {v.vendor_name}
                </option>
              ))}
            </select>
          </div>
          <div className="border-l border-slate-200 pl-3 text-xs text-slate-600">
            <div>Academic Session: <strong className="text-slate-900">{academicYear}</strong></div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {state.agreements.filter((a) => a.status === 'Active').length} active agreements ·{' '}
              {state.purchaseOrders.length} POs · {filteredBills.length} bills
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTestResults(runMandatoryAcceptanceTests())}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Play className="h-3.5 w-3.5 text-blue-600" />
            Run 10-Case Financial Self-Test
          </button>
          <button
            type="button"
            onClick={handleExportSummary}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export Summary CSV
          </button>
          <button
            type="button"
            onClick={onOpenSqlModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3 py-2 text-xs font-semibold text-white hover:bg-[#12375d]"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
            Supabase Tables
          </button>
        </div>
      </div>

      {/* Financial KPI Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Gross Purchase</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
            {formatINR(summary.grossPurchase)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Disc: {formatINR(summary.totalDiscount)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Net Posted Bills</div>
          <div className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
            {formatINR(summary.netPurchase)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {filteredBills.length} posted invoices
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payments Made</div>
          <div className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
            {formatINR(summary.totalPayments)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Advance: {formatINR(summary.vendorAdvance)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Approved Return Credit</div>
          <div className="mt-1 text-lg font-extrabold text-indigo-700 tabular-nums">
            {formatINR(summary.approvedReturnCredit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
            Adjusted: {formatINR(summary.adjustedCredit)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Available Vendor Credit</div>
          <div className="mt-1 text-lg font-extrabold text-blue-700 tabular-nums">
            {formatINR(summary.availableVendorCredit)}
          </div>
          <div className="mt-1 text-[11px] text-amber-700 tabular-nums">
            Pending Claim: {formatINR(summary.pendingCreditClaim)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Outstanding Payable</div>
          <div className="mt-1 text-lg font-extrabold text-rose-700 tabular-nums">
            {formatINR(summary.outstandingPayable)}
          </div>
          <div className="mt-1 text-[11px] text-rose-600 tabular-nums">
            Overdue: {formatINR(summary.overduePayable)}
          </div>
        </div>
      </div>

      {/* Operational Inventory Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <button
          type="button"
          onClick={() => onNavigateTab('vendors')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Active Book Vendors</div>
          <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
            {state.vendors.filter((v) => v.is_active).length}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('vendors')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Publishers &amp; Books</div>
          <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
            {state.publishers.length} · {state.books.length}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('agreements')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Active Agreements</div>
          <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
            {state.agreements.filter((a) => a.status === 'Active').length}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('grn')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Usable Book Stock</div>
          <div className="mt-0.5 text-base font-bold text-emerald-700 tabular-nums">
            {totalStockUnits.toLocaleString('en-IN')} vols
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('grn')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Damaged / Rejected</div>
          <div className="mt-0.5 text-base font-bold text-amber-700 tabular-nums">
            {totalDamagedUnits.toLocaleString('en-IN')} vols
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigateTab('returns')}
          className="rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-blue-300"
        >
          <div className="text-[11px] text-slate-500">Returned Books</div>
          <div className="mt-0.5 text-base font-bold text-indigo-700 tabular-nums">
            {totalReturnedUnits.toLocaleString('en-IN')} vols
          </div>
        </button>
      </div>

      {/* Acceptance Test Results (if triggered) */}
      {testResults && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Mandatory Financial Engine Acceptance Verification ({testResults.filter((r) => r.passed).length}/10 Passed)
            </div>
            <button
              type="button"
              onClick={() => setTestResults(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Dismiss
            </button>
          </div>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Scenario</th>
                  <th className="px-3 py-2">Expected</th>
                  <th className="px-3 py-2">Calculated</th>
                  <th className="px-3 py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {testResults.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2 font-mono tabular-nums">{r.id}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{r.name}</td>
                    <td className="px-3 py-2 text-slate-600 tabular-nums">{r.expected}</td>
                    <td className="px-3 py-2 font-mono text-slate-800 tabular-nums">{r.actual}</td>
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

      {/* Two-Column Split: Vendor Financial Summary & Upcoming Installments */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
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
              Manage Vendors
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Vendor</th>
                  <th className="px-3 py-2.5 text-right">Net Purchase</th>
                  <th className="px-3 py-2.5 text-right">Paid</th>
                  <th className="px-3 py-2.5 text-right">Return Credit</th>
                  <th className="px-3 py-2.5 text-right">Avail. Credit</th>
                  <th className="px-3 py-2.5 text-right">Outstanding</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {vendorBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No book vendors added yet. Go to Vendors &amp; Publishers to register a vendor.
                    </td>
                  </tr>
                ) : (
                  vendorBreakdown.map((row) => (
                    <tr key={row.vendor.vendor_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{row.vendor.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.vendor.vendor_code} · {row.vendor.vendor_type}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(row.netPurchase)}</td>
                      <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{formatINR(row.totalPayments)}</td>
                      <td className="px-3 py-2.5 text-right text-indigo-700 tabular-nums">{formatINR(row.approvedReturnCredit)}</td>
                      <td className="px-3 py-2.5 text-right text-blue-700 tabular-nums">{formatINR(row.availableVendorCredit)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-rose-700 tabular-nums">{formatINR(row.outstandingPayable)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectVendorWorkspace(row.vendor.vendor_id)}
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          360° Workspace
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming & Overdue Installments */}
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="text-sm font-bold text-slate-900">Installments Due &amp; Overdue</div>
            <button
              type="button"
              onClick={() => onNavigateTab('bills')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              All Schedules
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {upcomingInsts.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No pending payment installments.
              </div>
            ) : (
              upcomingInsts.map((inst) => {
                const isOverdue = inst.due_date < today;
                return (
                  <div key={inst.installment_id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {inst.vendor_name} · #{inst.installment_no}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Bill {inst.vendor_bill_no} · Due {formatDateIN(inst.due_date)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-slate-900 tabular-nums">
                        {formatINR(inst.outstanding_amount)}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          isOverdue ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      >
                        {isOverdue ? 'Overdue' : inst.due_date === today ? 'Due Today' : 'Upcoming'}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
