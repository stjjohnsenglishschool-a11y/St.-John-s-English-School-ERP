import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BookOpen,
  CloudUpload,
  Copy,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import {
  BooksVendorState,
  createEmptyVendorState,
  loadAllBooksVendorData,
  pushLocalBooksVendorToSupabase,
} from '../../lib/booksVendorDb';
import { computeAllBillSummaries } from '../../lib/booksVendorEngine';
import { getVendorSqlBundle } from '../../lib/booksVendorSql';
import { VendorModuleKey } from '../../lib/booksVendorTypes';
import BooksVendorOverview from './BooksVendorOverview';
import BooksVendorPrintModal, { PrintDocPayload } from './BooksVendorPrintModal';
import LedgerAndReportsTab from './LedgerAndReportsTab';
import PaymentsAndReturnsTab from './PaymentsAndReturnsTab';
import PurchaseBillsTab from './PurchaseBillsTab';
import VendorMasterTab from './VendorMasterTab';

type MainTab = 'overview' | 'vendors' | 'bills' | 'payments_returns' | 'ledger_reports';

interface SessionUserLike {
  user_name?: string;
  user_full_name?: string;
  role?: string;
  allowed_modules?: string[];
}

const FINANCE_ADMIN_ROLES = new Set([
  'admin',
  'administrator',
  'super_admin',
  'super admin',
  'school_admin',
  'school admin',
  'principal',
  'director',
  'accountant',
  'accounts',
  'finance',
  'finance_manager',
  'bursar',
]);

