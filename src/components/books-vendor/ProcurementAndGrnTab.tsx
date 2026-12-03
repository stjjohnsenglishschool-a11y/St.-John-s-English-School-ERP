import React, { useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  PackageCheck,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  exportToCsv,
  upsertBvBatch,
  upsertBvRecord,
} from '../../lib/booksVendorDb';
import {
  formatDateIN,
  formatINR,
  resolveAgreementRate,
  round2,
  todayISO,
} from '../../lib/booksVendorEngine';
import {
  BookGoodsReceipt,
  BookMasterItem,
  BookPurchaseOrder,
  BookRequirementItem,
  BookStockMovement,
  GRNItem,
  POItem,
} from '../../lib/booksVendorTypes';
import { PrintDocPayload } from './BooksVendorPrintModal';

interface ProcurementAndGrnTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  academicYear: string;
  classes: string[];
  subjects: string[];
  initialSubView?: 'planning' | 'po' | 'grn' | 'stock';
  onCreateBillFromPO: (po: BookPurchaseOrder) => void;
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

export default function ProcurementAndGrnTab({
  state,
  setState,
  academicYear,
  classes,
  initialSubView = 'po',
  onCreateBillFromPO,
  onPrint,
  setToast,
}: ProcurementAndGrnTabProps) {
  const [subView, setSubView] = useState<'planning' | 'po' | 'grn' | 'stock'>(initialSubView);
  const [reqModal, setReqModal] = useState<BookRequirementItem | null>(null);
  const [poModal, setPoModal] = useState<BookPurchaseOrder | null>(null);
  const [grnModal, setGrnModal] = useState<BookGoodsReceipt | null>(null);
  const [stockAdjustBook, setStockAdjustBook] = useState<{ book: BookMasterItem; qtyDelta: number; reason: string } | null>(null);

  const filteredPOs = useMemo(
    () => state.purchaseOrders.filter((p) => !academicYear || p.academic_year === academicYear),
    [state.purchaseOrders, academicYear]
  );

  // ---------- Book Requirement Planning ----------
  const handleSaveRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqModal || !reqModal.book_id) {
      setToast('Select a book for planning.');
      return;
    }
    const book = state.books.find((b) => b.book_id === reqModal.book_id);
    const totalReq =
      Number(reqModal.student_count || 0) * Number(reqModal.qty_per_student || 1) +
      Number(reqModal.teacher_copies || 0) +
      Number(reqModal.buffer_qty || 0);
    const avail = book?.current_stock || 0;
    const netQty = Math.max(0, totalReq - avail);
    const estCost = round2(netQty * (book?.mrp || 0) * 0.7);

    const payload: BookRequirementItem = {
      ...reqModal,
      requirement_id: reqModal.requirement_id || `req_${Date.now()}`,
      book_title: book?.title || reqModal.book_title,
      total_requirement: totalReq,
      available_stock: avail,
      net_purchase_qty: netQty,
      estimated_mrp: book?.mrp || 0,
      estimated_cost: estCost,
    };

    const res = await upsertBvRecord('book_requirements', 'requirement_id', payload, state.requirements);
    setState((prev) => ({ ...prev, requirements: res.list }));
    setReqModal(null);
    setToast(`Saved Book Requirement: ${payload.book_title} (Net Purchase: ${netQty})`);
  };

  // ---------- Purchase Orders ----------
  const openNewPO = () => {
    const v = state.vendors[0];
    const ag = state.agreements.find((a) => a.vendor_id === v?.vendor_id && a.status === 'Active');
    setPoModal({
      po_id: '',
      po_no: `PO-${academicYear.slice(0, 4)}-${String(state.purchaseOrders.length + 1).padStart(4, '0')}`,
      po_date: todayISO(),
      academic_year: academicYear,
      vendor_id: v?.vendor_id || '',
      vendor_name: v?.vendor_name || '',
      agreement_id: ag?.agreement_id,
      agreement_no: ag?.agreement_no,
      expected_delivery_date: todayISO(),
      items: [],
      gross_amount: 0,
      discount_amount: 0,
      tax_amount: 0,
      net_amount: 0,
      status: 'Approved',
      receipt_status: 'Pending',
      billing_status: 'Unbilled',
    });
  };

  const recalcPO = (po: BookPurchaseOrder, items: POItem[]): BookPurchaseOrder => {
    let gross = 0;
    let netBeforeTax = 0;
    let tax = 0;
    const updatedItems = items.map((it) => {
      const lineGross = round2(it.mrp * it.ordered_qty);
      const rate = round2(it.mrp * (1 - it.discount_pct / 100));
      const lineSub = round2(rate * it.ordered_qty);
      const lineTax = round2((lineSub * (it.tax_rate || 0)) / 100);
      const lineNet = round2(lineSub + lineTax);
      gross = round2(gross + lineGross);
      netBeforeTax = round2(netBeforeTax + lineSub);
      tax = round2(tax + lineTax);
      return { ...it, purchase_rate: rate, tax_amount: lineTax, line_net_amount: lineNet };
    });
    return {
      ...po,
      items: updatedItems,
      gross_amount: gross,
      discount_amount: round2(gross - netBeforeTax),
      tax_amount: tax,
      net_amount: round2(netBeforeTax + tax),
    };
  };

  const addBookToPO = (bookId: string) => {
    if (!poModal || !bookId) return;
    const book = state.books.find((b) => b.book_id === bookId);
    if (!book) return;
    const vendor = state.vendors.find((v) => v.vendor_id === poModal.vendor_id);
    const agreement = state.agreements.find((a) => a.agreement_id === poModal.agreement_id);
    const qty = 50;
    const resolved = resolveAgreementRate({ book, qty, vendor, agreement });
    const newItem: POItem = {
      po_item_id: `poi_${Date.now()}_${poModal.items.length}`,
      book_id: book.book_id,
      isbn: book.isbn,
      book_title: book.title,
      publisher_name: book.publisher_name,
      edition: book.edition,
      class_name: book.class_name,
      ordered_qty: qty,
      free_qty: 0,
      received_qty: 0,
      damaged_qty: 0,
      mrp: resolved.mrp,
      discount_pct: resolved.discountPct,
      purchase_rate: resolved.purchaseRate,
      tax_rate: book.tax_rate || 0,
      tax_amount: 0,
      line_net_amount: 0,
    };
    setPoModal(recalcPO(poModal, [...poModal.items, newItem]));
  };

  const handleSavePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poModal || !poModal.vendor_id || poModal.items.length === 0) {
      setToast('Select a vendor and add at least one book line item.');
      return;
    }
    const vendor = state.vendors.find((v) => v.vendor_id === poModal.vendor_id);
    const payload: BookPurchaseOrder = {
      ...poModal,
      po_id: poModal.po_id || `po_${Date.now()}`,
      vendor_name: vendor?.vendor_name || poModal.vendor_name,
      created_at: poModal.created_at || new Date().toISOString(),
    };
    const res = await upsertBvRecord('book_purchase_orders', 'po_id', payload, state.purchaseOrders);
    setState((prev) => ({ ...prev, purchaseOrders: res.list }));
    setPoModal(null);
    setToast(`Saved Purchase Order ${payload.po_no} (${formatINR(payload.net_amount)})`);
  };

  // ---------- Goods Receipt Note (GRN) ----------
  const openGRNFromPO = (po: BookPurchaseOrder) => {
    const items: GRNItem[] = po.items
      .filter((it) => it.ordered_qty - it.received_qty > 0)
      .map((it) => {
        const pending = Math.max(0, it.ordered_qty - it.received_qty);
        return {
          grn_item_id: `grni_${Date.now()}_${it.po_item_id}`,
          po_item_id: it.po_item_id,
          book_id: it.book_id,
          book_title: it.book_title,
          ordered_qty: pending,
          supplied_qty: pending,
          accepted_qty: pending,
          damaged_qty: 0,
          wrong_edition_qty: 0,
          short_qty: 0,
          unit_rate: it.purchase_rate,
        };
      });
    if (items.length === 0) {
      setToast('All items on this PO have already been received.');
      return;
    }
    setGrnModal({
      grn_id: '',
      grn_no: `GRN-${String(state.goodsReceipts.length + 1).padStart(4, '0')}`,
      grn_date: todayISO(),
      vendor_id: po.vendor_id,
      vendor_name: po.vendor_name,
      po_id: po.po_id,
      po_no: po.po_no,
      challan_no: `CH-${Date.now().toString().slice(-5)}`,
      warehouse: 'Main Book Store',
      items,
      total_ordered: items.reduce((s, i) => s + i.ordered_qty, 0),
      total_accepted: items.reduce((s, i) => s + i.accepted_qty, 0),
      total_damaged: 0,
      total_wrong_edition: 0,
      total_short: 0,
      inspected_by: 'Store Manager',
      status: 'Posted',
    });
  };

  const handleSaveGRN = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grnModal) return;

    // Validate no item has accepted + damaged + wrong_edition exceeding supplied_qty
    for (const it of grnModal.items) {
      const totalInspected = it.accepted_qty + it.damaged_qty + it.wrong_edition_qty;
      if (totalInspected > it.supplied_qty) {
        setToast(`Inspection total exceeds supplied quantity for "${it.book_title}".`);
        return;
      }
      if (it.supplied_qty > it.ordered_qty) {
        setToast(`Unauthorized excess supply blocked for "${it.book_title}" (Max ordered pending: ${it.ordered_qty}).`);
        return;
      }
    }

    const totals = {
      total_ordered: grnModal.items.reduce((s, i) => s + i.ordered_qty, 0),
      total_accepted: grnModal.items.reduce((s, i) => s + i.accepted_qty, 0),
      total_damaged: grnModal.items.reduce((s, i) => s + i.damaged_qty, 0),
      total_wrong_edition: grnModal.items.reduce((s, i) => s + i.wrong_edition_qty, 0),
      total_short: grnModal.items.reduce((s, i) => s + Math.max(0, i.ordered_qty - i.supplied_qty), 0),
    };

    const payload: BookGoodsReceipt = {
      ...grnModal,
      ...totals,
      grn_id: grnModal.grn_id || `grn_${Date.now()}`,
      created_at: new Date().toISOString(),
    };

    // 1. Update Book Master Stock & Create Immutable Stock Ledger Entries
    const bookUpdates: BookMasterItem[] = [];
    const newMovements: BookStockMovement[] = [];

    for (const gi of payload.items) {
      const book = state.books.find((b) => b.book_id === gi.book_id);
      if (book) {
        bookUpdates.push({
          ...book,
          current_stock: (book.current_stock || 0) + gi.accepted_qty,
          damaged_stock: (book.damaged_stock || 0) + gi.damaged_qty,
          rejected_stock: (book.rejected_stock || 0) + gi.wrong_edition_qty,
        });
        if (gi.accepted_qty > 0) {
          newMovements.push({
            movement_id: `mov_${Date.now()}_${gi.book_id}_acc`,
            movement_date: payload.grn_date,
            book_id: book.book_id,
            book_title: book.title,
            isbn: book.isbn,
            edition: book.edition,
            warehouse: payload.warehouse,
            movement_type: 'Purchase Receipt',
            reference_no: payload.grn_no,
            qty_in: gi.accepted_qty,
            qty_out: 0,
            unit_cost: gi.unit_rate,
            value_amount: round2(gi.accepted_qty * gi.unit_rate),
            created_by: payload.inspected_by,
            remarks: `PO ${payload.po_no} · Accepted Stock`,
          });
        }
        if (gi.damaged_qty > 0) {
          newMovements.push({
            movement_id: `mov_${Date.now()}_${gi.book_id}_dmg`,
            movement_date: payload.grn_date,
            book_id: book.book_id,
            book_title: book.title,
            isbn: book.isbn,
            edition: book.edition,
            warehouse: 'Damaged Book Store',
            movement_type: 'Damaged Transfer',
            reference_no: payload.grn_no,
            qty_in: gi.damaged_qty,
            qty_out: 0,
            unit_cost: gi.unit_rate,
            value_amount: round2(gi.damaged_qty * gi.unit_rate),
            created_by: payload.inspected_by,
            remarks: `PO ${payload.po_no} · Damaged on Receipt`,
          });
        }
      }
    }

    // 2. Update PO received quantities & status
    const targetPO = state.purchaseOrders.find((p) => p.po_id === payload.po_id);
    let nextPOs = state.purchaseOrders;
    if (targetPO) {
      const updatedPoItems = targetPO.items.map((pi) => {
        const match = payload.items.find((gi) => gi.po_item_id === pi.po_item_id);
        if (!match) return pi;
        return {
          ...pi,
          received_qty: pi.received_qty + match.accepted_qty,
          damaged_qty: pi.damaged_qty + match.damaged_qty,
        };
      });
      const allReceived = updatedPoItems.every((pi) => pi.received_qty >= pi.ordered_qty);
      const anyReceived = updatedPoItems.some((pi) => pi.received_qty > 0);
      const updatedPO: BookPurchaseOrder = {
        ...targetPO,
        items: updatedPoItems,
        receipt_status: allReceived ? 'Received' : anyReceived ? 'Partial' : 'Pending',
      };
      const poRes = await upsertBvRecord('book_purchase_orders', 'po_id', updatedPO, state.purchaseOrders);
      nextPOs = poRes.list;
    }

    const grnRes = await upsertBvRecord('book_goods_receipts', 'grn_id', payload, state.goodsReceipts);
    const booksRes = await upsertBvBatch('book_master', 'book_id', bookUpdates, state.books);
    const movRes = await upsertBvBatch('book_stock_ledger', 'movement_id', newMovements, state.stockLedger);

    setState((prev) => ({
      ...prev,
      goodsReceipts: grnRes.list,
      books: booksRes.list,
      stockLedger: movRes.list,
      purchaseOrders: nextPOs,
    }));
    setGrnModal(null);
    setToast(`Posted GRN ${payload.grn_no}: ${payload.total_accepted} accepted into inventory.`);
  };

  const handleSaveStockAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockAdjustBook) return;
    const { book, qtyDelta, reason } = stockAdjustBook;
    if (book.current_stock + qtyDelta < 0) {
      setToast('Negative stock is prohibited.');
      return;
    }
    const updatedBook: BookMasterItem = {
      ...book,
      current_stock: book.current_stock + qtyDelta,
    };
    const mov: BookStockMovement = {
      movement_id: `mov_${Date.now()}`,
      movement_date: todayISO(),
      book_id: book.book_id,
      book_title: book.title,
      isbn: book.isbn,
      edition: book.edition,
      warehouse: 'Main Book Store',
      movement_type: qtyDelta < 0 ? 'Distribution' : 'Stock Adjustment',
      reference_no: `ADJ-${Date.now().toString().slice(-5)}`,
      qty_in: qtyDelta > 0 ? qtyDelta : 0,
      qty_out: qtyDelta < 0 ? Math.abs(qtyDelta) : 0,
      unit_cost: round2(book.mrp * 0.7),
      value_amount: round2(Math.abs(qtyDelta) * book.mrp * 0.7),
      created_by: 'Store Manager',
      remarks: reason || 'Manual Stock Adjustment',
    };
    const bRes = await upsertBvRecord('book_master', 'book_id', updatedBook, state.books);
    const mRes = await upsertBvRecord('book_stock_ledger', 'movement_id', mov, state.stockLedger);
    setState((prev) => ({ ...prev, books: bRes.list, stockLedger: mRes.list }));
    setStockAdjustBook(null);
    setToast(`Updated stock for ${book.title}.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('planning')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'planning' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Book Planning ({state.requirements.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('po')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'po' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Purchase Orders ({filteredPOs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('grn')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'grn' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <PackageCheck className="h-3.5 w-3.5" />
            Goods Receipt GRN ({state.goodsReceipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('stock')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subView === 'stock' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Warehouse className="h-3.5 w-3.5" />
            Inventory &amp; Ledger ({state.stockLedger.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subView === 'planning' && (
            <button
              type="button"
              onClick={() =>
                setReqModal({
                  requirement_id: '',
                  academic_year: academicYear,
                  class_name: classes[0] || 'CLASS I',
                  subject_name: '',
                  book_id: state.books[0]?.book_id || '',
                  book_title: state.books[0]?.title || '',
                  student_count: 60,
                  qty_per_student: 1,
                  teacher_copies: 3,
                  buffer_qty: 5,
                  total_requirement: 68,
                  available_stock: 0,
                  net_purchase_qty: 68,
                  estimated_mrp: 0,
                  estimated_cost: 0,
                  status: 'Approved',
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" /> Plan Class Requirement
            </button>
          )}
          {subView === 'po' && (
            <button
              type="button"
              onClick={openNewPO}
              disabled={state.vendors.length === 0 || state.books.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Create Purchase Order
            </button>
          )}
          {subView === 'stock' && (
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  'Book_Stock_Ledger.csv',
                  ['Date', 'Book', 'ISBN', 'Warehouse', 'Type', 'Reference', 'In', 'Out', 'Unit Cost', 'Value'],
                  state.stockLedger.map((m) => [
                    m.movement_date,
                    m.book_title,
                    m.isbn,
                    m.warehouse,
                    m.movement_type,
                    m.reference_no,
                    m.qty_in,
                    m.qty_out,
                    m.unit_cost,
                    m.value_amount,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export Stock Ledger
            </button>
          )}
        </div>
      </div>

      {/* Planning View */}
      {subView === 'planning' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Class</th>
                <th className="px-3 py-2.5">Book Title</th>
                <th className="px-3 py-2.5 text-right">Students</th>
                <th className="px-3 py-2.5 text-right">Teacher + Buffer</th>
                <th className="px-3 py-2.5 text-right">Total Req</th>
                <th className="px-3 py-2.5 text-right">Usable Stock</th>
                <th className="px-3 py-2.5 text-right">Net Purchase</th>
                <th className="px-3 py-2.5 text-right">Est. Cost</th>
              </tr>
            </thead>
            <tbody>
              {state.requirements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No book requirements planned yet for {academicYear}.
                  </td>
                </tr>
              ) : (
                state.requirements.map((req) => (
                  <tr key={req.requirement_id} className="border-b border-slate-100">
                    <td className="px-3 py-2.5 font-semibold">{req.class_name}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{req.book_title}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{req.student_count}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{req.teacher_copies + req.buffer_qty}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{req.total_requirement}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">{req.available_stock}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-blue-700 tabular-nums">{req.net_purchase_qty}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(req.estimated_cost)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Purchase Orders View */}
      {subView === 'po' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">PO Number</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Vendor &amp; Agreement</th>
                  <th className="px-3 py-2.5 text-right">Gross (MRP)</th>
                  <th className="px-3 py-2.5 text-right">Discount</th>
                  <th className="px-3 py-2.5 text-right">Net PO</th>
                  <th className="px-3 py-2.5">Receipt</th>
                  <th className="px-3 py-2.5">Billing</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPOs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      No purchase orders created yet. Ensure you have Vendors and Books added, then click &ldquo;Create Purchase Order&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredPOs.map((po) => (
                    <tr key={po.po_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{po.po_no}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatDateIN(po.po_date)}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{po.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">{po.agreement_no || 'Vendor Default'} · {po.items.length} titles</div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatINR(po.gross_amount)}</td>
                      <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">-{formatINR(po.discount_amount)}</td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">{formatINR(po.net_amount)}</td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${po.receipt_status === 'Received' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {po.receipt_status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${po.billing_status === 'Billed' ? 'text-emerald-700' : 'text-slate-600'}`}>
                          {po.billing_status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {po.receipt_status !== 'Received' && (
                            <button
                              type="button"
                              onClick={() => openGRNFromPO(po)}
                              className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              Receive GRN
                            </button>
                          )}
                          {po.billing_status !== 'Billed' && (
                            <button
                              type="button"
                              onClick={() => onCreateBillFromPO(po)}
                              className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              Create Bill
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onPrint({
                                type: 'po',
                                data: po,
                                vendor: state.vendors.find((v) => v.vendor_id === po.vendor_id),
                              })
                            }
                            className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                            title="Print A4 Purchase Order"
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

      {/* Goods Receipts View */}
      {subView === 'grn' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">GRN No</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5">Vendor / PO Ref</th>
                <th className="px-3 py-2.5">Warehouse</th>
                <th className="px-3 py-2.5 text-right">Accepted</th>
                <th className="px-3 py-2.5 text-right">Damaged</th>
                <th className="px-3 py-2.5 text-right">Wrong Ed.</th>
                <th className="px-3 py-2.5 text-right">Short</th>
                <th className="px-3 py-2.5 text-right">Print</th>
              </tr>
            </thead>
            <tbody>
              {state.goodsReceipts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No Goods Receipt Notes recorded yet. Click &ldquo;Receive GRN&rdquo; on an open Purchase Order.
                  </td>
                </tr>
              ) : (
                state.goodsReceipts.map((g) => (
                  <tr key={g.grn_id} className="border-b border-slate-100">
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{g.grn_no}</td>
                    <td className="px-3 py-2.5 tabular-nums">{formatDateIN(g.grn_date)}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold">{g.vendor_name}</div>
                      <div className="text-[11px] text-slate-500">PO: {g.po_no} · Challan: {g.challan_no}</div>
                    </td>
                    <td className="px-3 py-2.5">{g.warehouse}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-emerald-700 tabular-nums">{g.total_accepted}</td>
                    <td className="px-3 py-2.5 text-right text-amber-700 tabular-nums">{g.total_damaged}</td>
                    <td className="px-3 py-2.5 text-right text-rose-700 tabular-nums">{g.total_wrong_edition}</td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">{g.total_short}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onPrint({ type: 'grn', data: g })}
                        className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Inventory & Immutable Stock Ledger */}
      {subView === 'stock' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
              Current Book Inventory by Warehouse
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Book Title</th>
                    <th className="px-3 py-2 text-right">Usable</th>
                    <th className="px-3 py-2 text-right">Damaged</th>
                    <th className="px-3 py-2 text-right">Rejected</th>
                    <th className="px-3 py-2 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody>
                  {state.books.map((b) => (
                    <tr key={b.book_id} className="border-b border-slate-100">
                      <td className="px-3 py-2">
                        <div className="font-semibold text-slate-900">{b.title}</div>
                        <div className="text-[11px] text-slate-500">{b.class_name} · {b.edition}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700 tabular-nums">{b.current_stock}</td>
                      <td className="px-3 py-2 text-right text-amber-700 tabular-nums">{b.damaged_stock}</td>
                      <td className="px-3 py-2 text-right text-rose-700 tabular-nums">{b.rejected_stock}</td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setStockAdjustBook({ book: b, qtyDelta: -1, reason: 'Class Distribution' })}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Distribute / Adj
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-900">
              Immutable Stock Movement Ledger
            </div>
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Date / Ref</th>
                    <th className="px-3 py-2">Book &amp; Type</th>
                    <th className="px-3 py-2 text-right">In</th>
                    <th className="px-3 py-2 text-right">Out</th>
                  </tr>
                </thead>
                <tbody>
                  {state.stockLedger.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                        No stock movements logged yet.
                      </td>
                    </tr>
                  ) : (
                    state.stockLedger.map((m) => (
                      <tr key={m.movement_id} className="border-b border-slate-100">
                        <td className="px-3 py-2">
                          <div className="tabular-nums">{formatDateIN(m.movement_date)}</div>
                          <div className="font-mono text-[11px] text-slate-500">{m.reference_no}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{m.book_title}</div>
                          <div className="text-[11px] text-slate-500">{m.movement_type} · {m.warehouse}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700 tabular-nums">
                          {m.qty_in > 0 ? `+${m.qty_in}` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-rose-700 tabular-nums">
                          {m.qty_out > 0 ? `-${m.qty_out}` : '—'}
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

      {/* Requirement Modal */}
      {reqModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setReqModal(null)}>
          <form onSubmit={handleSaveRequirement} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Academic Book Requirement Planning</h3>
              <button type="button" onClick={() => setReqModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 p-5 text-xs">
              <label className="block">
                <span className="font-semibold text-slate-700">Class</span>
                <select
                  value={reqModal.class_name}
                  onChange={(e) => setReqModal({ ...reqModal, class_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Book</span>
                <select
                  value={reqModal.book_id}
                  onChange={(e) => setReqModal({ ...reqModal, book_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {state.books.map((b) => <option key={b.book_id} value={b.book_id}>{b.title}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Expected Student Count</span>
                <input type="number" value={reqModal.student_count} onChange={(e) => setReqModal({ ...reqModal, student_count: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Qty Per Student</span>
                <input type="number" value={reqModal.qty_per_student} onChange={(e) => setReqModal({ ...reqModal, qty_per_student: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Teacher Copies</span>
                <input type="number" value={reqModal.teacher_copies} onChange={(e) => setReqModal({ ...reqModal, teacher_copies: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Buffer Copies</span>
                <input type="number" value={reqModal.buffer_qty} onChange={(e) => setReqModal({ ...reqModal, buffer_qty: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setReqModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Save Plan</button>
            </div>
          </form>
        </div>
      )}

      {/* PO Creation Modal */}
      {poModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setPoModal(null)}>
          <form onSubmit={handleSavePO} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">New Book Purchase Order · {poModal.po_no}</h3>
              <button type="button" onClick={() => setPoModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Vendor *</span>
                  <select
                    value={poModal.vendor_id}
                    onChange={(e) => {
                      const v = state.vendors.find((x) => x.vendor_id === e.target.value);
                      const ag = state.agreements.find((a) => a.vendor_id === e.target.value && a.status === 'Active');
                      setPoModal({
                        ...poModal,
                        vendor_id: e.target.value,
                        vendor_name: v?.vendor_name || '',
                        agreement_id: ag?.agreement_id,
                        agreement_no: ag?.agreement_no,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {state.vendors.map((v) => <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Active Agreement</span>
                  <select
                    value={poModal.agreement_id || ''}
                    onChange={(e) => {
                      const ag = state.agreements.find((a) => a.agreement_id === e.target.value);
                      setPoModal({ ...poModal, agreement_id: ag?.agreement_id, agreement_no: ag?.agreement_no });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Vendor Default Rate</option>
                    {state.agreements
                      .filter((a) => a.vendor_id === poModal.vendor_id && a.status === 'Active')
                      .map((a) => <option key={a.agreement_id} value={a.agreement_id}>{a.agreement_no} v{a.version}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">PO Date</span>
                  <input type="date" value={poModal.po_date} onChange={(e) => setPoModal({ ...poModal, po_date: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <span className="font-semibold text-slate-700">Add Book (Auto-applies Agreement Discount):</span>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      addBookToPO(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5"
                >
                  <option value="">Select book to add to PO...</option>
                  {state.books.map((b) => (
                    <option key={b.book_id} value={b.book_id}>
                      {b.title} ({b.class_name} · {b.edition}) — MRP {formatINR(b.mrp)}
                    </option>
                  ))}
                </select>
              </div>

              {poModal.items.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-3 py-2">Book</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">MRP (₹)</th>
                        <th className="px-3 py-2 text-right">Disc %</th>
                        <th className="px-3 py-2 text-right">Net Rate</th>
                        <th className="px-3 py-2 text-right">Line Net</th>
                        <th className="px-2 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {poModal.items.map((it, idx) => (
                        <tr key={it.po_item_id} className="border-b border-slate-100">
                          <td className="px-3 py-2 font-medium">{it.book_title}</td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              min={1}
                              value={it.ordered_qty}
                              onChange={(e) => {
                                const next = [...poModal.items];
                                next[idx] = { ...it, ordered_qty: Math.max(1, Number(e.target.value)) };
                                setPoModal(recalcPO(poModal, next));
                              }}
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.mrp, true)}</td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              value={it.discount_pct}
                              onChange={(e) => {
                                const next = [...poModal.items];
                                next[idx] = { ...it, discount_pct: Number(e.target.value) };
                                setPoModal(recalcPO(poModal, next));
                              }}
                              className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                            />
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{formatINR(it.purchase_rate, true)}</td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums">{formatINR(it.line_net_amount, true)}</td>
                          <td className="px-2 py-2">
                            <button
                              type="button"
                              onClick={() => setPoModal(recalcPO(poModal, poModal.items.filter((_, i) => i !== idx)))}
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

              <div className="flex justify-end gap-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div>Gross: <strong className="tabular-nums">{formatINR(poModal.gross_amount)}</strong></div>
                <div className="text-emerald-700">Discount: <strong className="tabular-nums">-{formatINR(poModal.discount_amount)}</strong></div>
                <div>Net Payable: <strong className="text-sm text-slate-900 tabular-nums">{formatINR(poModal.net_amount)}</strong></div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
              <button type="button" onClick={() => setPoModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white">Issue Purchase Order</button>
            </div>
          </form>
        </div>
      )}

      {/* GRN Inspection Modal */}
      {grnModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setGrnModal(null)}>
          <form onSubmit={handleSaveGRN} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                Goods Receipt &amp; Book Inspection · {grnModal.grn_no} (PO: {grnModal.po_no})
              </h3>
              <button type="button" onClick={() => setGrnModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4 p-6 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Challan No</span>
                  <input value={grnModal.challan_no} onChange={(e) => setGrnModal({ ...grnModal, challan_no: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Destination Warehouse</span>
                  <select value={grnModal.warehouse} onChange={(e) => setGrnModal({ ...grnModal, warehouse: e.target.value as BookGoodsReceipt['warehouse'] })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                    <option value="Main Book Store">Main Book Store</option>
                    <option value="Distribution Store">Distribution Store</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Inspected By</span>
                  <input value={grnModal.inspected_by} onChange={(e) => setGrnModal({ ...grnModal, inspected_by: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50">
                    <tr>
                      <th className="px-3 py-2">Book Title</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Supplied</th>
                      <th className="px-3 py-2 text-right">Accepted</th>
                      <th className="px-3 py-2 text-right">Damaged</th>
                      <th className="px-3 py-2 text-right">Wrong Ed.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {grnModal.items.map((it, idx) => (
                      <tr key={it.grn_item_id} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-medium">{it.book_title}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{it.ordered_qty}</td>
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={it.ordered_qty}
                            value={it.supplied_qty}
                            onChange={(e) => {
                              const sup = Math.max(0, Number(e.target.value));
                              const next = [...grnModal.items];
                              next[idx] = { ...it, supplied_qty: sup, accepted_qty: sup, damaged_qty: 0, wrong_edition_qty: 0 };
                              setGrnModal({ ...grnModal, items: next });
                            }}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            max={it.supplied_qty}
                            value={it.accepted_qty}
                            onChange={(e) => {
                              const next = [...grnModal.items];
                              next[idx] = { ...it, accepted_qty: Math.max(0, Number(e.target.value)) };
                              setGrnModal({ ...grnModal, items: next });
                            }}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={it.damaged_qty}
                            onChange={(e) => {
                              const next = [...grnModal.items];
                              next[idx] = { ...it, damaged_qty: Math.max(0, Number(e.target.value)) };
                              setGrnModal({ ...grnModal, items: next });
                            }}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={it.wrong_edition_qty}
                            onChange={(e) => {
                              const next = [...grnModal.items];
                              next[idx] = { ...it, wrong_edition_qty: Math.max(0, Number(e.target.value)) };
                              setGrnModal({ ...grnModal, items: next });
                            }}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-right tabular-nums"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
              <button type="button" onClick={() => setGrnModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white">Post GRN &amp; Update Stock</button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockAdjustBook && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setStockAdjustBook(null)}>
          <form onSubmit={handleSaveStockAdjustment} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Stock Adjustment / Distribution</h3>
              <button type="button" onClick={() => setStockAdjustBook(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3 p-5 text-xs">
              <div className="font-semibold text-slate-900">{stockAdjustBook.book.title} (Current Stock: {stockAdjustBook.book.current_stock})</div>
              <label className="block">
                <span className="font-semibold text-slate-700">Quantity Change (+Add / -Distribute)</span>
                <input
                  type="number"
                  value={stockAdjustBook.qtyDelta}
                  onChange={(e) => setStockAdjustBook({ ...stockAdjustBook, qtyDelta: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Reason / Class Distribution Note</span>
                <input
                  value={stockAdjustBook.reason}
                  onChange={(e) => setStockAdjustBook({ ...stockAdjustBook, reason: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setStockAdjustBook(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">Post Movement</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
