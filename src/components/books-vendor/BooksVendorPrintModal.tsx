import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatDateIN, formatINR } from '../../lib/booksVendorEngine';
import {
  BookGoodsReceipt,
  BookPurchaseBill,
  BookPurchaseOrder,
  BookPurchaseReturn,
  BookVendor,
  PaymentInstallment,
  VendorPayment,
} from '../../lib/booksVendorTypes';

export type PrintDocPayload =
  | { type: 'po'; data: BookPurchaseOrder; vendor?: BookVendor }
  | { type: 'grn'; data: BookGoodsReceipt; vendor?: BookVendor }
  | { type: 'bill'; data: BookPurchaseBill; installments: PaymentInstallment[]; vendor?: BookVendor }
  | { type: 'payment'; data: VendorPayment; vendor?: BookVendor }
  | { type: 'return'; data: BookPurchaseReturn; vendor?: BookVendor }
  | {
      type: 'settlement';
      vendor: BookVendor;
      academicYear: string;
      summary: {
        grossPurchase: number;
        totalDiscount: number;
        netPurchase: number;
        totalPayments: number;
        approvedReturnCredit: number;
        adjustedCredit: number;
        refundedCredit: number;
        availableVendorCredit: number;
        outstandingPayable: number;
      };
      bills: BookPurchaseBill[];
    };