function resolveCurrentSessionUser(propUser: unknown): SessionUserLike | null {
  if (propUser && typeof propUser === 'object') {
    return propUser as SessionUserLike;
  }
  try {
    const raw = localStorage.getItem('sjes_logged_in_user');
    if (raw) return JSON.parse(raw) as SessionUserLike;
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function BooksVendorStudio({
  setToast,
  currentUser,
  moduleKey = 'books_vendor',
}: {
  setToast: (msg: string) => void;
  currentUser?: unknown;
  moduleKey?: VendorModuleKey;
}) {
  const isOther = moduleKey === 'other_vendor';
  const moduleLabel = isOther ? 'Other Vendor' : 'Books Vendor';
  const sqlBundle = useMemo(() => getVendorSqlBundle(moduleKey), [moduleKey]);

  const [state, setState] = useState<BooksVendorState>(() => createEmptyVendorState(moduleKey));
  const [loading, setLoading] = useState(true);
  const [academicYear, setAcademicYear] = useState<string>(() => getCurrentAcademicYear());
  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [quickAddSignal, setQuickAddSignal] = useState<number>(0);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);
  const [dismissSqlNotice, setDismissSqlNotice] = useState(false);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);

  const sessionUser = useMemo(() => resolveCurrentSessionUser(currentUser), [currentUser]);
  const currentUserName =
    sessionUser?.user_full_name || sessionUser?.user_name || 'School Admin';
  const currentUserRole = sessionUser?.role || 'Administrator';
  const roleLower = String(sessionUser?.role || '').trim().toLowerCase();

  // RBAC: Authorized Finance/Admin roles get full edit, override, reversal & unmasked bank access.
  // If no explicit role is logged in (direct demo preview), allow standard workspace operations;
  // if a non-finance role is explicitly logged in (e.g. Teacher / Viewer), keep read-only + masked bank numbers.
  const isAuthorizedFinance = !roleLower || FINANCE_ADMIN_ROLES.has(roleLower);
  const canEditFinance = isAuthorizedFinance;
  const canAuthorizeOverride = isAuthorizedFinance;
  const canViewBankDetails = isAuthorizedFinance;

  const loadAll = useCallback(
    async (showToast = false) => {
      setLoading(true);
      try {
        let bvData = await loadAllBooksVendorData(moduleKey);
        // If schema is now ready and locally saved / recovered records exist that are not yet in Supabase, push them automatically
        if (bvData.schemaReady && bvData.pendingSyncCount > 0) {
          const pushRes = await pushLocalBooksVendorToSupabase(bvData);
          if (pushRes.errors.length > 0) {
            setToast(`Partial sync to Supabase: ${pushRes.errors[0]}`);
          } else if (pushRes.syncedCount > 0) {
            bvData = await loadAllBooksVendorData(moduleKey);
            setToast(`Synced ${pushRes.syncedCount} local record(s) to Supabase.`);
          }
        }
        setState(bvData);
        if (showToast) {
          setToast(`${moduleLabel} data synchronized.`);
        }
      } catch {
        setToast(`Failed to load ${moduleLabel} data.`);
      } finally {
        setLoading(false);
      }
    },
    [setToast, moduleKey, moduleLabel]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleManualPushToSupabase = async () => {
    setSyncingCloud(true);
    try {
      const res = await pushLocalBooksVendorToSupabase(state);
      if (res.errors.length > 0) {
        setToast(`Partial sync (${res.syncedCount} pushed): ${res.errors[0]}`);
      } else {
        setToast(`Successfully synced ${res.syncedCount} local record(s) to Supabase.`);
      }
      await loadAll(false);
    } finally {
      setSyncingCloud(false);
    }
  };

  const billSummaries = useMemo(
    () =>
      computeAllBillSummaries({
        bills: state.bills,
        vendors: state.vendors,
        payments: state.payments,
        returns: state.returns,
        creditAdjustments: state.creditAdjustments,
      }),
    [state.bills, state.vendors, state.payments, state.returns, state.creditAdjustments]
  );

  const handleQuickAddBill = () => {
    setActiveTab('bills');
    setQuickAddSignal((n) => n + 1);
  };

  const handleOpenVendorLedger = (vendorId: string) => {
    setSelectedVendorId(vendorId);
    setActiveTab('ledger_reports');
  };

  const handleCopyMigrationSql = async () => {
    try {
      await navigator.clipboard.writeText(sqlBundle.sql);
      setToast(`${moduleLabel} Supabase SQL script copied to clipboard.`);
    } catch {
      setToast(`Open ${sqlBundle.migrationPath} to copy SQL.`);
    }
  };

  const tabs: { id: MainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { id: 'vendors', label: 'Vendor Master', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'bills', label: 'Purchase Bills', icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
    { id: 'payments_returns', label: 'Payments & Returns', icon: <ArrowRightLeft className="h-3.5 w-3.5" /> },
    { id: 'ledger_reports', label: 'Ledger & Reports', icon: <BookOpen className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      {/* Studio Hero Header matching Portal Theme */}
      <div className="module-hero bv-studio-hero">
        <div className="hero-left">
          <span className="overline">
            {isOther ? 'FINANCE · OTHER VENDOR ACCOUNTS' : 'FINANCE · BOOKS VENDOR ACCOUNTS'}
          </span>
          <div className="hero-title-row">
            <h1>
              {isOther
                ? 'Other Vendor Purchase & Payment Register'
                : 'Books Vendor Purchase & Payment Register'}
            </h1>
            <span className="count-badge">{billSummaries.length} Bills</span>
          </div>
          <p>
            {isOther
              ? 'Exercise Books, Stationery & General Suppliers · Bill-wise Purchase Register · Installment Payments · Goods Returns · Credit Adjustment & Ledger Reports'
              : 'Vendor Master · Bill-wise Purchase Register · Installment Payments · Book Returns · Credit Adjustment & Ledger Reports'}
          </p>
        </div>

        <div className="hero-actions" style={{ flexWrap: 'wrap' }}>
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="h-10 rounded-lg border border-white/40 bg-white px-3 text-xs font-bold text-slate-900"
          >
            <option value="ALL">All Academic Sessions</option>
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                Session {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync
          </button>
        </div>
      </div>

      {/* Non-intrusive Supabase Migration Notice when new tables/views are pending */}
      {!state.schemaReady && !dismissSqlNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong>Supabase Tables Not Created Yet:</strong> Your browser-saved entries are preserved locally, and will sync to Supabase once you run the standalone setup SQL in Supabase SQL Editor.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSqlModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              View SQL
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMigrationSql()}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
            >
              <Copy className="h-3 w-3" /> Copy SQL
            </button>
            <button
              type="button"
              onClick={() => setDismissSqlNotice(true)}
              className="text-amber-700 hover:text-amber-950"
              title="Dismiss notice"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Local-to-Supabase Sync Prompt when schema is ready & unpushed local records exist */}
      {state.schemaReady && state.pendingSyncCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-950">
          <div className="flex items-center gap-2">
            <CloudUpload className="h-4 w-4 shrink-0 text-blue-700" />
            <div>
              <strong>{state.pendingSyncCount} local record(s) ready to upload</strong> to your Supabase database.
            </div>
          </div>
          <button
            type="button"
            disabled={syncingCloud}
            onClick={() => void handleManualPushToSupabase()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#143763] disabled:opacity-50"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            {syncingCloud ? 'Syncing...' : 'Sync Local Data to Supabase'}
          </button>
        </div>
      )}

      {/* Five-Tab Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'bg-[#0b213d] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>

        {!canEditFinance && (
          <span className="rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
            Read-Only Mode ({currentUserRole})
          </span>
        )}
      </div>

      {/* Main Content Area */}
      {loading && state.vendors.length === 0 && state.bills.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          Loading {moduleLabel} Purchase &amp; Payment Register...
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <BooksVendorOverview
              state={state}
              billSummaries={billSummaries}
              academicYear={academicYear}
              canEditFinance={canEditFinance}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onQuickAddBill={handleQuickAddBill}
              onOpenVendorLedger={handleOpenVendorLedger}
            />
          )}

          {activeTab === 'vendors' && (
            <VendorMasterTab
              state={state}
              setState={setState}
              billSummaries={billSummaries}
              canEditFinance={canEditFinance}
              canViewBankDetails={canViewBankDetails}
              currentUserName={currentUserName}
              currentUserRole={currentUserRole}
              onOpenVendorLedger={handleOpenVendorLedger}
              setToast={setToast}
            />
          )}

          {activeTab === 'bills' && (
            <PurchaseBillsTab
              state={state}
              setState={setState}
              billSummaries={billSummaries}
              academicYear={academicYear}
              canEditFinance={canEditFinance}
              canAuthorizeOverride={canAuthorizeOverride}
              currentUserName={currentUserName}
              currentUserRole={currentUserRole}
              quickAddSignal={quickAddSignal}
              onPrint={(doc) => setPrintDoc(doc)}
              setToast={setToast}
            />
          )}

          {activeTab === 'payments_returns' && (
            <PaymentsAndReturnsTab
              state={state}
              setState={setState}
              billSummaries={billSummaries}
              academicYear={academicYear}
              canEditFinance={canEditFinance}
              canAuthorizeOverride={canAuthorizeOverride}
              currentUserName={currentUserName}
              currentUserRole={currentUserRole}
              onPrint={(doc) => setPrintDoc(doc)}
              setToast={setToast}
            />
          )}

          {activeTab === 'ledger_reports' && (
            <LedgerAndReportsTab
              state={state}
              billSummaries={billSummaries}
              academicYear={academicYear}
              selectedVendorId={selectedVendorId}
              onSelectVendorId={setSelectedVendorId}
              onPrint={(doc) => setPrintDoc(doc)}
            />
          )}
        </>
      )}

      {/* Printable Statements / Vouchers Modal */}
      <BooksVendorPrintModal doc={printDoc} moduleKey={moduleKey} onClose={() => setPrintDoc(null)} />

      {/* Standalone Supabase SQL Viewer Modal */}
      {sqlModalOpen && (
        <div
          className="fixed inset-0 z-[135] flex items-center justify-center bg-slate-950/65 p-4"
          onClick={() => setSqlModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Supabase {moduleLabel} Standalone SQL
                </h3>
                <p className="text-[11px] text-slate-500">
                  Clear any old script in Supabase SQL Editor, paste this full script (starting with CREATE TABLE IF NOT EXISTS {sqlBundle.primaryTable}), run it, then click Sync above.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMigrationSql()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0b213d] px-3 py-1.5 text-xs font-bold text-white"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Full SQL
                </button>
                <button type="button" onClick={() => setSqlModalOpen(false)}>
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto bg-slate-950 p-4 font-mono text-[11px] text-emerald-300">
              {sqlBundle.sql}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
