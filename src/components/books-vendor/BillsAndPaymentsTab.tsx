import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileText,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  upsertBvBatch,
  upsertBvRecord,
} from '../../lib/booksVendorDb';
import {
  computeBillPaymentStatus,
  computeInstallmentStatus,
  formatDateIN,
  formatINR,
  generateInstallmentsForBill,
  resolveAgreementRate,
  round2,
  todayISO,
} from '../../lib/booksVendorEngine';
import {
  BillItem,
  BookPurchaseBill,
  BookPurchaseOrder,
  PaymentAllocation,
  PaymentInstallment,
  VendorLedgerEntry,
  VendorPayment,
} from '../../lib/booksVendorTypes';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface BillsAndPaymentsTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  academicYear: string;
  initialSubView?: 'bills' | 'installments' | 'payments';
  pendingBillFromPO: BookPurchaseOrder | null;
  onClearPendingPO: () => void;
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

export default function BillsAndPaymentsTab({
  state,
  setState,
  academicYear,
  initialSubView = 'bills',
  pendingBillFromPO,
  onClearPendingPO,
  onPrint,
  setToast,
}: BillsAndPaymentsTabProps) {
  const [subView, setSubView] = useState<'bills' | 'installments' | 'payments'>(initialSubView);
  const [vendorFilter, setVendorFilter] = useState('');
  const [instStatusFilter, setInstStatusFilter] = useState('Open');
  const [expandedBillId, setExpandedBillId] = useState<string | null>(null);

  // Create Bill modal state
  const [billModal, setBillModal] = useState<{
    vendor_id: string;
    vendor_bill_no: string;
    bill_date: string;
    po_id: string;
    grn_id: string;
    agreement_id: string;
    verification_status: BookPurchaseBill['verification_status'];
    remarks: string;
    items: BillItem[];
  } | null>(null);

  // Payment modal state
  const [paymentModal, setPaymentModal] = useState<{
    vendor_id: string;
    payment_date: string;
    payment_type: VendorPayment['payment_type'];
    payment_mode: VendorPayment['payment_mode'];
    reference_no: string;
    paid_amount: number;
    allocation_mode: 'FIFO' | 'Bill' | 'Installment';
    target_bill_id: string;
    target_installment_id: string;
    remarks: string;
  } | null>(null);

  // Payment reversal modal state (avoid window.prompt)
  const [reversingPayment, setReversingPayment] = useState<VendorPayment | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  // Advance application modal state
  const [advanceModal, setAdvanceModal] = useState<{
    payment: VendorPayment;
    target_bill_id: string;
    apply_amount: number;
  } | null>(null);

  // Auto-open Bill modal when navigated from a Purchase Order ("Create Bill")
  useEffect(() => {
    if (!pendingBillFromPO) return;
    setSubView('bills');
    const linkedGrn = state.goodsReceipts.find((g) => g.po_id === pendingBillFromPO.po_id);
    const items: BillItem[] = pendingBillFromPO.items.map((pi, idx) => {
      const grnItem = linkedGrn?.items.find((gi) => gi.po_item_id === pi.po_item_id);
      const qty = grnItem ? grnItem.accepted_qty : pi.ordered_qty;
      const rate = round2(pi.mrp * (1 - pi.discount_pct / 100));
      const sub = round2(rate * qty);
      const tax = round2((sub * (pi.tax_rate || 0)) / 100);
      return {
        bill_item_id: `bi_${Date.now()}_${idx}`,
        book_id: pi.book_id,
        isbn: pi.isbn,
        book_title: pi.book_title,
        publisher_name: pi.publisher_name,
        edition: pi.edition,
        billed_qty: qty,
        returned_qty: 0,
        mrp: pi.mrp,
        discount_pct: pi.discount_pct,
        purchase_rate: rate,
        tax_rate: pi.tax_rate || 0,
        tax_amount: tax,
        net_line_amount: round2(sub + tax),
      };
    });
    setBillModal({
      vendor_id: pendingBillFromPO.vendor_id,
      vendor_bill_no: '',
      bill_date: todayISO(),
      po_id: pendingBillFromPO.po_id,
      grn_id: linkedGrn?.grn_id || '',
      agreement_id: pendingBillFromPO.agreement_id || '',
      verification_status: linkedGrn ? 'Matched' : 'Pending',
      remarks: `Against PO ${pendingBillFromPO.po_no}`,
      items,
    });
    onClearPendingPO();
  }, [pendingBillFromPO, state.goodsReceipts, onClearPendingPO]);

  const filteredBills = useMemo(
    () =>
      state.bills
        .filter(
          (b) =>
            (!academicYear || b.academic_year === academicYear) &&
            (!vendorFilter || b.vendor_id === vendorFilter)
        )
        .sort((a, b) => b.bill_date.localeCompare(a.bill_date)),
    [state.bills, academicYear, vendorFilter]
  );

  const filteredInstallments = useMemo(() => {
    const today = todayISO();
    return state.installments
      .map((inst) => ({
        ...inst,
        status: computeInstallmentStatus(inst),
      }))
      .filter((inst) => {
        if (vendorFilter && inst.vendor_id !== vendorFilter) return false;
        if (instStatusFilter === 'Open') return round2(inst.outstanding_amount) > 0;
        if (instStatusFilter === 'Overdue')
          return round2(inst.outstanding_amount) > 0 && inst.due_date < today;
        if (instStatusFilter === 'Paid') return round2(inst.outstanding_amount) <= 0;
        return true;
      })
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }, [state.installments, vendorFilter, instStatusFilter]);

  const filteredPayments = useMemo(
    () =>
      state.payments
        .filter(
          (p) =>
            (!academicYear || p.academic_year === academicYear) &&
            (!vendorFilter || p.vendor_id === vendorFilter)
        )
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date)),
    [state.payments, academicYear, vendorFilter]
  );

  // ---------- Bill Builder Helpers ----------
  const openDirectBillModal = () => {
    const v = state.vendors[0];
    const ag = state.agreements.find((a) => a.vendor_id === v?.vendor_id && a.status === 'Active');
    setBillModal({
      vendor_id: v?.vendor_id || '',
      vendor_bill_no: '',
      bill_date: todayISO(),
      po_id: '',
      grn_id: '',
      agreement_id: ag?.agreement_id || '',
      verification_status: 'Matched',
      remarks: '',
      items: [],
    });
  };

  const addBookToBill = (bookId: string) => {
    if (!billModal || !bookId) return;
    const book = state.books.find((b) => b.book_id === bookId);
    if (!book) return;
    const vendor = state.vendors.find((v) => v.vendor_id === billModal.vendor_id);
    const agreement = state.agreements.find((a) => a.agreement_id === billModal.agreement_id);
    const qty = 50;
    const resolved = resolveAgreementRate({ book, qty, vendor, agreement });
    const sub = round2(resolved.purchaseRate * qty);
    const tax = round2((sub * (book.tax_rate || 0)) / 100);
    const item: BillItem = {
      bill_item_id: `bi_${Date.now()}_${billModal.items.length}`,
      book_id: book.book_id,
      isbn: book.isbn,
      book_title: book.title,
      publisher_name: book.publisher_name,
      edition: book.edition,
      billed_qty: qty,
      returned_qty: 0,
      mrp: resolved.mrp,
      discount_pct: resolved.discountPct,
      purchase_rate: resolved.purchaseRate,
      tax_rate: book.tax_rate || 0,
      tax_amount: tax,
      net_line_amount: round2(sub + tax),
    };
    setBillModal({ ...billModal, items: [...billModal.items, item] });
  };

  const updateBillLine = (idx: number, patch: Partial<BillItem>) => {
    if (!billModal) return;
    const items = billModal.items.map((it, i) => {
      if (i !== idx) return it;
      const merged = { ...it, ...patch };
      const rate = round2(merged.mrp * (1 - merged.discount_pct / 100));
      const sub = round2(rate * merged.billed_qty);
      const tax = round2((sub * (merged.tax_rate || 0)) / 100);
      return {
        ...merged,
        purchase_rate: rate,
        tax_amount: tax,
        net_line_amount: round2(sub + tax),
      };
    });
    setBillModal({ ...billModal, items });
  };

  const billPreviewTotals = useMemo(() => {
    if (!billModal) return { gross: 0, discount: 0, tax: 0, net: 0 };
    let gross = 0;
    let subTotal = 0;
    let tax = 0;
    for (const it of billModal.items) {
      const g = round2(it.mrp * it.billed_qty);
      const s = round2(it.purchase_rate * it.billed_qty);
      gross = round2(gross + g);
      subTotal = round2(subTotal + s);
      tax = round2(tax + (it.tax_amount || 0));
    }
    return {
      gross,
      discount: round2(gross - subTotal),
      tax,
      net: round2(subTotal + tax),
    };
  }, [billModal]);

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billModal || !billModal.vendor_id) {
      setToast('Select a vendor.');
      return;
    }
    const vendorBillNo = billModal.vendor_bill_no.trim();
    if (!vendorBillNo) {
      setToast('Vendor Invoice / Bill Number is required.');
      return;
    }
    const duplicate = state.bills.find(
      (b) =>
        b.vendor_id === billModal.vendor_id &&
        b.vendor_bill_no.trim().toLowerCase() === vendorBillNo.toLowerCase()
    );
    if (duplicate) {
      setToast(`Duplicate Vendor Bill No "${vendorBillNo}" already exists for this vendor.`);
      return;
    }
    if (billModal.items.length === 0 || billPreviewTotals.net <= 0) {
      setToast('Add at least one book line item with quantity > 0.');
      return;
    }

    const vendor = state.vendors.find((v) => v.vendor_id === billModal.vendor_id);
    const agreement = state.agreements.find((a) => a.agreement_id === billModal.agreement_id);
    const po = state.purchaseOrders.find((p) => p.po_id === billModal.po_id);
    const grn = state.goodsReceipts.find((g) => g.grn_id === billModal.grn_id);

    const billId = `bill_${Date.now()}`;
    const internalBillNo = `SB-${academicYear.slice(0, 4)}-${String(state.bills.length + 1).padStart(4, '0')}`;

    const draftBill: BookPurchaseBill = {
      bill_id: billId,
      internal_bill_no: internalBillNo,
      vendor_bill_no: vendorBillNo,
      bill_date: billModal.bill_date,
      due_date: billModal.bill_date,
      academic_year: academicYear,
      vendor_id: billModal.vendor_id,
      vendor_name: vendor?.vendor_name || '',
      agreement_id: agreement?.agreement_id,
      po_id: po?.po_id,
      po_no: po?.po_no,
      grn_id: grn?.grn_id,
      grn_no: grn?.grn_no,
      items: billModal.items,
      gross_amount: billPreviewTotals.gross,
      discount_amount: billPreviewTotals.discount,
      tax_amount: billPreviewTotals.tax,
      net_bill_amount: billPreviewTotals.net,
      paid_amount: 0,
      credit_adjusted_amount: 0,
      outstanding_amount: billPreviewTotals.net,
      verification_status: billModal.verification_status,
      payment_status: 'Unpaid',
      status: 'Posted',
      remarks: billModal.remarks,
      created_at: new Date().toISOString(),
    };

    const scheduleNo = `SCH-${String(state.bills.length + 1).padStart(4, '0')}`;
    const newInsts = generateInstallmentsForBill({
      bill: draftBill,
      agreement,
      scheduleNo,
    });
    const finalDueDate =
      newInsts.length > 0
        ? newInsts[newInsts.length - 1].due_date
        : billModal.bill_date;

    const postedBill: BookPurchaseBill = {
      ...draftBill,
      due_date: finalDueDate,
    };

    const ledgerEntry: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: postedBill.bill_date,
      vendor_id: postedBill.vendor_id,
      vendor_name: postedBill.vendor_name,
      doc_type: 'Purchase Bill',
      doc_no: postedBill.vendor_bill_no,
      reference_no: postedBill.internal_bill_no,
      debit_amount: 0,
      credit_amount: postedBill.net_bill_amount,
      running_balance: 0,
      narration: `Purchase Bill Posted (${postedBill.items.length} titles${postedBill.po_no ? `, PO ${postedBill.po_no}` : ''})`,
    };

    // Mark PO billed if linked
    let nextPOs = state.purchaseOrders;
    if (po) {
      const updatedPO: BookPurchaseOrder = { ...po, billing_status: 'Billed' };
      const poRes = await upsertBvRecord('book_purchase_orders', 'po_id', updatedPO, state.purchaseOrders);
      nextPOs = poRes.list;
    }

    const billRes = await upsertBvRecord('book_purchase_bills', 'bill_id', postedBill, state.bills);
    const instRes = await upsertBvBatch('book_payment_installments', 'installment_id', newInsts, state.installments);
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerEntry, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      bills: billRes.list,
      installments: instRes.list,
      vendorLedger: ledRes.list,
      purchaseOrders: nextPOs,
    }));
    setBillModal(null);
    setExpandedBillId(postedBill.bill_id);
    setToast(
      `Posted Bill ${postedBill.vendor_bill_no} (${formatINR(postedBill.net_bill_amount)}) with ${newInsts.length} installment(s).`
    );
  };

  // ---------- Payment Helpers ----------
  const openPaymentModal = (opts?: {
    vendorId?: string;
    billId?: string;
    installmentId?: string;
    amount?: number;
  }) => {
    const vId = opts?.vendorId || vendorFilter || state.vendors[0]?.vendor_id || '';
    const vBills = state.bills.filter((b) => b.vendor_id === vId && round2(b.outstanding_amount) > 0);
    const defaultBill = vBills.find((b) => b.bill_id === opts?.billId) || vBills[0];
    setPaymentModal({
      vendor_id: vId,
      payment_date: todayISO(),
      payment_type: 'Bill Payment',
      payment_mode: 'NEFT',
      reference_no: '',
      paid_amount: opts?.amount ?? round2(defaultBill?.outstanding_amount || 0),
      allocation_mode: opts?.installmentId ? 'Installment' : opts?.billId ? 'Bill' : 'FIFO',
      target_bill_id: opts?.billId || defaultBill?.bill_id || '',
      target_installment_id: opts?.installmentId || '',
      remarks: '',
    });
  };

  const applyPaymentToBillInsts = (
    bill: BookPurchaseBill,
    billInsts: PaymentInstallment[],
    amountToApply: number,
    preferredInstId?: string
  ): {
    updatedBill: BookPurchaseBill;
    updatedInsts: PaymentInstallment[];
    allocations: PaymentAllocation[];
    applied: number;
  } => {
    const maxBillOut = round2(Math.max(0, bill.outstanding_amount));
    const applied = round2(Math.min(maxBillOut, amountToApply));
    if (applied <= 0) {
      return { updatedBill: bill, updatedInsts: billInsts, allocations: [], applied: 0 };
    }

    const sorted = [...billInsts].sort((a, b) => {
      if (preferredInstId) {
        if (a.installment_id === preferredInstId) return -1;
        if (b.installment_id === preferredInstId) return 1;
      }
      return a.installment_no - b.installment_no;
    });

    let rem = applied;
    const allocations: PaymentAllocation[] = [];
    const updatedMap = new Map<string, PaymentInstallment>();

    for (const inst of sorted) {
      const canPay = round2(Math.max(0, inst.outstanding_amount));
      if (canPay <= 0 || rem <= 0) {
        updatedMap.set(inst.installment_id, inst);
        continue;
      }
      const take = round2(Math.min(canPay, rem));
      const nextPaid = round2((inst.paid_amount || 0) + take);
      const nextOut = round2(Math.max(0, inst.revised_amount - nextPaid));
      const nextInst: PaymentInstallment = {
        ...inst,
        paid_amount: nextPaid,
        outstanding_amount: nextOut,
      };
      nextInst.status = computeInstallmentStatus(nextInst);
      updatedMap.set(inst.installment_id, nextInst);
      allocations.push({
        bill_id: bill.bill_id,
        vendor_bill_no: bill.vendor_bill_no,
        installment_id: inst.installment_id,
        installment_name: inst.installment_name,
        allocated_amount: take,
      });
      rem = round2(rem - take);
    }

    if (allocations.length === 0) {
      allocations.push({
        bill_id: bill.bill_id,
        vendor_bill_no: bill.vendor_bill_no,
        allocated_amount: applied,
      });
    }

    const nextBillPaid = round2((bill.paid_amount || 0) + applied);
    const nextBillOut = round2(
      Math.max(0, bill.net_bill_amount - nextBillPaid - (bill.credit_adjusted_amount || 0))
    );
    const updatedBill: BookPurchaseBill = {
      ...bill,
      paid_amount: nextBillPaid,
      outstanding_amount: nextBillOut,
    };
    updatedBill.payment_status = computeBillPaymentStatus(updatedBill);

    return {
      updatedBill,
      updatedInsts: billInsts.map((i) => updatedMap.get(i.installment_id) || i),
      allocations,
      applied,
    };
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal || !paymentModal.vendor_id) {
      setToast('Select a vendor.');
      return;
    }
    const amt = round2(paymentModal.paid_amount);
    if (amt <= 0) {
      setToast('Payment amount must be greater than ₹0.');
      return;
    }

    const vendor = state.vendors.find((v) => v.vendor_id === paymentModal.vendor_id);
    const voucherNo = `VPV-${academicYear.slice(0, 4)}-${String(state.payments.length + 1).padStart(4, '0')}`;

    let remaining = amt;
    const allocations: PaymentAllocation[] = [];
    const updatedBillsMap = new Map<string, BookPurchaseBill>();
    const updatedInstsMap = new Map<string, PaymentInstallment>();

    if (paymentModal.payment_type === 'Bill Payment') {
      let candidateBills = state.bills
        .filter((b) => b.vendor_id === paymentModal.vendor_id && round2(b.outstanding_amount) > 0)
        .sort((a, b) => a.bill_date.localeCompare(b.bill_date));

      if (paymentModal.allocation_mode === 'Bill' && paymentModal.target_bill_id) {
        candidateBills = candidateBills.filter((b) => b.bill_id === paymentModal.target_bill_id);
      } else if (paymentModal.allocation_mode === 'Installment' && paymentModal.target_installment_id) {
        const targetInst = state.installments.find(
          (i) => i.installment_id === paymentModal.target_installment_id
        );
        if (targetInst) {
          candidateBills = candidateBills.filter((b) => b.bill_id === targetInst.bill_id);
        }
      }

      for (const bill of candidateBills) {
        if (remaining <= 0) break;
        const bInsts = state.installments.filter((i) => i.bill_id === bill.bill_id);
        const res = applyPaymentToBillInsts(
          bill,
          bInsts,
          remaining,
          paymentModal.allocation_mode === 'Installment'
            ? paymentModal.target_installment_id
            : undefined
        );
        if (res.applied > 0) {
          updatedBillsMap.set(bill.bill_id, res.updatedBill);
          res.updatedInsts.forEach((ui) => updatedInstsMap.set(ui.installment_id, ui));
          allocations.push(...res.allocations);
          remaining = round2(remaining - res.applied);
        }
      }
    }

    const payment: VendorPayment = {
      payment_id: `pay_${Date.now()}`,
      voucher_no: voucherNo,
      payment_date: paymentModal.payment_date,
      academic_year: academicYear,
      vendor_id: paymentModal.vendor_id,
      vendor_name: vendor?.vendor_name || '',
      payment_type: paymentModal.payment_type,
      payment_mode: paymentModal.payment_mode,
      reference_no: paymentModal.reference_no.trim() || voucherNo,
      paid_amount: amt,
      unallocated_amount: remaining,
      allocations,
      status: 'Posted',
      remarks: paymentModal.remarks,
      created_at: new Date().toISOString(),
    };

    const ledgerEntry: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: payment.payment_date,
      vendor_id: payment.vendor_id,
      vendor_name: payment.vendor_name,
      doc_type: payment.payment_type === 'Advance Payment' ? 'Advance Payment' : 'Payment Voucher',
      doc_no: payment.voucher_no,
      reference_no: payment.reference_no,
      debit_amount: payment.paid_amount,
      credit_amount: 0,
      running_balance: 0,
      narration: `${payment.payment_type} via ${payment.payment_mode}${remaining > 0 ? ` (Advance: ${formatINR(remaining)})` : ''}`,
    };

    const changedBills = Array.from(updatedBillsMap.values());
    const changedInsts = Array.from(updatedInstsMap.values());

    const payRes = await upsertBvRecord('book_payments', 'payment_id', payment, state.payments);
    const billsRes = await upsertBvBatch('book_purchase_bills', 'bill_id', changedBills, state.bills);
    const instsRes = await upsertBvBatch(
      'book_payment_installments',
      'installment_id',
      changedInsts,
      state.installments
    );
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerEntry, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      payments: payRes.list,
      bills: billsRes.list,
      installments: instsRes.list,
      vendorLedger: ledRes.list,
    }));
    setPaymentModal(null);
    setToast(
      `Posted ${payment.voucher_no} for ${formatINR(amt)}${remaining > 0 ? ` (${formatINR(remaining)} recorded as Vendor Advance)` : ''}.`
    );
  };

  // ---------- Payment Reversal ----------
  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversingPayment) return;
    if (!reverseReason.trim()) {
      setToast('Please enter a reason for payment reversal.');
      return;
    }

    const billsMap = new Map(state.bills.map((b) => [b.bill_id, { ...b }]));
    const instsMap = new Map(state.installments.map((i) => [i.installment_id, { ...i }]));
    const changedBills = new Set<string>();
    const changedInsts = new Set<string>();

    for (const al of reversingPayment.allocations) {
      const bill = billsMap.get(al.bill_id);
      if (bill) {
        bill.paid_amount = round2(Math.max(0, (bill.paid_amount || 0) - al.allocated_amount));
        bill.outstanding_amount = round2(
          Math.max(0, bill.net_bill_amount - bill.paid_amount - (bill.credit_adjusted_amount || 0))
        );
        bill.payment_status = computeBillPaymentStatus(bill);
        changedBills.add(bill.bill_id);
      }
      if (al.installment_id) {
        const inst = instsMap.get(al.installment_id);
        if (inst) {
          inst.paid_amount = round2(Math.max(0, (inst.paid_amount || 0) - al.allocated_amount));
          inst.outstanding_amount = round2(Math.max(0, inst.revised_amount - inst.paid_amount));
          inst.status = computeInstallmentStatus(inst);
          changedInsts.add(inst.installment_id);
        }
      }
    }

    const updatedPayment: VendorPayment = {
      ...reversingPayment,
      status: 'Reversed',
      reversed_at: todayISO(),
      reverse_reason: reverseReason.trim(),
    };

    const ledgerEntry: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: todayISO(),
      vendor_id: reversingPayment.vendor_id,
      vendor_name: reversingPayment.vendor_name,
      doc_type: 'Payment Reversal',
      doc_no: `REV-${reversingPayment.voucher_no}`,
      reference_no: reversingPayment.voucher_no,
      debit_amount: 0,
      credit_amount: reversingPayment.paid_amount,
      running_balance: 0,
      narration: `Reversal of ${reversingPayment.voucher_no}: ${reverseReason.trim()}`,
    };

    const payRes = await upsertBvRecord('book_payments', 'payment_id', updatedPayment, state.payments);
    const billsRes = await upsertBvBatch(
      'book_purchase_bills',
      'bill_id',
      Array.from(changedBills).map((id) => billsMap.get(id)!),
      state.bills
    );
    const instsRes = await upsertBvBatch(
      'book_payment_installments',
      'installment_id',
      Array.from(changedInsts).map((id) => instsMap.get(id)!),
      state.installments
    );
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerEntry, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      payments: payRes.list,
      bills: billsRes.list,
      installments: instsRes.list,
      vendorLedger: ledRes.list,
    }));
    setReversingPayment(null);
    setReverseReason('');
    setToast(`Payment ${updatedPayment.voucher_no} reversed. Vendor liability restored.`);
  };

  // ---------- Apply Unallocated Advance to an Open Bill ----------
  const handleApplyAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advanceModal) return;
    const { payment, target_bill_id, apply_amount } = advanceModal;
    const bill = state.bills.find((b) => b.bill_id === target_bill_id);
    if (!bill) return;

    const amt = round2(Math.min(apply_amount, payment.unallocated_amount, bill.outstanding_amount));
    if (amt <= 0) {
      setToast('Enter a valid amount up to both Unallocated Advance and Bill Outstanding.');
      return;
    }

    const bInsts = state.installments.filter((i) => i.bill_id === bill.bill_id);
    const res = applyPaymentToBillInsts(bill, bInsts, amt);

    const updatedPayment: VendorPayment = {
      ...payment,
      unallocated_amount: round2(Math.max(0, payment.unallocated_amount - res.applied)),
      allocations: [...payment.allocations, ...res.allocations],
    };

    const payRes = await upsertBvRecord('book_payments', 'payment_id', updatedPayment, state.payments);
    const billRes = await upsertBvRecord('book_purchase_bills', 'bill_id', res.updatedBill, state.bills);
    const instsRes = await upsertBvBatch(
      'book_payment_installments',
      'installment_id',
      res.updatedInsts,
      state.installments
    );

    setState((prev) => ({
      ...prev,
      payments: payRes.list,
      bills: billRes.list,
      installments: instsRes.list,
    }));
    setAdvanceModal(null);
    setToast(`Applied ${formatINR(res.applied)} from advance ${payment.voucher_no} to Bill ${bill.vendor_bill_no}.`);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('bills')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'bills' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Purchase Bills ({filteredBills.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('installments')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'installments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Installment Schedule ({filteredInstallments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('payments')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'payments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Payments &amp; Advances ({filteredPayments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Vendors</option>
            {state.vendors.map((v) => (
              <option key={v.vendor_id} value={v.vendor_id}>
                {v.vendor_name}
              </option>
            ))}
          </select>

          {subView === 'bills' && (
            <button
              type="button"
              onClick={openDirectBillModal}
              disabled={state.vendors.length === 0 || state.books.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Post Purchase Bill
            </button>
          )}
          {(subView === 'payments' || subView === 'installments') && (
            <button
              type="button"
              onClick={() => openPaymentModal()}
              disabled={state.vendors.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Record Payment / Advance
            </button>
          )}
        </div>
      </div>

      {/* Purchase Bills Table */}
      {subView === 'bills' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Invoice &amp; Date</th>
                  <th className="px-3 py-2.5">Vendor &amp; 3-Way Ref</th>
                  <th className="px-3 py-2.5 text-right">Orig. Net Bill</th>
                  <th className="px-3 py-2.5 text-right">Paid</th>
                  <th className="px-3 py-2.5 text-right">Credit Adj.</th>
                  <th className="px-3 py-2.5 text-right">Revised Liability</th>
                  <th className="px-3 py-2.5 text-right">Outstanding</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      No purchase bills posted yet. Create a bill from a Purchase Order or click &ldquo;Post Purchase Bill&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((bill) => {
                    const billInsts = state.installments
                      .filter((i) => i.bill_id === bill.bill_id)
                      .sort((a, b) => a.installment_no - b.installment_no);
                    const revisedLiability = round2(bill.net_bill_amount - (bill.credit_adjusted_amount || 0));
                    const isExpanded = expandedBillId === bill.bill_id;

                    return (
                      <React.Fragment key={bill.bill_id}>
                        <tr className="border-b border-slate-100 hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="font-mono font-bold text-slate-900">{bill.vendor_bill_no}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {bill.internal_bill_no} · {formatDateIN(bill.bill_date)}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{bill.vendor_name}</div>
                            <div className="text-[11px] text-slate-500">
                              {bill.po_no ? `PO ${bill.po_no}` : 'Direct'} · {bill.verification_status}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                            {formatINR(bill.net_bill_amount)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">
                            {formatINR(bill.paid_amount)}
                          </td>
                          <td className="px-3 py-2.5 text-right text-indigo-700 tabular-nums">
                            {formatINR(bill.credit_adjusted_amount)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                            {formatINR(revisedLiability)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-rose-700 tabular-nums">
                            {formatINR(bill.outstanding_amount)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`font-semibold ${
                                bill.payment_status === 'Paid'
                                  ? 'text-emerald-700'
                                  : bill.payment_status === 'Partially Paid'
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {bill.payment_status}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {bill.outstanding_amount > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPaymentModal({
                                      vendorId: bill.vendor_id,
                                      billId: bill.bill_id,
                                      amount: bill.outstanding_amount,
                                    })
                                  }
                                  className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  Pay
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setExpandedBillId(isExpanded ? null : bill.bill_id)}
                                className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                              >
                                {isExpanded ? (
                                  <ChevronUp className="inline h-3.5 w-3.5" />
                                ) : (
                                  <ChevronDown className="inline h-3.5 w-3.5" />
                                )}{' '}
                                {billInsts.length} Inst
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onPrint({
                                    type: 'bill',
                                    data: bill,
                                    installments: billInsts,
                                    vendor: state.vendors.find((v) => v.vendor_id === bill.vendor_id),
                                  })
                                }
                                className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                title="Print Bill & Revised Liability"
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="border-b border-slate-200 bg-slate-50/70">
                            <td colSpan={9} className="px-6 py-4">
                              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                                <div>
                                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Original Bill Line Items (Immutable)
                                  </div>
                                  <table className="w-full rounded-lg border border-slate-200 bg-white text-[11px]">
                                    <thead className="border-b border-slate-200 bg-slate-100">
                                      <tr>
                                        <th className="px-2.5 py-1.5">Book</th>
                                        <th className="px-2.5 py-1.5 text-right">Billed</th>
                                        <th className="px-2.5 py-1.5 text-right">Ret.</th>
                                        <th className="px-2.5 py-1.5 text-right">MRP / Disc</th>
                                        <th className="px-2.5 py-1.5 text-right">Net Line</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {bill.items.map((it) => (
                                        <tr key={it.bill_item_id} className="border-b border-slate-100 last:border-0">
                                          <td className="px-2.5 py-1.5 font-medium">{it.book_title}</td>
                                          <td className="px-2.5 py-1.5 text-right tabular-nums">{it.billed_qty}</td>
                                          <td className="px-2.5 py-1.5 text-right text-indigo-700 tabular-nums">{it.returned_qty || 0}</td>
                                          <td className="px-2.5 py-1.5 text-right tabular-nums">
                                            {formatINR(it.mrp)} ({it.discount_pct}%)
                                          </td>
                                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                                            {formatINR(it.net_line_amount)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>

                                <div>
                                  <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                                    Installment Schedule
                                  </div>
                                  <table className="w-full rounded-lg border border-slate-200 bg-white text-[11px]">
                                    <thead className="border-b border-slate-200 bg-slate-100">
                                      <tr>
                                        <th className="px-2.5 py-1.5">#</th>
                                        <th className="px-2.5 py-1.5">Due Date</th>
                                        <th className="px-2.5 py-1.5 text-right">Orig.</th>
                                        <th className="px-2.5 py-1.5 text-right">Credit Adj.</th>
                                        <th className="px-2.5 py-1.5 text-right">Revised</th>
                                        <th className="px-2.5 py-1.5 text-right">Paid</th>
                                        <th className="px-2.5 py-1.5 text-right">Outst.</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {billInsts.map((inst) => (
                                        <tr key={inst.installment_id} className="border-b border-slate-100 last:border-0">
                                          <td className="px-2.5 py-1.5">{inst.installment_name}</td>
                                          <td className="px-2.5 py-1.5 tabular-nums">{formatDateIN(inst.due_date)}</td>
                                          <td className="px-2.5 py-1.5 text-right tabular-nums">{formatINR(inst.original_amount)}</td>
                                          <td className="px-2.5 py-1.5 text-right text-indigo-700 tabular-nums">{formatINR(inst.credit_adjustment_amount)}</td>
                                          <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">{formatINR(inst.revised_amount)}</td>
                                          <td className="px-2.5 py-1.5 text-right text-emerald-700 tabular-nums">{formatINR(inst.paid_amount)}</td>
                                          <td className="px-2.5 py-1.5 text-right font-bold text-rose-700 tabular-nums">{formatINR(inst.outstanding_amount)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Installment Payment Schedule View */}
      {subView === 'installments' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {(['Open', 'Overdue', 'Paid', 'All'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setInstStatusFilter(st)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  instStatusFilter === st
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Bill No</th>
                    <th className="px-3 py-2.5">Vendor</th>
                    <th className="px-3 py-2.5">Installment</th>
                    <th className="px-3 py-2.5">Due Date</th>
                    <th className="px-3 py-2.5 text-right">Orig. Amt</th>
                    <th className="px-3 py-2.5 text-right">Credit Adj.</th>
                    <th className="px-3 py-2.5 text-right">Revised Amt</th>
                    <th className="px-3 py-2.5 text-right">Paid</th>
                    <th className="px-3 py-2.5 text-right">Outstanding</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInstallments.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-10 text-center text-slate-500">
                        No installments matching the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredInstallments.map((inst) => (
                      <tr key={inst.installment_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{inst.vendor_bill_no}</td>
                        <td className="px-3 py-2.5 font-medium">{inst.vendor_name}</td>
                        <td className="px-3 py-2.5">
                          #{inst.installment_no} · {inst.installment_name} ({inst.percentage}%)
                        </td>
                        <td className="px-3 py-2.5 tabular-nums">{formatDateIN(inst.due_date)}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(inst.original_amount)}</td>
                        <td className="px-3 py-2.5 text-right text-indigo-700 tabular-nums">
                          {formatINR(inst.credit_adjustment_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                          {formatINR(inst.revised_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">
                          {formatINR(inst.paid_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-rose-700 tabular-nums">
                          {formatINR(inst.outstanding_amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              inst.status === 'Paid'
                                ? 'text-emerald-700'
                                : inst.status === 'Overdue'
                                ? 'text-rose-700'
                                : inst.status === 'Partially Paid'
                                ? 'text-amber-700'
                                : 'text-blue-700'
                            }`}
                          >
                            {inst.status}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {inst.outstanding_amount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                openPaymentModal({
                                  vendorId: inst.vendor_id,
                                  billId: inst.bill_id,
                                  installmentId: inst.installment_id,
                                  amount: inst.outstanding_amount,
                                })
                              }
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Pay Installment
                            </button>
                          )}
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

      {/* Vendor Payments & Reversals View */}
      {subView === 'payments' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Voucher &amp; Date</th>
                  <th className="px-3 py-2.5">Vendor</th>
                  <th className="px-3 py-2.5">Type &amp; Mode</th>
                  <th className="px-3 py-2.5">Allocated Bills</th>
                  <th className="px-3 py-2.5 text-right">Amount Paid</th>
                  <th className="px-3 py-2.5 text-right">Unallocated Adv.</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No payment vouchers recorded yet. Click &ldquo;Record Payment / Advance&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((pay) => {
                    const vendorOpenBills = state.bills.filter(
                      (b) => b.vendor_id === pay.vendor_id && round2(b.outstanding_amount) > 0
                    );
                    return (
                      <tr key={pay.payment_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-bold text-slate-900">{pay.voucher_no}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">{formatDateIN(pay.payment_date)}</div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{pay.vendor_name}</td>
                        <td className="px-3 py-2.5">
                          <div>{pay.payment_type}</div>
                          <div className="text-[11px] text-slate-500">
                            {pay.payment_mode} · Ref: {pay.reference_no || '—'}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[11px] text-slate-600">
                          {pay.allocations.length === 0
                            ? 'Unallocated Advance'
                            : pay.allocations.map((a) => `${a.vendor_bill_no} (${formatINR(a.allocated_amount)})`).join(', ')}
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                          {formatINR(pay.paid_amount)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-amber-700 tabular-nums">
                          {formatINR(pay.unallocated_amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`font-semibold ${
                              pay.status === 'Reversed' ? 'text-rose-700' : 'text-emerald-700'
                            }`}
                          >
                            {pay.status}
                          </span>
                          {pay.reverse_reason && (
                            <div className="text-[10px] text-slate-500">{pay.reverse_reason}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {pay.status === 'Posted' &&
                              pay.unallocated_amount > 0 &&
                              vendorOpenBills.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdvanceModal({
                                      payment: pay,
                                      target_bill_id: vendorOpenBills[0].bill_id,
                                      apply_amount: Math.min(
                                        pay.unallocated_amount,
                                        vendorOpenBills[0].outstanding_amount
                                      ),
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                                >
                                  <ArrowRightLeft className="h-3 w-3" /> Apply Adv
                                </button>
                              )}
                            {pay.status === 'Posted' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReversingPayment(pay);
                                  setReverseReason('');
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <RotateCcw className="h-3 w-3" /> Reverse
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onPrint({
                                  type: 'payment',
                                  data: pay,
                                  vendor: state.vendors.find((v) => v.vendor_id === pay.vendor_id),
                                })
                              }
                              className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                              title="Print Payment Voucher"
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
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
      )}

      {/* Create Purchase Bill Modal */}
      {billModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setBillModal(null)}
        >
          <form
            onSubmit={handleSaveBill}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">Post Purchase Bill (3-Way Match &amp; Installment Generator)</h3>
              <button type="button" onClick={() => setBillModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Vendor *</span>
                  <select
                    value={billModal.vendor_id}
                    onChange={(e) => {
                      const ag = state.agreements.find((a) => a.vendor_id === e.target.value && a.status === 'Active');
                      setBillModal({ ...billModal, vendor_id: e.target.value, agreement_id: ag?.agreement_id || '' });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {state.vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Vendor Bill / Invoice No *</span>
                  <input
                    required
                    value={billModal.vendor_bill_no}
                    onChange={(e) => setBillModal({ ...billModal, vendor_bill_no: e.target.value })}
                    placeholder="INV/2026-27/104"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Bill Date *</span>
                  <input
                    type="date"
                    required
                    value={billModal.bill_date}
                    onChange={(e) => setBillModal({ ...billModal, bill_date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Agreement (For Auto Installments &amp; Discounts)</span>
                  <select
                    value={billModal.agreement_id}
                    onChange={(e) => setBillModal({ ...billModal, agreement_id: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Default 100% Net 30 Days</option>
                    {state.agreements
                      .filter((a) => a.vendor_id === billModal.vendor_id && a.status === 'Active')
                      .map((a) => <option key={a.agreement_id} value={a.agreement_id}>{a.agreement_no} v{a.version} — {a.title}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">3-Way Verification</span>
                  <select
                    value={billModal.verification_status}
                    onChange={(e) =>
                      setBillModal({
                        ...billModal,
                        verification_status: e.target.value as BookPurchaseBill['verification_status'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="Matched">Matched (PO / GRN / Bill)</option>
                    <option value="Pending">Pending Inspection</option>
                    <option value="Discrepancy">Rate / Qty Discrepancy</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Remarks</span>
                  <input
                    value={billModal.remarks}
                    onChange={(e) => setBillModal({ ...billModal, remarks: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="font-semibold text-slate-700">Add Book Item:</span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addBookToBill(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                >
                  <option value="">Select book to add to bill...</option>
                  {state.books.map((b) => (
                    <option key={b.book_id} value={b.book_id}>
                      {b.title} ({b.class_name} · {b.edition}) — MRP {formatINR(b.mrp)}
                    </option>
                  ))}
                </select>
              </div>

              {billModal.items.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-3 py-2">Book</th>
                        <th className="px-3 py-2 text-right">Billed Qty</th>
                        <th className="px-3 py-2 text-right">MRP (₹)</th>
                        <th className="px-3 py-2 text-right">Disc %</th>
                        <th className="px-3 py-2 text-right">Net Rate</th>
                        <th className="px-3 py-2 text-right">Line Net</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {billModal.items.map((it, idx) => (
                        <tr key={it.bill_item_id} className="border-b border-slate-100">
                          <td className="px-3 py-2 font-medium">{it.book_title}</td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              min={1}
                              value={it.billed_qty}
                              onChange={(e) => updateBillLine(idx, { billed_qty: Number(e.target.value) })}
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={it.mrp}
                              onChange={(e) => updateBillLine(idx, { mrp: Number(e.target.value) })}
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={it.discount_pct}
                              onChange={(e) => updateBillLine(idx, { discount_pct: Number(e.target.value) })}
                              className="w-16 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.purchase_rate, true)}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(it.net_line_amount, true)}</td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setBillModal({
                                  ...billModal,
                                  items: billModal.items.filter((_, i) => i !== idx),
                                })
                              }
                              className="text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end">
                <div className="w-72 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex justify-between"><span>Gross (MRP):</span><span className="tabular-nums">{formatINR(billPreviewTotals.gross, true)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Agreement Discount:</span><span className="tabular-nums">-{formatINR(billPreviewTotals.discount, true)}</span></div>
                  <div className="flex justify-between"><span>Tax:</span><span className="tabular-nums">{formatINR(billPreviewTotals.tax, true)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold">
                    <span>Net Bill Amount:</span><span className="tabular-nums">{formatINR(billPreviewTotals.net, true)}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button type="button" onClick={() => setBillModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                Post Bill &amp; Generate Installments
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setPaymentModal(null)}
        >
          <form
            onSubmit={handleSavePayment}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">Record Vendor Payment / Advance</h3>
              <button type="button" onClick={() => setPaymentModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-6 text-xs sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Vendor *</span>
                <select
                  value={paymentModal.vendor_id}
                  onChange={(e) =>
                    setPaymentModal({
                      ...paymentModal,
                      vendor_id: e.target.value,
                      target_bill_id: '',
                      target_installment_id: '',
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {state.vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Payment Type</span>
                <select
                  value={paymentModal.payment_type}
                  onChange={(e) =>
                    setPaymentModal({
                      ...paymentModal,
                      payment_type: e.target.value as VendorPayment['payment_type'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="Bill Payment">Bill Payment</option>
                  <option value="Advance Payment">Advance Payment (Unallocated)</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Payment Date</span>
                <input
                  type="date"
                  required
                  value={paymentModal.payment_date}
                  onChange={(e) => setPaymentModal({ ...paymentModal, payment_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Payment Mode</span>
                <select
                  value={paymentModal.payment_mode}
                  onChange={(e) =>
                    setPaymentModal({
                      ...paymentModal,
                      payment_mode: e.target.value as VendorPayment['payment_mode'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="NEFT">NEFT</option>
                  <option value="RTGS">RTGS</option>
                  <option value="UPI">UPI</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Amount Paid (₹) *</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={paymentModal.paid_amount}
                  onChange={(e) => setPaymentModal({ ...paymentModal, paid_amount: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
                />
              </label>

              {paymentModal.payment_type === 'Bill Payment' && (
                <>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Allocation Strategy</span>
                    <select
                      value={paymentModal.allocation_mode}
                      onChange={(e) =>
                        setPaymentModal({
                          ...paymentModal,
                          allocation_mode: e.target.value as 'FIFO' | 'Bill' | 'Installment',
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      <option value="FIFO">Auto FIFO Across Open Bills</option>
                      <option value="Bill">Specific Open Bill</option>
                      <option value="Installment">Specific Installment</option>
                    </select>
                  </label>

                  {paymentModal.allocation_mode === 'Bill' && (
                    <label className="block">
                      <span className="font-semibold text-slate-700">Select Bill</span>
                      <select
                        value={paymentModal.target_bill_id}
                        onChange={(e) =>
                          setPaymentModal({ ...paymentModal, target_bill_id: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                      >
                        <option value="">Choose Open Bill...</option>
                        {state.bills
                          .filter((b) => b.vendor_id === paymentModal.vendor_id && round2(b.outstanding_amount) > 0)
                          .map((b) => (
                            <option key={b.bill_id} value={b.bill_id}>
                              {b.vendor_bill_no} (Due {formatINR(b.outstanding_amount)})
                            </option>
                          ))}
                      </select>
                    </label>
                  )}

                  {paymentModal.allocation_mode === 'Installment' && (
                    <label className="block">
                      <span className="font-semibold text-slate-700">Select Installment</span>
                      <select
                        value={paymentModal.target_installment_id}
                        onChange={(e) =>
                          setPaymentModal({ ...paymentModal, target_installment_id: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                      >
                        <option value="">Choose Installment...</option>
                        {state.installments
                          .filter((i) => i.vendor_id === paymentModal.vendor_id && round2(i.outstanding_amount) > 0)
                          .map((i) => (
                            <option key={i.installment_id} value={i.installment_id}>
                              {i.vendor_bill_no} #{i.installment_no} (Due {formatINR(i.outstanding_amount)})
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                </>
              )}

              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">UTR / Cheque / Reference No</span>
                <input
                  value={paymentModal.reference_no}
                  onChange={(e) => setPaymentModal({ ...paymentModal, reference_no: e.target.value })}
                  placeholder="UTR2026040500912"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Remarks</span>
                <input
                  value={paymentModal.remarks}
                  onChange={(e) => setPaymentModal({ ...paymentModal, remarks: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button type="button" onClick={() => setPaymentModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Post Payment Voucher
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Reversal Modal */}
      {reversingPayment && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setReversingPayment(null)}
        >
          <form
            onSubmit={handleConfirmReversal}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-rose-700">Reverse Payment Voucher · {reversingPayment.voucher_no}</h3>
              <button type="button" onClick={() => setReversingPayment(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <p className="text-slate-600">
                Reversing <strong>{formatINR(reversingPayment.paid_amount)}</strong> paid to{' '}
                <strong>{reversingPayment.vendor_name}</strong> restores bill &amp; installment outstanding balances and posts an audit reversal entry. Original voucher remains archived.
              </p>
              <label className="block">
                <span className="font-semibold text-slate-700">Reversal Reason (Cheque Bounce / Duplicate / Correction) *</span>
                <input
                  required
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Cheque returned unpaid / UTR failed"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setReversingPayment(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700">
                Confirm Reversal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Apply Unallocated Advance Modal */}
      {advanceModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setAdvanceModal(null)}
        >
          <form
            onSubmit={handleApplyAdvance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Apply Vendor Advance · {advanceModal.payment.voucher_no}</h3>
              <button type="button" onClick={() => setAdvanceModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                Available Advance Balance: <strong className="tabular-nums">{formatINR(advanceModal.payment.unallocated_amount)}</strong>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Target Open Bill</span>
                <select
                  value={advanceModal.target_bill_id}
                  onChange={(e) => {
                    const b = state.bills.find((x) => x.bill_id === e.target.value);
                    setAdvanceModal({
                      ...advanceModal,
                      target_bill_id: e.target.value,
                      apply_amount: Math.min(advanceModal.payment.unallocated_amount, b?.outstanding_amount || 0),
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {state.bills
                    .filter(
                      (b) =>
                        b.vendor_id === advanceModal.payment.vendor_id &&
                        round2(b.outstanding_amount) > 0
                    )
                    .map((b) => (
                      <option key={b.bill_id} value={b.bill_id}>
                        {b.vendor_bill_no} · Due {formatINR(b.outstanding_amount)}
                      </option>
                    ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Amount to Adjust (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  value={advanceModal.apply_amount}
                  onChange={(e) =>
                    setAdvanceModal({ ...advanceModal, apply_amount: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setAdvanceModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                Apply Advance to Bill
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
