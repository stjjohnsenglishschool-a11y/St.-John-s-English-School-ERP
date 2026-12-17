import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Database,
  Download,
  Edit3,
  FileText,
  FolderPlus,
  LayoutDashboard,
  ListChecks,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import { formatDateIN, formatINR, todayISO } from '../../lib/booksVendorEngine';
import {
  deleteExpenseCategoryItem,
  deleteSchoolExpense,
  deriveAcademicYearFromDate,
  ExpenseCategoryItem,
  generateExpenseVoucherNo,
  loadExpenseCategories,
  loadSchoolExpenses,
  saveExpenseCategory,
  saveSchoolExpense,
  SchoolExpenseRow,
  SUPABASE_EXPENSE_CATEGORY_SQL,
  toggleExpenseCategoryStatus,
} from '../../lib/expenseCategories';
import {
  fetchCollectionData,
  logActivity,
  uploadToSupabaseStorage,
} from '../../lib/supabase';
import { ACADEMIC_MONTHS } from '../fee-collection/constants';
import { downloadCsvFile } from '../reports/reportExports';

type ExpenseTab = 'overview' | 'register' | 'category_ledger' | 'categories';

interface ExpenseStudioProps {
  setToast: (msg: string) => void;
  currentUser?: {
    user_name?: string;
    user_full_name?: string;
    role?: string;
  } | null;
  onNavigate?: (modKey: string) => void;
}

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'NEFT', 'RTGS', 'Cheque', 'Card', 'Other'];
const EXPENSE_STATUSES = ['paid', 'approved', 'pending', 'draft', 'rejected'];

