import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  appendAuditLog,
  deletePurchaseBillRecord,
  exportToCsv,
  exportToXlsx,
  generateUuid,
  savePurchaseBillRecord,
  uploadBooksVendorAttachment,
} from '../../lib/booksVendorDb';
import {
  calculateBillLineValues,
  formatDateIN,
  formatINR,
  fromPaise,
  toPaise,
  todayISO,
} from '../../lib/booksVendorEngine';
import {
  BillPaymentStatus,
  BookPurchaseBill,
  ComputedBillSummary,
  PAYMENT_MODE_OPTIONS,
} from '../../lib/booksVendorTypes';
import { AddPaymentModal, AddReturnModal } from './BillActionModals';
import { PrintDocPayload } from './BooksVendorPrintModal';
import BulkImportModal from './BulkImportModal';

interface PurchaseBillsTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  billSummaries: ComputedBillSummary[];
  academicYear: string;
  canEditFinance: boolean;
  canAuthorizeOverride: boolean;
  currentUserName: string;
  currentUserRole: string;
  quickAddSignal: number;
  onPrint: (doc: PrintDocPayload) => void;
  setToast: (msg: string) => void;
}

type SortKey =
  | 'bill_date'
  | 'vendor_name'
  | 'bill_number'
  | 'gross_amount'
  | 'discount_percentage'
  | 'net_bill_amount'
  | 'return_amount'
  | 'total_payment'
  | 'due_amount'
  | 'status';

interface BillFormState {
  bill_id: string;
  internal_bill_no: string;
  vendor_id: string;
  bill_date: string;
  vendor_bill_no: string;
  academic_year: string;
  gross_amount: string;
  discount_percentage: string;
  manual_net_override: boolean;
  manual_net_amount: string;
  override_reason: string;
  bill_attachment_url: string;
  remarks: string;
  created_by?: string;
  created_at?: string;
}

function getStatusBadgeClass(status: BillPaymentStatus): string {
  if (status === 'Paid') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'Partial') return 'border-amber-200 bg-amber-50 text-amber-700';
  if (status === 'Credit') return 'border-blue-200 bg-blue-50 text-blue-700';
  return 'border-rose-200 bg-rose-50 text-rose-700';
}

