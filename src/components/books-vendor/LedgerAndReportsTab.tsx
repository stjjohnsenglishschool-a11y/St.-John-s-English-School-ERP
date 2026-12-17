import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import {
  BooksVendorState,
  exportReportToPdf,
  exportToCsv,
  exportToXlsx,
} from '../../lib/booksVendorDb';
import {
  buildVendorLedger,
  computeOverviewSummary,
  computeVendorSummaries,
  formatDateIN,
  formatINR,
  fromPaise,
  toPaise,
} from '../../lib/booksVendorEngine';
import { ComputedBillSummary } from '../../lib/booksVendorTypes';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface LedgerAndReportsTabProps {
  state: BooksVendorState;
  billSummaries: ComputedBillSummary[];
  academicYear: string;
  selectedVendorId: string;
  onSelectVendorId: (id: string) => void;
  onPrint: (doc: PrintDocPayload) => void;
}

type ReportKey =
  | 'all_purchase_register'
  | 'vendor_outstanding'
  | 'bill_outstanding'
  | 'installment_history'
  | 'book_return_register'
  | 'fully_paid_bills'
  | 'unpaid_partial_bills'
  | 'session_financial_summary';

const REPORT_OPTIONS: { id: ReportKey; label: string; desc: string }[] = [
  { id: 'all_purchase_register', label: '1. All Vendor Purchase Register', desc: 'Complete bill-wise register with gross, discount, net, return, payment & due' },
  { id: 'vendor_outstanding', label: '2. Vendor-wise Outstanding Report', desc: 'Vendor totals across purchase, returns, payments, and net balance' },
  { id: 'bill_outstanding', label: '3. Bill-wise Outstanding Report', desc: 'All bills with pending receivable balance (Due > 0)' },
  { id: 'installment_history', label: '4. Installment Payment History Report', desc: 'Detailed installment payment log with mode, bank, UTR/cheque & status' },
  { id: 'book_return_register', label: '5. Book Return Register', desc: 'Returned book quantities, credit notes, approval status & return credit' },
  { id: 'fully_paid_bills', label: '6. Fully Paid Bills Report', desc: 'Settled purchase bills with zero outstanding balance' },
  { id: 'unpaid_partial_bills', label: '7. Unpaid & Partially Paid Bills Report', desc: 'Bills requiring follow-up payment or installment settlement' },
  { id: 'session_financial_summary', label: '8. Academic Session-wise Financial Summary', desc: 'Session totals comparing purchase, returns, payments & outstanding' },
];

