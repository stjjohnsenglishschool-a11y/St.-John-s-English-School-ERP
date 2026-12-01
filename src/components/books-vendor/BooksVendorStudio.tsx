import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRightLeft,
  BookOpen,
  CreditCard,
  Database,
  FileCheck2,
  LayoutDashboard,
  RefreshCw,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import {
  BooksVendorState,
  checkBooksVendorTablesStatus,
  EMPTY_BOOKS_VENDOR_STATE,
  fetchSchoolClassesAndSubjects,
  loadAllBooksVendorData,
} from '../../lib/booksVendorDb';
import { BookPurchaseOrder } from '../../lib/booksVendorTypes';
import AgreementsTab from './AgreementsTab';
import BillsAndPaymentsTab from './BillsAndPaymentsTab';
import BooksVendorOverview from './BooksVendorOverview';
import BooksVendorPrintModal, { PrintDocPayload } from './BooksVendorPrintModal';
import BooksVendorSqlModal from './BooksVendorSqlModal';
import LedgerAndSettlementTab from './LedgerAndSettlementTab';
import ProcurementAndGrnTab from './ProcurementAndGrnTab';
import ReturnsAndAdjustmentTab from './ReturnsAndAdjustmentTab';
import VendorsAndCatalogTab from './VendorsAndCatalogTab';

type MainTab =
  | 'overview'
  | 'vendors'
  | 'agreements'
  | 'procurement'
  | 'bills'
  | 'returns'
  | 'ledger';

