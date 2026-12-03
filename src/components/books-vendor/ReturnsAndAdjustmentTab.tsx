import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Banknote,
  CheckCircle2,
  Plus,
  Printer,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import {
  BooksVendorState,
  upsertBvBatch,
  upsertBvRecord,
} from '../../lib/booksVendorDb';
import {
  applyCreditAdjustmentToBillAndInstallments,
  formatDateIN,
  formatINR,
  round2,
  todayISO,
} from '../../lib/booksVendorEngine';
import {
  BillAdjustmentItem,
  BookBillAdjustment,
  BookMasterItem,
  BookPurchaseBill,
  BookPurchaseReturn,
  BookStockMovement,
  BookVendorRefund,
  PaymentInstallment,
  ReturnAdjustmentMethod,
  ReturnItem,
  VendorLedgerEntry,
} from '../../lib/booksVendorTypes';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface ReturnsAndAdjustmentTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  academicYear: string;
  initialSubView?: 'returns' | 'adjustment' | 'refunds';
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

export default function ReturnsAndAdjustmentTab({
  state,
  setState,
  academicYear,
  initialSubView = 'returns',
  onPrint,
  setToast,
}: ReturnsAndAdjustmentTabProps) {
  const [subView, setSubView] = useState<'returns' | 'adjustment' | 'refunds'>(initialSubView);
  const [vendorFilter, setVendorFilter] = useState('');

  // Create Return Modal
  const [returnModal, setReturnModal] = useState<{
    vendor_id: string;
    return_date: string;
    return_category: BookPurchaseReturn['return_category'];
    challan_no: string;
    remarks: string;
    selectedLines: Record<string, { qty: number; condition: ReturnItem['condition'] }>;
  } | null>(null);

  // Accept Return Credit Modal
  const [acceptModal, setAcceptModal] = useState<{
    ret: BookPurchaseReturn;
    deduction_amount: number;
    remarks: string;
  } | null>(null);

  // Existing Bill Adjustment Workspace State
  const [adjVendorId, setAdjVendorId] = useState<string>('');
  const [adjReturnId, setAdjReturnId] = useState<string>('');
  const [adjMethod, setAdjMethod] = useState<ReturnAdjustmentMethod>(
    'Adjust Final Unpaid Installment'
  );
  const [adjDate, setAdjDate] = useState<string>(todayISO());
  const [adjAllocations, setAdjAllocations] = useState<Record<string, number>>({});
  const [adjRemarks, setAdjRemarks] = useState<string>('');

  // Vendor Refund Modal
  const [refundModal, setRefundModal] = useState<{
    ret: BookPurchaseReturn;
    refund_date: string;
    refund_amount: number;
    refund_mode: BookVendorRefund['refund_mode'];
    reference_no: string;
    remarks: string;
  } | null>(null);

  const filteredReturns = useMemo(
    () =>
      state.returns
        .filter(
          (r) =>
            (!academicYear || r.academic_year === academicYear) &&
            (!vendorFilter || r.vendor_id === vendorFilter)
        )
        .sort((a, b) => b.return_date.localeCompare(a.return_date)),
    [state.returns, academicYear, vendorFilter]
  );

  // ---------- Return Creation Helpers ----------
  const openCreateReturn = () => {
    const v = state.vendors.find((x) =>
      state.bills.some((b) => b.vendor_id === x.vendor_id)
    ) || state.vendors[0];
    setReturnModal({
      vendor_id: v?.vendor_id || '',
      return_date: todayISO(),
      return_category: 'Unsold Books',
      challan_no: `RCH-${Date.now().toString().slice(-5)}`,
      remarks: '',
      selectedLines: {},
    });
  };

  const vendorBillItemsForReturn = useMemo(() => {
    if (!returnModal?.vendor_id) return [];
    const list: { bill: BookPurchaseBill; item: BookPurchaseBill['items'][number]; maxReturnable: number; stockAvail: number }[] = [];
    for (const bill of state.bills) {
      if (bill.vendor_id !== returnModal.vendor_id) continue;
      for (const item of bill.items) {
        const remainingBilled = Math.max(0, item.billed_qty - (item.returned_qty || 0));
        if (remainingBilled <= 0) continue;
        const book = state.books.find((bk) => bk.book_id === item.book_id);
        const stockAvail = book?.current_stock || 0;
        list.push({
          bill,
          item,
          maxReturnable: remainingBilled,
          stockAvail,
        });
      }
    }
    return list;
  }, [returnModal?.vendor_id, state.bills, state.books]);

  const returnPreview = useMemo(() => {
    if (!returnModal) return { qty: 0, gross: 0, discount: 0, net: 0 };
    let qty = 0;
    let gross = 0;
    let net = 0;
    for (const entry of vendorBillItemsForReturn) {
      const sel = returnModal.selectedLines[entry.item.bill_item_id];
      const rq = sel?.qty || 0;
      if (rq <= 0) continue;
      qty += rq;
      gross = round2(gross + entry.item.mrp * rq);
      net = round2(net + entry.item.purchase_rate * rq);
    }
    return { qty, gross, discount: round2(gross - net), net };
  }, [returnModal, vendorBillItemsForReturn]);

  const handleSaveReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModal || !returnModal.vendor_id) {
      setToast('Select a vendor.');
      return;
    }

    const vendor = state.vendors.find((v) => v.vendor_id === returnModal.vendor_id);
    const items: ReturnItem[] = [];
    const billsToUpdateMap = new Map<string, BookPurchaseBill>();
    const booksToUpdateMap = new Map<string, BookMasterItem>();
    const stockMovements: BookStockMovement[] = [];

    for (const entry of vendorBillItemsForReturn) {
      const sel = returnModal.selectedLines[entry.item.bill_item_id];
      const rq = Number(sel?.qty || 0);
      if (rq <= 0) continue;

      if (rq > entry.maxReturnable) {
        setToast(`Return qty (${rq}) exceeds remaining billed qty (${entry.maxReturnable}) for ${entry.item.book_title}.`);
        return;
      }

      const book = booksToUpdateMap.get(entry.item.book_id) || state.books.find((bk) => bk.book_id === entry.item.book_id);
      const cond = sel?.condition || 'Unsold';
      if (book && (cond === 'Unsold' || cond === 'Excess')) {
        if ((book.current_stock || 0) < rq) {
          setToast(`Insufficient usable stock (${book.current_stock}) to return ${rq} copies of ${book.title}.`);
          return;
        }
        booksToUpdateMap.set(book.book_id, {
          ...book,
          current_stock: book.current_stock - rq,
        });
      } else if (book && cond === 'Damaged') {
        if ((book.damaged_stock || 0) >= rq) {
          booksToUpdateMap.set(book.book_id, { ...book, damaged_stock: book.damaged_stock - rq });
        } else if ((book.current_stock || 0) >= rq) {
          booksToUpdateMap.set(book.book_id, { ...book, current_stock: book.current_stock - rq });
        } else {
          setToast(`Insufficient stock to return ${rq} damaged copies of ${book.title}.`);
          return;
        }
      } else if (book) {
        if ((book.rejected_stock || 0) >= rq) {
          booksToUpdateMap.set(book.book_id, { ...book, rejected_stock: book.rejected_stock - rq });
        } else if ((book.current_stock || 0) >= rq) {
          booksToUpdateMap.set(book.book_id, { ...book, current_stock: book.current_stock - rq });
        } else {
          setToast(`Insufficient stock to return ${rq} copies of ${book.title}.`);
          return;
        }
      }

      const lineGross = round2(entry.item.mrp * rq);
      const lineNet = round2(entry.item.purchase_rate * rq);
      const lineDisc = round2(lineGross - lineNet);

      items.push({
        return_item_id: `ri_${Date.now()}_${items.length}`,
        book_id: entry.item.book_id,
        isbn: entry.item.isbn,
        book_title: entry.item.book_title,
        edition: entry.item.edition,
        original_bill_id: entry.bill.bill_id,
        original_bill_no: entry.bill.vendor_bill_no,
        purchased_qty: entry.item.billed_qty,
        return_qty: rq,
        original_mrp: entry.item.mrp,
        original_discount_pct: entry.item.discount_pct,
        original_net_rate: entry.item.purchase_rate,
        gross_return_value: lineGross,
        discount_amount: lineDisc,
        net_return_value: lineNet,
        condition: cond,
      });

      // Update returned_qty on bill line item ONLY (net_bill_amount remains untouched!)
      const bObj = billsToUpdateMap.get(entry.bill.bill_id) || {
        ...entry.bill,
        items: entry.bill.items.map((x) => ({ ...x })),
      };
      const targetLine = bObj.items.find((x) => x.bill_item_id === entry.item.bill_item_id);
      if (targetLine) {
        targetLine.returned_qty = (targetLine.returned_qty || 0) + rq;
      }
      billsToUpdateMap.set(bObj.bill_id, bObj);

      stockMovements.push({
        movement_id: `mov_${Date.now()}_${entry.item.book_id}_${items.length}`,
        movement_date: returnModal.return_date,
        book_id: entry.item.book_id,
        book_title: entry.item.book_title,
        isbn: entry.item.isbn,
        edition: entry.item.edition,
        warehouse: cond === 'Damaged' ? 'Damaged Book Store' : 'Main Book Store',
        movement_type: 'Purchase Return',
        reference_no: returnModal.challan_no,
        qty_in: 0,
        qty_out: rq,
        unit_cost: entry.item.purchase_rate,
        value_amount: lineNet,
        created_by: 'Store Manager',
        remarks: `Return to ${vendor?.vendor_name || ''} (${cond})`,
      });
    }

    if (items.length === 0) {
      setToast('Enter return quantity for at least one book.');
      return;
    }

    const returnNo = `RET-${academicYear.slice(0, 4)}-${String(state.returns.length + 1).padStart(4, '0')}`;
    const newReturn: BookPurchaseReturn = {
      return_id: `ret_${Date.now()}`,
      return_no: returnNo,
      return_date: returnModal.return_date,
      academic_year: academicYear,
      vendor_id: returnModal.vendor_id,
      vendor_name: vendor?.vendor_name || '',
      return_category: returnModal.return_category,
      challan_no: returnModal.challan_no.trim() || returnNo,
      items,
      total_return_qty: returnPreview.qty,
      gross_return_amount: returnPreview.gross,
      discount_amount: returnPreview.discount,
      net_return_amount: returnPreview.net,
      deduction_amount: 0,
      approved_credit_amount: 0,
      vendor_acceptance_status: 'Pending',
      credit_adjustment_status: 'Pending',
      adjusted_amount: 0,
      refunded_amount: 0,
      unadjusted_credit: 0,
      remarks: returnModal.remarks,
      created_at: new Date().toISOString(),
    };

    const retRes = await upsertBvRecord('book_purchase_returns', 'return_id', newReturn, state.returns);
    const billsRes = await upsertBvBatch(
      'book_purchase_bills',
      'bill_id',
      Array.from(billsToUpdateMap.values()),
      state.bills
    );
    const booksRes = await upsertBvBatch(
      'book_master',
      'book_id',
      Array.from(booksToUpdateMap.values()),
      state.books
    );
    const movRes = await upsertBvBatch(
      'book_stock_ledger',
      'movement_id',
      stockMovements,
      state.stockLedger
    );

    setState((prev) => ({
      ...prev,
      returns: retRes.list,
      bills: billsRes.list,
      books: booksRes.list,
      stockLedger: movRes.list,
    }));
    setReturnModal(null);
    setToast(
      `Posted Purchase Return ${newReturn.return_no} (${newReturn.total_return_qty} vols, Pending Claim ${formatINR(newReturn.net_return_amount)}).`
    );
  };

  // ---------- Accept Return & Post Vendor Credit Note ----------
  const handleConfirmAcceptReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptModal) return;
    const { ret, deduction_amount, remarks } = acceptModal;
    const ded = round2(Math.max(0, Math.min(ret.net_return_amount, deduction_amount)));
    const approved = round2(Math.max(0, ret.net_return_amount - ded));

    const updatedRet: BookPurchaseReturn = {
      ...ret,
      deduction_amount: ded,
      approved_credit_amount: approved,
      vendor_acceptance_status: 'Accepted',
      credit_adjustment_status: approved > 0 ? 'Unadjusted' : 'Fully Adjusted',
      unadjusted_credit: approved,
      remarks: remarks || ret.remarks,
    };

    const ledgerEntry: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: todayISO(),
      vendor_id: ret.vendor_id,
      vendor_name: ret.vendor_name,
      doc_type: 'Return Credit Note',
      doc_no: `CN-${ret.return_no}`,
      reference_no: ret.challan_no,
      debit_amount: approved,
      credit_amount: 0,
      running_balance: 0,
      narration: `Vendor Accepted Return ${ret.return_no} (${ret.total_return_qty} vols${ded > 0 ? `, Deduction ${formatINR(ded)}` : ''})`,
    };

    const retRes = await upsertBvRecord('book_purchase_returns', 'return_id', updatedRet, state.returns);
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerEntry, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      returns: retRes.list,
      vendorLedger: ledRes.list,
    }));
    setAcceptModal(null);
    setToast(`Credit Note CN-${ret.return_no} approved for ${formatINR(approved)}. Ready for Bill Adjustment or Refund.`);
  };

  const handleDisputeReturn = async (ret: BookPurchaseReturn) => {
    const updatedRet: BookPurchaseReturn = {
      ...ret,
      vendor_acceptance_status: 'Disputed',
    };
    const res = await upsertBvRecord('book_purchase_returns', 'return_id', updatedRet, state.returns);
    setState((prev) => ({ ...prev, returns: res.list }));
    setToast(`Marked ${ret.return_no} as Disputed.`);
  };

  // ---------- Existing Bill Adjustment Workspace ----------
  const effectiveAdjVendorId =
    adjVendorId ||
    state.returns.find((r) => r.vendor_acceptance_status === 'Accepted' && r.unadjusted_credit > 0)?.vendor_id ||
    state.vendors[0]?.vendor_id ||
    '';

  const unadjustedReturnsForVendor = useMemo(
    () =>
      state.returns.filter(
        (r) =>
          r.vendor_id === effectiveAdjVendorId &&
          r.vendor_acceptance_status === 'Accepted' &&
          round2(r.unadjusted_credit) > 0
      ),
    [state.returns, effectiveAdjVendorId]
  );

  const selectedAdjReturn =
    unadjustedReturnsForVendor.find((r) => r.return_id === adjReturnId) ||
    unadjustedReturnsForVendor[0] ||
    null;

  const openBillsForAdjVendor = useMemo(
    () =>
      state.bills
        .filter((b) => b.vendor_id === effectiveAdjVendorId && round2(b.outstanding_amount) > 0)
        .sort((a, b) => a.bill_date.localeCompare(b.bill_date)),
    [state.bills, effectiveAdjVendorId]
  );

  const adjWorkspaceStats = useMemo(() => {
    const vBills = state.bills.filter((b) => b.vendor_id === effectiveAdjVendorId);
    const vAccepted = state.returns.filter(
      (r) => r.vendor_id === effectiveAdjVendorId && r.vendor_acceptance_status === 'Accepted'
    );
    const totalOutstanding = round2(vBills.reduce((s, b) => s + Math.max(0, b.outstanding_amount), 0));
    const totalApprovedCredit = round2(vAccepted.reduce((s, r) => s + (r.approved_credit_amount || 0), 0));
    const prevAdjusted = round2(vAccepted.reduce((s, r) => s + (r.adjusted_amount || 0), 0));
    const availCredit = round2(vAccepted.reduce((s, r) => s + (r.unadjusted_credit || 0), 0));
    const currentAdjTotal = round2(
      openBillsForAdjVendor.reduce((s, b) => s + Math.max(0, Number(adjAllocations[b.bill_id] || 0)), 0)
    );
    return {
      totalOutstanding,
      totalApprovedCredit,
      prevAdjusted,
      availCredit,
      currentAdjTotal,
    };
  }, [state.bills, state.returns, effectiveAdjVendorId, openBillsForAdjVendor, adjAllocations]);

  const runAutoAllocate = (strategy: 'original_first' | 'oldest_first' | 'proportional') => {
    if (!selectedAdjReturn) {
      setToast('No unadjusted vendor credit available for this vendor.');
      return;
    }
    let remCredit = round2(selectedAdjReturn.unadjusted_credit);
    if (remCredit <= 0 || openBillsForAdjVendor.length === 0) {
      setAdjAllocations({});
      return;
    }

    const nextMap: Record<string, number> = {};

    if (strategy === 'proportional') {
      const totalOut = round2(openBillsForAdjVendor.reduce((s, b) => s + b.outstanding_amount, 0));
      if (totalOut > 0) {
        const capTotal = Math.min(remCredit, totalOut);
        let allocatedSoFar = 0;
        openBillsForAdjVendor.forEach((b, idx) => {
          const isLast = idx === openBillsForAdjVendor.length - 1;
          const share = isLast
            ? round2(capTotal - allocatedSoFar)
            : round2((capTotal * b.outstanding_amount) / totalOut);
          const clamped = round2(Math.min(b.outstanding_amount, Math.max(0, share), round2(capTotal - allocatedSoFar)));
          if (clamped > 0) {
            nextMap[b.bill_id] = clamped;
            allocatedSoFar = round2(allocatedSoFar + clamped);
          }
        });
      }
    } else {
      const origBillIds = new Set(selectedAdjReturn.items.map((it) => it.original_bill_id));
      const ordered = [...openBillsForAdjVendor].sort((a, b) => {
        if (strategy === 'original_first') {
          const aOrig = origBillIds.has(a.bill_id) ? 0 : 1;
          const bOrig = origBillIds.has(b.bill_id) ? 0 : 1;
          if (aOrig !== bOrig) return aOrig - bOrig;
        }
        return a.bill_date.localeCompare(b.bill_date);
      });

      for (const b of ordered) {
        if (remCredit <= 0) break;
        const take = round2(Math.min(b.outstanding_amount, remCredit));
        if (take > 0) {
          nextMap[b.bill_id] = take;
          remCredit = round2(remCredit - take);
        }
      }
    }

    setAdjAllocations(nextMap);
  };

  const handlePostBillAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdjReturn) {
      setToast('Select an approved Return Credit Note with available balance.');
      return;
    }

    const entries = openBillsForAdjVendor
      .map((b) => ({ bill: b, amount: round2(Number(adjAllocations[b.bill_id] || 0)) }))
      .filter((x) => x.amount > 0);

    if (entries.length === 0) {
      setToast('Enter or auto-allocate an adjustment amount on at least one open bill.');
      return;
    }

    const totalAllocated = round2(entries.reduce((s, x) => s + x.amount, 0));
    if (totalAllocated > round2(selectedAdjReturn.unadjusted_credit)) {
      setToast(
        `Total adjustment (${formatINR(totalAllocated)}) exceeds available credit (${formatINR(selectedAdjReturn.unadjusted_credit)}).`
      );
      return;
    }

    let runningInstallments: PaymentInstallment[] = [...state.installments];
    const updatedBills: BookPurchaseBill[] = [];
    const adjustmentItems: BillAdjustmentItem[] = [];
    let actualAppliedTotal = 0;

    for (const entry of entries) {
      if (entry.amount > round2(entry.bill.outstanding_amount)) {
        setToast(`Adjustment exceeds outstanding balance on Bill ${entry.bill.vendor_bill_no}.`);
        return;
      }
      const res = applyCreditAdjustmentToBillAndInstallments({
        bill: entry.bill,
        installments: runningInstallments,
        creditAmount: entry.amount,
        method: adjMethod,
      });
      runningInstallments = res.updatedInstallments;
      updatedBills.push(res.updatedBill);
      actualAppliedTotal = round2(actualAppliedTotal + res.actualApplied);
      adjustmentItems.push({
        bill_id: entry.bill.bill_id,
        vendor_bill_no: entry.bill.vendor_bill_no,
        original_bill_amount: entry.bill.net_bill_amount,
        outstanding_before: entry.bill.outstanding_amount,
        allocated_credit: res.actualApplied,
        outstanding_after: res.updatedBill.outstanding_amount,
      });
    }

    const prevAdj = round2(selectedAdjReturn.adjusted_amount || 0);
    const nextAdjusted = round2(prevAdj + actualAppliedTotal);
    const nextUnadjusted = round2(
      Math.max(0, selectedAdjReturn.approved_credit_amount - nextAdjusted - (selectedAdjReturn.refunded_amount || 0))
    );

    const updatedRet: BookPurchaseReturn = {
      ...selectedAdjReturn,
      adjusted_amount: nextAdjusted,
      unadjusted_credit: nextUnadjusted,
      credit_adjustment_status:
        nextUnadjusted <= 0 ? 'Fully Adjusted' : nextAdjusted > 0 ? 'Partially Adjusted' : 'Unadjusted',
    };

    const adjustmentNo = `ADJ-${academicYear.slice(0, 4)}-${String(state.adjustments.length + 1).padStart(4, '0')}`;
    const adjRecord: BookBillAdjustment = {
      adjustment_id: `adj_${Date.now()}`,
      adjustment_no: adjustmentNo,
      adjustment_date: adjDate,
      vendor_id: selectedAdjReturn.vendor_id,
      vendor_name: selectedAdjReturn.vendor_name,
      return_id: selectedAdjReturn.return_id,
      return_no: selectedAdjReturn.return_no,
      adjustment_method: adjMethod,
      available_credit_before: selectedAdjReturn.unadjusted_credit,
      total_adjusted_amount: actualAppliedTotal,
      remaining_credit_after: nextUnadjusted,
      allocations: adjustmentItems,
      remarks: adjRemarks,
      created_at: new Date().toISOString(),
    };

    // Audit memo entry in ledger (0 debit/credit so Return Credit Note is NEVER double-counted)
    const ledgerMemo: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: adjDate,
      vendor_id: selectedAdjReturn.vendor_id,
      vendor_name: selectedAdjReturn.vendor_name,
      doc_type: 'Bill Adjustment',
      doc_no: adjustmentNo,
      reference_no: selectedAdjReturn.return_no,
      debit_amount: 0,
      credit_amount: 0,
      running_balance: 0,
      narration: `Credit ${formatINR(actualAppliedTotal)} from ${selectedAdjReturn.return_no} applied to ${adjustmentItems.map((i) => `${i.vendor_bill_no} (${formatINR(i.allocated_credit)})`).join(', ')} [${adjMethod}]`,
    };

    const adjRes = await upsertBvRecord('book_bill_adjustments', 'adjustment_id', adjRecord, state.adjustments);
    const retRes = await upsertBvRecord('book_purchase_returns', 'return_id', updatedRet, state.returns);
    const billRes = await upsertBvBatch('book_purchase_bills', 'bill_id', updatedBills, state.bills);
    const instRes = await upsertBvBatch(
      'book_payment_installments',
      'installment_id',
      runningInstallments,
      state.installments
    );
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerMemo, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      adjustments: adjRes.list,
      returns: retRes.list,
      bills: billRes.list,
      installments: instRes.list,
      vendorLedger: ledRes.list,
    }));
    setAdjAllocations({});
    setAdjRemarks('');
    setToast(
      `Posted ${adjustmentNo}: Adjusted ${formatINR(actualAppliedTotal)} across ${adjustmentItems.length} bill(s). Remaining Credit: ${formatINR(nextUnadjusted)}.`
    );
  };

  // ---------- Vendor Refund Handler ----------
  const handleSaveRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModal) return;
    const { ret, refund_date, refund_amount, refund_mode, reference_no, remarks } = refundModal;
    const amt = round2(refund_amount);
    if (amt <= 0 || amt > round2(ret.unadjusted_credit)) {
      setToast(`Refund amount must be between ₹1 and ${formatINR(ret.unadjusted_credit)}.`);
      return;
    }

    const refundNo = `VRF-${academicYear.slice(0, 4)}-${String(state.refunds.length + 1).padStart(4, '0')}`;
    const refundRec: BookVendorRefund = {
      refund_id: `ref_${Date.now()}`,
      refund_no: refundNo,
      refund_date,
      vendor_id: ret.vendor_id,
      vendor_name: ret.vendor_name,
      return_id: ret.return_id,
      return_no: ret.return_no,
      refund_amount: amt,
      refund_mode,
      reference_no: reference_no.trim() || refundNo,
      remarks,
    };

    const nextRefunded = round2((ret.refunded_amount || 0) + amt);
    const nextUnadjusted = round2(
      Math.max(0, ret.approved_credit_amount - (ret.adjusted_amount || 0) - nextRefunded)
    );
    const updatedRet: BookPurchaseReturn = {
      ...ret,
      refunded_amount: nextRefunded,
      unadjusted_credit: nextUnadjusted,
      credit_adjustment_status:
        nextUnadjusted <= 0 ? 'Refunded' : 'Partially Adjusted',
    };

    // Vendor refunding money to school reduces the negative/credit balance vendor owed us
    const ledgerEntry: VendorLedgerEntry = {
      ledger_id: `led_${Date.now()}`,
      entry_date: refund_date,
      vendor_id: ret.vendor_id,
      vendor_name: ret.vendor_name,
      doc_type: 'Vendor Refund',
      doc_no: refundNo,
      reference_no: refundRec.reference_no,
      debit_amount: 0,
      credit_amount: amt,
      running_balance: 0,
      narration: `Vendor Refund received via ${refund_mode} against ${ret.return_no}`,
    };

    const refRes = await upsertBvRecord('book_vendor_refunds', 'refund_id', refundRec, state.refunds);
    const retRes = await upsertBvRecord('book_purchase_returns', 'return_id', updatedRet, state.returns);
    const ledRes = await upsertBvRecord('book_vendor_ledger', 'ledger_id', ledgerEntry, state.vendorLedger);

    setState((prev) => ({
      ...prev,
      refunds: refRes.list,
      returns: retRes.list,
      vendorLedger: ledRes.list,
    }));
    setRefundModal(null);
    setToast(`Recorded Vendor Refund ${refundNo} for ${formatINR(amt)}.`);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('returns')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'returns' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Purchase Returns &amp; Credits ({filteredReturns.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('adjustment')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'adjustment' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <ArrowRightLeft className="h-3.5 w-3.5" />
            Existing Bill Adjustment ({state.adjustments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('refunds')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'refunds' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            <Banknote className="h-3.5 w-3.5" />
            Unadjusted Credits &amp; Refunds ({state.refunds.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subView !== 'adjustment' && (
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700"
            >
              <option value="">All Vendors</option>
              {state.vendors.map((v) => (
                <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>
              ))}
            </select>
          )}
          {subView === 'returns' && (
            <button
              type="button"
              onClick={openCreateReturn}
              disabled={state.bills.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Create Book Return
            </button>
          )}
        </div>
      </div>

      {/* Sub-view A: Purchase Returns & Vendor Acceptance */}
      {subView === 'returns' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Return &amp; Challan</th>
                  <th className="px-3 py-2.5">Vendor &amp; Category</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Net Return Value</th>
                  <th className="px-3 py-2.5 text-right">Approved Credit</th>
                  <th className="px-3 py-2.5 text-right">Adjusted / Ref.</th>
                  <th className="px-3 py-2.5 text-right">Unadjusted Bal.</th>
                  <th className="px-3 py-2.5">Acceptance</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredReturns.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      No purchase returns recorded yet. Click &ldquo;Create Book Return&rdquo; to return unsold or damaged stock against posted bills.
                    </td>
                  </tr>
                ) : (
                  filteredReturns.map((ret) => (
                    <tr key={ret.return_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-bold text-slate-900">{ret.return_no}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          {formatDateIN(ret.return_date)} · Ch: {ret.challan_no}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{ret.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {ret.return_category} · {ret.items.length} line(s)
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{ret.total_return_qty}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(ret.net_return_amount)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-indigo-700 tabular-nums">
                        {formatINR(ret.approved_credit_amount)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">
                        {formatINR(ret.adjusted_amount + ret.refunded_amount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-blue-700 tabular-nums">
                        {formatINR(ret.unadjusted_credit)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-semibold ${
                            ret.vendor_acceptance_status === 'Accepted'
                              ? 'text-emerald-700'
                              : ret.vendor_acceptance_status === 'Disputed'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {ret.vendor_acceptance_status}
                        </span>
                        <div className="text-[10px] text-slate-500">{ret.credit_adjustment_status}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {ret.vendor_acceptance_status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const ag = state.agreements.find(
                                    (a) => a.vendor_id === ret.vendor_id && a.status === 'Active'
                                  );
                                  const dedPct = ag?.return_deduction_pct || 0;
                                  setAcceptModal({
                                    ret,
                                    deduction_amount: round2((ret.net_return_amount * dedPct) / 100),
                                    remarks: ret.remarks || '',
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Accept Credit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDisputeReturn(ret)}
                                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <XCircle className="h-3 w-3" /> Dispute
                              </button>
                            </>
                          )}
                          {ret.vendor_acceptance_status === 'Accepted' && ret.unadjusted_credit > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjVendorId(ret.vendor_id);
                                setAdjReturnId(ret.return_id);
                                setAdjAllocations({});
                                setSubView('adjustment');
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              <ArrowRightLeft className="h-3 w-3" /> Adjust Bills
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onPrint({
                                type: 'return',
                                data: ret,
                                vendor: state.vendors.find((v) => v.vendor_id === ret.vendor_id),
                              })
                            }
                            className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                            title="Print Return Challan / Credit Note"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-view B: Dedicated Existing Bill Adjustment Workspace */}
      {subView === 'adjustment' && (
        <div className="space-y-4">
          {/* Top Summary Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <label className="block text-[11px] font-semibold text-slate-500">Vendor Account</label>
              <select
                value={effectiveAdjVendorId}
                onChange={(e) => {
                  setAdjVendorId(e.target.value);
                  setAdjReturnId('');
                  setAdjAllocations({});
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
              >
                {state.vendors.map((v) => (
                  <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>
                ))}
              </select>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Total Outstanding Bills</div>
              <div className="mt-1 text-base font-extrabold text-rose-700 tabular-nums">
                {formatINR(adjWorkspaceStats.totalOutstanding)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Approved Return Credit</div>
              <div className="mt-1 text-base font-extrabold text-indigo-700 tabular-nums">
                {formatINR(adjWorkspaceStats.totalApprovedCredit)}
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums">
                Prev. Adjusted: {formatINR(adjWorkspaceStats.prevAdjusted)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Available Unadjusted Credit</div>
              <div className="mt-1 text-base font-extrabold text-blue-700 tabular-nums">
                {formatINR(adjWorkspaceStats.availCredit)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-[11px] text-slate-500">Current Adjustment Total</div>
              <div className="mt-1 text-base font-extrabold text-emerald-700 tabular-nums">
                {formatINR(adjWorkspaceStats.currentAdjTotal)}
              </div>
            </div>
          </div>

          <form onSubmit={handlePostBillAdjustment} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-slate-700">Select Approved Return / Credit Note *</span>
                <select
                  value={selectedAdjReturn?.return_id || ''}
                  onChange={(e) => {
                    setAdjReturnId(e.target.value);
                    setAdjAllocations({});
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {unadjustedReturnsForVendor.length === 0 ? (
                    <option value="">No unadjusted return credits for this vendor</option>
                  ) : (
                    unadjustedReturnsForVendor.map((r) => (
                      <option key={r.return_id} value={r.return_id}>
                        {r.return_no} (Date {formatDateIN(r.return_date)}) — Available Credit: {formatINR(r.unadjusted_credit)}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Installment Adjustment Rule</span>
                <select
                  value={adjMethod}
                  onChange={(e) => setAdjMethod(e.target.value as ReturnAdjustmentMethod)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="Adjust Final Unpaid Installment">Adjust Final Unpaid Installment</option>
                  <option value="Adjust Next Unpaid Installment">Adjust Next Unpaid Installment</option>
                  <option value="Adjust Proportionally Across Installments">Adjust Proportionally Across Installments</option>
                  <option value="Adjust Oldest Outstanding Bill">Adjust Oldest Outstanding Bill</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Adjustment Date</span>
                <input
                  type="date"
                  value={adjDate}
                  onChange={(e) => setAdjDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </label>
            </div>

            {/* Auto-Allocate Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> Auto-Allocate:
                </span>
                <button
                  type="button"
                  onClick={() => runAutoAllocate('original_first')}
                  disabled={!selectedAdjReturn}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Original Bill First
                </button>
                <button
                  type="button"
                  onClick={() => runAutoAllocate('oldest_first')}
                  disabled={!selectedAdjReturn}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Oldest Bill First (FIFO)
                </button>
                <button
                  type="button"
                  onClick={() => runAutoAllocate('proportional')}
                  disabled={!selectedAdjReturn}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  Proportional Split
                </button>
                <button
                  type="button"
                  onClick={() => setAdjAllocations({})}
                  className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  Clear
                </button>
              </div>
              {selectedAdjReturn && (
                <div className="text-xs font-semibold text-indigo-700 tabular-nums">
                  Credit Remaining After Input:{' '}
                  {formatINR(Math.max(0, round2(selectedAdjReturn.unadjusted_credit - adjWorkspaceStats.currentAdjTotal)))}
                </div>
              )}
            </div>

            {/* Editable Existing Bills Adjustment Grid */}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Vendor Bill No</th>
                    <th className="px-3 py-2.5">Bill Date</th>
                    <th className="px-3 py-2.5 text-right">Orig. Net Bill</th>
                    <th className="px-3 py-2.5 text-right">Prev. Paid</th>
                    <th className="px-3 py-2.5 text-right">Prev. Credit Adj</th>
                    <th className="px-3 py-2.5 text-right">Curr. Outstanding</th>
                    <th className="px-3 py-2.5 text-right">Current Adjustment (₹)</th>
                    <th className="px-3 py-2.5 text-right">Revised Outstanding</th>
                    <th className="px-3 py-2.5">Next Inst. Due</th>
                  </tr>
                </thead>
                <tbody>
                  {openBillsForAdjVendor.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                        No open unpaid bills found for this vendor. Excess credit can be refunded under &ldquo;Unadjusted Credits &amp; Refunds&rdquo; or carried forward to future bills.
                      </td>
                    </tr>
                  ) : (
                    openBillsForAdjVendor.map((bill) => {
                      const currAdj = Number(adjAllocations[bill.bill_id] || 0);
                      const revisedOut = round2(Math.max(0, bill.outstanding_amount - currAdj));
                      const nextInst = state.installments
                        .filter((i) => i.bill_id === bill.bill_id && round2(i.outstanding_amount) > 0)
                        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
                      return (
                        <tr key={bill.bill_id} className="border-b border-slate-100">
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{bill.vendor_bill_no}</td>
                          <td className="px-3 py-2.5 tabular-nums">{formatDateIN(bill.bill_date)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(bill.net_bill_amount)}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{formatINR(bill.paid_amount)}</td>
                          <td className="px-3 py-2.5 text-right text-indigo-700 tabular-nums">{formatINR(bill.credit_adjusted_amount)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-rose-700 tabular-nums">
                            {formatINR(bill.outstanding_amount)}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              min={0}
                              max={bill.outstanding_amount}
                              step="0.01"
                              value={currAdj || ''}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(bill.outstanding_amount, Number(e.target.value) || 0));
                                setAdjAllocations((prev) => ({ ...prev, [bill.bill_id]: val }));
                              }}
                              placeholder="0"
                              className="w-28 rounded-md border border-indigo-300 bg-indigo-50/40 px-2.5 py-1 text-right font-bold text-indigo-900 tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                            {formatINR(revisedOut)}
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-slate-600 tabular-nums">
                            {nextInst ? formatDateIN(nextInst.due_date) : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <input
                value={adjRemarks}
                onChange={(e) => setAdjRemarks(e.target.value)}
                placeholder="Adjustment narration / approval remarks (optional)"
                className="min-w-[260px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={!selectedAdjReturn || adjWorkspaceStats.currentAdjTotal <= 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" /> Post Bill Adjustment ({formatINR(adjWorkspaceStats.currentAdjTotal)})
              </button>
            </div>
          </form>

          {/* Historical Adjustments Log */}
          {state.adjustments.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
                Posted Bill Adjustment Audit History
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Adj No</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Vendor / Return</th>
                    <th className="px-3 py-2">Installment Method</th>
                    <th className="px-3 py-2">Bills Adjusted</th>
                    <th className="px-3 py-2 text-right">Total Adjusted</th>
                  </tr>
                </thead>
                <tbody>
                  {state.adjustments.map((adj) => (
                    <tr key={adj.adjustment_id} className="border-b border-slate-100">
                      <td className="px-3 py-2 font-mono font-bold">{adj.adjustment_no}</td>
                      <td className="px-3 py-2 tabular-nums">{formatDateIN(adj.adjustment_date)}</td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{adj.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">Return: {adj.return_no}</div>
                      </td>
                      <td className="px-3 py-2">{adj.adjustment_method}</td>
                      <td className="px-3 py-2 text-[11px]">
                        {adj.allocations.map((a) => `${a.vendor_bill_no} (${formatINR(a.allocated_credit)})`).join(', ')}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-indigo-700 tabular-nums">
                        {formatINR(adj.total_adjusted_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-view C: Unadjusted Credits & Vendor Refunds */}
      {subView === 'refunds' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
              Available Unadjusted / Carry-Forward Vendor Credits
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Return Ref</th>
                  <th className="px-3 py-2">Vendor</th>
                  <th className="px-3 py-2 text-right">Approved</th>
                  <th className="px-3 py-2 text-right">Available Bal.</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.returns.filter(
                  (r) =>
                    r.vendor_acceptance_status === 'Accepted' &&
                    round2(r.unadjusted_credit) > 0 &&
                    (!vendorFilter || r.vendor_id === vendorFilter)
                ).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      All approved vendor return credits have been fully adjusted or refunded.
                    </td>
                  </tr>
                ) : (
                  state.returns
                    .filter(
                      (r) =>
                        r.vendor_acceptance_status === 'Accepted' &&
                        round2(r.unadjusted_credit) > 0 &&
                        (!vendorFilter || r.vendor_id === vendorFilter)
                    )
                    .map((r) => (
                      <tr key={r.return_id} className="border-b border-slate-100">
                        <td className="px-3 py-2.5 font-mono font-bold">{r.return_no}</td>
                        <td className="px-3 py-2.5 font-medium">{r.vendor_name}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(r.approved_credit_amount)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-blue-700 tabular-nums">
                          {formatINR(r.unadjusted_credit)}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRefundModal({
                                ret: r,
                                refund_date: todayISO(),
                                refund_amount: r.unadjusted_credit,
                                refund_mode: 'Bank Transfer',
                                reference_no: '',
                                remarks: `Refund for ${r.return_no}`,
                              })
                            }
                            className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            Record Refund
                          </button>
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
              Vendor Refunds Received
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">Refund No &amp; Date</th>
                  <th className="px-3 py-2">Vendor / Return</th>
                  <th className="px-3 py-2">Mode &amp; Ref</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {state.refunds.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      No vendor refunds recorded yet.
                    </td>
                  </tr>
                ) : (
                  state.refunds.map((f) => (
                    <tr key={f.refund_id} className="border-b border-slate-100">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-bold">{f.refund_no}</div>
                        <div className="text-[11px] text-slate-500 tabular-nums">{formatDateIN(f.refund_date)}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold">{f.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">Return: {f.return_no}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div>{f.refund_mode}</div>
                        <div className="font-mono text-[11px] text-slate-500">{f.reference_no}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                        {formatINR(f.refund_amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Purchase Return Modal */}
      {returnModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setReturnModal(null)}
        >
          <form
            onSubmit={handleSaveReturn}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                Create Purchase Return (Uses Exact Original Billed MRP &amp; Discount %)
              </h3>
              <button type="button" onClick={() => setReturnModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Vendor *</span>
                  <select
                    value={returnModal.vendor_id}
                    onChange={(e) =>
                      setReturnModal({ ...returnModal, vendor_id: e.target.value, selectedLines: {} })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {state.vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Return Category</span>
                  <select
                    value={returnModal.return_category}
                    onChange={(e) =>
                      setReturnModal({
                        ...returnModal,
                        return_category: e.target.value as BookPurchaseReturn['return_category'],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="Unsold Books">Unsold Books</option>
                    <option value="Excess Books">Excess Books</option>
                    <option value="Damaged Books">Damaged Books</option>
                    <option value="Wrong Edition">Wrong Edition</option>
                    <option value="Defective Printing">Defective Printing</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Return Date</span>
                  <input
                    type="date"
                    value={returnModal.return_date}
                    onChange={(e) => setReturnModal({ ...returnModal, return_date: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Return Challan No</span>
                  <input
                    value={returnModal.challan_no}
                    onChange={(e) => setReturnModal({ ...returnModal, challan_no: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block sm:col-span-3">
                  <span className="font-semibold text-slate-700">Remarks</span>
                  <input
                    value={returnModal.remarks}
                    onChange={(e) => setReturnModal({ ...returnModal, remarks: e.target.value })}
                    placeholder="End-of-session unsold return / transport challan details"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="px-3 py-2">Orig. Bill</th>
                      <th className="px-3 py-2">Book Title</th>
                      <th className="px-3 py-2 text-right">Avail. to Return</th>
                      <th className="px-3 py-2 text-right">Store Stock</th>
                      <th className="px-3 py-2 text-right">Orig. Net Rate</th>
                      <th className="px-3 py-2 text-right">Return Qty</th>
                      <th className="px-3 py-2">Condition</th>
                      <th className="px-3 py-2 text-right">Net Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendorBillItemsForReturn.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                          No returnable book items found on posted bills for this vendor.
                        </td>
                      </tr>
                    ) : (
                      vendorBillItemsForReturn.map((entry) => {
                        const sel = returnModal.selectedLines[entry.item.bill_item_id] || {
                          qty: 0,
                          condition: 'Unsold' as const,
                        };
                        const lineVal = round2(sel.qty * entry.item.purchase_rate);
                        return (
                          <tr key={entry.item.bill_item_id} className="border-b border-slate-100">
                            <td className="px-3 py-2 font-mono">{entry.bill.vendor_bill_no}</td>
                            <td className="px-3 py-2 font-medium">{entry.item.book_title}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{entry.maxReturnable}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{entry.stockAvail}</td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatINR(entry.item.purchase_rate, true)} ({entry.item.discount_pct}% off)
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <input
                                type="number"
                                min={0}
                                max={entry.maxReturnable}
                                value={sel.qty || ''}
                                onChange={(e) => {
                                  const q = Math.max(0, Math.min(entry.maxReturnable, Number(e.target.value) || 0));
                                  setReturnModal({
                                    ...returnModal,
                                    selectedLines: {
                                      ...returnModal.selectedLines,
                                      [entry.item.bill_item_id]: { ...sel, qty: q },
                                    },
                                  });
                                }}
                                placeholder="0"
                                className="w-20 rounded border border-slate-300 px-2 py-1 text-right font-bold tabular-nums"
                              />
                            </td>
                            <td className="px-3 py-1.5">
                              <select
                                value={sel.condition}
                                onChange={(e) =>
                                  setReturnModal({
                                    ...returnModal,
                                    selectedLines: {
                                      ...returnModal.selectedLines,
                                      [entry.item.bill_item_id]: {
                                        ...sel,
                                        condition: e.target.value as ReturnItem['condition'],
                                      },
                                    },
                                  })
                                }
                                className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                              >
                                <option value="Unsold">Unsold</option>
                                <option value="Excess">Excess</option>
                                <option value="Damaged">Damaged</option>
                                <option value="Wrong Edition">Wrong Edition</option>
                                <option value="Defective Printing">Defective</option>
                              </select>
                            </td>
                            <td className="px-3 py-2 text-right font-bold text-indigo-700 tabular-nums">
                              {formatINR(lineVal)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-72 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex justify-between"><span>Total Return Qty:</span><span className="font-bold tabular-nums">{returnPreview.qty} vols</span></div>
                  <div className="flex justify-between"><span>Gross MRP Value:</span><span className="tabular-nums">{formatINR(returnPreview.gross)}</span></div>
                  <div className="flex justify-between"><span>Original Discount:</span><span className="tabular-nums">-{formatINR(returnPreview.discount)}</span></div>
                  <div className="flex justify-between border-t border-slate-300 pt-1 text-sm font-bold text-indigo-700">
                    <span>Net Claim Value:</span><span className="tabular-nums">{formatINR(returnPreview.net)}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
              <button type="button" onClick={() => setReturnModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                Post Return &amp; Deduct Stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Vendor Acceptance Modal */}
      {acceptModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setAcceptModal(null)}
        >
          <form
            onSubmit={handleConfirmAcceptReturn}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Vendor Acceptance · {acceptModal.ret.return_no}</h3>
              <button type="button" onClick={() => setAcceptModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div>Net Return Claim Value: <strong className="tabular-nums">{formatINR(acceptModal.ret.net_return_amount)}</strong></div>
                <div className="mt-1 text-emerald-700">
                  Approved Credit Note Value:{' '}
                  <strong className="tabular-nums">
                    {formatINR(Math.max(0, acceptModal.ret.net_return_amount - acceptModal.deduction_amount))}
                  </strong>
                </div>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Handling / Damage Deduction (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={acceptModal.ret.net_return_amount}
                  value={acceptModal.deduction_amount}
                  onChange={(e) =>
                    setAcceptModal({ ...acceptModal, deduction_amount: Number(e.target.value) || 0 })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Credit Note / Acceptance Remarks</span>
                <input
                  value={acceptModal.remarks}
                  onChange={(e) => setAcceptModal({ ...acceptModal, remarks: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setAcceptModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Post Approved Credit Note
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Vendor Refund Modal */}
      {refundModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setRefundModal(null)}
        >
          <form
            onSubmit={handleSaveRefund}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Record Vendor Refund · {refundModal.ret.return_no}</h3>
              <button type="button" onClick={() => setRefundModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">
                Available Credit Balance: <strong className="tabular-nums">{formatINR(refundModal.ret.unadjusted_credit)}</strong>
              </div>
              <label className="block">
                <span className="font-semibold text-slate-700">Refund Date</span>
                <input
                  type="date"
                  required
                  value={refundModal.refund_date}
                  onChange={(e) => setRefundModal({ ...refundModal, refund_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Refund Amount (₹) *</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={refundModal.refund_amount}
                  onChange={(e) => setRefundModal({ ...refundModal, refund_amount: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Refund Mode</span>
                <select
                  value={refundModal.refund_mode}
                  onChange={(e) =>
                    setRefundModal({
                      ...refundModal,
                      refund_mode: e.target.value as BookVendorRefund['refund_mode'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="NEFT">NEFT</option>
                  <option value="UPI">UPI</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Reference / UTR No</span>
                <input
                  value={refundModal.reference_no}
                  onChange={(e) => setRefundModal({ ...refundModal, reference_no: e.target.value })}
                  placeholder="UTR / Cheque Ref"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setRefundModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700">
                Post Vendor Refund
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