export default function LedgerAndReportsTab({
  state,
  billSummaries,
  academicYear,
  selectedVendorId,
  onSelectVendorId,
  onPrint,
}: LedgerAndReportsTabProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [subView, setSubView] = useState<'ledger' | 'reports'>('ledger');
  const [ledgerAllSessions, setLedgerAllSessions] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [reportKey, setReportKey] = useState<ReportKey>('all_purchase_register');
  const [reportVendorId, setReportVendorId] = useState('');

  const reportOptions = useMemo(
    () =>
      REPORT_OPTIONS.map((r) =>
        r.id === 'book_return_register' && isOther
          ? {
              ...r,
              label: '5. Goods Return Register',
              desc: 'Returned item quantities, credit notes, approval status & return credit',
            }
          : r
      ),
    [isOther]
  );

  const activeVendorId =
    selectedVendorId || state.vendors.find((v) => v.is_active)?.vendor_id || state.vendors[0]?.vendor_id || '';
  const activeVendor = useMemo(
    () => state.vendors.find((v) => v.vendor_id === activeVendorId) || null,
    [state.vendors, activeVendorId]
  );

  // ---------------- 1. VENDOR LEDGER ----------------
  const rawLedgerRows = useMemo(() => {
    if (!activeVendorId) return [];
    const sess = ledgerAllSessions || academicYear === 'ALL' ? undefined : academicYear;
    return buildVendorLedger({
      vendorId: activeVendorId,
      academicYear: sess,
      billSummaries,
      payments: state.payments,
      returns: state.returns,
      creditAdjustments: state.creditAdjustments,
      returnLabel: isOther ? 'Goods Return' : 'Book Return',
    });
  }, [activeVendorId, ledgerAllSessions, academicYear, billSummaries, state.payments, state.returns, state.creditAdjustments, isOther]);

  const filteredLedgerRows = useMemo(() => {
    return rawLedgerRows.filter((r) => {
      if (dateFrom && r.entry_date < dateFrom) return false;
      if (dateTo && r.entry_date > dateTo) return false;
      return true;
    });
  }, [rawLedgerRows, dateFrom, dateTo]);

  const ledgerSummary = useMemo(() => {
    const sess = ledgerAllSessions || academicYear === 'ALL' ? undefined : academicYear;
    const vBills = billSummaries.filter(
      (b) => b.vendor_id === activeVendorId && (!sess || b.academic_year === sess)
    );
    let grossP = 0,
      netP = 0,
      retP = 0,
      payP = 0,
      dueP = 0;
    for (const b of vBills) {
      grossP += toPaise(b.gross_amount);
      netP += toPaise(b.net_bill_amount);
      retP += toPaise(b.return_amount);
      payP += toPaise(b.total_payment);
      dueP += toPaise(b.due_amount);
    }
    return {
      grossPurchase: fromPaise(grossP),
      netPurchase: fromPaise(netP),
      totalReturns: fromPaise(retP),
      totalPaid: fromPaise(payP),
      closingBalance: fromPaise(dueP),
    };
  }, [activeVendorId, ledgerAllSessions, academicYear, billSummaries]);

  const handleExportLedgerXlsx = async () => {
    if (!activeVendor) return;
    const prefix = isOther ? 'Other_Vendor_Ledger' : 'Vendor_Ledger';
    await exportToXlsx(`${prefix}_${activeVendor.vendor_name.replace(/\s+/g, '_')}.xlsx`, [
      {
        name: 'Vendor Ledger',
        headers: [
          'Date',
          'Entry Type',
          'Bill / Ref No',
          'Mode',
          'Bank Name',
          'Narration',
          'Debit (Paid / Return)',
          'Credit (Purchase Bill)',
          'Running Balance',
        ],
        rows: filteredLedgerRows.map((r) => [
          formatDateIN(r.entry_date),
          r.entry_type,
          r.reference_no,
          r.payment_mode,
          r.bank_name,
          r.narration,
          r.debit_amount,
          r.credit_amount,
          r.running_balance,
        ]),
      },
    ]);
  };

  const handleExportLedgerCsv = () => {
    if (!activeVendor) return;
    const prefix = isOther ? 'Other_Vendor_Ledger' : 'Vendor_Ledger';
    exportToCsv(
      `${prefix}_${activeVendor.vendor_name.replace(/\s+/g, '_')}.csv`,
      ['Date', 'Entry Type', 'Ref No', 'Mode', 'Bank', 'Narration', 'Debit', 'Credit', 'Balance'],
      filteredLedgerRows.map((r) => [
        formatDateIN(r.entry_date),
        r.entry_type,
        r.reference_no,
        r.payment_mode,
        r.bank_name,
        r.narration,
        r.debit_amount,
        r.credit_amount,
        r.running_balance,
      ])
    );
  };

  const handleExportLedgerPdf = () => {
    if (!activeVendor) return;
    const prefix = isOther ? 'Other_Vendor_Ledger' : 'Vendor_Ledger';
    exportReportToPdf({
      filename: `${prefix}_${activeVendor.vendor_name.replace(/\s+/g, '_')}.pdf`,
      title: `Vendor Ledger: ${activeVendor.vendor_name}`,
      subtitle: `Session: ${ledgerAllSessions ? 'All Sessions' : academicYear} | Closing Balance: ${formatINR(
        ledgerSummary.closingBalance,
        true
      )}`,
      headers: ['Date', 'Type', 'Ref No', 'Mode', 'Bank', 'Narration', 'Debit', 'Credit', 'Balance'],
      rows: filteredLedgerRows.map((r) => [
        formatDateIN(r.entry_date),
        r.entry_type,
        r.reference_no,
        r.payment_mode,
        r.bank_name,
        r.narration,
        r.debit_amount > 0 ? formatINR(r.debit_amount, true) : '—',
        r.credit_amount > 0 ? formatINR(r.credit_amount, true) : '—',
        formatINR(r.running_balance, true),
      ]),
      totalsRow: [
        '',
        'SUMMARY',
        '',
        '',
        '',
        'Net Purchase vs Payments & Returns',
        formatINR(ledgerSummary.totalPaid + ledgerSummary.totalReturns, true),
        formatINR(ledgerSummary.netPurchase, true),
        formatINR(ledgerSummary.closingBalance, true),
      ],
    });
  };

  // ---------------- 2. EIGHT FINANCIAL REPORTS ----------------
  const vendorMap = useMemo(
    () => new Map(state.vendors.map((v) => [v.vendor_id, v])),
    [state.vendors]
  );
  const summaryMap = useMemo(
    () => new Map(billSummaries.map((s) => [s.bill_id, s])),
    [billSummaries]
  );

  const reportData = useMemo(() => {
    const matchSession = (yr?: string) => !academicYear || academicYear === 'ALL' || yr === academicYear;
    const matchVendor = (vid?: string) => !reportVendorId || vid === reportVendorId;
    const matchDate = (dt?: string) =>
      (!dateFrom || (dt || '') >= dateFrom) && (!dateTo || (dt || '') <= dateTo);

    const billsInScope = billSummaries.filter(
      (b) => matchSession(b.academic_year) && matchVendor(b.vendor_id) && matchDate(b.bill_date)
    );

    const spec = reportOptions.find((r) => r.id === reportKey)!;

    if (reportKey === 'all_purchase_register' || reportKey === 'bill_outstanding' || reportKey === 'fully_paid_bills' || reportKey === 'unpaid_partial_bills') {
      const filtered =
        reportKey === 'bill_outstanding'
          ? billsInScope.filter((b) => toPaise(b.due_amount) > 0)
          : reportKey === 'fully_paid_bills'
          ? billsInScope.filter((b) => b.status === 'Paid')
          : reportKey === 'unpaid_partial_bills'
          ? billsInScope.filter((b) => b.status === 'Unpaid' || b.status === 'Partial')
          : billsInScope;

      let g = 0, d = 0, n = 0, rPcs = 0, rAmt = 0, p = 0, due = 0;
      for (const b of filtered) {
        g += toPaise(b.gross_amount);
        d += toPaise(b.discount_amount);
        n += toPaise(b.net_bill_amount);
        rPcs += b.return_pcs;
        rAmt += toPaise(b.return_amount);
        p += toPaise(b.total_payment);
        due += toPaise(b.due_amount);
      }

      return {
        title: spec.label.replace(/^\d+\.\s*/, ''),
        subtitle: `Session: ${academicYear} | Rows: ${filtered.length}`,
        headers: [
          'SL',
          'Vendor',
          'Date',
          'Bill No',
          'Gross',
          'Disc %',
          'Disc Amt',
          'Net Bill',
          'Ret Pcs',
          'Ret Amt',
          'Paid',
          'Mode',
          'Due',
          'Status',
        ],
        rows: filtered.map((b, i) => [
          i + 1,
          b.vendor_name,
          formatDateIN(b.bill_date),
          b.bill_number,
          b.gross_amount,
          b.discount_percentage,
          b.discount_amount,
          b.net_bill_amount,
          b.return_pcs,
          b.return_amount,
          b.total_payment,
          b.payment_mode,
          b.due_amount,
          b.status,
        ]),
        totalsRow: [
          '',
          'TOTAL',
          '',
          `${filtered.length} Bills`,
          fromPaise(g),
          '',
          fromPaise(d),
          fromPaise(n),
          rPcs,
          fromPaise(rAmt),
          fromPaise(p),
          '',
          fromPaise(due),
          '',
        ],
      };
    }

    if (reportKey === 'vendor_outstanding') {
      const vList = computeVendorSummaries({
        vendors: reportVendorId ? state.vendors.filter((v) => v.vendor_id === reportVendorId) : state.vendors,
        billSummaries: billsInScope,
      });
      let g = 0, d = 0, n = 0, rPcs = 0, rAmt = 0, p = 0, out = 0;
      for (const v of vList) {
        g += toPaise(v.grossPurchase);
        d += toPaise(v.totalDiscount);
        n += toPaise(v.netPurchase);
        rPcs += v.returnQty;
        rAmt += toPaise(v.returnAmount);
        p += toPaise(v.totalPayments);
        out += toPaise(v.netOutstanding);
      }
      return {
        title: 'Vendor-wise Outstanding Report',
        subtitle: `Session: ${academicYear} | Vendors: ${vList.length}`,
        headers: ['Vendor Code', 'Vendor Name', 'Bills', 'Gross Purchase', 'Discount', 'Net Purchase', 'Ret Pcs', 'Ret Amt', 'Total Paid', 'Net Outstanding'],
        rows: vList.map((v) => [
          v.vendor.vendor_code,
          v.vendor.vendor_name,
          v.totalBills,
          v.grossPurchase,
          v.totalDiscount,
          v.netPurchase,
          v.returnQty,
          v.returnAmount,
          v.totalPayments,
          v.netOutstanding,
        ]),
        totalsRow: [
          '',
          'TOTAL',
          vList.reduce((s, v) => s + v.totalBills, 0),
          fromPaise(g),
          fromPaise(d),
          fromPaise(n),
          rPcs,
          fromPaise(rAmt),
          fromPaise(p),
          fromPaise(out),
        ],
      };
    }

    if (reportKey === 'installment_history') {
      const pays = state.payments
        .filter((p) => matchSession(p.academic_year) && matchVendor(p.vendor_id) && matchDate(p.payment_date))
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date));
      const totalPaidP = pays
        .filter((p) => p.status === 'Completed')
        .reduce((s, p) => s + toPaise(p.payment_amount), 0);
      return {
        title: 'Installment Payment History Report',
        subtitle: `Session: ${academicYear} | Installments: ${pays.length}`,
        headers: ['Date', 'Vendor', 'Bill No', 'Inst #', 'Mode', 'Bank', 'UTR / Ref', 'Status', 'Amount'],
        rows: pays.map((p) => {
          const b = summaryMap.get(p.bill_id);
          const v = vendorMap.get(p.vendor_id);
          return [
            formatDateIN(p.payment_date),
            v?.vendor_name || b?.vendor_name || 'Vendor',
            b?.bill_number || '—',
            `#${p.installment_no}`,
            p.payment_mode,
            p.bank_name || '—',
            p.reference_no || '—',
            p.status,
            p.payment_amount,
          ];
        }),
        totalsRow: ['', 'COMPLETED TOTAL', `${pays.filter((p) => p.status === 'Completed').length} txns`, '', '', '', '', '', fromPaise(totalPaidP)],
      };
    }

    if (reportKey === 'book_return_register') {
      const rets = state.returns
        .filter((r) => matchSession(r.academic_year) && matchVendor(r.vendor_id) && matchDate(r.return_date))
        .sort((a, b) => b.return_date.localeCompare(a.return_date));
      const qtySum = rets.reduce((s, r) => s + (r.return_quantity || 0), 0);
      const appAmtP = rets
        .filter((r) => r.approval_status === 'Approved')
        .reduce((s, r) => s + toPaise(r.return_credit_amount), 0);
      return {
        title: isOther ? 'Goods Return Register' : 'Book Return Register',
        subtitle: `Session: ${academicYear} | Entries: ${rets.length}`,
        headers: ['Return Date', 'Vendor', 'Bill No', 'Credit Note', 'Qty (Pcs)', 'Reason', 'Approval', 'Credit Amount'],
        rows: rets.map((r) => {
          const b = summaryMap.get(r.bill_id);
          const v = vendorMap.get(r.vendor_id);
          return [
            formatDateIN(r.return_date),
            v?.vendor_name || b?.vendor_name || 'Vendor',
            b?.bill_number || '—',
            r.credit_note_number || '—',
            r.return_quantity,
            r.return_reason || '—',
            r.approval_status,
            r.return_credit_amount,
          ];
        }),
        totalsRow: ['', 'APPROVED TOTAL', '', '', qtySum, '', 'Approved', fromPaise(appAmtP)],
      };
    }

    // 8. Academic Session-wise Financial Summary
    const sessionKeys = Array.from(new Set(billSummaries.map((b) => b.academic_year || '2026-27'))).sort();
    const sessionRows = sessionKeys.map((yr) => {
      const sb = billSummaries.filter((b) => b.academic_year === yr && matchVendor(b.vendor_id));
      const ov = computeOverviewSummary({ billSummaries: sb, vendors: state.vendors });
      return [
        yr,
        ov.totalBills,
        ov.paidBillsCount,
        ov.partialBillsCount,
        ov.unpaidBillsCount,
        ov.totalGrossPurchase,
        ov.totalDiscount,
        ov.netPurchase,
        ov.totalReturnAmount,
        ov.totalPaymentAmount,
        ov.totalOutstandingAmount,
      ];
    });
    return {
      title: 'Academic Session-wise Financial Summary',
      subtitle: `Sessions Covered: ${sessionKeys.length}`,
      headers: [
        'Session',
        'Total Bills',
        'Paid',
        'Partial',
        'Unpaid',
        'Gross Purchase',
        'Discount',
        'Net Purchase',
        'Approved Returns',
        'Total Payments',
        'Net Outstanding',
      ],
      rows: sessionRows,
    };
  }, [
    academicYear,
    reportVendorId,
    dateFrom,
    dateTo,
    billSummaries,
    reportKey,
    state.vendors,
    state.payments,
    state.returns,
    summaryMap,
    vendorMap,
    reportOptions,
    isOther,
  ]);

  const numericColSet = useMemo(() => {
    const moneyKeywords = ['gross', 'disc amt', 'discount', 'net', 'paid', 'payment', 'due', 'outstanding', 'ret amt', 'amount', 'credit'];
    const set = new Set<number>();
    reportData.headers.forEach((h, i) => {
      const low = h.toLowerCase();
      if (low !== 'disc %' && moneyKeywords.some((k) => low.includes(k))) {
        set.add(i);
      }
    });
    return set;
  }, [reportData.headers]);

  const formatCellDisplay = (val: string | number, colIdx: number) => {
    if (typeof val === 'number' && numericColSet.has(colIdx)) {
      return formatINR(val, true);
    }
    return val;
  };

  return (
    <div className="space-y-4">
      {/* Sub-view Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('ledger')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
              subView === 'ledger'
                ? 'bg-[#0b213d] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Vendor Ledger
          </button>
          <button
            type="button"
            onClick={() => setSubView('reports')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
              subView === 'reports'
                ? 'bg-[#0b213d] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> Financial Reports (8 Reports)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="From Date"
            className="h-8 rounded-lg border border-slate-300 px-2"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="To Date"
            className="h-8 rounded-lg border border-slate-300 px-2"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-600"
            >
              Clear Dates
            </button>
          )}
        </div>
      </div>

      {/* 1. VENDOR LEDGER VIEW */}
      {subView === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={activeVendorId}
                onChange={(e) => onSelectVendorId(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-800"
              >
                {state.vendors.length === 0 ? (
                  <option value="">No vendors registered</option>
                ) : (
                  state.vendors.map((v) => (
                    <option key={v.vendor_id} value={v.vendor_id}>
                      {v.vendor_name} ({v.vendor_code})
                    </option>
                  ))
                )}
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={ledgerAllSessions}
                  onChange={(e) => setLedgerAllSessions(e.target.checked)}
                />
                All Academic Sessions
              </label>
            </div>

            {activeVendor && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportLedgerXlsx()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportLedgerCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> CSV
                </button>
                <button
                  type="button"
                  onClick={handleExportLedgerPdf}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5 text-rose-600" /> PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onPrint({
                      type: 'ledger',
                      vendor: activeVendor,
                      academicYear: ledgerAllSessions ? 'All Sessions' : academicYear,
                      rows: filteredLedgerRows,
                      totals: {
                        netPurchase: ledgerSummary.netPurchase,
                        totalPaid: ledgerSummary.totalPaid,
                        totalReturns: ledgerSummary.totalReturns,
                        closingBalance: ledgerSummary.closingBalance,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3 py-1.5 font-bold text-white"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Ledger
                </button>
              </div>
            )}
          </div>

          {/* Vendor Ledger KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Gross Purchase</div>
              <div className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
                {formatINR(ledgerSummary.grossPurchase, true)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Net Purchase</div>
              <div className="mt-1 text-lg font-extrabold text-[#0b213d] tabular-nums">
                {formatINR(ledgerSummary.netPurchase, true)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Approved Returns</div>
              <div className="mt-1 text-lg font-extrabold text-indigo-700 tabular-nums">
                {formatINR(ledgerSummary.totalReturns, true)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] font-semibold text-slate-500">Total Payments</div>
              <div className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
                {formatINR(ledgerSummary.totalPaid, true)}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5">
              <div className="text-[11px] font-semibold text-rose-700">Closing Balance</div>
              <div
                className={`mt-1 text-lg font-extrabold tabular-nums ${
                  ledgerSummary.closingBalance < 0
                    ? 'text-blue-700'
                    : ledgerSummary.closingBalance === 0
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {formatINR(ledgerSummary.closingBalance, true)}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Entry Type</th>
                    <th className="px-3 py-2.5">Bill / Ref No</th>
                    <th className="px-3 py-2.5">Mode / Bank</th>
                    <th className="px-3 py-2.5">Narration</th>
                    <th className="px-3 py-2.5 text-right">Debit (Paid/Return)</th>
                    <th className="px-3 py-2.5 text-right">Credit (Purchase)</th>
                    <th className="px-3 py-2.5 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLedgerRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                        No ledger transactions found for this vendor.
                      </td>
                    </tr>
                  ) : (
                    filteredLedgerRows.map((row) => (
                      <tr key={row.entry_id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                          {formatDateIN(row.entry_date)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-800">
                          {row.entry_type}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">
                          {row.reference_no}
                        </td>
                        <td className="px-3 py-2">
                          {row.payment_mode !== '—'
                            ? `${row.payment_mode} (${row.bank_name})`
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{row.narration}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                          {row.debit_amount > 0 ? formatINR(row.debit_amount, true) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-900 tabular-nums">
                          {row.credit_amount > 0 ? formatINR(row.credit_amount, true) : '—'}
                        </td>
                        <td
                          className={`whitespace-nowrap px-3 py-2 text-right font-extrabold tabular-nums ${
                            row.running_balance < 0
                              ? 'text-blue-700'
                              : row.running_balance === 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {formatINR(row.running_balance, true)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. FINANCIAL REPORTS (8 REPORTS) */}
      {subView === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportKey}
                onChange={(e) => setReportKey(e.target.value as ReportKey)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-900"
              >
                {reportOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              <select
                value={reportVendorId}
                onChange={(e) => setReportVendorId(e.target.value)}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2.5"
              >
                <option value="">All Vendors</option>
                {state.vendors.map((v) => (
                  <option key={v.vendor_id} value={v.vendor_id}>
                    {v.vendor_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void exportToXlsx(`${isOther ? 'other_' : ''}${reportKey}_${academicYear}.xlsx`, [
                    {
                      name: reportData.title.slice(0, 30),
                      headers: reportData.headers,
                      rows: reportData.totalsRow
                        ? [...reportData.rows, reportData.totalsRow]
                        : reportData.rows,
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `${isOther ? 'other_' : ''}${reportKey}_${academicYear}.csv`,
                    reportData.headers,
                    reportData.totalsRow
                      ? [...reportData.rows, reportData.totalsRow]
                      : reportData.rows
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportToPdf({
                    filename: `${isOther ? 'other_' : ''}${reportKey}_${academicYear}.pdf`,
                    title: reportData.title,
                    subtitle: reportData.subtitle,
                    headers: reportData.headers,
                    rows: reportData.rows.map((r) => r.map((c, ci) => formatCellDisplay(c, ci))),
                    totalsRow: reportData.totalsRow?.map((c, ci) => formatCellDisplay(c, ci)),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileText className="h-3.5 w-3.5 text-rose-600" /> PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  onPrint({
                    type: 'report',
                    title: reportData.title,
                    subtitle: reportData.subtitle,
                    headers: reportData.headers,
                    rows: reportData.rows.map((r) => r.map((c, ci) => formatCellDisplay(c, ci))),
                    totalsRow: reportData.totalsRow?.map((c, ci) => formatCellDisplay(c, ci)),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3 py-1.5 font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div className="text-sm font-bold text-slate-900">{reportData.title}</div>
              <div className="text-[11px] text-slate-500">{reportData.subtitle}</div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-200 bg-slate-100 text-slate-700">
                  <tr>
                    {reportData.headers.map((h, i) => (
                      <th key={i} className="whitespace-nowrap px-2.5 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reportData.rows.length === 0 ? (
                    <tr>
                      <td colSpan={reportData.headers.length} className="px-4 py-10 text-center text-xs text-slate-500">
                        No records match this report and filter selection.
                      </td>
                    </tr>
                  ) : (
                    reportData.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="border-b border-slate-100 hover:bg-slate-50">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`whitespace-nowrap px-2.5 py-1.5 tabular-nums ${
                              numericColSet.has(cIdx) ? 'text-right font-medium' : ''
                            }`}
                          >
                            {formatCellDisplay(cell, cIdx)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
                {reportData.totalsRow && reportData.rows.length > 0 && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-extrabold text-slate-900">
                    <tr>
                      {reportData.totalsRow.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`whitespace-nowrap px-2.5 py-2 tabular-nums ${
                            numericColSet.has(cIdx) ? 'text-right' : ''
                          }`}
                        >
                          {formatCellDisplay(cell, cIdx)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