export default function BooksVendorStudio({
  setToast,
}: {
  setToast: (msg: string) => void;
  currentUser?: unknown;
}) {
  const [state, setState] = useState<BooksVendorState>(EMPTY_BOOKS_VENDOR_STATE);
  const [loading, setLoading] = useState(true);
  const [academicYear, setAcademicYear] = useState<string>(() => getCurrentAcademicYear());
  const [activeTab, setActiveTab] = useState<MainTab>('overview');
  const [procurementSubView, setProcurementSubView] = useState<'planning' | 'po' | 'grn' | 'stock'>('po');
  const [returnsSubView, setReturnsSubView] = useState<'returns' | 'adjustment' | 'refunds'>('returns');
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [pendingBillFromPO, setPendingBillFromPO] = useState<BookPurchaseOrder | null>(null);

  const [classes, setClasses] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [dbStatus, setDbStatus] = useState<{
    allReady: boolean;
    readyCount: number;
    totalCount: number;
    missingTables: string[];
  } | null>(null);
  const [sqlModalOpen, setSqlModalOpen] = useState(false);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  const loadAll = useCallback(async (showToast = false) => {
    setLoading(true);
    try {
      const [bvData, meta, tblStatus] = await Promise.all([
        loadAllBooksVendorData(),
        fetchSchoolClassesAndSubjects(),
        checkBooksVendorTablesStatus(),
      ]);
      setState(bvData);
      setClasses(meta.classes);
      setSubjects(meta.subjects);
      setDbStatus(tblStatus);
      if (showToast) {
        setToast(
          tblStatus.allReady
            ? 'Synchronized Books Vendor data with Supabase.'
            : 'Loaded Books Vendor workspace (using offline/local cache until Supabase SQL is run).'
        );
      }
    } catch {
      setToast('Failed to load Books Vendor workspace.');
    } finally {
      setLoading(false);
    }
  }, [setToast]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const handleRecheckTables = async () => {
    const tblStatus = await checkBooksVendorTablesStatus();
    setDbStatus(tblStatus);
    if (tblStatus.allReady) {
      setToast('All 15 Books Vendor tables are active in Supabase.');
      await loadAll(false);
    } else {
      setToast(`${tblStatus.readyCount}/${tblStatus.totalCount} tables active. Run SQL in Supabase Dashboard.`);
    }
  };

  const handleNavigateFromOverview = (tab: string) => {
    if (tab === 'grn') {
      setProcurementSubView('stock');
      setActiveTab('procurement');
    } else if (tab === 'returns') {
      setReturnsSubView('returns');
      setActiveTab('returns');
    } else if (tab === 'bills') {
      setActiveTab('bills');
    } else if (tab === 'agreements') {
      setActiveTab('agreements');
    } else if (tab === 'vendors') {
      setActiveTab('vendors');
    }
  };

  const handleOpenVendorWorkspace = (vendorId: string) => {
    setSelectedVendorId(vendorId);
    setActiveTab('ledger');
  };

  const tabs: { id: MainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
    { id: 'vendors', label: 'Vendors & Books', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'agreements', label: 'Agreements', icon: <FileCheck2 className="h-3.5 w-3.5" /> },
    { id: 'procurement', label: 'Planning & PO / GRN', icon: <ShoppingCart className="h-3.5 w-3.5" /> },
    { id: 'bills', label: 'Bills & Payments', icon: <CreditCard className="h-3.5 w-3.5" /> },
    { id: 'returns', label: 'Returns & Bill Adjustment', icon: <ArrowRightLeft className="h-3.5 w-3.5" /> },
    { id: 'ledger', label: 'Ledger & Settlement', icon: <BookOpen className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-4">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              Books Vendor Procurement &amp; Accounts
            </h2>
            {dbStatus && !dbStatus.allReady && (
              <button
                type="button"
                onClick={() => setSqlModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Database className="h-3 w-3" />
                Setup Supabase Tables ({dbStatus.readyCount}/{dbStatus.totalCount})
              </button>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Vendor Master · Dynamic Agreements · PO &amp; GRN · Purchase Billing · Installments · Returns &amp; Existing Bill Credit Adjustment
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                Session {yr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSqlModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Database className="h-3.5 w-3.5 text-slate-600" />
            SQL Schema
          </button>

          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync
          </button>
        </div>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5">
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

      {/* Tab Content */}
      {loading && state.vendors.length === 0 && state.bills.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          Loading Books Vendor procurement &amp; accounts workspace...
        </div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <BooksVendorOverview
              state={state}
              academicYear={academicYear}
              onNavigateTab={handleNavigateFromOverview}
              onSelectVendorWorkspace={handleOpenVendorWorkspace}
              onOpenSqlModal={() => setSqlModalOpen(true)}
            />
          )}

          {activeTab === 'vendors' && (
            <VendorsAndCatalogTab
              state={state}
              setState={setState}
              classes={classes}
              subjects={subjects}
              onSelectVendorWorkspace={handleOpenVendorWorkspace}
              setToast={setToast}
            />
          )}

          {activeTab === 'agreements' && (
            <AgreementsTab
              state={state}
              setState={setState}
              academicYear={academicYear}
              classes={classes}
              setToast={setToast}
            />
          )}

          {activeTab === 'procurement' && (
            <React.Fragment key={procurementSubView}>
              <ProcurementAndGrnTab
                state={state}
                setState={setState}
                academicYear={academicYear}
                classes={classes}
                subjects={subjects}
                initialSubView={procurementSubView}
                onCreateBillFromPO={(po) => {
                  setPendingBillFromPO(po);
                  setActiveTab('bills');
                }}
                onPrint={(doc) => setPrintDoc(doc)}
                setToast={setToast}
              />
            </React.Fragment>
          )}

          {activeTab === 'bills' && (
            <BillsAndPaymentsTab
              state={state}
              setState={setState}
              academicYear={academicYear}
              pendingBillFromPO={pendingBillFromPO}
              onClearPendingPO={() => setPendingBillFromPO(null)}
              onPrint={(doc) => setPrintDoc(doc)}
              setToast={setToast}
            />
          )}

          {activeTab === 'returns' && (
            <React.Fragment key={returnsSubView}>
              <ReturnsAndAdjustmentTab
                state={state}
                setState={setState}
                academicYear={academicYear}
                initialSubView={returnsSubView}
                onPrint={(doc) => setPrintDoc(doc)}
                setToast={setToast}
              />
            </React.Fragment>
          )}

          {activeTab === 'ledger' && (
            <LedgerAndSettlementTab
              state={state}
              academicYear={academicYear}
              selectedVendorId={selectedVendorId}
              onSelectVendorId={setSelectedVendorId}
              onPrint={(doc) => setPrintDoc(doc)}
              setToast={setToast}
            />
          )}
        </>
      )}

      {/* SQL Schema Modal */}
      <BooksVendorSqlModal
        open={sqlModalOpen}
        onClose={() => setSqlModalOpen(false)}
        dbStatus={dbStatus}
        onRecheck={handleRecheckTables}
        setToast={setToast}
      />

      {/* A4 Print Modal */}
      <BooksVendorPrintModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}
