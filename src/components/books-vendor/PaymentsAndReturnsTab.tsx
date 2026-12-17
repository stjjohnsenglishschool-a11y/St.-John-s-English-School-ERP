import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Edit3,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  BooksVendorState,
  appendAuditLog,
  deleteBillReturnRecord,
  generateUuid,
  saveBillPaymentRecord,
  saveBillReturnRecord,
  saveCreditAdjustmentRecord,
} from '../../lib/booksVendorDb';
import {
  formatDateIN,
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
  ReturnApprovalStatus,
} from '../../lib/booksVendorTypes';
import { AddPaymentModal, AddReturnModal } from './BillActionModals';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface PaymentsAndReturnsTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  billSummaries: ComputedBillSummary[];
  academicYear: string;
  canEditFinance: boolean;
  canAuthorizeOverride: boolean;
  currentUserName: string;
  currentUserRole: string;
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

export default function PaymentsAndReturnsTab({
  state,
  setState,
  billSummaries,
  academicYear,
  canEditFinance,
  canAuthorizeOverride,
  currentUserName,
  currentUserRole,
  onPrint,
  setToast,
}: PaymentsAndReturnsTabProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [subView, setSubView] = useState<'payments' | 'returns' | 'credit'>('payments');
  const [vendorFilter, setVendorFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [payStatusFilter, setPayStatusFilter] = useState<'ALL' | 'Completed' | 'Reversed'>('ALL');
  const [retStatusFilter, setRetStatusFilter] = useState<'ALL' | ReturnApprovalStatus>('ALL');

  // Bill chooser for quick "+ Add Payment" / "+ Add Book Return"
  const [pickBillModalType, setPickBillModalType] = useState<'payment' | 'return' | null>(null);
  const [chosenBillId, setChosenBillId] = useState('');

  const [payTargetBillId, setPayTargetBillId] = useState<string | null>(null);
  const [editingPayment, setEditingPayment] = useState<BookBillPayment | null>(null);
  const [reverseTarget, setReverseTarget] = useState<BookBillPayment | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [returnTargetBillId, setReturnTargetBillId] = useState<string | null>(null);
  const [deleteReturnTarget, setDeleteReturnTarget] = useState<BookBillReturn | null>(null);
  const [deletingReturn, setDeletingReturn] = useState(false);

  // Credit Adjustment form state
  const [sourceCreditBillId, setSourceCreditBillId] = useState('');
  const [targetDueBillId, setTargetDueBillId] = useState('');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustDate, setAdjustDate] = useState(todayISO());
  const [adjustRemarks, setAdjustRemarks] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  const summaryMap = useMemo(
    () => new Map(billSummaries.map((s) => [s.bill_id, s])),
    [billSummaries]
  );
  const vendorMap = useMemo(
    () => new Map(state.vendors.map((v) => [v.vendor_id, v])),
    [state.vendors]
  );

  const sessionBills = useMemo(
    () =>
      billSummaries.filter(
        (b) =>
          (!academicYear || academicYear === 'ALL' || b.academic_year === academicYear) &&
          (!vendorFilter || b.vendor_id === vendorFilter)
      ),
    [billSummaries, academicYear, vendorFilter]
  );

  const filteredPayments = useMemo(() => {
    return state.payments
      .filter((p) => {
        if (academicYear && academicYear !== 'ALL' && p.academic_year !== academicYear) return false;
        if (vendorFilter && p.vendor_id !== vendorFilter) return false;
        if (modeFilter !== 'ALL' && p.payment_mode !== modeFilter) return false;
        if (payStatusFilter !== 'ALL' && p.status !== payStatusFilter) return false;
        return true;
      })
      .sort((a, b) => b.payment_date.localeCompare(a.payment_date));
  }, [state.payments, academicYear, vendorFilter, modeFilter, payStatusFilter]);

  const filteredReturns = useMemo(() => {
    return state.returns
      .filter((r) => {
        if (academicYear && academicYear !== 'ALL' && r.academic_year !== academicYear) return false;
        if (vendorFilter && r.vendor_id !== vendorFilter) return false;
        if (retStatusFilter !== 'ALL' && r.approval_status !== retStatusFilter) return false;
        return true;
      })
      .sort((a, b) => b.return_date.localeCompare(a.return_date));
  }, [state.returns, academicYear, vendorFilter, retStatusFilter]);

  const creditBills = useMemo(
    () => sessionBills.filter((b) => toPaise(b.due_amount) < 0),
    [sessionBills]
  );

  const selectedSourceCreditBill = useMemo(
    () => creditBills.find((b) => b.bill_id === sourceCreditBillId) || null,
    [creditBills, sourceCreditBillId]
  );

  const eligibleTargetBills = useMemo(() => {
    if (!selectedSourceCreditBill) return [];
    return billSummaries.filter(
      (b) =>
        b.vendor_id === selectedSourceCreditBill.vendor_id &&
        b.bill_id !== selectedSourceCreditBill.bill_id &&
        toPaise(b.due_amount) > 0
    );
  }, [billSummaries, selectedSourceCreditBill]);

  const pickerBills = useMemo(() => {
    if (pickBillModalType === 'payment') {
      return sessionBills.filter((b) => toPaise(b.due_amount) > 0);
    }
    return sessionBills;
  }, [pickBillModalType, sessionBills]);

  const handleOpenPicker = (type: 'payment' | 'return') => {
    const candidates =
      type === 'payment'
        ? sessionBills.filter((b) => toPaise(b.due_amount) > 0)
        : sessionBills;
    setChosenBillId(candidates[0]?.bill_id || '');
    setPickBillModalType(type);
  };

  const handleConfirmBillPick = () => {
    if (!chosenBillId) {
      setToast(
        pickBillModalType === 'payment'
          ? 'No unpaid or partial purchase bill selected.'
          : 'Select a Purchase Bill first.'
      );
      return;
    }
    if (pickBillModalType === 'payment') {
      setEditingPayment(null);
      setPayTargetBillId(chosenBillId);
    } else if (pickBillModalType === 'return') {
      setReturnTargetBillId(chosenBillId);
    }
    setPickBillModalType(null);
  };

  const handleReversePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    if (!reverseReason.trim()) {
      setToast('Reversal reason is mandatory.');
      return;
    }

    const updated: BookBillPayment = {
      ...reverseTarget,
      status: 'Reversed',
      reversed_at: new Date().toISOString(),
      reversed_by: currentUserName,
      reverse_reason: reverseReason.trim(),
    };

    const res = await saveBillPaymentRecord(
      updated,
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
        entity_id: updated.payment_id,
        action: 'REVERSE_PAYMENT',
        performed_by: currentUserName,
        performed_role: currentUserRole,
        reason: reverseReason.trim(),
        old_values: { status: reverseTarget.status, payment_amount: reverseTarget.payment_amount },
        new_values: { status: 'Reversed', reverse_reason: reverseReason.trim() },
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
    setReverseTarget(null);
    setReverseReason('');
    setToast('Payment reversed and purchase bill outstanding recalculated.');
  };

  const handleReturnApproval = async (ret: BookBillReturn, status: ReturnApprovalStatus) => {
    const updated: BookBillReturn = {
      ...ret,
      approval_status: status,
      approved_by: currentUserName,
      approved_at: new Date().toISOString(),
    };

    const res = await saveBillReturnRecord(
      updated,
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
        entity_id: ret.return_id,
        action: status === 'Approved' ? 'APPROVE_RETURN' : 'REJECT_RETURN',
        performed_by: currentUserName,
        performed_role: currentUserRole,
        old_values: { approval_status: ret.approval_status },
        new_values: { approval_status: status },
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
    setToast(`${isOther ? 'Goods Return' : 'Book Return'} marked as ${status}.`);
  };

  const handleConfirmDeleteReturn = async () => {
    if (!deleteReturnTarget) return;
    setDeletingReturn(true);
    try {
      const res = await deleteBillReturnRecord(deleteReturnTarget, state);
      if (!res.ok || !res.returns) {
        setToast(res.error || `Failed to delete ${isOther ? 'goods return' : 'book return'}.`);
        return;
      }
      const logs = await appendAuditLog(
        {
          entity_type: 'return',
          entity_id: deleteReturnTarget.return_id,
          action: 'DELETE_RETURN',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          old_values: deleteReturnTarget as any,
        },
        state.auditLogs,
        state.moduleKey
      );
      setState((prev) => ({
        ...prev,
        returns: res.returns!,
        bills: res.bills ?? prev.bills,
        auditLogs: logs,
      }));
      setToast(`${isOther ? 'Goods Return' : 'Book Return'} deleted and bill balance recalculated.`);
      setDeleteReturnTarget(null);
    } finally {
      setDeletingReturn(false);
    }
  };

  const handleApplyCreditAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSourceCreditBill || !targetDueBillId) {
      setToast('Select both source credit bill and target open bill.');
      return;
    }
    const targetBill = eligibleTargetBills.find((b) => b.bill_id === targetDueBillId);
    if (!targetBill) {
      setToast('Invalid target bill selected.');
      return;
    }

    const amt = round2(adjustAmount);
    const availableCredit = round2(Math.abs(selectedSourceCreditBill.due_amount));
    if (amt <= 0) {
      setToast('Adjustment amount must be positive.');
      return;
    }
    if (toPaise(amt) > toPaise(availableCredit)) {
      setToast(`Amount exceeds available credit (${formatINR(availableCredit, true)}).`);
      return;
    }
    if (toPaise(amt) > toPaise(targetBill.due_amount)) {
      setToast(`Amount exceeds target bill outstanding (${formatINR(targetBill.due_amount, true)}).`);
      return;
    }

    setSavingAdjust(true);
    try {
      const res = await saveCreditAdjustmentRecord(
        {
          adjustment_id: generateUuid(),
          vendor_id: selectedSourceCreditBill.vendor_id,
          source_bill_id: selectedSourceCreditBill.bill_id,
          target_bill_id: targetBill.bill_id,
          academic_year: targetBill.academic_year || '2026-27',
          adjustment_date: adjustDate,
          adjusted_amount: amt,
          remarks: adjustRemarks.trim() || undefined,
          status: 'Applied',
          created_by: currentUserName,
        },
        state.creditAdjustments,
        {
          bills: state.bills,
          vendors: state.vendors,
          payments: state.payments,
          returns: state.returns,
        },
        state.moduleKey
      );

      const logs = await appendAuditLog(
        {
          entity_type: 'credit_adjustment',
          entity_id: targetBill.bill_id,
          action: 'APPLY_VENDOR_CREDIT',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          reason: `Adjusted ${formatINR(amt, true)} from ${selectedSourceCreditBill.bill_number} to ${targetBill.bill_number}`,
          new_values: { source_bill_id: selectedSourceCreditBill.bill_id, target_bill_id: targetBill.bill_id, adjusted_amount: amt },
        },
        state.auditLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        creditAdjustments: res.creditAdjustments,
        bills: res.bills,
        auditLogs: logs,
      }));
      setSourceCreditBillId('');
      setTargetDueBillId('');
      setAdjustAmount('');
      setAdjustRemarks('');
      setToast(`Applied ${formatINR(amt, true)} credit to Bill ${targetBill.bill_number}.`);
    } finally {
      setSavingAdjust(false);
    }
  };

  const payTargetSummary = useMemo(
    () => billSummaries.find((s) => s.bill_id === payTargetBillId) || null,
    [billSummaries, payTargetBillId]
  );
  const returnTargetSummary = useMemo(
    () => billSummaries.find((s) => s.bill_id === returnTargetBillId) || null,
    [billSummaries, returnTargetBillId]
  );

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('payments')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
              subView === 'payments'
                ? 'bg-[#0b213d] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Installment Payments ({filteredPayments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('returns')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
              subView === 'returns'
                ? 'bg-[#0b213d] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isOther ? 'Goods Returns' : 'Book Returns'} ({filteredReturns.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('credit')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold ${
              subView === 'credit'
                ? 'bg-[#0b213d] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Credit Adjustments ({creditBills.length} Open Credit)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <option value="">All Vendors</option>
            {state.vendors.map((v) => (
              <option key={v.vendor_id} value={v.vendor_id}>
                {v.vendor_name}
              </option>
            ))}
          </select>

          {canEditFinance && subView === 'payments' && (
            <button
              type="button"
              onClick={() => handleOpenPicker('payment')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#143763]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Payment
            </button>
          )}
          {canEditFinance && subView === 'returns' && (
            <button
              type="button"
              onClick={() => handleOpenPicker('return')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#143763]"
            >
              <Plus className="h-3.5 w-3.5" /> {isOther ? 'Add Goods Return' : 'Add Book Return'}
            </button>
          )}
        </div>
      </div>

      {/* 1. PAYMENTS REGISTER */}
      {subView === 'payments' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
            <select
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5"
            >
              <option value="ALL">All Payment Modes</option>
              {PAYMENT_MODE_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={payStatusFilter}
              onChange={(e) => setPayStatusFilter(e.target.value as any)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5"
            >
              <option value="ALL">All Status</option>
              <option value="Completed">Completed Only</option>
              <option value="Reversed">Reversed Only</option>
            </select>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Vendor</th>
                    <th className="px-3 py-2.5">Bill Number</th>
                    <th className="px-3 py-2.5">Inst #</th>
                    <th className="px-3 py-2.5">Mode</th>
                    <th className="px-3 py-2.5">Bank Name</th>
                    <th className="px-3 py-2.5">UTR / Cheque</th>
                    <th className="px-3 py-2.5 text-right">Amount</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                        No installment payments recorded for the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => {
                      const bill = summaryMap.get(p.bill_id);
                      const vendor = vendorMap.get(p.vendor_id);
                      return (
                        <tr
                          key={p.payment_id}
                          className={`border-b border-slate-100 ${
                            p.status === 'Reversed' ? 'bg-rose-50/40 text-slate-500' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(p.payment_date)}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {vendor?.vendor_name || bill?.vendor_name || 'Vendor'}
                          </td>
                          <td className="px-3 py-2 font-mono">{bill?.bill_number || '—'}</td>
                          <td className="px-3 py-2 font-mono">#{p.installment_no}</td>
                          <td className="px-3 py-2">{p.payment_mode}</td>
                          <td className="px-3 py-2">{p.bank_name || '—'}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">{p.reference_no || '—'}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700">
                            {formatINR(p.payment_amount, true)}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                p.status === 'Completed'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {p.status}
                            </span>
                            {p.reverse_reason && (
                              <div className="text-[10px] text-rose-600">{p.reverse_reason}</div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              {p.receipt_url && (
                                <a
                                  href={p.receipt_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded border border-slate-200 p-1 text-blue-600 hover:bg-blue-50"
                                  title="View Receipt"
                                >
                                  <Paperclip className="h-3.5 w-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onPrint({
                                    type: 'payment',
                                    payment: p,
                                    billNumber: bill?.bill_number || '—',
                                    vendor,
                                  })
                                }
                                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                title="Print Payment Voucher"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                              {canAuthorizeOverride && p.status === 'Completed' && bill && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPayment(p);
                                      setPayTargetBillId(bill.bill_id);
                                    }}
                                    className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                    title="Edit Payment"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReverseTarget(p);
                                      setReverseReason('');
                                    }}
                                    className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                    title="Reverse Payment"
                                  >
                                    <ShieldAlert className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 2. BOOK RETURNS REGISTER */}
      {subView === 'returns' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
            <select
              value={retStatusFilter}
              onChange={(e) => setRetStatusFilter(e.target.value as any)}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5"
            >
              <option value="ALL">All Approval Status</option>
              <option value="Approved">Approved</option>
              <option value="Pending">Pending</option>
              <option value="Rejected">Rejected</option>
            </select>
            <span className="text-[11px] text-slate-500">
              Only <strong>Approved</strong> {isOther ? 'goods returns' : 'book returns'} reduce bill outstanding balances.
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Return Date</th>
                    <th className="px-3 py-2.5">Vendor</th>
                    <th className="px-3 py-2.5">Original Bill</th>
                    <th className="px-3 py-2.5">Credit Note #</th>
                    <th className="px-3 py-2.5 text-right">Qty (Pcs)</th>
                    <th className="px-3 py-2.5 text-right">Final Credit</th>
                    <th className="px-3 py-2.5">Reason</th>
                    <th className="px-3 py-2.5">Approval</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReturns.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                        {isOther ? 'No goods returns recorded yet.' : 'No book returns recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    filteredReturns.map((r) => {
                      const bill = summaryMap.get(r.bill_id);
                      const vendor = vendorMap.get(r.vendor_id);
                      return (
                        <tr key={r.return_id} className="border-b border-slate-100 hover:bg-slate-50">
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(r.return_date)}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">
                            {vendor?.vendor_name || bill?.vendor_name || 'Vendor'}
                          </td>
                          <td className="px-3 py-2 font-mono">{bill?.bill_number || '—'}</td>
                          <td className="px-3 py-2 font-mono">{r.credit_note_number || '—'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.return_quantity}</td>
                          <td className="px-3 py-2 text-right font-bold text-indigo-700 tabular-nums">
                            {formatINR(r.return_credit_amount, true)}
                          </td>
                          <td className="max-w-[180px] truncate px-3 py-2" title={r.return_reason}>
                            {r.return_reason || '—'}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                r.approval_status === 'Approved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : r.approval_status === 'Pending'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {r.approval_status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              {r.document_url && (
                                <a
                                  href={r.document_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded border border-slate-200 p-1 text-blue-600 hover:bg-blue-50"
                                  title="View Document"
                                >
                                  <Paperclip className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {canAuthorizeOverride && r.approval_status === 'Pending' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleReturnApproval(r, 'Approved')}
                                    className="rounded border border-emerald-200 bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100"
                                    title="Approve Return"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleReturnApproval(r, 'Rejected')}
                                    className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                                    title="Reject Return"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onPrint({
                                    type: 'return',
                                    ret: r,
                                    billNumber: bill?.bill_number || '—',
                                    vendor,
                                  })
                                }
                                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                title="Print Credit Note"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                              {canEditFinance && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteReturnTarget(r)}
                                  className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                                  title={isOther ? 'Delete Goods Return' : 'Delete Book Return'}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. CREDIT ADJUSTMENTS (SAME-VENDOR BILL-TO-BILL CREDIT TRANSFER) */}
      {subView === 'credit' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={(e) => void handleApplyCreditAdjustment(e)}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Adjust Excess Vendor Credit Against Another Open Bill
            </h3>
            <p className="text-[11px] text-slate-500">
              When {isOther ? 'goods' : 'books'} are returned after full payment (or excess paid), apply that bill&apos;s credit balance to settle another unpaid/partial bill from the same vendor.
            </p>

            <label className="block">
              <span className="font-semibold text-slate-700">1. Source Bill with Available Credit *</span>
              <select
                required
                value={sourceCreditBillId}
                onChange={(e) => {
                  setSourceCreditBillId(e.target.value);
                  setTargetDueBillId('');
                  setAdjustAmount('');
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="">
                  {creditBills.length === 0
                    ? 'No bills currently hold negative Credit balance'
                    : 'Select Credit Bill...'}
                </option>
                {creditBills.map((b) => (
                  <option key={b.bill_id} value={b.bill_id}>
                    {b.vendor_name} · {b.bill_number} · Credit: {formatINR(Math.abs(b.due_amount), true)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-semibold text-slate-700">2. Target Outstanding Bill (Same Vendor) *</span>
              <select
                required
                disabled={!selectedSourceCreditBill}
                value={targetDueBillId}
                onChange={(e) => {
                  const tgt = eligibleTargetBills.find((b) => b.bill_id === e.target.value);
                  setTargetDueBillId(e.target.value);
                  if (tgt && selectedSourceCreditBill) {
                    const maxTransfer = Math.min(
                      Math.abs(selectedSourceCreditBill.due_amount),
                      tgt.due_amount
                    );
                    setAdjustAmount(String(round2(maxTransfer)));
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-100"
              >
                <option value="">Select Open Bill...</option>
                {eligibleTargetBills.map((b) => (
                  <option key={b.bill_id} value={b.bill_id}>
                    {b.bill_number} ({formatDateIN(b.bill_date)}) · Due: {formatINR(b.due_amount, true)}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="font-semibold text-slate-700">Credit Amount to Adjust (₹) *</span>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Adjustment Date *</span>
                <input
                  type="date"
                  required
                  value={adjustDate}
                  onChange={(e) => setAdjustDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>

            <label className="block">
              <span className="font-semibold text-slate-700">Remarks</span>
              <input
                value={adjustRemarks}
                onChange={(e) => setAdjustRemarks(e.target.value)}
                placeholder="Reason / Credit note reference"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>

            {canEditFinance && (
              <button
                type="submit"
                disabled={savingAdjust || !selectedSourceCreditBill || !targetDueBillId}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 font-bold text-white hover:bg-[#143763] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savingAdjust ? 'Applying...' : 'Apply Credit to Target Bill'}
              </button>
            )}
          </form>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
              Credit Adjustment History ({state.creditAdjustments.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Vendor</th>
                    <th className="px-3 py-2">Source → Target</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-3 py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {state.creditAdjustments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        No cross-bill credit adjustments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    state.creditAdjustments.map((a) => {
                      const src = summaryMap.get(a.source_bill_id);
                      const tgt = summaryMap.get(a.target_bill_id);
                      const v = vendorMap.get(a.vendor_id);
                      return (
                        <tr key={a.adjustment_id} className="border-b border-slate-100">
                          <td className="px-3 py-2 tabular-nums">{formatDateIN(a.adjustment_date)}</td>
                          <td className="px-3 py-2 font-semibold">{v?.vendor_name || 'Vendor'}</td>
                          <td className="px-3 py-2 font-mono text-[11px]">
                            {src?.bill_number || '?'} → {tgt?.bill_number || '?'}
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-blue-700 tabular-nums">
                            {formatINR(a.adjusted_amount, true)}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{a.remarks || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Bill Picker Modal */}
      {pickBillModalType && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setPickBillModalType(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Select Purchase Bill for{' '}
                {pickBillModalType === 'payment'
                  ? 'Payment'
                  : isOther
                  ? 'Goods Return'
                  : 'Book Return'}
              </h3>
              <button type="button" onClick={() => setPickBillModalType(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {pickBillModalType === 'payment' && pickerBills.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-emerald-800">
                  All purchase bills in this selection are already fully paid (₹0.00 due).
                </div>
              ) : (
                <select
                  value={chosenBillId}
                  onChange={(e) => setChosenBillId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="">Choose Purchase Bill...</option>
                  {pickerBills.map((b) => (
                    <option key={b.bill_id} value={b.bill_id}>
                      {b.vendor_name} · {b.bill_number} · Due: {formatINR(b.due_amount, true)} ({b.status})
                    </option>
                  ))}
                </select>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPickBillModalType(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pickerBills.length === 0}
                  onClick={handleConfirmBillPick}
                  className="rounded-lg bg-[#0b213d] px-4 py-1.5 font-bold text-white disabled:opacity-40"
                >
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reverse Payment Modal */}
      {reverseTarget && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setReverseTarget(null)}
        >
          <form
            onSubmit={(e) => void handleReversePayment(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-rose-700">
              Reverse Installment #{reverseTarget.installment_no} ({formatINR(reverseTarget.payment_amount, true)})
            </h3>
            <p className="mt-1 text-slate-600">
              Reversing a payment restores the due amount on the bill and keeps an immutable audit log entry.
            </p>
            <label className="mt-3 block">
              <span className="font-semibold text-slate-700">Reason for Reversal *</span>
              <input
                required
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="e.g., Cheque bounced / wrong entry"
                className="mt-1 w-full rounded-lg border border-rose-300 px-3 py-2"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-rose-600 px-4 py-1.5 font-bold text-white hover:bg-rose-700"
              >
                Confirm Reversal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Payment Modal */}
      <AddPaymentModal
        billSummary={payTargetSummary}
        editingPayment={editingPayment}
        state={state}
        setState={setState}
        canAuthorizeOverride={canAuthorizeOverride}
        currentUserName={currentUserName}
        currentUserRole={currentUserRole}
        onClose={() => {
          setPayTargetBillId(null);
          setEditingPayment(null);
        }}
        setToast={setToast}
      />

      {/* Add Return Modal */}
      <AddReturnModal
        billSummary={returnTargetSummary}
        state={state}
        setState={setState}
        canAuthorizeOverride={canAuthorizeOverride}
        currentUserName={currentUserName}
        currentUserRole={currentUserRole}
        onClose={() => setReturnTargetBillId(null)}
        setToast={setToast}
      />
      {/* Delete Book Return Confirmation Modal */}
      {deleteReturnTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !deletingReturn && setDeleteReturnTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-rose-700">
              Delete {isOther ? 'Goods Return' : 'Book Return'} Permanently?
            </h3>
            <p className="mt-1.5 text-slate-600">
              This will permanently remove return entry{' '}
              <strong>{deleteReturnTarget.credit_note_number || deleteReturnTarget.return_date}</strong> ({formatINR(deleteReturnTarget.return_credit_amount, true)}) from Supabase and recalculate the bill due balance.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingReturn}
                onClick={() => setDeleteReturnTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingReturn}
                onClick={() => void handleConfirmDeleteReturn()}
                className="rounded-lg bg-rose-600 px-4 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingReturn ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