export default function BooksVendorPrintModal({
  doc,
  onClose,
}: {
  doc: PrintDocPayload | null;
  onClose: () => void;
}) {
  if (!doc) return null;

  const titleMap: Record<PrintDocPayload['type'], string> = {
    po: 'Purchase Order',
    grn: 'Goods Receipt & Inspection Note (GRN)',
    bill: 'Purchase Bill & Revised Liability Statement',
    payment: 'Vendor Payment Voucher',
    return: 'Purchase Return Challan & Credit Note',
    settlement: 'Annual Vendor Account Settlement & No-Dues Statement',
  };

  return (
    <div
      className="printable-modal-overlay fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="printable-modal-card flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-sm font-bold text-slate-900">
            A4 Print Preview · {titleMap[doc.type]}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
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
                Book Procurement &amp; Vendor Accounts Department · Kolkata, West Bengal 700001
              </p>
              <p className="text-xs text-slate-500">
                Email: st.jjohnsenglishschool@gmail.com · Phone: +91 96743 68297
              </p>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Official ERP Document
              </div>
              <div className="mt-1 text-base font-extrabold text-[#0b213d]">{titleMap[doc.type]}</div>
            </div>
          </div>

          {/* PO Print Body */}
          {doc.type === 'po' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div className="font-bold text-slate-500">Vendor Details</div>
                  <div className="mt-1 text-sm font-bold text-slate-900">{doc.data.vendor_name}</div>
                  {doc.vendor && (
                    <div className="mt-0.5 text-slate-600">
                      {doc.vendor.vendor_code} · {doc.vendor.mobile} · {doc.vendor.gstin || 'Unregistered'}
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div><span className="text-slate-500">PO Number:</span> <strong className="font-mono">{doc.data.po_no}</strong></div>
                  <div><span className="text-slate-500">PO Date:</span> <strong>{formatDateIN(doc.data.po_date)}</strong></div>
                  <div><span className="text-slate-500">Expected Delivery:</span> <strong>{formatDateIN(doc.data.expected_delivery_date)}</strong></div>
                  <div><span className="text-slate-500">Agreement Ref:</span> <strong>{doc.data.agreement_no || 'Standard'}</strong></div>
                </div>
              </div>

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Book Title / Edition</th>
                    <th className="px-3 py-2">Class</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">MRP</th>
                    <th className="px-3 py-2 text-right">Disc %</th>
                    <th className="px-3 py-2 text-right">Net Rate</th>
                    <th className="px-3 py-2 text-right">Net Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.data.items.map((it, idx) => (
                    <tr key={it.po_item_id} className="border-b border-slate-200">
                      <td className="px-3 py-2 tabular-nums">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{it.book_title}</div>
                        <div className="text-[11px] text-slate-500">ISBN: {it.isbn} · {it.edition} · {it.publisher_name}</div>
                      </td>
                      <td className="px-3 py-2">{it.class_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.ordered_qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.mrp, true)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.discount_pct}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.purchase_rate, true)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(it.line_net_amount, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-72 space-y-1.5 rounded-lg border border-slate-200 p-4 text-xs">
                  <div className="flex justify-between"><span>Gross Value (MRP):</span><span className="tabular-nums">{formatINR(doc.data.gross_amount, true)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Agreement Discount:</span><span className="tabular-nums">-{formatINR(doc.data.discount_amount, true)}</span></div>
                  <div className="flex justify-between"><span>Tax Amount:</span><span className="tabular-nums">{formatINR(doc.data.tax_amount, true)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold">
                    <span>Net PO Total:</span><span className="tabular-nums">{formatINR(doc.data.net_amount, true)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GRN Print Body */}
          {doc.type === 'grn' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div><span className="text-slate-500">Vendor:</span> <strong>{doc.data.vendor_name}</strong></div>
                  <div><span className="text-slate-500">Warehouse:</span> <strong>{doc.data.warehouse}</strong></div>
                  <div><span className="text-slate-500">Inspected By:</span> <strong>{doc.data.inspected_by}</strong></div>
                </div>
                <div className="text-right">
                  <div><span className="text-slate-500">GRN Number:</span> <strong className="font-mono">{doc.data.grn_no}</strong></div>
                  <div><span className="text-slate-500">Receipt Date:</span> <strong>{formatDateIN(doc.data.grn_date)}</strong></div>
                  <div><span className="text-slate-500">PO / Challan:</span> <strong>{doc.data.po_no} / {doc.data.challan_no}</strong></div>
                </div>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    <th className="px-3 py-2">Book Title</th>
                    <th className="px-3 py-2 text-right">Ordered</th>
                    <th className="px-3 py-2 text-right">Supplied</th>
                    <th className="px-3 py-2 text-right">Accepted</th>
                    <th className="px-3 py-2 text-right">Damaged</th>
                    <th className="px-3 py-2 text-right">Wrong Ed.</th>
                    <th className="px-3 py-2 text-right">Short</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.data.items.map((it) => (
                    <tr key={it.grn_item_id} className="border-b border-slate-200">
                      <td className="px-3 py-2 font-medium">{it.book_title}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.ordered_qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.supplied_qty}</td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">{it.accepted_qty}</td>
                      <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{it.damaged_qty}</td>
                      <td className="px-3 py-2 text-right text-rose-700 tabular-nums">{it.wrong_edition_qty}</td>
                      <td className="px-3 py-2 text-right text-slate-600 tabular-nums">{it.short_qty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Bill & Revised Liability Print Body */}
          {doc.type === 'bill' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div className="font-bold text-slate-500">Vendor</div>
                  <div className="mt-0.5 text-sm font-bold">{doc.data.vendor_name}</div>
                  <div>PO Ref: {doc.data.po_no || 'Direct Bill'} · GRN Ref: {doc.data.grn_no || '—'}</div>
                </div>
                <div className="text-right">
                  <div>Internal Bill No: <strong className="font-mono">{doc.data.internal_bill_no}</strong></div>
                  <div>Vendor Bill No: <strong className="font-mono">{doc.data.vendor_bill_no}</strong></div>
                  <div>Bill Date: <strong>{formatDateIN(doc.data.bill_date)}</strong></div>
                  <div>Status: <strong>{doc.data.payment_status}</strong></div>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-3 rounded-lg border border-slate-200 p-4 text-xs">
                <div>
                  <div className="text-slate-500">Original Net Bill</div>
                  <div className="mt-1 text-sm font-bold tabular-nums">{formatINR(doc.data.net_bill_amount)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Payments Made</div>
                  <div className="mt-1 text-sm font-bold text-emerald-700 tabular-nums">{formatINR(doc.data.paid_amount)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Return Credit Adj.</div>
                  <div className="mt-1 text-sm font-bold text-indigo-700 tabular-nums">{formatINR(doc.data.credit_adjusted_amount)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Revised Net Liability</div>
                  <div className="mt-1 text-sm font-bold tabular-nums">{formatINR(doc.data.net_bill_amount - doc.data.credit_adjusted_amount)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Outstanding Payable</div>
                  <div className="mt-1 text-sm font-bold text-rose-700 tabular-nums">{formatINR(doc.data.outstanding_amount)}</div>
                </div>
              </div>

              {doc.installments.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">
                    Installment Payment Schedule (With Return Adjustments)
                  </h4>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-y border-slate-300 bg-slate-100 text-left">
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">Installment</th>
                        <th className="px-3 py-2">Due Date</th>
                        <th className="px-3 py-2 text-right">Original</th>
                        <th className="px-3 py-2 text-right">Credit Adj.</th>
                        <th className="px-3 py-2 text-right">Revised</th>
                        <th className="px-3 py-2 text-right">Paid</th>
                        <th className="px-3 py-2 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doc.installments.map((inst) => (
                        <tr key={inst.installment_id} className="border-b border-slate-200">
                          <td className="px-3 py-2 tabular-nums">{inst.installment_no}</td>
                          <td className="px-3 py-2">{inst.installment_name} ({inst.percentage}%)</td>
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(inst.due_date)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatINR(inst.original_amount)}</td>
                          <td className="px-3 py-2 text-right text-indigo-700 tabular-nums">{formatINR(inst.credit_adjustment_amount)}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(inst.revised_amount)}</td>
                          <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{formatINR(inst.paid_amount)}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(inst.outstanding_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Payment Voucher */}
          {doc.type === 'payment' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div>Paid To: <strong className="text-sm">{doc.data.vendor_name}</strong></div>
                  <div>Payment Mode: <strong>{doc.data.payment_mode}</strong></div>
                  <div>Reference / UTR: <strong className="font-mono">{doc.data.reference_no || '—'}</strong></div>
                </div>
                <div className="text-right">
                  <div>Voucher No: <strong className="font-mono">{doc.data.voucher_no}</strong></div>
                  <div>Payment Date: <strong>{formatDateIN(doc.data.payment_date)}</strong></div>
                  <div>Type: <strong>{doc.data.payment_type}</strong></div>
                  <div>Status: <strong>{doc.data.status}</strong></div>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 p-4 text-sm">
                Total Amount Paid: <strong className="ml-2 text-lg tabular-nums">{formatINR(doc.data.paid_amount, true)}</strong>
                {doc.data.unallocated_amount > 0 && (
                  <div className="mt-1 text-xs text-amber-700">
                    Unallocated Advance Balance: {formatINR(doc.data.unallocated_amount, true)}
                  </div>
                )}
              </div>
              {doc.data.allocations.length > 0 && (
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-y border-slate-300 bg-slate-100 text-left">
                      <th className="px-3 py-2">Vendor Bill No</th>
                      <th className="px-3 py-2">Installment</th>
                      <th className="px-3 py-2 text-right">Allocated Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.data.allocations.map((al, i) => (
                      <tr key={i} className="border-b border-slate-200">
                        <td className="px-3 py-2 font-mono">{al.vendor_bill_no}</td>
                        <td className="px-3 py-2">{al.installment_name || 'Bill Allocation'}</td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(al.allocated_amount, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Return Challan / Credit Note */}
          {doc.type === 'return' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div>Vendor: <strong className="text-sm">{doc.data.vendor_name}</strong></div>
                  <div>Category: <strong>{doc.data.return_category}</strong></div>
                  <div>Acceptance: <strong>{doc.data.vendor_acceptance_status}</strong></div>
                </div>
                <div className="text-right">
                  <div>Return No: <strong className="font-mono">{doc.data.return_no}</strong></div>
                  <div>Challan No: <strong className="font-mono">{doc.data.challan_no}</strong></div>
                  <div>Return Date: <strong>{formatDateIN(doc.data.return_date)}</strong></div>
                </div>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    <th className="px-3 py-2">Book Title</th>
                    <th className="px-3 py-2">Orig. Bill</th>
                    <th className="px-3 py-2 text-right">Return Qty</th>
                    <th className="px-3 py-2 text-right">Orig. MRP</th>
                    <th className="px-3 py-2 text-right">Orig. Disc %</th>
                    <th className="px-3 py-2 text-right">Net Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.data.items.map((it) => (
                    <tr key={it.return_item_id} className="border-b border-slate-200">
                      <td className="px-3 py-2">{it.book_title} ({it.condition})</td>
                      <td className="px-3 py-2 font-mono">{it.original_bill_no}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.return_qty}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.original_mrp, true)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{it.original_discount_pct}%</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(it.net_return_value, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end">
                <div className="w-72 space-y-1 rounded-lg border border-slate-200 p-4 text-xs">
                  <div className="flex justify-between"><span>Gross Return Value:</span><span className="tabular-nums">{formatINR(doc.data.gross_return_amount, true)}</span></div>
                  <div className="flex justify-between"><span>Original Discount:</span><span className="tabular-nums">-{formatINR(doc.data.discount_amount, true)}</span></div>
                  <div className="flex justify-between"><span>Return Deduction:</span><span className="tabular-nums">-{formatINR(doc.data.deduction_amount, true)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-bold">
                    <span>Approved Credit:</span><span className="tabular-nums">{formatINR(doc.data.approved_credit_amount, true)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Annual Vendor Settlement & No-Dues */}
          {doc.type === 'settlement' && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div>
                  <div className="text-slate-500">Vendor Account</div>
                  <div className="mt-1 text-sm font-bold">{doc.vendor.vendor_name}</div>
                  <div>Code: {doc.vendor.vendor_code} · GSTIN: {doc.vendor.gstin || 'N/A'}</div>
                </div>
                <div className="text-right">
                  <div>Academic Year: <strong>{doc.academicYear}</strong></div>
                  <div>Statement Date: <strong>{formatDateIN(new Date().toISOString())}</strong></div>
                  <div>
                    Settlement Status:{' '}
                    <strong>{doc.summary.outstandingPayable === 0 ? 'NO DUES / SETTLED' : 'OPEN BALANCE'}</strong>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 p-4 text-xs">
                <div><span className="text-slate-500">Gross Purchase:</span> <strong className="block text-sm tabular-nums">{formatINR(doc.summary.grossPurchase)}</strong></div>
                <div><span className="text-slate-500">Agreement Discount:</span> <strong className="block text-sm text-emerald-700 tabular-nums">{formatINR(doc.summary.totalDiscount)}</strong></div>
                <div><span className="text-slate-500">Net Posted Purchase:</span> <strong className="block text-sm tabular-nums">{formatINR(doc.summary.netPurchase)}</strong></div>
                <div><span className="text-slate-500">Total Payments:</span> <strong className="block text-sm text-emerald-700 tabular-nums">{formatINR(doc.summary.totalPayments)}</strong></div>
                <div><span className="text-slate-500">Approved Return Credits:</span> <strong className="block text-sm text-indigo-700 tabular-nums">{formatINR(doc.summary.approvedReturnCredit)}</strong></div>
                <div><span className="text-slate-500">Final Outstanding Payable:</span> <strong className="block text-sm text-rose-700 tabular-nums">{formatINR(doc.summary.outstandingPayable)}</strong></div>
              </div>

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-left">
                    <th className="px-3 py-2">Bill No</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2 text-right">Net Bill</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Credit Adj.</th>
                    <th className="px-3 py-2 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {doc.bills.map((b) => (
                    <tr key={b.bill_id} className="border-b border-slate-200">
                      <td className="px-3 py-2 font-mono">{b.vendor_bill_no}</td>
                      <td className="px-3 py-2 tabular-nums">{formatDateIN(b.bill_date)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(b.net_bill_amount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(b.paid_amount)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatINR(b.credit_adjusted_amount)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(b.outstanding_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Signatures Footer */}
          <div className="mt-12 grid grid-cols-3 gap-6 border-t border-slate-200 pt-8 text-center text-xs text-slate-600">
            <div>
              <div className="mx-auto mb-2 w-40 border-b border-slate-400" />
              Prepared By (Procurement / Accounts)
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
