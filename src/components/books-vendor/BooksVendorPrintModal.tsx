import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatDateIN, formatINR } from '../../lib/booksVendorEngine';
import {
  BookBillPayment,
  BookBillReturn,
  BookVendor,
  ComputedBillSummary,
  VendorLedgerRow,
  VendorModuleKey,
} from '../../lib/booksVendorTypes';

export type PrintDocPayload =
  | { type: 'bill'; summary: ComputedBillSummary; vendor?: BookVendor }
  | { type: 'payment'; payment: BookBillPayment; billNumber: string; vendor?: BookVendor }
  | { type: 'return'; ret: BookBillReturn; billNumber: string; vendor?: BookVendor }
  | {
      type: 'ledger';
      vendor: BookVendor;
      academicYear: string;
      rows: VendorLedgerRow[];
      totals: { netPurchase: number; totalPaid: number; totalReturns: number; closingBalance: number };
    }
  | {
      type: 'report';
      title: string;
      subtitle: string;
      headers: string[];
      rows: (string | number)[][];
      totalsRow?: (string | number)[];
    };

export default function BooksVendorPrintModal({
  doc,
  moduleKey = 'books_vendor',
  onClose,
}: {
  doc: PrintDocPayload | null;
  moduleKey?: VendorModuleKey;
  onClose: () => void;
}) {
  if (!doc) return null;

  const isOther = moduleKey === 'other_vendor';

  const titleMap: Record<PrintDocPayload['type'], string> = {
    bill: 'Purchase Bill & Payment Summary',
    payment: 'Installment Payment Voucher',
    return: isOther ? 'Goods Return & Credit Note' : 'Book Return & Credit Note',
    ledger: 'Vendor Account Ledger Statement',
    report: doc.type === 'report' ? doc.title : 'Financial Report',
  };

  return (
    <div
      className="printable-modal-overlay fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="printable-modal-card flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-sm font-bold text-slate-900">
            Print Preview · {titleMap[doc.type]}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 text-xs font-bold text-white hover:bg-[#143763]"
            >
              <Printer className="h-4 w-4" /> Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-8 text-slate-900">
          {/* School Letterhead */}
          <div className="flex items-start justify-between border-b-2 border-[#0b213d] pb-4">
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-[#0b213d]">
                ST. JOHN&apos;S ENGLISH SCHOOL
              </h1>
              <p className="mt-0.5 text-xs text-slate-600">
                {isOther ? 'Other Vendor Accounts Department' : 'Books Vendor Accounts Department'} · Dankuni, Hooghly, West Bengal 712311
              </p>
              <p className="text-xs text-slate-500">
                Email: st.jjohnsenglishschool@gmail.com · Phone: +91 96743 68297
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Accounts Statement
              </div>
              <div className="mt-0.5 text-base font-extrabold text-[#0b213d]">{titleMap[doc.type]}</div>
            </div>
          </div>

          {/* 1. Purchase Bill Print */}
          {doc.type === 'bill' && (
            <div className="mt-5 space-y-5 text-xs">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="font-bold text-slate-500">Vendor Details</div>
                  <div className="mt-1 text-sm font-bold">{doc.summary.vendor_name}</div>
                  {doc.vendor && (
                    <div className="mt-0.5 text-slate-600">
                      {doc.vendor.mobile} · {doc.vendor.gstin || 'No GSTIN'}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div>
                    Bill Number: <strong className="font-mono">{doc.summary.bill_number}</strong>
                  </div>
                  <div>
                    Bill Date: <strong>{formatDateIN(doc.summary.bill_date)}</strong>
                  </div>
                  <div>
                    Session: <strong>{doc.summary.academic_year}</strong> · Status:{' '}
                    <strong>{doc.summary.status}</strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-4 sm:grid-cols-6">
                <div>
                  <div className="text-slate-500">Gross Bill</div>
                  <div className="mt-0.5 font-bold tabular-nums">{formatINR(doc.summary.gross_amount, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Discount ({doc.summary.discount_percentage}%)</div>
                  <div className="mt-0.5 font-bold text-emerald-700 tabular-nums">
                    -{formatINR(doc.summary.discount_amount, true)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Bill</div>
                  <div className="mt-0.5 font-bold tabular-nums">{formatINR(doc.summary.net_bill_amount, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Approved Return</div>
                  <div className="mt-0.5 font-bold text-indigo-700 tabular-nums">
                    -{formatINR(doc.summary.return_amount, true)} ({doc.summary.return_pcs} pcs)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Payment</div>
                  <div className="mt-0.5 font-bold text-emerald-700 tabular-nums">
                    {formatINR(doc.summary.total_payment, true)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Due / Credit</div>
                  <div className="mt-0.5 font-extrabold text-rose-700 tabular-nums">
                    {formatINR(doc.summary.due_amount, true)}
                  </div>
                </div>
              </div>

              {doc.summary.manual_net_override && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <strong>Manual Net Override Applied:</strong> {doc.summary.override_reason || 'Authorized override'}
                </div>
              )}

              <div>
                <h4 className="mb-2 font-bold uppercase tracking-wider text-slate-600">
                  Installment Payment History ({doc.summary.payments.length})
                </h4>
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="border-y border-slate-300 bg-slate-100 text-left">
                      <th className="px-3 py-2">Inst #</th>
                      <th className="px-3 py-2">Payment Date</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2">Bank</th>
                      <th className="px-3 py-2">UTR / Ref</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.summary.payments.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-3 py-4 text-center text-slate-500">
                          No payments recorded yet.
                        </td>
                      </tr>
                    ) : (
                      doc.summary.payments.map((p) => (
                        <tr key={p.payment_id} className="border-b border-slate-200">
                          <td className="px-3 py-2 font-mono">#{p.installment_no}</td>
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(p.payment_date)}</td>
                          <td className="px-3 py-2">{p.payment_mode}</td>
                          <td className="px-3 py-2">{p.bank_name || '—'}</td>
                          <td className="px-3 py-2 font-mono">{p.reference_no || '—'}</td>
                          <td className="px-3 py-2">{p.status}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {formatINR(p.payment_amount, true)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {doc.summary.returns.length > 0 && (
                <div>
                  <h4 className="mb-2 font-bold uppercase tracking-wider text-slate-600">
                    {isOther ? 'Goods Returns' : 'Book Returns'} ({doc.summary.returns.length})
                  </h4>
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="border-y border-slate-300 bg-slate-100 text-left">
                        <th className="px-3 py-2">Return Date</th>
                        <th className="px-3 py-2">Credit Note</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2">Reason</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Credit Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doc.summary.returns.map((r) => (
                        <tr key={r.return_id} className="border-b border-slate-200">
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(r.return_date)}</td>
                          <td className="px-3 py-2 font-mono">{r.credit_note_number || '—'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.return_quantity}</td>
                          <td className="px-3 py-2">{r.return_reason || '—'}</td>
                          <td className="px-3 py-2 font-semibold">{r.approval_status}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {formatINR(r.return_credit_amount, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 2. Single Payment Voucher */}
          {doc.type === 'payment' && (
            <div className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div>
                    Paid To: <strong className="text-sm">{doc.vendor?.vendor_name || 'Vendor'}</strong>
                  </div>
                  <div>
                    Bill Number: <strong className="font-mono">{doc.billNumber}</strong>
                  </div>
                  <div>
                    Installment #: <strong>#{doc.payment.installment_no}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div>
                    Payment Date: <strong>{formatDateIN(doc.payment.payment_date)}</strong>
                  </div>
                  <div>
                    Mode: <strong>{doc.payment.payment_mode}</strong> ({doc.payment.bank_name || '—'})
                  </div>
                  <div>
                    UTR / Ref: <strong className="font-mono">{doc.payment.reference_no || '—'}</strong>
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 text-sm">
                Amount Paid:{' '}
                <strong className="ml-2 text-lg tabular-nums">
                  {formatINR(doc.payment.payment_amount, true)}
                </strong>
                {doc.payment.remarks && (
                  <div className="mt-1 text-xs text-slate-600">Remarks: {doc.payment.remarks}</div>
                )}
              </div>
            </div>
          )}

          {/* 3. Book Return Credit Note */}
          {doc.type === 'return' && (
            <div className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div>
                    Vendor: <strong className="text-sm">{doc.vendor?.vendor_name || 'Vendor'}</strong>
                  </div>
                  <div>
                    Original Bill No: <strong className="font-mono">{doc.billNumber}</strong>
                  </div>
                  <div>
                    Return Reason: <strong>{doc.ret.return_reason || '—'}</strong>
                  </div>
                </div>
                <div className="text-right">
                  <div>
                    Return Date: <strong>{formatDateIN(doc.ret.return_date)}</strong>
                  </div>
                  <div>
                    Credit Note No: <strong className="font-mono">{doc.ret.credit_note_number || '—'}</strong>
                  </div>
                  <div>
                    Approval Status: <strong>{doc.ret.approval_status}</strong>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-4">
                <div>
                  <span className="text-slate-500">Returned Quantity:</span>
                  <div className="mt-1 text-sm font-bold">{doc.ret.return_quantity} pcs</div>
                </div>
                <div>
                  <span className="text-slate-500">Gross / Discount:</span>
                  <div className="mt-1 text-sm font-bold tabular-nums">
                    {formatINR(doc.ret.gross_return_amount || 0, true)} ({doc.ret.return_discount_percentage || 0}%)
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Final Return Credit:</span>
                  <div className="mt-1 text-sm font-extrabold text-indigo-700 tabular-nums">
                    {formatINR(doc.ret.return_credit_amount, true)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. Vendor Ledger Print */}
          {doc.type === 'ledger' && (
            <div className="mt-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <div>
                  <div className="text-sm font-bold">{doc.vendor.vendor_name}</div>
                  <div>
                    {doc.vendor.vendor_code} · Mobile: {doc.vendor.mobile || '—'} · GSTIN:{' '}
                    {doc.vendor.gstin || '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div>
                    Session: <strong>{doc.academicYear}</strong>
                  </div>
                  <div>
                    Closing Balance:{' '}
                    <strong className="tabular-nums">{formatINR(doc.totals.closingBalance, true)}</strong>
                  </div>
                </div>
              </div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    <th className="px-2.5 py-2">Date</th>
                    <th className="px-2.5 py-2">Type</th>
                    <th className="px-2.5 py-2">Ref / Bill No</th>
                    <th className="px-2.5 py-2">Mode / Bank</th>
                    <th className="px-2.5 py-2">Narration</th>
                    <th className="px-2.5 py-2 text-right">Debit (Paid/Ret)</th>
                    <th className="px-2.5 py-2 text-right">Credit (Bill)</th>
                    <th className="px-2.5 py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.rows.map((r) => (
                    <tr key={r.entry_id} className="border-b border-slate-200">
                      <td className="px-2.5 py-1.5 tabular-nums">{formatDateIN(r.entry_date)}</td>
                      <td className="px-2.5 py-1.5 font-semibold">{r.entry_type}</td>
                      <td className="px-2.5 py-1.5 font-mono">{r.reference_no}</td>
                      <td className="px-2.5 py-1.5">
                        {r.payment_mode !== '—' ? `${r.payment_mode} (${r.bank_name})` : '—'}
                      </td>
                      <td className="px-2.5 py-1.5">{r.narration}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        {r.debit_amount > 0 ? formatINR(r.debit_amount, true) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums">
                        {r.credit_amount > 0 ? formatINR(r.credit_amount, true) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">
                        {formatINR(r.running_balance, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 5. Generic Report Print */}
          {doc.type === 'report' && (
            <div className="mt-5 space-y-3 text-xs">
              <div className="text-slate-600">{doc.subtitle}</div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    {doc.headers.map((h, i) => (
                      <th key={i} className="px-2 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {doc.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-slate-200">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-2 py-1.5 tabular-nums">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {doc.totalsRow && (
                    <tr className="border-t-2 border-slate-400 bg-slate-100 font-bold">
                      {doc.totalsRow.map((cell, cIdx) => (
                        <td key={cIdx} className="px-2 py-2 tabular-nums">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Signatures Footer */}
          <div className="mt-12 grid grid-cols-3 gap-6 border-t border-slate-200 pt-8 text-center text-xs text-slate-600">
            <div>
              <div className="mx-auto mb-2 w-40 border-b border-slate-400" />
              Prepared By (Accounts)
            </div>
            <div>
              <div className="mx-auto mb-2 w-40 border-b border-slate-400" />
              Verified By (Principal / Finance)
            </div>
            <div>
              <div className="mx-auto mb-2 w-40 border-b border-slate-400" />
              Vendor Acknowledgment
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
