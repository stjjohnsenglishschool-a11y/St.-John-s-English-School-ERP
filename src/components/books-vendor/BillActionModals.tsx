import React, { useEffect, useState } from 'react';
import { CheckCircle2, Paperclip, X } from 'lucide-react';
import {
  BooksVendorState,
  appendAuditLog,
  generateUuid,
  saveBillPaymentRecord,
  saveBillReturnRecord,
  uploadBooksVendorAttachment,
} from '../../lib/booksVendorDb';
import {
  calculateBillLineValues,
  formatINR,
  round2,
  toPaise,
  todayISO,
} from '../../lib/booksVendorEngine';
import {
  BookBillPayment,
  BookBillReturn,
  ComputedBillSummary,
  PAYMENT_MODE_OPTIONS,
  PaymentModeOption,
  ReturnApprovalStatus,
} from '../../lib/booksVendorTypes';

interface AddPaymentModalProps {
  billSummary: ComputedBillSummary | null;
  editingPayment?: BookBillPayment | null;
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  canAuthorizeOverride: boolean;
  currentUserName: string;
  currentUserRole: string;
  onClose: () => void;
  setToast: (msg: string) => void;
}

export function AddPaymentModal({
  billSummary,
  editingPayment,
  state,
  setState,
  canAuthorizeOverride,
  currentUserName,
  currentUserRole,
  onClose,
  setToast,
}: AddPaymentModalProps) {
  const [paymentDate, setPaymentDate] = useState(todayISO());
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentModeOption>('NEFT');
  const [bankName, setBankName] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [editReason, setEditReason] = useState('');
  const [allowExcessConfirm, setAllowExcessConfirm] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!billSummary) return;
    if (editingPayment) {
      setPaymentDate(editingPayment.payment_date || todayISO());
      setAmount(String(editingPayment.payment_amount));
      setMode(editingPayment.payment_mode || 'NEFT');
      setBankName(editingPayment.bank_name || '');
      setReferenceNo(editingPayment.reference_no || '');
      setRemarks(editingPayment.remarks || '');
      setReceiptUrl(editingPayment.receipt_url || '');
      setEditReason('');
      setAllowExcessConfirm(false);
    } else {
      const vendor = state.vendors.find((v) => v.vendor_id === billSummary.vendor_id);
      setPaymentDate(todayISO());
      setAmount(billSummary.due_amount > 0 ? String(billSummary.due_amount) : '');
      setMode('NEFT');
      setBankName(vendor?.bank_name || '');
      setReferenceNo('');
      setRemarks('');
      setReceiptUrl('');
      setEditReason('');
      setAllowExcessConfirm(false);
    }
  }, [billSummary, editingPayment, state.vendors]);

  if (!billSummary) return null;

  const isEdit = Boolean(editingPayment);
  const maxExistingInst = billSummary.payments.reduce(
    (m, p) => Math.max(m, p.installment_no || 0),
    0
  );
  const installmentNo = editingPayment ? editingPayment.installment_no : maxExistingInst + 1;

  // Previous completed payment excluding the payment currently being edited
  const previousPaid = isEdit
    ? round2(billSummary.total_payment - (editingPayment?.status === 'Completed' ? editingPayment.payment_amount : 0))
    : billSummary.total_payment;

  const outstandingBeforeThis = round2(
    billSummary.adjusted_bill_amount -
      previousPaid -
      billSummary.credit_applied_in +
      billSummary.credit_transferred_out
  );

  const enteredAmount = round2(amount);
  const isOverpayment = toPaise(enteredAmount) > toPaise(Math.max(0, outstandingBeforeThis));

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadBooksVendorAttachment(file, 'payments', state.moduleKey);
      setReceiptUrl(url);
      setToast('Payment receipt attached.');
    } catch {
      setToast('Could not upload attachment.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredAmount <= 0) {
      setToast('Payment amount must be greater than zero.');
      return;
    }
    if (isEdit && !editReason.trim()) {
      setToast('Edit reason is mandatory for payment audit trail.');
      return;
    }
    if (isOverpayment && !(canAuthorizeOverride && allowExcessConfirm)) {
      setToast(
        `Payment exceeds outstanding balance (${formatINR(Math.max(0, outstandingBeforeThis), true)}). Reduce amount or authorize excess payment.`
      );
      return;
    }

    // Prevent duplicate installment submission (same bill, date, amount, and mode/reference)
    const dup = state.payments.find(
      (p) =>
        p.payment_id !== editingPayment?.payment_id &&
        p.bill_id === billSummary.bill_id &&
        p.status === 'Completed' &&
        p.payment_date === paymentDate &&
        toPaise(p.payment_amount) === toPaise(enteredAmount) &&
        p.payment_mode === mode &&
        (p.reference_no || '').trim().toLowerCase() === referenceNo.trim().toLowerCase()
    );
    if (dup) {
      setToast(
        `Duplicate payment blocked: Installment #${dup.installment_no} with identical date, amount, mode, and reference already exists.`
      );
      return;
    }

    setSaving(true);
    try {
      const payload: BookBillPayment = {
        payment_id: editingPayment?.payment_id || generateUuid(),
        bill_id: billSummary.bill_id,
        vendor_id: billSummary.vendor_id,
        academic_year: billSummary.academic_year,
        installment_no: installmentNo,
        payment_date: paymentDate,
        payment_amount: enteredAmount,
        payment_mode: mode,
        bank_name: bankName.trim(),
        reference_no: referenceNo.trim(),
        receipt_url: receiptUrl || undefined,
        remarks: remarks.trim() || undefined,
        status: editingPayment?.status || 'Completed',
        created_by: editingPayment?.created_by || currentUserName,
      };

      const res = await saveBillPaymentRecord(
        payload,
        state.payments,
        {
          bills: state.bills,
          vendors: state.vendors,
          returns: state.returns,
          creditAdjustments: state.creditAdjustments,
        },
        state.moduleKey
      );

      const logs = await appendAuditLog(
        {
          entity_type: 'payment',
          entity_id: payload.payment_id,
          action: isEdit ? 'EDIT_PAYMENT' : 'CREATE_PAYMENT',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          reason: isEdit ? editReason.trim() : undefined,
          old_values: editingPayment ? (editingPayment as any) : null,
          new_values: payload as any,
        },
        state.auditLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        payments: res.payments,
        bills: res.bills,
        auditLogs: logs,
      }));
      setToast(
        isEdit
          ? `Updated Installment #${installmentNo} for Bill ${billSummary.bill_number}.`
          : `Recorded Installment #${installmentNo} (${formatINR(enteredAmount, true)}) for Bill ${billSummary.bill_number}.`
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {isEdit ? `Edit Payment Installment #${installmentNo}` : `Add Payment Installment #${installmentNo}`}
            </h3>
            <p className="text-[11px] text-slate-500">
              {billSummary.vendor_name} · Bill <span className="font-mono font-semibold">{billSummary.bill_number}</span>
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        {/* Read-Only Bill Context */}
        <div className="grid grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3 text-xs sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-slate-500">Net Bill Amount</div>
            <div className="font-bold text-slate-900 tabular-nums">{formatINR(billSummary.net_bill_amount, true)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Approved Returns</div>
            <div className="font-bold text-indigo-700 tabular-nums">{formatINR(billSummary.return_amount, true)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Previous Payment</div>
            <div className="font-bold text-emerald-700 tabular-nums">{formatINR(previousPaid, true)}</div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Current Outstanding</div>
            <div className="font-extrabold text-rose-700 tabular-nums">
              {formatINR(outstandingBeforeThis, true)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
          <label className="block">
            <span className="font-semibold text-slate-700">Installment Number</span>
            <input
              readOnly
              value={`#${installmentNo}`}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono font-bold text-slate-700"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Payment Date *</span>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Payment Amount (₹) *</span>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Payment Mode *</span>
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as PaymentModeOption)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              {PAYMENT_MODE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Bank Name</span>
            <input
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              placeholder="e.g., SBI, HDFC, Axis..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Transaction / UTR / Cheque Number</span>
            <input
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="UTR / Cheque / UPI Ref"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="font-semibold text-slate-700">Payment Remarks</span>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional installment notes"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="font-semibold text-slate-700">Payment Receipt Attachment (Optional)</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
                <Paperclip className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Attach Receipt'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => void handleUploadReceipt(e)}
                  className="hidden"
                />
              </label>
              {receiptUrl && (
                <a
                  href={receiptUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-blue-600 underline"
                >
                  View Uploaded Receipt
                </a>
              )}
            </div>
          </div>

          {isOverpayment && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 sm:col-span-2">
              <div className="font-bold">
                Amount exceeds current outstanding ({formatINR(Math.max(0, outstandingBeforeThis), true)}).
              </div>
              {canAuthorizeOverride ? (
                <label className="mt-1.5 flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={allowExcessConfirm}
                    onChange={(e) => setAllowExcessConfirm(e.target.checked)}
                  />
                  Authorize intentional excess payment (creates negative Vendor Credit balance)
                </label>
              ) : (
                <div className="mt-1 text-[11px]">
                  Only Principal / Admin / Finance can authorize an excess payment.
                </div>
              )}
            </div>
          )}

          {isEdit && (
            <label className="block sm:col-span-2">
              <span className="font-semibold text-rose-700">Reason for Editing Payment *</span>
              <input
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Explain correction (stored in audit history)"
                className="mt-1 w-full rounded-lg border border-rose-300 px-3 py-2"
              />
            </label>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 font-bold text-white hover:bg-[#143763] disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : isEdit ? 'Update Payment' : 'Save Installment Payment'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface AddReturnModalProps {
  billSummary: ComputedBillSummary | null;
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  canAuthorizeOverride: boolean;
  currentUserName: string;
  currentUserRole: string;
  onClose: () => void;
  setToast: (msg: string) => void;
}

export function AddReturnModal({
  billSummary,
  state,
  setState,
  canAuthorizeOverride,
  currentUserName,
  currentUserRole,
  onClose,
  setToast,
}: AddReturnModalProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const defaultReason = isOther ? 'Damaged / Surplus Goods Returned' : 'Unsold Session Surplus Books';
  const [returnDate, setReturnDate] = useState(todayISO());
  const [qty, setQty] = useState('0');
  const [grossRet, setGrossRet] = useState('');
  const [discPct, setDiscPct] = useState('');
  const [finalCredit, setFinalCredit] = useState('');
  const [creditNoteNo, setCreditNoteNo] = useState('');
  const [reason, setReason] = useState(defaultReason);
  const [approvalStatus, setApprovalStatus] = useState<ReturnApprovalStatus>('Approved');
  const [remarks, setRemarks] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!billSummary) return;
    setReturnDate(todayISO());
    setQty('0');
    setGrossRet('');
    setDiscPct(String(billSummary.discount_percentage || 0));
    setFinalCredit('');
    setCreditNoteNo('');
    setReason(defaultReason);
    setApprovalStatus(canAuthorizeOverride ? 'Approved' : 'Pending');
    setRemarks('');
    setDocUrl('');
  }, [billSummary, canAuthorizeOverride, defaultReason]);

  if (!billSummary) return null;

  const handleGrossOrDiscChange = (newGross: string, newDisc: string) => {
    setGrossRet(newGross);
    setDiscPct(newDisc);
    const gNum = Number(newGross);
    if (Number.isFinite(gNum) && gNum > 0) {
      const calc = calculateBillLineValues({
        grossAmount: gNum,
        discountPercentage: Number(newDisc) || 0,
      });
      setFinalCredit(String(calc.netBillAmount));
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadBooksVendorAttachment(file, 'returns', state.moduleKey);
      setDocUrl(url);
      setToast('Supporting return document uploaded.');
    } catch {
      setToast('Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const creditVal = round2(finalCredit);
    const qtyVal = Math.max(0, Math.round(Number(qty) || 0));
    if (creditVal <= 0 && qtyVal <= 0) {
      setToast('Enter returned quantity or final return credit amount.');
      return;
    }

    setSaving(true);
    try {
      const payload: BookBillReturn = {
        return_id: generateUuid(),
        bill_id: billSummary.bill_id,
        vendor_id: billSummary.vendor_id,
        academic_year: billSummary.academic_year,
        return_date: returnDate,
        return_quantity: qtyVal,
        gross_return_amount: grossRet ? round2(grossRet) : 0,
        return_discount_percentage: discPct ? round2(discPct) : 0,
        return_credit_amount: creditVal,
        credit_note_number: creditNoteNo.trim() || undefined,
        return_reason: reason.trim(),
        approval_status: approvalStatus,
        approved_by: approvalStatus === 'Approved' ? currentUserName : undefined,
        approved_at: approvalStatus === 'Approved' ? new Date().toISOString() : undefined,
        document_url: docUrl || undefined,
        remarks: remarks.trim() || undefined,
        created_by: currentUserName,
      };

      const res = await saveBillReturnRecord(
        payload,
        state.returns,
        {
          bills: state.bills,
          vendors: state.vendors,
          payments: state.payments,
          creditAdjustments: state.creditAdjustments,
        },
        state.moduleKey
      );

      const logs = await appendAuditLog(
        {
          entity_type: 'return',
          entity_id: payload.return_id,
          action: isOther ? 'CREATE_GOODS_RETURN' : 'CREATE_BOOK_RETURN',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          reason: payload.return_reason,
          new_values: payload as any,
        },
        state.auditLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        returns: res.returns,
        bills: res.bills,
        auditLogs: logs,
      }));
      const retWord = isOther ? 'goods return' : 'book return';
      setToast(
        approvalStatus === 'Approved'
          ? `Approved ${retWord} of ${formatINR(creditVal, true)} applied to Bill ${billSummary.bill_number}.`
          : `Saved ${retWord} (${approvalStatus}) for Bill ${billSummary.bill_number}.`
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const projectedDue =
    approvalStatus === 'Approved'
      ? round2(billSummary.due_amount - round2(finalCredit))
      : billSummary.due_amount;

  return (
    <div
      className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Record {isOther ? 'Goods Return' : 'Book Return'} Against Bill
            </h3>
            <p className="text-[11px] text-slate-500">
              {billSummary.vendor_name} · Original Bill{' '}
              <span className="font-mono font-semibold">{billSummary.bill_number}</span> · Current Due:{' '}
              <strong>{formatINR(billSummary.due_amount, true)}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-slate-500" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
          <label className="block">
            <span className="font-semibold text-slate-700">Return Date *</span>
            <input
              type="date"
              required
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">
              Returned {isOther ? 'Item' : 'Book'} Quantity (Pcs) *
            </span>
            <input
              type="number"
              min="0"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-semibold tabular-nums"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Return Gross Amount (Optional ₹)</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={grossRet}
              onChange={(e) => handleGrossOrDiscChange(e.target.value, discPct)}
              placeholder="Auto-calculates net credit if filled"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Return Discount % (Optional)</span>
            <input
              type="number"
              min="0"
              max="100"
              step="0.01"
              value={discPct}
              onChange={(e) => handleGrossOrDiscChange(grossRet, e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Final Return Credit Amount (₹) *</span>
            <input
              type="number"
              required
              min="0"
              step="0.01"
              value={finalCredit}
              onChange={(e) => setFinalCredit(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold text-indigo-700 tabular-nums"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Vendor Credit Note Number</span>
            <input
              value={creditNoteNo}
              onChange={(e) => setCreditNoteNo(e.target.value)}
              placeholder="CN-2026-..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Return Reason *</span>
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="font-semibold text-slate-700">Approval Status</span>
            <select
              value={approvalStatus}
              disabled={!canAuthorizeOverride}
              onChange={(e) => setApprovalStatus(e.target.value as ReturnApprovalStatus)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100"
            >
              <option value="Pending">Pending (does not reduce bill due yet)</option>
              <option value="Approved">Approved (reduces bill outstanding)</option>
              <option value="Rejected">Rejected</option>
            </select>
          </label>

          <label className="block sm:col-span-2">
            <span className="font-semibold text-slate-700">Remarks</span>
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>

          <div className="sm:col-span-2">
            <span className="font-semibold text-slate-700">Supporting Document (Optional)</span>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
                <Paperclip className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Attach Credit Note / Slip'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => void handleUploadDoc(e)}
                  className="hidden"
                />
              </label>
              {docUrl && (
                <a
                  href={docUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-blue-600 underline"
                >
                  View Supporting Document
                </a>
              )}
            </div>
          </div>

          {projectedDue < 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 sm:col-span-2">
              <strong>Note:</strong> Because this bill is already paid in whole or part, this approved return will create a{' '}
              <strong>Vendor Credit balance of {formatINR(Math.abs(projectedDue), true)}</strong> that you can adjust against another bill from the same vendor.
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 font-bold text-white hover:bg-[#143763] disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : isOther ? 'Save Goods Return' : 'Save Book Return'}
          </button>
        </div>
      </form>
    </div>
  );
}