export default function PurchaseBillsTab({
  state,
  setState,
  billSummaries,
  academicYear,
  canEditFinance,
  canAuthorizeOverride,
  currentUserName,
  currentUserRole,
  quickAddSignal,
  onPrint,
  setToast,
}: PurchaseBillsTabProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [search, setSearch] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BillPaymentStatus>('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [groupByVendor, setGroupByVendor] = useState(false);

  const [sortKey, setSortKey] = useState<SortKey>('bill_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);

  const [billForm, setBillForm] = useState<BillFormState | null>(null);
  const [editingOriginalBill, setEditingOriginalBill] = useState<BookPurchaseBill | null>(null);
  const [billEditReason, setBillEditReason] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [savingBill, setSavingBill] = useState(false);

  const [viewBillId, setViewBillId] = useState<string | null>(null);
  const [payBillId, setPayBillId] = useState<string | null>(null);
  const [returnBillId, setReturnBillId] = useState<string | null>(null);
  const [deleteBillTarget, setDeleteBillTarget] = useState<ComputedBillSummary | null>(null);
  const [deletingBill, setDeletingBill] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const effectiveSession = academicYear && academicYear !== 'ALL' ? academicYear : '2026-27';

  const openAddBillModal = () => {
    const firstActiveVendor = state.vendors.find((v) => v.is_active) || state.vendors[0];
    setEditingOriginalBill(null);
    setBillEditReason('');
    setBillForm({
      bill_id: '',
      internal_bill_no: '',
      vendor_id: firstActiveVendor?.vendor_id || '',
      bill_date: todayISO(),
      vendor_bill_no: '',
      academic_year: effectiveSession,
      gross_amount: '',
      discount_percentage: String(firstActiveVendor?.default_discount_pct ?? 0),
      manual_net_override: false,
      manual_net_amount: '',
      override_reason: '',
      bill_attachment_url: '',
      remarks: '',
    });
  };

  useEffect(() => {
    if (quickAddSignal > 0 && canEditFinance) {
      openAddBillModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickAddSignal]);

  const openEditBillModal = (summary: ComputedBillSummary) => {
    const b = summary.bill;
    setEditingOriginalBill(b);
    setBillEditReason('');
    setBillForm({
      bill_id: b.bill_id,
      internal_bill_no: b.internal_bill_no,
      vendor_id: b.vendor_id,
      bill_date: b.bill_date,
      vendor_bill_no: b.vendor_bill_no,
      academic_year: b.academic_year || effectiveSession,
      gross_amount: String(b.gross_amount),
      discount_percentage: String(b.discount_percentage),
      manual_net_override: Boolean(b.manual_net_override),
      manual_net_amount:
        b.manual_net_amount !== null && b.manual_net_amount !== undefined
          ? String(b.manual_net_amount)
          : String(b.net_bill_amount),
      override_reason: b.override_reason || '',
      bill_attachment_url: b.bill_attachment_url || '',
      remarks: b.remarks || '',
      created_by: b.created_by,
      created_at: b.created_at,
    });
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows = billSummaries.filter((s) => {
      if (academicYear && academicYear !== 'ALL' && s.academic_year !== academicYear) return false;
      if (vendorFilter && s.vendor_id !== vendorFilter) return false;
      if (dateFrom && s.bill_date < dateFrom) return false;
      if (dateTo && s.bill_date > dateTo) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (modeFilter !== 'ALL' && s.payment_mode !== modeFilter) return false;
      if (outstandingOnly && s.due_amount <= 0) return false;
      if (q) {
        const hay = [
          s.vendor_name,
          s.bill_number,
          s.payment_mode,
          s.bank_name,
          s.remarks,
          s.status,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'bill_date') cmp = a.bill_date.localeCompare(b.bill_date);
      else if (sortKey === 'vendor_name') cmp = a.vendor_name.localeCompare(b.vendor_name);
      else if (sortKey === 'bill_number') cmp = a.bill_number.localeCompare(b.bill_number);
      else if (sortKey === 'status') cmp = a.status.localeCompare(b.status);
      else cmp = Number(a[sortKey]) - Number(b[sortKey]);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return rows;
  }, [
    billSummaries,
    academicYear,
    vendorFilter,
    dateFrom,
    dateTo,
    statusFilter,
    modeFilter,
    outstandingOnly,
    search,
    sortKey,
    sortDir,
  ]);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [search, vendorFilter, dateFrom, dateTo, statusFilter, modeFilter, outstandingOnly, groupByVendor]);

  const grandTotals = useMemo(() => {
    let grossP = 0;
    let discP = 0;
    let netP = 0;
    let retQty = 0;
    let retAmtP = 0;
    let payP = 0;
    let dueP = 0;
    for (const s of filteredAndSorted) {
      grossP += toPaise(s.gross_amount);
      discP += toPaise(s.discount_amount);
      netP += toPaise(s.net_bill_amount);
      retQty += s.return_pcs;
      retAmtP += toPaise(s.return_amount);
      payP += toPaise(s.total_payment);
      dueP += toPaise(s.due_amount);
    }
    return {
      gross: fromPaise(grossP),
      discount: fromPaise(discP),
      net: fromPaise(netP),
      returnPcs: retQty,
      returnAmt: fromPaise(retAmtP),
      payment: fromPaise(payP),
      due: fromPaise(dueP),
    };
  }, [filteredAndSorted]);

  const totalPages = pageSize <= 0 ? 1 : Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const paginatedRows = useMemo(() => {
    if (groupByVendor || pageSize <= 0) return filteredAndSorted;
    const start = (page - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, groupByVendor, page, pageSize]);

  const groupedByVendor = useMemo(() => {
    if (!groupByVendor) return [];
    const map = new Map<string, { vendorName: string; rows: ComputedBillSummary[] }>();
    for (const r of filteredAndSorted) {
      const existing = map.get(r.vendor_id);
      if (existing) existing.rows.push(r);
      else map.set(r.vendor_id, { vendorName: r.vendor_name, rows: [r] });
    }
    return Array.from(map.entries()).map(([vendorId, val]) => {
      let grossP = 0,
        discP = 0,
        netP = 0,
        retPcs = 0,
        retP = 0,
        payP = 0,
        dueP = 0;
      for (const r of val.rows) {
        grossP += toPaise(r.gross_amount);
        discP += toPaise(r.discount_amount);
        netP += toPaise(r.net_bill_amount);
        retPcs += r.return_pcs;
        retP += toPaise(r.return_amount);
        payP += toPaise(r.total_payment);
        dueP += toPaise(r.due_amount);
      }
      return {
        vendorId,
        vendorName: val.vendorName,
        rows: val.rows,
        totals: {
          gross: fromPaise(grossP),
          discount: fromPaise(discP),
          net: fromPaise(netP),
          returnPcs: retPcs,
          returnAmt: fromPaise(retP),
          payment: fromPaise(payP),
          due: fromPaise(dueP),
        },
      };
    });
  }, [groupByVendor, filteredAndSorted]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const formLiveCalc = useMemo(() => {
    if (!billForm) return null;
    return calculateBillLineValues({
      grossAmount: Number(billForm.gross_amount) || 0,
      discountPercentage: Number(billForm.discount_percentage) || 0,
      manualNetOverride: billForm.manual_net_override,
      manualNetAmount:
        billForm.manual_net_override && billForm.manual_net_amount !== ''
          ? Number(billForm.manual_net_amount)
          : null,
    });
  }, [billForm]);

  const handleUploadBillFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !billForm) return;
    setUploadingAttachment(true);
    try {
      const url = await uploadBooksVendorAttachment(file, 'bills', state.moduleKey);
      setBillForm({ ...billForm, bill_attachment_url: url });
      setToast('Invoice file attached.');
    } catch {
      setToast('Could not upload attachment.');
    } finally {
      setUploadingAttachment(false);
      e.target.value = '';
    }
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billForm || !formLiveCalc) return;

    const cleanBillNo = billForm.vendor_bill_no.trim();
    if (!billForm.vendor_id) {
      setToast('Please select a Vendor.');
      return;
    }
    if (!cleanBillNo) {
      setToast('Vendor Bill Number is required.');
      return;
    }
    if (formLiveCalc.grossAmount <= 0 && formLiveCalc.netBillAmount <= 0) {
      setToast('Gross Bill Amount must be greater than zero.');
      return;
    }
    if (billForm.manual_net_override && !billForm.override_reason.trim()) {
      setToast('Override Reason is mandatory when overriding Net Bill Amount.');
      return;
    }
    const isEdit = Boolean(billForm.bill_id);
    if (isEdit && !billEditReason.trim()) {
      setToast('Reason for editing bill is required for audit trail.');
      return;
    }

    // Duplicate bill number prevention per vendor & academic session
    const dupBill = state.bills.find(
      (b) =>
        b.bill_id !== billForm.bill_id &&
        b.record_status !== 'Cancelled' &&
        b.vendor_id === billForm.vendor_id &&
        b.academic_year === billForm.academic_year &&
        b.vendor_bill_no.trim().toLowerCase() === cleanBillNo.toLowerCase()
    );
    if (dupBill) {
      setToast(
        `Duplicate Bill Number "${cleanBillNo}" already exists for this vendor in session ${billForm.academic_year}.`
      );
      return;
    }

    setSavingBill(true);
    try {
      const vendorObj = state.vendors.find((v) => v.vendor_id === billForm.vendor_id);
      const payload: BookPurchaseBill = {
        bill_id: billForm.bill_id || generateUuid(),
        internal_bill_no: billForm.internal_bill_no || `${isOther ? 'OB' : 'SB'}-${Date.now().toString().slice(-6)}`,
        vendor_bill_no: cleanBillNo,
        bill_date: billForm.bill_date,
        academic_year: billForm.academic_year || effectiveSession,
        vendor_id: billForm.vendor_id,
        vendor_name: vendorObj?.vendor_name || '',
        gross_amount: formLiveCalc.grossAmount,
        discount_percentage: formLiveCalc.discountPercentage,
        discount_amount: formLiveCalc.discountAmount,
        net_bill_amount: formLiveCalc.netBillAmount,
        manual_net_override: billForm.manual_net_override,
        manual_net_amount: billForm.manual_net_override ? formLiveCalc.netBillAmount : null,
        override_reason: billForm.manual_net_override ? billForm.override_reason.trim() : undefined,
        override_by: billForm.manual_net_override ? currentUserName : undefined,
        override_at: billForm.manual_net_override ? new Date().toISOString() : undefined,
        bill_attachment_url: billForm.bill_attachment_url || undefined,
        remarks: billForm.remarks.trim() || undefined,
        record_status: 'Active',
        created_by: billForm.created_by || currentUserName,
        created_at: billForm.created_at,
      };

      const res = await savePurchaseBillRecord(
        payload,
        state.bills,
        {
          vendors: state.vendors,
          payments: state.payments,
          returns: state.returns,
          creditAdjustments: state.creditAdjustments,
        },
        state.moduleKey
      );

      const logs = await appendAuditLog(
        {
          entity_type: 'purchase_bill',
          entity_id: payload.bill_id,
          action: isEdit ? 'UPDATE_PURCHASE_BILL' : 'CREATE_PURCHASE_BILL',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          reason: isEdit
            ? billEditReason.trim()
            : payload.manual_net_override
            ? `Manual Override: ${payload.override_reason}`
            : undefined,
          old_values: editingOriginalBill ? (editingOriginalBill as any) : null,
          new_values: payload as any,
        },
        state.auditLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        bills: res.list,
        auditLogs: logs,
      }));
      setBillForm(null);
      setEditingOriginalBill(null);
      setToast(
        res.syncedToSupabase
          ? `${isEdit ? 'Updated' : 'Saved'} Purchase Bill ${payload.vendor_bill_no}.`
          : `Saved Purchase Bill locally (${res.error || 'run DB migration'}).`
      );
    } finally {
      setSavingBill(false);
    }
  };

  const handleConfirmDeleteBill = async () => {
    if (!deleteBillTarget) return;
    setDeletingBill(true);
    try {
      const res = await deletePurchaseBillRecord(deleteBillTarget.bill_id, state);
      if (!res.ok || !res.bills) {
        setToast(res.error || `Failed to delete bill ${deleteBillTarget.bill_number}.`);
        return;
      }

      const logs = await appendAuditLog(
        {
          entity_type: 'purchase_bill',
          entity_id: deleteBillTarget.bill_id,
          action: 'DELETE_PURCHASE_BILL',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          old_values: deleteBillTarget.bill as any,
        },
        state.auditLogs,
        state.moduleKey
      );

      setState((prev) => ({
        ...prev,
        bills: res.bills!,
        payments: res.payments ?? prev.payments,
        returns: res.returns ?? prev.returns,
        creditAdjustments: res.creditAdjustments ?? prev.creditAdjustments,
        auditLogs: logs,
      }));
      setToast(`Deleted Purchase Bill ${deleteBillTarget.bill_number} from Supabase.`);
      setDeleteBillTarget(null);
    } finally {
      setDeletingBill(false);
    }
  };

  const handleExportBillsXlsx = async () => {
    const filePrefix = isOther ? 'Other_Purchase_Bills' : 'Books_Purchase_Bills';
    await exportToXlsx(`${filePrefix}_${academicYear || 'All'}.xlsx`, [
      {
        name: 'Purchase Bills',
        headers: [
          'SL No.',
          'Vendor Name',
          'Bill Date',
          'Bill Number',
          'Gross Bill',
          'Discount %',
          'Discount Amount',
          'Net Bill Amount',
          'Return Pcs',
          'Return Amount',
          'Total Payment',
          'Last Payment Date',
          'Payment Mode',
          'Bank Name',
          'Due Amount',
          'Status',
          'Remarks',
        ],
        rows: [
          ...filteredAndSorted.map((s, idx) => [
            idx + 1,
            s.vendor_name,
            formatDateIN(s.bill_date),
            s.bill_number,
            s.gross_amount,
            s.discount_percentage,
            s.discount_amount,
            s.net_bill_amount,
            s.return_pcs,
            s.return_amount,
            s.total_payment,
            s.last_payment_date ? formatDateIN(s.last_payment_date) : '—',
            s.payment_mode,
            s.bank_name,
            s.due_amount,
            s.status,
            s.remarks,
          ]),
          [
            '',
            'GRAND TOTAL',
            '',
            `${filteredAndSorted.length} Bills`,
            grandTotals.gross,
            '',
            grandTotals.discount,
            grandTotals.net,
            grandTotals.returnPcs,
            grandTotals.returnAmt,
            grandTotals.payment,
            '',
            '',
            '',
            grandTotals.due,
            '',
            '',
          ],
        ],
      },
    ]);
  };

  const handleExportBillsCsv = () => {
    const filePrefix = isOther ? 'Other_Purchase_Bills' : 'Books_Purchase_Bills';
    exportToCsv(
      `${filePrefix}_${academicYear || 'All'}.csv`,
      [
        'SL No.',
        'Vendor Name',
        'Bill Date',
        'Bill Number',
        'Gross Bill',
        'Discount %',
        'Discount Amount',
        'Net Bill Amount',
        'Return Pcs',
        'Return Amount',
        'Total Payment',
        'Last Payment Date',
        'Payment Mode',
        'Bank Name',
        'Due Amount',
        'Status',
        'Remarks',
      ],
      filteredAndSorted.map((s, idx) => [
        idx + 1,
        s.vendor_name,
        formatDateIN(s.bill_date),
        s.bill_number,
        s.gross_amount,
        s.discount_percentage,
        s.discount_amount,
        s.net_bill_amount,
        s.return_pcs,
        s.return_amount,
        s.total_payment,
        s.last_payment_date ? formatDateIN(s.last_payment_date) : '',
        s.payment_mode,
        s.bank_name,
        s.due_amount,
        s.status,
        s.remarks,
      ])
    );
  };

  const viewSummary = useMemo(
    () => billSummaries.find((s) => s.bill_id === viewBillId) || null,
    [billSummaries, viewBillId]
  );
  const paySummary = useMemo(
    () => billSummaries.find((s) => s.bill_id === payBillId) || null,
    [billSummaries, payBillId]
  );
  const returnSummary = useMemo(
    () => billSummaries.find((s) => s.bill_id === returnBillId) || null,
    [billSummaries, returnBillId]
  );

  const viewAuditHistory = useMemo(() => {
    if (!viewSummary) return [];
    const relIds = new Set<string>([
      viewSummary.bill_id,
      ...viewSummary.payments.map((p) => p.payment_id),
      ...viewSummary.returns.map((r) => r.return_id),
    ]);
    return state.auditLogs.filter((l) => relIds.has(l.entity_id));
  }, [viewSummary, state.auditLogs]);

  const renderBillRow = (s: ComputedBillSummary, slNo: number) => (
    <tr
      key={s.bill_id}
      className="border-b border-slate-100 text-[11px] hover:bg-slate-50/90"
    >
      <td className="px-2 py-2 font-mono text-slate-500">{slNo}</td>
      <td className="min-w-[140px] px-2 py-2 font-semibold text-slate-900">
        {s.vendor_name}
      </td>
      <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-700">
        {formatDateIN(s.bill_date)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 font-mono font-semibold text-slate-800">
        {s.bill_number}
        {s.manual_net_override && (
          <span
            title={`Manual Override: ${s.override_reason || ''}`}
            className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800"
          >
            OVR
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-800">
        {formatINR(s.gross_amount, true)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-600">
        {s.discount_percentage}%
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-emerald-700">
        {formatINR(s.discount_amount, true)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right font-bold tabular-nums text-slate-900">
        {formatINR(s.net_bill_amount, true)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-700">
        {s.return_pcs > 0 ? s.return_pcs : '—'}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-indigo-700">
        {s.return_amount > 0 ? formatINR(s.return_amount, true) : '—'}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-right font-semibold tabular-nums text-emerald-700">
        {formatINR(s.total_payment, true)}
      </td>
      <td className="whitespace-nowrap px-2 py-2 tabular-nums text-slate-600">
        {s.last_payment_date ? formatDateIN(s.last_payment_date) : '—'}
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-slate-700">{s.payment_mode}</td>
      <td className="max-w-[110px] truncate px-2 py-2 text-slate-600" title={s.bank_name}>
        {s.bank_name}
      </td>
      <td
        className={`whitespace-nowrap px-2 py-2 text-right font-extrabold tabular-nums ${
          s.due_amount < 0
            ? 'text-blue-700'
            : s.due_amount === 0
            ? 'text-emerald-700'
            : 'text-rose-700'
        }`}
      >
        {formatINR(s.due_amount, true)}
      </td>
      <td className="whitespace-nowrap px-2 py-2">
        <span
          className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(
            s.status
          )}`}
        >
          {s.status}
        </span>
      </td>
      <td className="max-w-[140px] truncate px-2 py-2 text-slate-500" title={s.remarks}>
        {s.remarks || '—'}
      </td>
      <td className="sticky right-0 whitespace-nowrap bg-white/95 px-2 py-2 text-right shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.12)]">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setViewBillId(s.bill_id)}
            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
            title="View Bill & History"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          {canEditFinance && (
            <>
              <button
                type="button"
                onClick={() => openEditBillModal(s)}
                className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                title="Edit Bill"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              {toPaise(s.due_amount) > 0 && (
                <button
                  type="button"
                  onClick={() => setPayBillId(s.bill_id)}
                  className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                  title="Add Installment Payment"
                >
                  <CreditCard className="h-3 w-3" /> Pay
                </button>
              )}
              <button
                type="button"
                onClick={() => setReturnBillId(s.bill_id)}
                className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-1 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                title={isOther ? 'Record Goods Return' : 'Record Book Return'}
              >
                <RotateCcw className="h-3 w-3" /> Return
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              onPrint({
                type: 'bill',
                summary: s,
                vendor: state.vendors.find((v) => v.vendor_id === s.vendor_id),
              })
            }
            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
            title="Print Bill Summary"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          {canEditFinance && (
            <button
              type="button"
              onClick={() => setDeleteBillTarget(s)}
              className="rounded border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
              title="Delete Purchase Bill"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );

  return (
    <div className="space-y-3">
      {/* Action & Filter Bar */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEditFinance && (
              <>
                <button
                  type="button"
                  onClick={openAddBillModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#143763]"
                >
                  <Plus className="h-4 w-4" /> + Add Purchase Bill
                </button>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                >
                  <Upload className="h-3.5 w-3.5" /> Bulk Import Sheet
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={groupByVendor}
                onChange={(e) => setGroupByVendor(e.target.checked)}
              />
              Group by Vendor
            </label>
            <button
              type="button"
              onClick={() => void handleExportBillsXlsx()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel
            </button>
            <button
              type="button"
              onClick={handleExportBillsCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 text-xs sm:grid-cols-3 lg:grid-cols-7">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill no, vendor, bank, remarks..."
              className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs"
            />
          </div>

          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="">All Vendors</option>
            {state.vendors.map((v) => (
              <option key={v.vendor_id} value={v.vendor_id}>
                {v.vendor_name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="ALL">All Status</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Credit">Credit</option>
          </select>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs"
          >
            <option value="ALL">All Modes</option>
            {PAYMENT_MODE_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            <option value="Multiple">Multiple</option>
          </select>

          <div className="flex items-center gap-1">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Bill Date From"
              className="h-8 w-full rounded-lg border border-slate-300 px-1.5 text-[11px]"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Bill Date To"
              className="h-8 w-full rounded-lg border border-slate-300 px-1.5 text-[11px]"
            />
          </div>

          <label className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2 text-[11px] font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={outstandingOnly}
              onChange={(e) => setOutstandingOnly(e.target.checked)}
            />
            Due &gt; 0 Only
          </label>
        </div>
      </div>

      {/* Excel-Style Purchase Bills Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="max-h-[68vh] overflow-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead className="sticky top-0 z-10 border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-700">
              <tr>
                <th className="px-2 py-2.5">SL No.</th>
                <th className="cursor-pointer px-2 py-2.5" onClick={() => handleSort('vendor_name')}>
                  <span className="inline-flex items-center gap-1">
                    Vendor Name <ArrowDownUp className="h-3 w-3 text-slate-400" />
                  </span>
                </th>
                <th className="cursor-pointer px-2 py-2.5" onClick={() => handleSort('bill_date')}>
                  <span className="inline-flex items-center gap-1">
                    Bill Date <ArrowDownUp className="h-3 w-3 text-slate-400" />
                  </span>
                </th>
                <th className="cursor-pointer px-2 py-2.5" onClick={() => handleSort('bill_number')}>
                  Bill Number
                </th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('gross_amount')}
                >
                  Gross Bill
                </th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('discount_percentage')}
                >
                  Discount %
                </th>
                <th className="px-2 py-2.5 text-right">Discount Amount</th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('net_bill_amount')}
                >
                  Net Bill Amount
                </th>
                <th className="px-2 py-2.5 text-right">Return Pcs</th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('return_amount')}
                >
                  Return Amount
                </th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('total_payment')}
                >
                  Total Payment
                </th>
                <th className="px-2 py-2.5">Last Payment Date</th>
                <th className="px-2 py-2.5">Payment Mode</th>
                <th className="px-2 py-2.5">Bank Name</th>
                <th
                  className="cursor-pointer px-2 py-2.5 text-right"
                  onClick={() => handleSort('due_amount')}
                >
                  Due Amount
                </th>
                <th className="cursor-pointer px-2 py-2.5" onClick={() => handleSort('status')}>
                  Status
                </th>
                <th className="px-2 py-2.5">Remarks</th>
                <th className="sticky right-0 bg-slate-100 px-2 py-2.5 text-right shadow-[-4px_0_8px_-6px_rgba(0,0,0,0.12)]">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={18} className="px-4 py-12 text-center text-xs text-slate-500">
                    No purchase bills found matching these filters. Click &ldquo;+ Add Purchase Bill&rdquo; or &ldquo;Bulk Import Sheet&rdquo;.
                  </td>
                </tr>
              ) : groupByVendor ? (
                groupedByVendor.map((grp) => {
                  let counter = 0;
                  return (
                    <React.Fragment key={grp.vendorId}>
                      <tr className="border-y border-slate-200 bg-slate-50 font-bold text-slate-800">
                        <td colSpan={18} className="px-3 py-1.5 text-xs">
                          {grp.vendorName} ({grp.rows.length} bill{grp.rows.length === 1 ? '' : 's'})
                        </td>
                      </tr>
                      {grp.rows.map((r) => {
                        counter += 1;
                        return renderBillRow(r, counter);
                      })}
                      <tr className="border-b-2 border-slate-300 bg-slate-50/70 text-[11px] font-bold text-slate-800">
                        <td colSpan={4} className="px-2 py-1.5 text-right">
                          Subtotal ({grp.vendorName}):
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatINR(grp.totals.gross, true)}
                        </td>
                        <td />
                        <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700">
                          {formatINR(grp.totals.discount, true)}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">
                          {formatINR(grp.totals.net, true)}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{grp.totals.returnPcs}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-indigo-700">
                          {formatINR(grp.totals.returnAmt, true)}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700">
                          {formatINR(grp.totals.payment, true)}
                        </td>
                        <td colSpan={3} />
                        <td className="px-2 py-1.5 text-right tabular-nums text-rose-700">
                          {formatINR(grp.totals.due, true)}
                        </td>
                        <td colSpan={3} />
                      </tr>
                    </React.Fragment>
                  );
                })
              ) : (
                paginatedRows.map((s, idx) =>
                  renderBillRow(s, (page - 1) * (pageSize > 0 ? pageSize : 0) + idx + 1)
                )
              )}
            </tbody>
            {filteredAndSorted.length > 0 && (
              <tfoot className="sticky bottom-0 z-10 border-t-2 border-slate-300 bg-slate-100 text-[11px] font-extrabold text-slate-900">
                <tr>
                  <td colSpan={4} className="px-2 py-2.5 text-right">
                    TOTAL ({filteredAndSorted.length} Bills):
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                    {formatINR(grandTotals.gross, true)}
                  </td>
                  <td />
                  <td className="whitespace-nowrap px-2 py-2.5 text-right text-emerald-700 tabular-nums">
                    {formatINR(grandTotals.discount, true)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                    {formatINR(grandTotals.net, true)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">
                    {grandTotals.returnPcs}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right text-indigo-700 tabular-nums">
                    {formatINR(grandTotals.returnAmt, true)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-right text-emerald-700 tabular-nums">
                    {formatINR(grandTotals.payment, true)}
                  </td>
                  <td colSpan={3} />
                  <td
                    className={`whitespace-nowrap px-2 py-2.5 text-right tabular-nums ${
                      grandTotals.due < 0 ? 'text-blue-700' : 'text-rose-700'
                    }`}
                  >
                    {formatINR(grandTotals.due, true)}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Pagination */}
        {!groupByVendor && filteredAndSorted.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={0}>All ({filteredAndSorted.length})</option>
              </select>
            </div>
            {pageSize > 0 && (
              <div className="flex items-center gap-2">
                <span>
                  Page <strong>{page}</strong> of <strong>{totalPages}</strong>
                </span>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Purchase Bill Modal */}
      {billForm && formLiveCalc && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setBillForm(null)}
        >
          <form
            onSubmit={(e) => void handleSaveBill(e)}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {billForm.bill_id ? `Edit Purchase Bill (${billForm.vendor_bill_no})` : 'Add Purchase Bill'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Direct bill-wise entry · Session {billForm.academic_year}
                </p>
              </div>
              <button type="button" onClick={() => setBillForm(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Vendor Name *</span>
                <select
                  required
                  value={billForm.vendor_id}
                  onChange={(e) => {
                    const v = state.vendors.find((x) => x.vendor_id === e.target.value);
                    setBillForm({
                      ...billForm,
                      vendor_id: e.target.value,
                      discount_percentage:
                        !billForm.bill_id && v
                          ? String(v.default_discount_pct)
                          : billForm.discount_percentage,
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="">Select Vendor from Master...</option>
                  {state.vendors.map((v) => (
                    <option key={v.vendor_id} value={v.vendor_id}>
                      {v.vendor_name} (Default Disc: {v.default_discount_pct}%) {!v.is_active ? '[Inactive]' : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Bill Date *</span>
                <input
                  type="date"
                  required
                  value={billForm.bill_date}
                  onChange={(e) => setBillForm({ ...billForm, bill_date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Bill Number *</span>
                <input
                  required
                  value={billForm.vendor_bill_no}
                  onChange={(e) => setBillForm({ ...billForm, vendor_bill_no: e.target.value })}
                  placeholder="e.g., INV-2026-104"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Gross Bill Amount (₹) *</span>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={billForm.gross_amount}
                  onChange={(e) => setBillForm({ ...billForm, gross_amount: e.target.value })}
                  placeholder="0.00"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold tabular-nums"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Bill Discount % (Editable per bill)</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={billForm.discount_percentage}
                  onChange={(e) => setBillForm({ ...billForm, discount_percentage: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-semibold tabular-nums"
                />
              </label>

              {/* Live Calculation Summary Box */}
              <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
                <div>
                  <div className="text-[11px] text-slate-500">Discount Amount</div>
                  <div className="mt-0.5 font-bold text-emerald-700 tabular-nums">
                    {formatINR(formLiveCalc.discountAmount, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Calculated Net Bill</div>
                  <div className="mt-0.5 font-bold text-slate-900 tabular-nums">
                    {formatINR(formLiveCalc.calculatedNetAmount, true)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Final Net Payable</div>
                  <div className="mt-0.5 font-extrabold text-[#0b213d] tabular-nums">
                    {formatINR(formLiveCalc.netBillAmount, true)}
                  </div>
                </div>
              </div>

              {/* Manual Net Override */}
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 sm:col-span-2">
                <label className="flex items-center gap-2 font-bold text-slate-800">
                  <input
                    type="checkbox"
                    disabled={!canAuthorizeOverride}
                    checked={billForm.manual_net_override}
                    onChange={(e) =>
                      setBillForm({
                        ...billForm,
                        manual_net_override: e.target.checked,
                        manual_net_amount: e.target.checked
                          ? String(formLiveCalc.calculatedNetAmount)
                          : '',
                      })
                    }
                  />
                  Authorized Manual Net Bill Amount Override
                </label>
                {!canAuthorizeOverride && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Requires Admin / Principal / Finance role.
                  </p>
                )}
                {billForm.manual_net_override && (
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block">
                      <span className="font-semibold text-slate-700">Override Net Amount (₹) *</span>
                      <input
                        type="number"
                        required
                        min="0"
                        step="0.01"
                        value={billForm.manual_net_amount}
                        onChange={(e) =>
                          setBillForm({ ...billForm, manual_net_amount: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-bold tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="font-semibold text-slate-700">Override Reason *</span>
                      <input
                        required
                        value={billForm.override_reason}
                        onChange={(e) =>
                          setBillForm({ ...billForm, override_reason: e.target.value })
                        }
                        placeholder="e.g., Freight/rounding difference on vendor invoice"
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5"
                      />
                    </label>
                  </div>
                )}
              </div>

              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Remarks</span>
                <input
                  value={billForm.remarks}
                  onChange={(e) => setBillForm({ ...billForm, remarks: e.target.value })}
                  placeholder={
                    isOther
                      ? 'Optional note (e.g., Exercise Books / Stationery)'
                      : 'Optional note (e.g., Nursery–Class VIII Textbooks)'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <div className="sm:col-span-2">
                <span className="font-semibold text-slate-700">Bill Invoice Attachment (Optional)</span>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
                    <Paperclip className="h-3.5 w-3.5" />
                    {uploadingAttachment ? 'Uploading...' : 'Attach Invoice Scan/PDF'}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => void handleUploadBillFile(e)}
                      className="hidden"
                    />
                  </label>
                  {billForm.bill_attachment_url && (
                    <a
                      href={billForm.bill_attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-blue-600 underline"
                    >
                      View Attached Bill
                    </a>
                  )}
                </div>
              </div>

              {billForm.bill_id && (
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-rose-700">Reason for Editing Bill *</span>
                  <input
                    required
                    value={billEditReason}
                    onChange={(e) => setBillEditReason(e.target.value)}
                    placeholder="Mandatory audit reason when editing a saved bill"
                    className="mt-1 w-full rounded-lg border border-rose-300 px-3 py-2"
                  />
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
              <button
                type="button"
                onClick={() => setBillForm(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingBill || uploadingAttachment}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 font-bold text-white hover:bg-[#143763] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {savingBill ? 'Saving...' : billForm.bill_id ? 'Update Purchase Bill' : 'Save Purchase Bill'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Bill Detail Modal */}
      {viewSummary && (
        <div
          className="fixed inset-0 z-[125] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setViewBillId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {viewSummary.vendor_name} · Bill <span className="font-mono">{viewSummary.bill_number}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Date: {formatDateIN(viewSummary.bill_date)} · Session: {viewSummary.academic_year} · Status:{' '}
                  <strong>{viewSummary.status}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setViewBillId(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-6">
                <div>
                  <div className="text-slate-500">Gross Bill</div>
                  <div className="font-bold tabular-nums">{formatINR(viewSummary.gross_amount, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Discount ({viewSummary.discount_percentage}%)</div>
                  <div className="font-bold text-emerald-700 tabular-nums">
                    -{formatINR(viewSummary.discount_amount, true)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Net Bill</div>
                  <div className="font-bold tabular-nums">{formatINR(viewSummary.net_bill_amount, true)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Approved Returns</div>
                  <div className="font-bold text-indigo-700 tabular-nums">
                    -{formatINR(viewSummary.return_amount, true)} ({viewSummary.return_pcs} pcs)
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Paid</div>
                  <div className="font-bold text-emerald-700 tabular-nums">
                    {formatINR(viewSummary.total_payment, true)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Due / Credit</div>
                  <div className="font-extrabold text-rose-700 tabular-nums">
                    {formatINR(viewSummary.due_amount, true)}
                  </div>
                </div>
              </div>

              {viewSummary.manual_net_override && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <strong>Manual Net Override:</strong> {viewSummary.override_reason} (by{' '}
                  {viewSummary.bill.override_by || 'Authorized User'})
                </div>
              )}

              {viewSummary.bill.bill_attachment_url && (
                <div>
                  <a
                    href={viewSummary.bill.bill_attachment_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-600 underline"
                  >
                    <Paperclip className="h-3.5 w-3.5" /> Open Attached Invoice Document
                  </a>
                </div>
              )}

              {/* Installments */}
              <div>
                <h4 className="mb-1.5 font-bold text-slate-800">
                  Payment Installments ({viewSummary.payments.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-2.5 py-2">Inst #</th>
                        <th className="px-2.5 py-2">Date</th>
                        <th className="px-2.5 py-2">Mode</th>
                        <th className="px-2.5 py-2">Bank</th>
                        <th className="px-2.5 py-2">UTR / Ref</th>
                        <th className="px-2.5 py-2">Status</th>
                        <th className="px-2.5 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewSummary.payments.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-3 py-3 text-center text-slate-500">
                            No installments recorded.
                          </td>
                        </tr>
                      ) : (
                        viewSummary.payments.map((p) => (
                          <tr key={p.payment_id} className="border-b border-slate-100">
                            <td className="px-2.5 py-1.5 font-mono">#{p.installment_no}</td>
                            <td className="px-2.5 py-1.5 tabular-nums">{formatDateIN(p.payment_date)}</td>
                            <td className="px-2.5 py-1.5">{p.payment_mode}</td>
                            <td className="px-2.5 py-1.5">{p.bank_name || '—'}</td>
                            <td className="px-2.5 py-1.5 font-mono">{p.reference_no || '—'}</td>
                            <td className="px-2.5 py-1.5">{p.status}</td>
                            <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">
                              {formatINR(p.payment_amount, true)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Returns */}
              {viewSummary.returns.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-bold text-slate-800">
                    {isOther ? 'Goods Returns' : 'Book Returns'} ({viewSummary.returns.length})
                  </h4>
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-[11px]">
                      <thead className="border-b border-slate-200 bg-slate-50">
                        <tr>
                          <th className="px-2.5 py-2">Return Date</th>
                          <th className="px-2.5 py-2">Credit Note</th>
                          <th className="px-2.5 py-2 text-right">Qty</th>
                          <th className="px-2.5 py-2">Reason</th>
                          <th className="px-2.5 py-2">Approval</th>
                          <th className="px-2.5 py-2 text-right">Credit Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewSummary.returns.map((r) => (
                          <tr key={r.return_id} className="border-b border-slate-100">
                            <td className="px-2.5 py-1.5 tabular-nums">{formatDateIN(r.return_date)}</td>
                            <td className="px-2.5 py-1.5 font-mono">{r.credit_note_number || '—'}</td>
                            <td className="px-2.5 py-1.5 text-right tabular-nums">{r.return_quantity}</td>
                            <td className="px-2.5 py-1.5">{r.return_reason || '—'}</td>
                            <td className="px-2.5 py-1.5 font-semibold">{r.approval_status}</td>
                            <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">
                              {formatINR(r.return_credit_amount, true)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Audit Trail */}
              {viewAuditHistory.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-bold text-slate-800">Audit Trail</h4>
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px]">
                    {viewAuditHistory.map((log) => (
                      <div key={log.audit_id} className="flex flex-wrap justify-between gap-2 border-b border-slate-200/70 pb-1 last:border-0">
                        <span>
                          <strong>{log.action}</strong> by {log.performed_by || 'System'}
                          {log.reason ? ` — "${log.reason}"` : ''}
                        </span>
                        <span className="font-mono text-slate-500">
                          {log.created_at ? log.created_at.slice(0, 16).replace('T', ' ') : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs">
              <button
                type="button"
                onClick={() =>
                  onPrint({
                    type: 'bill',
                    summary: viewSummary,
                    vendor: state.vendors.find((v) => v.vendor_id === viewSummary.vendor_id),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 font-semibold text-slate-700"
              >
                <Printer className="h-3.5 w-3.5" /> Print Summary
              </button>
              <button
                type="button"
                onClick={() => setViewBillId(null)}
                className="rounded-lg bg-[#0b213d] px-4 py-1.5 font-bold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Pay Modal */}
      <AddPaymentModal
        billSummary={paySummary}
        state={state}
        setState={setState}
        canAuthorizeOverride={canAuthorizeOverride}
        currentUserName={currentUserName}
        currentUserRole={currentUserRole}
        onClose={() => setPayBillId(null)}
        setToast={setToast}
      />

      {/* Quick Return Modal */}
      <AddReturnModal
        billSummary={returnSummary}
        state={state}
        setState={setState}
        canAuthorizeOverride={canAuthorizeOverride}
        currentUserName={currentUserName}
        currentUserRole={currentUserRole}
        onClose={() => setReturnBillId(null)}
        setToast={setToast}
      />

      {/* Bulk Import Modal */}
      <BulkImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        state={state}
        setState={setState}
        academicYear={academicYear}
        currentUserName={currentUserName}
        currentUserRole={currentUserRole}
        setToast={setToast}
      />

      {/* Delete Purchase Bill Confirmation Modal */}
      {deleteBillTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !deletingBill && setDeleteBillTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-rose-700">Delete Purchase Bill Permanently?</h3>
            <p className="mt-1.5 text-slate-600">
              Bill <strong>{deleteBillTarget.bill_number}</strong> ({deleteBillTarget.vendor_name},{' '}
              {formatINR(deleteBillTarget.net_bill_amount, true)}) will be permanently deleted from Supabase.
            </p>
            {(deleteBillTarget.payments.length > 0 || deleteBillTarget.returns.length > 0) && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                This bill also has {deleteBillTarget.payments.length} payment installment(s) and{' '}
                {deleteBillTarget.returns.length} {isOther ? 'goods return(s)' : 'book return(s)'}, which will also be removed.
              </div>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingBill}
                onClick={() => setDeleteBillTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingBill}
                onClick={() => void handleConfirmDeleteBill()}
                className="rounded-lg bg-rose-600 px-4 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingBill ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