function resolveMonthName(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  if (!clean) return '';
  const dt = new Date(clean.length === 10 ? `${clean}T00:00:00` : clean);
  if (isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-US', { month: 'long' });
}

function formatStatusLabel(st: string): string {
  const s = (st || 'approved').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function getStatusColors(st: string): { color: string; bg: string; border: string } {
  const s = (st || '').toLowerCase();
  if (s === 'paid' || s === 'approved') {
    return { color: '#15803d', bg: '#f0fdf4', border: '#bbf7d0' };
  }
  if (s === 'pending' || s === 'draft') {
    return { color: '#b45309', bg: '#fffbeb', border: '#fde68a' };
  }
  if (s === 'rejected') {
    return { color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' };
  }
  return { color: '#334155', bg: '#f8fafc', border: '#e2e8f0' };
}

export default function ExpenseStudio({ setToast, currentUser }: ExpenseStudioProps) {
  const [activeTab, setActiveTab] = useState<ExpenseTab>('overview');
  const [loading, setLoading] = useState(true);
  const [expenses, setExpenses] = useState<SchoolExpenseRow[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>([]);
  const [catTableExists, setCatTableExists] = useState<boolean>(true);
  const [vendors, setVendors] = useState<Array<{ vendor_id: string; vendor_name: string }>>([]);

  // Shared top filters
  const [session, setSession] = useState<string>(getCurrentAcademicYear());
  const [monthFilter, setMonthFilter] = useState<string>('ALL');

  // Register filters
  const [searchQuery, setSearchQuery] = useState('');
  const [regCategory, setRegCategory] = useState('ALL');
  const [regSubcategory, setRegSubcategory] = useState('ALL');
  const [regStatus, setRegStatus] = useState('ALL');
  const [regMode, setRegMode] = useState('ALL');

  // Category-wise Ledger filters
  const [ledgerCategory, setLedgerCategory] = useState<string>('ALL');
  const [ledgerSubcategory, setLedgerSubcategory] = useState<string>('ALL');
  const [ledgerDateFrom, setLedgerDateFrom] = useState<string>('');
  const [ledgerDateTo, setLedgerDateTo] = useState<string>('');
  const [ledgerOnlyApproved, setLedgerOnlyApproved] = useState<boolean>(false);

  // Category Manager filters
  const [catSearch, setCatSearch] = useState('');
  const [catParentFilter, setCatParentFilter] = useState('ALL');
  const [showInactiveCats, setShowInactiveCats] = useState(false);

  // Modals
  const [expenseModal, setExpenseModal] = useState<{
    mode: 'create' | 'edit';
    row?: SchoolExpenseRow;
  } | null>(null);
  const [categoryModal, setCategoryModal] = useState<{
    mode: 'create' | 'edit';
    item?: ExpenseCategoryItem;
    presetParent?: string;
    onCreated?: (item: ExpenseCategoryItem) => void;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolExpenseRow | null>(null);
  const [deleteCatTarget, setDeleteCatTarget] = useState<ExpenseCategoryItem | null>(null);
  const [voucherModalRow, setVoucherModalRow] = useState<SchoolExpenseRow | null>(null);
  const [ledgerPrintOpen, setLedgerPrintOpen] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  const currentUserName =
    currentUser?.user_full_name || currentUser?.user_name || 'Accounts';

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [expRows, vendorRows] = await Promise.all([
        loadSchoolExpenses(),
        fetchCollectionData('vendor_master').catch(() => []),
      ]);
      const catResult = await loadExpenseCategories(expRows);
      setExpenses(expRows);
      setCategories(catResult.items);
      setCatTableExists(catResult.tableExists);
      setVendors(
        (Array.isArray(vendorRows) ? vendorRows : [])
          .filter((v: any) => v.vendor_name && v.is_active !== false)
          .map((v: any) => ({
            vendor_id: String(v.vendor_id || ''),
            vendor_name: String(v.vendor_name || ''),
          }))
      );
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to load expenses data');
    } finally {
      setLoading(false);
    }
  }, [setToast]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Distinct active parent categories + subcategory mapping
  const categoryTree = useMemo(() => {
    const map = new Map<string, ExpenseCategoryItem[]>();
    for (const c of categories) {
      const list = map.get(c.category_name) || [];
      list.push(c);
      map.set(c.category_name, list);
    }
    return map;
  }, [categories]);

  const activeCategoryNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of categories) {
      if (c.is_active) names.add(c.category_name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [categories]);

  const allCategoryNames = useMemo(
    () => Array.from(categoryTree.keys() as Iterable<string>).sort((a, b) => a.localeCompare(b)),
    [categoryTree]
  );

  // Expenses scoped to Session & Month filters
  const scopedExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (session !== 'ALL' && e.academic_year !== session) return false;
      if (monthFilter !== 'ALL' && resolveMonthName(e.expense_date) !== monthFilter) return false;
      return true;
    });
  }, [expenses, session, monthFilter]);

  // Overview KPIs & Category Breakdown
  const overviewStats = useMemo(() => {
    let totalAmount = 0;
    let settledAmount = 0;
    let pendingAmount = 0;
    let settledCount = 0;
    let pendingCount = 0;

    const byCategory = new Map<
      string,
      { category: string; count: number; settled: number; pending: number; total: number }
    >();
    const bySubcategory = new Map<
      string,
      { category: string; subcategory: string; count: number; total: number }
    >();
    const byMode = new Map<string, { mode: string; count: number; total: number }>();

    for (const e of scopedExpenses) {
      const amt = Number(e.amount || 0);
      const st = (e.status || '').toLowerCase();
      if (st === 'rejected') continue;

      totalAmount += amt;
      const isPending = st === 'pending' || st === 'draft';
      if (isPending) {
        pendingAmount += amt;
        pendingCount++;
      } else {
        settledAmount += amt;
        settledCount++;
      }

      const catKey = e.expense_category || 'Miscellaneous & Contingency';
      const catEntry = byCategory.get(catKey) || {
        category: catKey,
        count: 0,
        settled: 0,
        pending: 0,
        total: 0,
      };
      catEntry.count += 1;
      catEntry.total += amt;
      if (isPending) catEntry.pending += amt;
      else catEntry.settled += amt;
      byCategory.set(catKey, catEntry);

      const subName = e.expense_subcategory || 'General';
      const subKey = `${catKey}||${subName}`;
      const subEntry = bySubcategory.get(subKey) || {
        category: catKey,
        subcategory: subName,
        count: 0,
        total: 0,
      };
      subEntry.count += 1;
      subEntry.total += amt;
      bySubcategory.set(subKey, subEntry);

      const modeKey = e.payment_mode || 'Cash';
      const modeEntry = byMode.get(modeKey) || { mode: modeKey, count: 0, total: 0 };
      modeEntry.count += 1;
      modeEntry.total += amt;
      byMode.set(modeKey, modeEntry);
    }

    return {
      totalAmount,
      settledAmount,
      pendingAmount,
      settledCount,
      pendingCount,
      entryCount: scopedExpenses.filter((e) => e.status !== 'rejected').length,
      categoryRows: Array.from(byCategory.values()).sort((a, b) => b.total - a.total),
      subcategoryRows: Array.from(bySubcategory.values()).sort((a, b) => b.total - a.total),
      modeRows: Array.from(byMode.values()).sort((a, b) => b.total - a.total),
    };
  }, [scopedExpenses]);

  // Register Filtered Rows
  const registerSubcategories = useMemo(() => {
    if (regCategory === 'ALL') return [];
    const list = categoryTree.get(regCategory) || [];
    return Array.from(new Set(list.map((c) => c.subcategory_name))).sort();
  }, [regCategory, categoryTree]);

  const registerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedExpenses.filter((e) => {
      if (regCategory !== 'ALL' && e.expense_category !== regCategory) return false;
      if (regSubcategory !== 'ALL' && e.expense_subcategory !== regSubcategory) return false;
      if (regStatus !== 'ALL' && e.status !== regStatus) return false;
      if (regMode !== 'ALL' && e.payment_mode !== regMode) return false;
      if (!q) return true;
      return (
        e.voucher_no.toLowerCase().includes(q) ||
        e.expense_category.toLowerCase().includes(q) ||
        e.expense_subcategory.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.vendor_name.toLowerCase().includes(q) ||
        e.paid_to.toLowerCase().includes(q) ||
        e.bill_no.toLowerCase().includes(q)
      );
    });
  }, [scopedExpenses, regCategory, regSubcategory, regStatus, regMode, searchQuery]);

  const registerTotal = useMemo(
    () => registerRows.reduce((s, r) => s + (r.status === 'rejected' ? 0 : Number(r.amount || 0)), 0),
    [registerRows]
  );

  // Category-wise Ledger Rows (Chronological with running total!)
  const ledgerAvailableSubcategories = useMemo(() => {
    if (ledgerCategory === 'ALL') return [];
    const fromMaster = (categoryTree.get(ledgerCategory) || []).map((c) => c.subcategory_name);
    const fromData = expenses
      .filter((e) => e.expense_category === ledgerCategory)
      .map((e) => e.expense_subcategory || 'General');
    return Array.from(new Set([...fromMaster, ...fromData])).sort();
  }, [ledgerCategory, categoryTree, expenses]);

  const ledgerFiltered = useMemo(() => {
    const filtered = expenses.filter((e) => {
      if (session !== 'ALL' && e.academic_year !== session) return false;
      if (ledgerCategory !== 'ALL' && e.expense_category !== ledgerCategory) return false;
      if (ledgerSubcategory !== 'ALL' && (e.expense_subcategory || 'General') !== ledgerSubcategory) {
        return false;
      }
      if (ledgerDateFrom && e.expense_date < ledgerDateFrom) return false;
      if (ledgerDateTo && e.expense_date > ledgerDateTo) return false;
      if (ledgerOnlyApproved) {
        if (!['paid', 'approved'].includes((e.status || '').toLowerCase())) return false;
      } else if ((e.status || '').toLowerCase() === 'rejected') {
        return false;
      }
      return true;
    });
    // Sort chronological (oldest -> newest) for true accounting ledger running balance
    return [...filtered].sort(
      (a, b) =>
        (a.expense_date || '').localeCompare(b.expense_date || '') ||
        (a.created_at || '').localeCompare(b.created_at || '')
    );
  }, [expenses, session, ledgerCategory, ledgerSubcategory, ledgerDateFrom, ledgerDateTo, ledgerOnlyApproved]);

  const ledgerWithRunningBalance = useMemo(() => {
    let running = 0;
    return ledgerFiltered.map((e) => {
      const amt = Number(e.amount || 0);
      running += amt;
      return { ...e, runningTotal: running };
    });
  }, [ledgerFiltered]);

  const ledgerStats = useMemo(() => {
    const total = ledgerFiltered.reduce((s, e) => s + Number(e.amount || 0), 0);
    const settled = ledgerFiltered
      .filter((e) => ['paid', 'approved'].includes((e.status || '').toLowerCase()))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const pending = ledgerFiltered
      .filter((e) => ['pending', 'draft'].includes((e.status || '').toLowerCase()))
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const maxItem = ledgerFiltered.reduce(
      (max, e) => Math.max(max, Number(e.amount || 0)),
      0
    );

    // Group breakdown inside the ledger (by Subcategory if a single Category is selected, or by Category if ALL)
    const groupMap = new Map<string, { name: string; count: number; total: number }>();
    for (const e of ledgerFiltered) {
      const key = ledgerCategory === 'ALL' ? e.expense_category : e.expense_subcategory || 'General';
      const entry = groupMap.get(key) || { name: key, count: 0, total: 0 };
      entry.count += 1;
      entry.total += Number(e.amount || 0);
      groupMap.set(key, entry);
    }

    return {
      count: ledgerFiltered.length,
      total,
      settled,
      pending,
      average: ledgerFiltered.length > 0 ? total / ledgerFiltered.length : 0,
      maxItem,
      breakdown: Array.from(groupMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [ledgerFiltered, ledgerCategory]);

  // Usage counts per Category & Subcategory for Category Master tab
  const categoryUsageMap = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const e of expenses) {
      if ((e.status || '').toLowerCase() === 'rejected') continue;
      const k = `${e.expense_category.trim().toLowerCase()}||${(e.expense_subcategory || 'General').trim().toLowerCase()}`;
      const cur = map.get(k) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(e.amount || 0);
      map.set(k, cur);
    }
    return map;
  }, [expenses]);

  const filteredCategoriesMaster = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return categories.filter((c) => {
      if (!showInactiveCats && !c.is_active) return false;
      if (catParentFilter !== 'ALL' && c.category_name !== catParentFilter) return false;
      if (!q) return true;
      return (
        c.category_name.toLowerCase().includes(q) ||
        c.subcategory_name.toLowerCase().includes(q) ||
        c.category_code.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [categories, showInactiveCats, catParentFilter, catSearch]);

  const openCategoryLedger = (categoryName: string, subcategoryName = 'ALL') => {
    setLedgerCategory(categoryName);
    setLedgerSubcategory(subcategoryName);
    setActiveTab('category_ledger');
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const res = await deleteSchoolExpense(target);
    if (!res.success) {
      setToast(res.error || 'Failed to delete expense from database');
      return;
    }
    await logActivity({
      action: `Deleted expense ${target.voucher_no || target.expense_category} (${formatINR(target.amount)})`,
      module: 'expense_master',
    });
    setDeleteTarget(null);
    setToast('Expense entry deleted from Supabase');
    await refreshAll();
  };

  const handleExportRegisterCsv = () => {
    downloadCsvFile(
      `School_Expenses_Register_${session}_${monthFilter}.csv`,
      [
        'SL No',
        'Date',
        'Voucher No',
        'Academic Session',
        'Category',
        'Subcategory',
        'Description',
        'Paid To / Vendor',
        'Bill No',
        'Payment Mode',
        'Amount (INR)',
        'Status',
        'Approved By',
      ],
      registerRows.map((r, i) => [
        i + 1,
        r.expense_date,
        r.voucher_no || r.expense_id,
        r.academic_year,
        r.expense_category,
        r.expense_subcategory,
        r.description,
        r.paid_to || r.vendor_name,
        r.bill_no,
        r.payment_mode,
        r.amount,
        r.status,
        r.approved_by,
      ])
    );
    setToast('Expenses register exported as CSV');
  };

  const handleExportLedgerCsv = () => {
    const titleSlug =
      ledgerCategory === 'ALL'
        ? 'All_Categories'
        : ledgerCategory.replace(/[^a-zA-Z0-9]+/g, '_');
    downloadCsvFile(
      `Category_Ledger_${titleSlug}_${session}.csv`,
      [
        'SL No',
        'Date',
        'Voucher No',
        'Category',
        'Subcategory',
        'Description',
        'Paid To / Vendor',
        'Bill No',
        'Mode',
        'Status',
        'Amount (INR)',
        'Running Total (INR)',
      ],
      ledgerWithRunningBalance.map((r, i) => [
        i + 1,
        r.expense_date,
        r.voucher_no || r.expense_id,
        r.expense_category,
        r.expense_subcategory,
        r.description,
        r.paid_to || r.vendor_name,
        r.bill_no,
        r.payment_mode,
        r.status,
        r.amount,
        r.runningTotal,
      ])
    );
    setToast('Category-wise ledger exported as CSV');
  };

  return (
    <div className="module-view space-y-5">
      {/* Header */}
      <div className="module-hero no-print">
        <div className="hero-left">
          <div className="hero-title-row">
            <h1>School Expenses &amp; Category Ledger</h1>
            <span className="count-badge">{scopedExpenses.length} Entries</span>
          </div>
          <p>
            Categorized school expenditure with Categories, Subcategories, Voucher Register, and printable Category-wise Ledgers
          </p>
        </div>

        <div className="hero-actions" style={{ flexWrap: 'wrap' }}>
          <select
            value={session}
            onChange={(e) => setSession(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
            aria-label="Filter by academic session"
          >
            <option value="ALL">All Academic Sessions</option>
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                Session {yr}
              </option>
            ))}
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
            aria-label="Filter by month"
          >
            <option value="ALL">All 12 Months</option>
            {ACADEMIC_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn-secondary whitespace-nowrap shrink-0"
            onClick={() => setCategoryModal({ mode: 'create' })}
          >
            <FolderPlus size={15} /> Add Category
          </button>

          <button
            type="button"
            className="btn-primary whitespace-nowrap shrink-0"
            onClick={() => setExpenseModal({ mode: 'create' })}
          >
            <Plus size={15} /> Record Expense
          </button>

          <button
            type="button"
            className="btn-secondary whitespace-nowrap shrink-0"
            onClick={() => setSqlModalOpen(true)}
            title="View optional Supabase SQL for Category Master table"
          >
            <Database size={15} /> DB SQL
          </button>

          <button
            type="button"
            className="btn-secondary whitespace-nowrap shrink-0"
            onClick={refreshAll}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 no-print">
        {(
          [
            ['overview', 'Overview', LayoutDashboard],
            ['register', 'Expense Register', ListChecks],
            ['category_ledger', 'Category-wise Ledger', BookOpen],
            ['categories', 'Categories & Subcategories', FolderPlus],
          ] as const
        ).map(([tabId, tabLabel, Icon]) => {
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#0f3661] text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon size={15} />
              <span>{tabLabel}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Total School Expenditure</div>
              <div className="mt-1 text-2xl font-extrabold text-slate-900 tabular-nums">
                {loading ? '—' : formatINR(overviewStats.totalAmount)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overviewStats.entryCount} vouchers · {session === 'ALL' ? 'All Sessions' : session}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Paid &amp; Approved Spend</div>
              <div className="mt-1 text-2xl font-extrabold text-emerald-700 tabular-nums">
                {loading ? '—' : formatINR(overviewStats.settledAmount)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overviewStats.settledCount} cleared vouchers
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Pending Approval</div>
              <div className="mt-1 text-2xl font-extrabold text-amber-700 tabular-nums">
                {loading ? '—' : formatINR(overviewStats.pendingAmount)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overviewStats.pendingCount} pending or draft
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-semibold text-slate-500">Active Categories &amp; Heads</div>
              <div className="mt-1 text-2xl font-extrabold text-[#0f3661] tabular-nums">
                {activeCategoryNames.length} Categories
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {categories.filter((c) => c.is_active).length} active subcategories
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Category-wise Spend Summary */}
            <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 m-0">
                    Category-Wise Expenditure Summary
                  </h2>
                  <p className="text-xs text-slate-500 m-0">
                    Click any category row to open its full chronological ledger
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCategoryLedger('ALL')}
                  className="text-xs font-bold text-[#0f3661] hover:underline whitespace-nowrap shrink-0"
                >
                  Open Full Ledger
                </button>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Expense Category</th>
                      <th style={{ textAlign: 'right' }}>Entries</th>
                      <th style={{ textAlign: 'right' }}>Paid / Approved</th>
                      <th style={{ textAlign: 'right' }}>Pending</th>
                      <th style={{ textAlign: 'right' }}>Total Spend</th>
                      <th>Share</th>
                      <th>Ledger</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overviewStats.categoryRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-8 text-slate-500">
                          No expenses recorded for this selection yet. Click <b>+ Record Expense</b> to add your first school voucher.
                        </td>
                      </tr>
                    ) : (
                      overviewStats.categoryRows.map((row) => {
                        const share =
                          overviewStats.totalAmount > 0
                            ? Math.round((row.total / overviewStats.totalAmount) * 100)
                            : 0;
                        return (
                          <tr
                            key={row.category}
                            className="cursor-pointer hover:bg-slate-50"
                            onClick={() => openCategoryLedger(row.category)}
                          >
                            <td className="font-bold text-slate-900">{row.category}</td>
                            <td className="text-right tabular-nums">{row.count}</td>
                            <td className="text-right tabular-nums text-emerald-700 font-semibold">
                              {formatINR(row.settled)}
                            </td>
                            <td className="text-right tabular-nums text-amber-700">
                              {formatINR(row.pending)}
                            </td>
                            <td className="text-right tabular-nums font-extrabold text-slate-900">
                              {formatINR(row.total)}
                            </td>
                            <td style={{ minWidth: '100px' }}>
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className="h-full bg-[#0f3661]"
                                    style={{ width: `${Math.max(4, share)}%` }}
                                  />
                                </div>
                                <span className="text-xs tabular-nums text-slate-600">{share}%</span>
                              </div>
                            </td>
                            <td>
                              <span className="text-xs font-bold text-blue-700">View Ledger</span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Column: Top Subcategories & Payment Modes */}
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h2 className="text-sm font-extrabold text-slate-900 m-0">
                    Top Subcategories
                  </h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {overviewStats.subcategoryRows.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No subcategory activity yet.
                    </div>
                  ) : (
                    overviewStats.subcategoryRows.slice(0, 8).map((sub) => (
                      <button
                        key={`${sub.category}-${sub.subcategory}`}
                        type="button"
                        onClick={() => openCategoryLedger(sub.category, sub.subcategory)}
                        className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900">
                            {sub.subcategory}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {sub.category} · {sub.count} {sub.count === 1 ? 'entry' : 'entries'}
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatINR(sub.total)}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-4 py-3">
                  <h2 className="text-sm font-extrabold text-slate-900 m-0">
                    Payment Mode Breakdown
                  </h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {overviewStats.modeRows.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No payment records yet.
                    </div>
                  ) : (
                    overviewStats.modeRows.map((m) => (
                      <div
                        key={m.mode}
                        className="flex items-center justify-between px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">{m.mode}</span>
                          <span className="text-slate-500"> · {m.count}</span>
                        </div>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {formatINR(m.total)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EXPENSE REGISTER */}
      {activeTab === 'register' && (
        <div className="data-card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search voucher, payee, category..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900"
                />
              </div>

              <select
                value={regCategory}
                onChange={(e) => {
                  setRegCategory(e.target.value);
                  setRegSubcategory('ALL');
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Categories</option>
                {allCategoryNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {regCategory !== 'ALL' && (
                <select
                  value={regSubcategory}
                  onChange={(e) => setRegSubcategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                >
                  <option value="ALL">All Subcategories</option>
                  {registerSubcategories.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={regStatus}
                onChange={(e) => setRegStatus(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Statuses</option>
                {EXPENSE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st)}
                  </option>
                ))}
              </select>

              <select
                value={regMode}
                onChange={(e) => setRegMode(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Modes</option>
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportRegisterCsv}
                className="btn-secondary whitespace-nowrap shrink-0"
              >
                <Download size={14} /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => setExpenseModal({ mode: 'create' })}
                className="btn-primary whitespace-nowrap shrink-0"
              >
                <Plus size={14} /> Add Expense
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>SL</th>
                  <th>Date</th>
                  <th>Voucher No</th>
                  <th>Category &amp; Subcategory</th>
                  <th>Particulars / Description</th>
                  <th>Paid To / Vendor</th>
                  <th>Bill No</th>
                  <th>Mode</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                  <th>Status</th>
                  <th className="no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {registerRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-10 text-center text-slate-500">
                      No expense entries match your current filter.
                    </td>
                  </tr>
                ) : (
                  registerRows.map((r, idx) => {
                    const stColors = getStatusColors(r.status);
                    return (
                      <tr key={r.expense_id || idx}>
                        <td className="tabular-nums text-slate-500">{idx + 1}</td>
                        <td className="whitespace-nowrap tabular-nums">{formatDateIN(r.expense_date)}</td>
                        <td className="font-mono text-xs font-bold text-[#0f3661]">
                          {r.voucher_no || '—'}
                        </td>
                        <td>
                          <div className="font-bold text-slate-900">{r.expense_category}</div>
                          <div className="text-xs text-slate-500">{r.expense_subcategory || 'General'}</div>
                        </td>
                        <td style={{ maxWidth: '240px' }}>
                          <div className="truncate font-medium text-slate-800" title={r.description}>
                            {r.description || '—'}
                          </div>
                          {r.notes && (
                            <div className="truncate text-[11px] text-slate-400">{r.notes}</div>
                          )}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-800">
                            {r.paid_to || r.vendor_name || '—'}
                          </div>
                        </td>
                        <td className="text-xs text-slate-600">{r.bill_no || '—'}</td>
                        <td className="text-xs font-semibold text-slate-700">{r.payment_mode}</td>
                        <td className="text-right font-extrabold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatINR(r.amount)}
                        </td>
                        <td>
                          <span
                            className="inline-block rounded px-2 py-0.5 text-[11px] font-bold"
                            style={{
                              color: stColors.color,
                              background: stColors.bg,
                              border: `1px solid ${stColors.border}`,
                            }}
                          >
                            {formatStatusLabel(r.status)}
                          </span>
                        </td>
                        <td className="no-print">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setVoucherModalRow(r)}
                              title="View / Print Expense Voucher"
                              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Printer size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setExpenseModal({ mode: 'edit', row: r })}
                              title="Edit Expense"
                              className="rounded p-1.5 text-blue-600 hover:bg-blue-50"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
                              title="Delete Expense"
                              className="rounded p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {registerRows.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 font-extrabold">
                    <td colSpan={8} className="text-right text-xs text-slate-700">
                      TOTAL ({registerRows.length} entries, excluding rejected):
                    </td>
                    <td className="text-right tabular-nums text-slate-900">
                      {formatINR(registerTotal)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CATEGORY-WISE LEDGER */}
      {activeTab === 'category_ledger' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 no-print">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 flex-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Expense Category
                  </label>
                  <select
                    value={ledgerCategory}
                    onChange={(e) => {
                      setLedgerCategory(e.target.value);
                      setLedgerSubcategory('ALL');
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                  >
                    <option value="ALL">All Expense Categories</option>
                    {allCategoryNames.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Subcategory
                  </label>
                  <select
                    value={ledgerSubcategory}
                    onChange={(e) => setLedgerSubcategory(e.target.value)}
                    disabled={ledgerCategory === 'ALL'}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="ALL">All Subcategories</option>
                    {ledgerAvailableSubcategories.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Date From
                  </label>
                  <input
                    type="date"
                    value={ledgerDateFrom}
                    onChange={(e) => setLedgerDateFrom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Date To
                  </label>
                  <input
                    type="date"
                    value={ledgerDateTo}
                    onChange={(e) => setLedgerDateTo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>

                <div className="flex items-center gap-2 pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ledgerOnlyApproved}
                      onChange={(e) => setLedgerOnlyApproved(e.target.checked)}
                    />
                    Paid &amp; Approved Only
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportLedgerCsv}
                  className="btn-secondary whitespace-nowrap shrink-0"
                >
                  <Download size={14} /> Export Ledger CSV
                </button>
                <button
                  type="button"
                  onClick={() => setLedgerPrintOpen(true)}
                  className="btn-primary whitespace-nowrap shrink-0"
                >
                  <Printer size={14} /> Print Ledger Statement
                </button>
              </div>
            </div>

            {/* Category Ledger KPI Strip */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 sm:grid-cols-5">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Ledger Entries</div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {ledgerStats.count}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Total Ledger Debit</div>
                <div className="text-lg font-extrabold text-[#0f3661] tabular-nums">
                  {formatINR(ledgerStats.total)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Paid / Approved</div>
                <div className="text-lg font-extrabold text-emerald-700 tabular-nums">
                  {formatINR(ledgerStats.settled)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Pending Approval</div>
                <div className="text-lg font-extrabold text-amber-700 tabular-nums">
                  {formatINR(ledgerStats.pending)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Highest Voucher</div>
                <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                  {formatINR(ledgerStats.maxItem)}
                </div>
              </div>
            </div>
          </div>

          {/* Subcategory / Category Breakdown Cards inside Ledger */}
          {ledgerStats.breakdown.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-extrabold text-slate-800 m-0">
                  {ledgerCategory === 'ALL'
                    ? 'Category-Wise Totals (Click to Focus Ledger)'
                    : `${ledgerCategory} — Subcategory Totals (Click to Filter)`}
                </h3>
                {(ledgerCategory !== 'ALL' || ledgerSubcategory !== 'ALL') && (
                  <button
                    type="button"
                    onClick={() => {
                      if (ledgerSubcategory !== 'ALL') setLedgerSubcategory('ALL');
                      else setLedgerCategory('ALL');
                    }}
                    className="text-xs font-bold text-blue-700 hover:underline"
                  >
                    {ledgerSubcategory !== 'ALL' ? 'Show All Subcategories' : 'Show All Categories'}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {ledgerStats.breakdown.map((grp) => {
                  const isSelected =
                    (ledgerCategory === 'ALL' && ledgerCategory === grp.name) ||
                    (ledgerCategory !== 'ALL' && ledgerSubcategory === grp.name);
                  return (
                    <button
                      key={grp.name}
                      type="button"
                      onClick={() => {
                        if (ledgerCategory === 'ALL') {
                          setLedgerCategory(grp.name);
                          setLedgerSubcategory('ALL');
                        } else {
                          setLedgerSubcategory(
                            ledgerSubcategory === grp.name ? 'ALL' : grp.name
                          );
                        }
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-[#0f3661] bg-blue-50/60'
                          : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                      }`}
                    >
                      <div className="truncate text-xs font-bold text-slate-900">{grp.name}</div>
                      <div className="mt-1 flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {grp.count} {grp.count === 1 ? 'voucher' : 'vouchers'}
                        </span>
                        <span className="text-sm font-extrabold text-[#0f3661] tabular-nums">
                          {formatINR(grp.total)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chronological Ledger Statement Table */}
          <div className="data-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 m-0">
                  {ledgerCategory === 'ALL'
                    ? 'Consolidated School Expense Ledger'
                    : `${ledgerCategory}${ledgerSubcategory !== 'ALL' ? ` — ${ledgerSubcategory}` : ''} Ledger`}
                </h2>
                <p className="text-xs text-slate-500 m-0">
                  Chronological statement with running cumulative expenditure ({session === 'ALL' ? 'All Sessions' : `Session ${session}`})
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setExpenseModal({
                    mode: 'create',
                    row:
                      ledgerCategory !== 'ALL'
                        ? ({
                            expense_category: ledgerCategory,
                            expense_subcategory:
                              ledgerSubcategory !== 'ALL'
                                ? ledgerSubcategory
                                : ledgerAvailableSubcategories[0] || 'General',
                          } as any)
                        : undefined,
                  })
                }
                className="btn-secondary whitespace-nowrap shrink-0 no-print"
              >
                <Plus size={14} /> Add Entry to This Category
              </button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SL</th>
                    <th>Date</th>
                    <th>Voucher No</th>
                    <th>Category</th>
                    <th>Subcategory</th>
                    <th>Particulars / Paid To</th>
                    <th>Bill No</th>
                    <th>Mode</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Debit (₹)</th>
                    <th style={{ textAlign: 'right' }}>Running Total (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerWithRunningBalance.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-slate-500">
                        No ledger transactions recorded for this category selection yet.
                      </td>
                    </tr>
                  ) : (
                    ledgerWithRunningBalance.map((row, idx) => {
                      const stColors = getStatusColors(row.status);
                      return (
                        <tr key={row.expense_id || idx}>
                          <td className="tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="whitespace-nowrap tabular-nums">
                            {formatDateIN(row.expense_date)}
                          </td>
                          <td className="font-mono text-xs font-bold text-[#0f3661]">
                            {row.voucher_no || '—'}
                          </td>
                          <td className="font-semibold text-slate-900">{row.expense_category}</td>
                          <td className="text-xs text-slate-600">{row.expense_subcategory}</td>
                          <td>
                            <div className="font-medium text-slate-900">
                              {row.description || row.paid_to || '—'}
                            </div>
                            {(row.paid_to || row.vendor_name) && (
                              <div className="text-[11px] text-slate-500">
                                Paid to: {row.paid_to || row.vendor_name}
                              </div>
                            )}
                          </td>
                          <td className="text-xs text-slate-600">{row.bill_no || '—'}</td>
                          <td className="text-xs font-semibold text-slate-700">{row.payment_mode}</td>
                          <td>
                            <span
                              className="inline-block rounded px-2 py-0.5 text-[11px] font-bold"
                              style={{
                                color: stColors.color,
                                background: stColors.bg,
                                border: `1px solid ${stColors.border}`,
                              }}
                            >
                              {formatStatusLabel(row.status)}
                            </span>
                          </td>
                          <td className="text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {formatINR(row.amount)}
                          </td>
                          <td className="text-right font-extrabold text-[#0f3661] tabular-nums whitespace-nowrap">
                            {formatINR(row.runningTotal)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {ledgerWithRunningBalance.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 font-extrabold">
                      <td colSpan={9} className="text-right text-xs text-slate-700">
                        CLOSING LEDGER TOTAL ({ledgerWithRunningBalance.length} vouchers):
                      </td>
                      <td className="text-right tabular-nums text-slate-900">
                        {formatINR(ledgerStats.total)}
                      </td>
                      <td className="text-right tabular-nums text-[#0f3661]">
                        {formatINR(ledgerStats.total)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CATEGORIES & SUBCATEGORIES MASTER */}
      {activeTab === 'categories' && (
        <div className="data-card space-y-4">
          {!catTableExists && (
            <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span>
                Custom categories currently save locally in this browser. To sync custom categories across all computers in Supabase, click <b>Copy SQL</b> and run it in Supabase SQL Editor.
              </span>
              <button
                type="button"
                onClick={() => setSqlModalOpen(true)}
                className="rounded-md bg-amber-900 px-3 py-1.5 font-bold text-white whitespace-nowrap shrink-0"
              >
                View / Copy SQL
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder="Search category or subcategory..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs text-slate-900"
                />
              </div>

              <select
                value={catParentFilter}
                onChange={(e) => setCatParentFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="ALL">All Parent Categories ({allCategoryNames.length})</option>
                {allCategoryNames.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInactiveCats}
                  onChange={(e) => setShowInactiveCats(e.target.checked)}
                />
                Show Inactive
              </label>
            </div>

            <button
              type="button"
              onClick={() =>
                setCategoryModal({
                  mode: 'create',
                  presetParent: catParentFilter !== 'ALL' ? catParentFilter : undefined,
                })
              }
              className="btn-primary whitespace-nowrap shrink-0"
            >
              <FolderPlus size={14} /> Add Category / Subcategory
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Parent Category</th>
                  <th>Subcategory</th>
                  <th>Description</th>
                  <th style={{ textAlign: 'right' }}>Entries</th>
                  <th style={{ textAlign: 'right' }}>All-Time Spend</th>
                  <th>Status</th>
                  <th className="no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCategoriesMaster.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No matching categories or subcategories found.
                    </td>
                  </tr>
                ) : (
                  filteredCategoriesMaster.map((cat) => {
                    const usageKey = `${cat.category_name.trim().toLowerCase()}||${cat.subcategory_name.trim().toLowerCase()}`;
                    const usage = categoryUsageMap.get(usageKey) || { count: 0, total: 0 };
                    return (
                      <tr key={cat.category_id}>
                        <td className="font-mono text-xs font-bold text-[#0f3661]">
                          {cat.category_code || 'EXP'}
                        </td>
                        <td className="font-bold text-slate-900">{cat.category_name}</td>
                        <td className="font-semibold text-slate-800">{cat.subcategory_name}</td>
                        <td className="text-xs text-slate-500">{cat.description || '—'}</td>
                        <td className="text-right tabular-nums">{usage.count}</td>
                        <td className="text-right tabular-nums font-bold text-slate-900">
                          {formatINR(usage.total)}
                        </td>
                        <td>
                          <span
                            className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold ${
                              cat.is_active
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border border-slate-200'
                            }`}
                          >
                            {cat.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="no-print">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openCategoryLedger(cat.category_name, cat.subcategory_name)}
                              className="rounded px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-50 whitespace-nowrap"
                            >
                              Ledger
                            </button>
                            <button
                              type="button"
                              onClick={() => setCategoryModal({ mode: 'edit', item: cat })}
                              title="Edit Category"
                              className="rounded p-1 text-slate-600 hover:bg-slate-100"
                            >
                              <Edit3 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleExpenseCategoryStatus(cat, !cat.is_active);
                                await refreshAll();
                                setToast(
                                  `${cat.subcategory_name} marked ${cat.is_active ? 'Inactive' : 'Active'}`
                                );
                              }}
                              className="rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap"
                            >
                              {cat.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                            {!cat.is_system && (
                              <button
                                type="button"
                                onClick={() => setDeleteCatTarget(cat)}
                                title="Delete custom category"
                                className="rounded p-1 text-red-600 hover:bg-red-50"
                              >
                                <Trash2 size={13} />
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
      )}

      {/* EXPENSE CREATE / EDIT MODAL */}
      {expenseModal && (
        <ExpenseFormModal
          mode={expenseModal.mode}
          initialRow={expenseModal.row}
          existingExpenses={expenses}
          categoryTree={categoryTree}
          activeCategoryNames={activeCategoryNames}
          vendors={vendors}
          currentUserName={currentUserName}
          onOpenAddCategory={(presetParent, onCreated) =>
            setCategoryModal({ mode: 'create', presetParent, onCreated })
          }
          onClose={() => setExpenseModal(null)}
          onSaved={async () => {
            setExpenseModal(null);
            await refreshAll();
          }}
          setToast={setToast}
        />
      )}

      {/* ADD / EDIT CATEGORY & SUBCATEGORY MODAL */}
      {categoryModal && (
        <CategoryFormModal
          mode={categoryModal.mode}
          item={categoryModal.item}
          presetParent={categoryModal.presetParent}
          existingCategories={allCategoryNames}
          onClose={() => setCategoryModal(null)}
          onSaved={async (savedItem) => {
            const cb = categoryModal.onCreated;
            setCategoryModal(null);
            await refreshAll();
            if (cb) cb(savedItem);
          }}
          setToast={setToast}
        />
      )}

      {/* DELETE EXPENSE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="modal-bg">
          <div className="record-modal max-w-md">
            <header>
              <div>
                <span>CONFIRM DELETE</span>
                <h2>Delete Expense Entry</h2>
                <p>This permanently deletes the expense record from Supabase.</p>
              </div>
              <button type="button" onClick={() => setDeleteTarget(null)} aria-label="Close">
                <X />
              </button>
            </header>
            <div className="p-6 space-y-2 text-sm text-slate-700">
              <p>
                Delete voucher <b>{deleteTarget.voucher_no || deleteTarget.expense_id}</b> under{' '}
                <b>
                  {deleteTarget.expense_category} ({deleteTarget.expense_subcategory})
                </b>{' '}
                for <b>{formatINR(deleteTarget.amount)}</b>?
              </p>
            </div>
            <footer>
              <button type="button" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteExpense}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                Delete Expense
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* DELETE CUSTOM CATEGORY CONFIRMATION MODAL */}
      {deleteCatTarget && (
        <div className="modal-bg">
          <div className="record-modal max-w-md">
            <header>
              <div>
                <span>CONFIRM DELETE</span>
                <h2>Delete Custom Subcategory</h2>
                <p>Past expenses remain intact in your Expense Register &amp; Ledger.</p>
              </div>
              <button type="button" onClick={() => setDeleteCatTarget(null)} aria-label="Close">
                <X />
              </button>
            </header>
            <div className="p-6 text-sm text-slate-700">
              Remove custom subcategory <b>{deleteCatTarget.subcategory_name}</b> under{' '}
              <b>{deleteCatTarget.category_name}</b>?
            </div>
            <footer>
              <button type="button" onClick={() => setDeleteCatTarget(null)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteExpenseCategoryItem(deleteCatTarget);
                  setDeleteCatTarget(null);
                  setToast('Custom subcategory removed');
                  await refreshAll();
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                Delete
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* PRINT EXPENSE VOUCHER MODAL */}
      {voucherModalRow && (
        <div className="modal-bg">
          <div className="record-modal max-w-2xl">
            <header className="no-print">
              <div>
                <span>PAYMENT VOUCHER</span>
                <h2>{voucherModalRow.voucher_no || 'School Expense Voucher'}</h2>
                <p>St. John&apos;s English School — Accounts Department</p>
              </div>
              <button type="button" onClick={() => setVoucherModalRow(null)} aria-label="Close">
                <X />
              </button>
            </header>

            <div className="p-6 space-y-5 bg-white text-slate-900 printable-content">
              <div className="border-b-2 border-[#0f3661] pb-4 flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-extrabold text-[#0f3661] m-0">
                    ST. JOHN&apos;S ENGLISH SCHOOL
                  </h3>
                  <p className="text-xs text-slate-600 m-0">
                    T.N. Mukherjee Road, Dankuni, Hooghly - W.B. 712311 · Accounts &amp; Expense Voucher
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-slate-500">VOUCHER NO.</div>
                  <div className="font-mono text-sm font-extrabold text-[#0f3661]">
                    {voucherModalRow.voucher_no || voucherModalRow.expense_id.slice(0, 8)}
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Date: {formatDateIN(voucherModalRow.expense_date)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg border border-slate-200 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500">EXPENSE CLASSIFICATION</div>
                  <div className="font-extrabold text-sm text-slate-900">
                    {voucherModalRow.expense_category}
                  </div>
                  <div className="text-slate-700 font-semibold">
                    Subcategory: {voucherModalRow.expense_subcategory || 'General'}
                  </div>
                  <div className="text-slate-500">Session: {voucherModalRow.academic_year}</div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3 space-y-1">
                  <div className="text-[11px] font-bold text-slate-500">PAYEE &amp; SETTLEMENT</div>
                  <div className="font-extrabold text-sm text-slate-900">
                    {voucherModalRow.paid_to || voucherModalRow.vendor_name || 'Counter Cash'}
                  </div>
                  <div className="text-slate-700">
                    Payment Mode: <b>{voucherModalRow.payment_mode}</b>
                  </div>
                  <div className="text-slate-500">
                    Vendor Bill No: {voucherModalRow.bill_no || '—'}
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-3 py-2 text-left">Particulars / Description</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-3 py-3">
                      <div className="font-bold text-slate-900">
                        {voucherModalRow.description || voucherModalRow.expense_subcategory}
                      </div>
                      {voucherModalRow.notes && (
                        <div className="text-slate-600 mt-1">Notes: {voucherModalRow.notes}</div>
                      )}
                    </td>
                    <td className="border border-slate-300 px-3 py-3 text-right font-extrabold text-base tabular-nums">
                      {formatINR(voucherModalRow.amount)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-6 pt-8 text-center text-xs text-slate-600">
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-semibold">
                    Prepared By ({voucherModalRow.recorded_by || 'Accounts'})
                  </div>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-semibold">
                    Approved By ({voucherModalRow.approved_by || 'Principal'})
                  </div>
                </div>
                <div>
                  <div className="border-t border-slate-400 pt-1.5 font-semibold">
                    Receiver Signature
                  </div>
                </div>
              </div>
            </div>

            <footer className="no-print">
              <button type="button" onClick={() => setVoucherModalRow(null)}>
                Close
              </button>
              <button type="button" className="save" onClick={() => window.print()}>
                <Printer size={14} /> Print Voucher
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* PRINT CATEGORY LEDGER STATEMENT MODAL */}
      {ledgerPrintOpen && (
        <div className="modal-bg">
          <div className="record-modal max-w-4xl">
            <header className="no-print">
              <div>
                <span>PRINTABLE STATEMENT</span>
                <h2>Category-Wise Expense Ledger</h2>
              </div>
              <button type="button" onClick={() => setLedgerPrintOpen(false)} aria-label="Close">
                <X />
              </button>
            </header>

            <div className="p-6 space-y-4 bg-white text-slate-900 printable-content">
              <div className="border-b-2 border-[#0f3661] pb-3 flex items-start justify-between">
                <div>
                  <h3 className="text-lg font-extrabold text-[#0f3661] m-0">
                    ST. JOHN&apos;S ENGLISH SCHOOL — EXPENSE LEDGER STATEMENT
                  </h3>
                  <p className="text-xs text-slate-600 m-0">
                    Category: <b>{ledgerCategory === 'ALL' ? 'All Categories' : ledgerCategory}</b>
                    {ledgerSubcategory !== 'ALL' ? ` · Subcategory: ${ledgerSubcategory}` : ''} · Session:{' '}
                    <b>{session === 'ALL' ? 'All' : session}</b>
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div>Generated: {formatDateIN(todayISO())}</div>
                  <div className="font-bold text-[#0f3661]">
                    Total: {formatINR(ledgerStats.total)} ({ledgerStats.count} entries)
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1.5 text-left">SL</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Date</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Voucher</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Category / Subcategory</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Particulars / Payee</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Mode</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Amount</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-right">Running</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerWithRunningBalance.map((row, idx) => (
                    <tr key={row.expense_id || idx}>
                      <td className="border border-slate-300 px-2 py-1.5 tabular-nums">{idx + 1}</td>
                      <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap tabular-nums">
                        {formatDateIN(row.expense_date)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-mono">
                        {row.voucher_no || '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        <b>{row.expense_category}</b>
                        <div className="text-[10px] text-slate-600">{row.expense_subcategory}</div>
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        {row.description || row.paid_to || '—'}
                        {row.paid_to ? ` (${row.paid_to})` : ''}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">{row.payment_mode}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right tabular-nums">
                        {formatINR(row.amount)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-right font-bold tabular-nums">
                        {formatINR(row.runningTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="no-print">
              <button type="button" onClick={() => setLedgerPrintOpen(false)}>
                Close
              </button>
              <button type="button" className="save" onClick={() => window.print()}>
                <Printer size={14} /> Print Statement
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* SUPABASE SQL MODAL */}
      {sqlModalOpen && (
        <div className="modal-bg">
          <div className="record-modal max-w-3xl">
            <header>
              <div>
                <span>SUPABASE SCHEMA SYNC</span>
                <h2>Expense Category &amp; Subcategory SQL</h2>
                <p>
                  Run once in Supabase SQL Editor if you want custom Categories/Subcategories synced across browsers. Expenses themselves already persist directly to Supabase `expense_master`.
                </p>
              </div>
              <button type="button" onClick={() => setSqlModalOpen(false)} aria-label="Close">
                <X />
              </button>
            </header>
            <div className="p-6 space-y-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(SUPABASE_EXPENSE_CATEGORY_SQL);
                    setSqlCopied(true);
                    setTimeout(() => setSqlCopied(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f3661] px-3 py-1.5 text-xs font-bold text-white"
                >
                  {sqlCopied ? <Check size={14} /> : <Copy size={14} />}
                  {sqlCopied ? 'Copied SQL' : 'Copy Supabase SQL'}
                </button>
              </div>
              <pre className="max-h-80 overflow-auto rounded-lg bg-slate-950 p-4 text-[11px] text-emerald-200 font-mono">
                {SUPABASE_EXPENSE_CATEGORY_SQL}
              </pre>
            </div>
            <footer>
              <button type="button" onClick={() => setSqlModalOpen(false)}>
                Close
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * SUB-MODAL 1: EXPENSE ADD / EDIT FORM WITH CASCADING CATEGORY -> SUBCATEGORY
 * ============================================================================ */
function ExpenseFormModal({
  mode,
  initialRow,
  existingExpenses,
  categoryTree,
  activeCategoryNames,
  vendors,
  currentUserName,
  onOpenAddCategory,
  onClose,
  onSaved,
  setToast,
}: {
  mode: 'create' | 'edit';
  initialRow?: Partial<SchoolExpenseRow>;
  existingExpenses: SchoolExpenseRow[];
  categoryTree: Map<string, ExpenseCategoryItem[]>;
  activeCategoryNames: string[];
  vendors: Array<{ vendor_id: string; vendor_name: string }>;
  currentUserName: string;
  onOpenAddCategory: (presetParent: string, onCreated: (item: ExpenseCategoryItem) => void) => void;
  onClose: () => void;
  onSaved: () => Promise<void>;
  setToast: (msg: string) => void;
}) {
  const isEdit = mode === 'edit' && Boolean(initialRow?.expense_id);
  const defaultCat = initialRow?.expense_category || activeCategoryNames[0] || 'Office & Administration';
  const defaultSubList = (categoryTree.get(defaultCat) || []).filter((c) => c.is_active);
  const defaultSub =
    initialRow?.expense_subcategory ||
    defaultSubList[0]?.subcategory_name ||
    'General';

  const [expenseDate, setExpenseDate] = useState(initialRow?.expense_date || todayISO());
  const [academicYear, setAcademicYear] = useState(
    initialRow?.academic_year || deriveAcademicYearFromDate(initialRow?.expense_date || todayISO())
  );
  const [category, setCategory] = useState(defaultCat);
  const [subcategory, setSubcategory] = useState(defaultSub);
  const [voucherNo] = useState(
    () => initialRow?.voucher_no || generateExpenseVoucherNo(existingExpenses)
  );
  const [billNo, setBillNo] = useState(initialRow?.bill_no || '');
  const [amount, setAmount] = useState(
    initialRow?.amount !== undefined ? String(initialRow.amount) : ''
  );
  const [paymentMode, setPaymentMode] = useState(initialRow?.payment_mode || 'Cash');
  const [vendorId, setVendorId] = useState(initialRow?.vendor_id || '');
  const [vendorName, setVendorName] = useState(initialRow?.vendor_name || '');
  const [paidTo, setPaidTo] = useState(initialRow?.paid_to || '');
  const [approvedBy, setApprovedBy] = useState(initialRow?.approved_by || 'Principal');
  const [status, setStatus] = useState(initialRow?.status || 'paid');
  const [description, setDescription] = useState(initialRow?.description || '');
  const [notes, setNotes] = useState(initialRow?.notes || '');
  const [attachmentUrl, setAttachmentUrl] = useState(initialRow?.attachment_url || '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const subcategoryOptions = useMemo(() => {
    const items = (categoryTree.get(category) || []).filter((c) => c.is_active);
    const names = items.map((c) => c.subcategory_name);
    if (subcategory && !names.includes(subcategory)) names.push(subcategory);
    if (names.length === 0) names.push('General');
    return names;
  }, [category, categoryTree, subcategory]);

  const handleCategoryChange = (nextCat: string) => {
    setCategory(nextCat);
    const subs = (categoryTree.get(nextCat) || []).filter((c) => c.is_active);
    setSubcategory(subs[0]?.subcategory_name || 'General');
  };

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadToSupabaseStorage(file, file.name, 'expenses');
      setAttachmentUrl(url);
      setToast('Receipt / Bill attached');
    } catch {
      setToast('Could not attach file');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const numAmt = Number(amount);
    if (!expenseDate) {
      setError('Expense date is required.');
      return;
    }
    if (!category.trim()) {
      setError('Please select an Expense Category.');
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Please enter a valid Amount greater than ₹0.');
      return;
    }

    setSaving(true);
    try {
      const res = await saveSchoolExpense({
        expense_id: isEdit ? initialRow?.expense_id : undefined,
        expense_date: expenseDate,
        academic_year: academicYear,
        expense_category: category,
        expense_subcategory: subcategory || 'General',
        voucher_no: voucherNo.trim() || generateExpenseVoucherNo(existingExpenses),
        bill_no: billNo.trim(),
        amount: Math.round(numAmt * 100) / 100,
        payment_mode: paymentMode,
        vendor_id: vendorId,
        vendor_name: vendorName.trim() || paidTo.trim(),
        paid_to: paidTo.trim() || vendorName.trim(),
        approved_by: approvedBy.trim(),
        recorded_by: initialRow?.recorded_by || currentUserName,
        status,
        description: description.trim(),
        notes: notes.trim(),
        attachment_url: attachmentUrl,
      });

      if (!res.success) {
        setError(res.error || 'Could not save expense to Supabase.');
        return;
      }

      await logActivity({
        action: `${isEdit ? 'Updated' : 'Recorded'} expense ${voucherNo || ''} (${category} -> ${subcategory}) ₹${numAmt}`,
        module: 'expense_master',
      });
      setToast(isEdit ? 'Expense updated in Supabase' : 'Expense saved to Supabase');
      await onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-bg">
      <form className="record-modal max-w-3xl" onSubmit={handleSubmit}>
        <header>
          <div>
            <span>{isEdit ? 'EDIT EXPENSE' : 'RECORD SCHOOL EXPENSE'}</span>
            <h2>{isEdit ? `Edit ${voucherNo || 'Expense'}` : 'New School Expense Voucher'}</h2>
            <p>
              Select researched school Category &amp; Subcategory or add a new category inline. Changes save directly to Supabase.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal">
            <X />
          </button>
        </header>

        {error && (
          <div className="mx-6 mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700">
            {error}
          </div>
        )}

        <div className="form-grid">
          <div className="field">
            <label>Expense Date *</label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => {
                setExpenseDate(e.target.value);
                setAcademicYear(deriveAcademicYearFromDate(e.target.value));
              }}
              required
            />
          </div>

          <div className="field">
            <label>Academic Session</label>
            <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)}>
              {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <div className="flex items-center justify-between gap-2">
              <label>Expense Category *</label>
              <button
                type="button"
                onClick={() =>
                  onOpenAddCategory(category, (created) => {
                    setCategory(created.category_name);
                    setSubcategory(created.subcategory_name);
                  })
                }
                className="text-[11px] font-bold text-blue-700 hover:underline whitespace-nowrap"
              >
                + Add Category / Subcategory
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              required
            >
              {!activeCategoryNames.includes(category) && category && (
                <option value={category}>{category}</option>
              )}
              {activeCategoryNames.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <div className="flex items-center justify-between gap-2">
              <label>Subcategory *</label>
              <button
                type="button"
                onClick={() =>
                  onOpenAddCategory(category, (created) => {
                    setCategory(created.category_name);
                    setSubcategory(created.subcategory_name);
                  })
                }
                className="text-[11px] font-bold text-blue-700 hover:underline whitespace-nowrap"
              >
                + Add Subcategory
              </button>
            </div>
            <select
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              required
            >
              {subcategoryOptions.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Voucher Number (Auto-generated)</label>
            <input
              type="text"
              value={voucherNo}
              readOnly
              disabled
              aria-readonly="true"
              title="Voucher Number is auto-generated and cannot be edited"
              className="cursor-not-allowed font-mono font-semibold"
              placeholder="Auto-generated"
            />
          </div>

          <div className="field">
            <label>Vendor Bill / Invoice No.</label>
            <input
              type="text"
              value={billNo}
              onChange={(e) => setBillNo(e.target.value)}
              placeholder="Optional vendor invoice number"
            />
          </div>

          <div className="field">
            <label>Amount (₹) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
            />
          </div>

          <div className="field">
            <label>Payment Mode</label>
            <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
              {PAYMENT_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Linked Vendor (Optional)</label>
            <select
              value={vendorId}
              onChange={(e) => {
                const nextId = e.target.value;
                setVendorId(nextId);
                const found = vendors.find((v) => v.vendor_id === nextId);
                if (found) {
                  setVendorName(found.vendor_name);
                  if (!paidTo) setPaidTo(found.vendor_name);
                }
              }}
            >
              <option value="">Direct / Non-Registered Vendor</option>
              {vendors.map((v) => (
                <option key={v.vendor_id} value={v.vendor_id}>
                  {v.vendor_name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Paid To / Payee / Vendor Name</label>
            <input
              type="text"
              value={paidTo || vendorName}
              onChange={(e) => {
                setPaidTo(e.target.value);
                if (!vendorId) setVendorName(e.target.value);
              }}
              placeholder="Supplier, coach, shop or staff name"
            />
          </div>

          <div className="field">
            <label>Approved By</label>
            <input
              type="text"
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              placeholder="Principal / Administrator"
            />
          </div>

          <div className="field">
            <label>Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {EXPENSE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {formatStatusLabel(st)}
                </option>
              ))}
            </select>
          </div>

          <div className="field full">
            <label>Particulars / Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Purchased 12 footballs, badminton rackets & sports cones for Annual Sports"
            />
          </div>

          <div className="field">
            <label>Remarks / Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional internal audit note"
            />
          </div>

          <div className="field">
            <label>Bill / Receipt Attachment</label>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap">
                <Paperclip size={13} />
                {uploading ? 'Uploading...' : attachmentUrl ? 'Change File' : 'Upload Bill'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={handleUploadReceipt}
                />
              </label>
              {attachmentUrl && (
                <span className="truncate text-xs text-emerald-700 font-semibold flex items-center gap-1">
                  <FileText size={12} /> Attached
                </span>
              )}
            </div>
          </div>
        </div>

        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="save" type="submit" disabled={saving}>
            {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Expense'}
          </button>
        </footer>
      </form>
    </div>
  );
}

/* ============================================================================
 * SUB-MODAL 2: ADD / EDIT CATEGORY & SUBCATEGORY MODAL
 * ============================================================================ */
function CategoryFormModal({
  mode,
  item,
  presetParent,
  existingCategories,
  onClose,
  onSaved,
  setToast,
}: {
  mode: 'create' | 'edit';
  item?: ExpenseCategoryItem;
  presetParent?: string;
  existingCategories: string[];
  onClose: () => void;
  onSaved: (item: ExpenseCategoryItem) => Promise<void>;
  setToast: (msg: string) => void;
}) {
  const [useNewParent, setUseNewParent] = useState(false);
  const [parentSelect, setParentSelect] = useState(
    item?.category_name || presetParent || existingCategories[0] || 'Sports & Games'
  );
  const [newParentName, setNewParentName] = useState('');
  const [subcategoryName, setSubcategoryName] = useState(item?.subcategory_name || '');
  const [categoryCode, setCategoryCode] = useState(item?.category_code || '');
  const [description, setDescription] = useState(item?.description || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const finalParent = useNewParent ? newParentName.trim() : parentSelect.trim();
    const finalSub = subcategoryName.trim();
    if (!finalParent) {
      setError('Parent Category name is required.');
      return;
    }
    if (!finalSub) {
      setError('Subcategory name is required.');
      return;
    }
    setSaving(true);
    try {
      const { item: saved, syncedToCloud } = await saveExpenseCategory({
        category_id: mode === 'edit' ? item?.category_id : undefined,
        category_name: finalParent,
        subcategory_name: finalSub,
        category_code: categoryCode,
        description,
        is_active: item?.is_active !== false,
      });
      setToast(
        syncedToCloud
          ? `Saved "${finalParent} -> ${finalSub}" to Supabase`
          : `Saved "${finalParent} -> ${finalSub}" (local + ready for expenses)`
      );
      await onSaved(saved);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-bg">
      <form className="record-modal max-w-lg" onSubmit={handleSubmit}>
        <header>
          <div>
            <span>{mode === 'edit' ? 'EDIT CATEGORY' : 'ADD EXPENSE CATEGORY'}</span>
            <h2>
              {mode === 'edit'
                ? 'Update Expense Category / Subcategory'
                : 'Add New School Category or Subcategory'}
            </h2>
            <p>Add a new Subcategory under an existing Category, or create a brand-new Parent Category.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal">
            <X />
          </button>
        </header>

        {error && (
          <div className="mx-6 mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700">
            {error}
          </div>
        )}

        <div className="form-grid">
          <div className="field full">
            <div className="flex items-center justify-between gap-2">
              <label>Parent Category *</label>
              {mode === 'create' && (
                <button
                  type="button"
                  onClick={() => setUseNewParent((v) => !v)}
                  className="text-xs font-bold text-blue-700 hover:underline"
                >
                  {useNewParent ? 'Select Existing Category' : '+ Create New Parent Category'}
                </button>
              )}
            </div>
            {useNewParent ? (
              <input
                type="text"
                value={newParentName}
                onChange={(e) => setNewParentName(e.target.value)}
                placeholder="e.g., Science Exhibition & Fair"
                required
              />
            ) : (
              <select
                value={parentSelect}
                onChange={(e) => setParentSelect(e.target.value)}
                required
              >
                {existingCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="field full">
            <label>Subcategory Name *</label>
            <input
              type="text"
              value={subcategoryName}
              onChange={(e) => setSubcategoryName(e.target.value)}
              placeholder="e.g., Stage Sound & Lighting, Cricket Kit, Annual Day Costumes"
              required
            />
          </div>

          <div className="field">
            <label>Category Code (Optional)</label>
            <input
              type="text"
              value={categoryCode}
              onChange={(e) => setCategoryCode(e.target.value)}
              placeholder="Auto-generated e.g. EXP-SPT"
            />
          </div>

          <div className="field">
            <label>Description / Notes</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What expenses belong here"
            />
          </div>
        </div>

        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="save" type="submit" disabled={saving}>
            {saving ? 'Saving...' : mode === 'edit' ? 'Save Category' : 'Add Category / Subcategory'}
          </button>
        </footer>
      </form>
    </div>
  );
}
