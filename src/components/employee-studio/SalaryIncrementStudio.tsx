import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  IndianRupee,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  deleteDocument,
  fetchCollectionData,
  logActivity,
  saveDocument,
  supabase,
} from '../../lib/supabase';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import { isInactiveOrExitedEmployee } from '../../lib/statusRules';
import { AuthorisedSignatureSvg } from '../../lib/signatureData';
import { downloadCsvFile, formatInr } from '../reports/reportExports';

export interface SalaryIncrementStudioProps {
  setToast: (msg: string) => void;
  currentUser?: {
    user_name: string;
    user_full_name: string;
    role: string;
  } | null;
}

export interface SalaryIncrementRecord {
  increment_id?: string;
  emp_id?: string;
  emp_code?: string;
  employee_name: string;
  department?: string;
  designation?: string;
  academic_year?: string;
  previous_basic_salary: number;
  increment_type: 'Amount' | 'Percentage';
  increment_value: number;
  increment_amount: number;
  increment_percentage: number;
  new_basic_salary: number;
  effective_date: string;
  appraisal_cycle?: string;
  new_designation?: string;
  status: 'Applied' | 'Draft' | 'Approved' | 'Cancelled';
  approved_by?: string;
  remarks?: string;
  applied_to_master?: boolean;
  applied_at?: string;
  created_at?: string;
  updated_at?: string;
}

const APPRAISAL_CYCLES = [
  'Annual Appraisal',
  'Mid-Year Review',
  'Confirmation Increment',
  'Promotion Revision',
  'Special Merit',
];

const INCREMENT_SQL_SNIPPET = `CREATE TABLE IF NOT EXISTS public.salary_increment (
    increment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emp_id UUID REFERENCES public.employee_master(emp_id) ON DELETE SET NULL,
    emp_code VARCHAR(40),
    employee_name VARCHAR(255) NOT NULL,
    department VARCHAR(150),
    designation VARCHAR(150),
    academic_year VARCHAR(20) DEFAULT '2026-27',
    previous_basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_type VARCHAR(30) NOT NULL DEFAULT 'Amount',
    increment_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    new_basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
    appraisal_cycle VARCHAR(100) DEFAULT 'Annual Appraisal',
    new_designation VARCHAR(150),
    status VARCHAR(30) NOT NULL DEFAULT 'Applied',
    approved_by VARCHAR(200),
    remarks TEXT,
    applied_to_master BOOLEAN NOT NULL DEFAULT FALSE,
    applied_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.salary_increment ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'salary_increment' AND policyname = 'Allow all access to salary_increment'
    ) THEN
        CREATE POLICY "Allow all access to salary_increment" ON public.salary_increment FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;`;

const computeNumbers = (
  prevBasic: number,
  incType: 'Amount' | 'Percentage',
  incVal: number
): { amount: number; pct: number; nextBasic: number } => {
  const safePrev = Math.max(0, Number(prevBasic || 0));
  const safeVal = Math.max(0, Number(incVal || 0));
  if (incType === 'Percentage') {
    const amount = Math.round((safePrev * safeVal) / 100);
    const nextBasic = Math.round(safePrev + amount);
    return {
      amount,
      pct: Number(safeVal.toFixed(2)),
      nextBasic,
    };
  }
  const amount = Math.round(safeVal);
  const nextBasic = Math.round(safePrev + amount);
  const pct = safePrev > 0 ? Number(((amount / safePrev) * 100).toFixed(2)) : 0;
  return { amount, pct, nextBasic };
};

export default function SalaryIncrementStudio({
  setToast,
  currentUser,
}: SalaryIncrementStudioProps) {
  const [employees, setEmployees] = useState<Array<Record<string, any>>>([]);
  const [increments, setIncrements] = useState<SalaryIncrementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [printRecord, setPrintRecord] = useState<SalaryIncrementRecord | null>(null);
  const [deleteConfirmRec, setDeleteConfirmRec] = useState<SalaryIncrementRecord | null>(null);
  const [deletingRec, setDeletingRec] = useState(false);

  const [formState, setFormState] = useState<SalaryIncrementRecord>(() => ({
    emp_id: '',
    emp_code: '',
    employee_name: '',
    department: '',
    designation: '',
    academic_year: getCurrentAcademicYear(),
    previous_basic_salary: 0,
    increment_type: 'Amount',
    increment_value: 0,
    increment_amount: 0,
    increment_percentage: 0,
    new_basic_salary: 0,
    effective_date: new Date().toISOString().slice(0, 10),
    appraisal_cycle: 'Annual Appraisal',
    new_designation: '',
    status: 'Applied',
    approved_by: currentUser?.user_full_name || 'Principal',
    remarks: '',
  }));

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const empRows = await fetchCollectionData('employee_master');
      setEmployees(Array.isArray(empRows) ? empRows : []);

      if (supabase) {
        const { data, error } = await supabase
          .from('salary_increment')
          .select('*')
          .order('effective_date', { ascending: false })
          .order('created_at', { ascending: false });

        if (error) {
          if (/does not exist|Could not find the table/i.test(error.message)) {
            setTableMissing(true);
            setIncrements([]);
          } else {
            throw error;
          }
        } else {
          setTableMissing(false);
          setIncrements((data || []) as SalaryIncrementRecord[]);
        }
      }
    } catch (err: any) {
      setToast(err?.message || 'Failed to load salary increment records');
    } finally {
      setLoading(false);
    }
  }, [setToast]);

  useEffect(() => {
    loadData();
    if (!supabase) return;
    const channel = supabase
      .channel('rt-salary-increment')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'salary_increment' }, () => {
        void loadData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'employee_master' }, () => {
        void loadData();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const activeEmployees = useMemo(() => {
    return employees
      .filter((e) => !isInactiveOrExitedEmployee(e))
      .sort((a, b) => String(a.emp_code || '').localeCompare(String(b.emp_code || '')));
  }, [employees]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return increments.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (yearFilter !== 'ALL' && String(r.academic_year || '') !== yearFilter) return false;
      if (!q) return true;
      return (
        String(r.employee_name || '').toLowerCase().includes(q) ||
        String(r.emp_code || '').toLowerCase().includes(q) ||
        String(r.department || '').toLowerCase().includes(q) ||
        String(r.designation || '').toLowerCase().includes(q) ||
        String(r.appraisal_cycle || '').toLowerCase().includes(q)
      );
    });
  }, [increments, search, statusFilter, yearFilter]);

  const kpis = useMemo(() => {
    const applied = increments.filter((r) => r.status === 'Applied' || r.applied_to_master);
    const pending = increments.filter((r) => r.status === 'Draft' || r.status === 'Approved');
    const monthlyOutlayIncrease = applied.reduce((sum, r) => sum + Number(r.increment_amount || 0), 0);
    return {
      total: increments.length,
      appliedCount: applied.length,
      pendingCount: pending.length,
      monthlyOutlayIncrease,
    };
  }, [increments]);

  const openCreateModal = () => {
    const firstEmp = activeEmployees[0];
    const basic = Number(firstEmp?.basic_salary || 0);
    setEditingId(null);
    setFormState({
      emp_id: String(firstEmp?.emp_id || ''),
      emp_code: String(firstEmp?.emp_code || ''),
      employee_name: firstEmp ? `${firstEmp.first_name || ''} ${firstEmp.last_name || ''}`.trim() : '',
      department: String(firstEmp?.department || ''),
      designation: String(firstEmp?.designation || ''),
      academic_year: getCurrentAcademicYear(),
      previous_basic_salary: basic,
      increment_type: 'Amount',
      increment_value: 0,
      increment_amount: 0,
      increment_percentage: 0,
      new_basic_salary: basic,
      effective_date: new Date().toISOString().slice(0, 10),
      appraisal_cycle: 'Annual Appraisal',
      new_designation: '',
      status: 'Applied',
      approved_by: currentUser?.user_full_name || 'Principal',
      remarks: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec: SalaryIncrementRecord) => {
    setEditingId(rec.increment_id || null);
    setFormState({
      ...rec,
      increment_type: rec.increment_type || 'Amount',
      increment_value: Number(rec.increment_value ?? rec.increment_amount ?? 0),
      previous_basic_salary: Number(rec.previous_basic_salary || 0),
      increment_amount: Number(rec.increment_amount || 0),
      increment_percentage: Number(rec.increment_percentage || 0),
      new_basic_salary: Number(rec.new_basic_salary || 0),
      new_designation: rec.new_designation || '',
      remarks: rec.remarks || '',
    });
    setModalOpen(true);
  };

  const handleSelectEmployee = (selectedEmpId: string) => {
    const emp = activeEmployees.find(
      (e) => String(e.emp_id || e.emp_code) === selectedEmpId
    );
    if (!emp) return;
    const prevBasic = Number(emp.basic_salary || 0);
    const { amount, pct, nextBasic } = computeNumbers(
      prevBasic,
      formState.increment_type,
      formState.increment_value
    );
    setFormState((prev) => ({
      ...prev,
      emp_id: String(emp.emp_id || ''),
      emp_code: String(emp.emp_code || ''),
      employee_name: `${emp.first_name || ''} ${emp.last_name || ''}`.trim(),
      department: String(emp.department || ''),
      designation: String(emp.designation || ''),
      previous_basic_salary: prevBasic,
      increment_amount: amount,
      increment_percentage: pct,
      new_basic_salary: nextBasic,
    }));
  };

  const updateCalculation = (
    patch: Partial<Pick<SalaryIncrementRecord, 'previous_basic_salary' | 'increment_type' | 'increment_value' | 'new_basic_salary'>>
  ) => {
    setFormState((prev) => {
      const next = { ...prev, ...patch };
      if (patch.new_basic_salary !== undefined) {
        const newSal = Math.max(0, Number(patch.new_basic_salary || 0));
        const diff = Math.max(0, Math.round(newSal - Number(next.previous_basic_salary || 0)));
        const pct =
          next.previous_basic_salary > 0
            ? Number(((diff / next.previous_basic_salary) * 100).toFixed(2))
            : 0;
        next.new_basic_salary = newSal;
        next.increment_amount = diff;
        next.increment_percentage = pct;
        next.increment_value = next.increment_type === 'Percentage' ? pct : diff;
      } else {
        const { amount, pct, nextBasic } = computeNumbers(
          next.previous_basic_salary,
          next.increment_type,
          next.increment_value
        );
        next.increment_amount = amount;
        next.increment_percentage = pct;
        next.new_basic_salary = nextBasic;
      }
      return next;
    });
  };

  /**
   * Syncs an increment's new_basic_salary (and optional new_designation) back into Employee Master (`employee_master`).
   */
  const syncIncrementToEmployeeMaster = async (inc: SalaryIncrementRecord): Promise<boolean> => {
    const targetEmp = employees.find(
      (e) =>
        (inc.emp_id && String(e.emp_id) === String(inc.emp_id)) ||
        (inc.emp_code && String(e.emp_code).toUpperCase() === String(inc.emp_code).toUpperCase())
    );
    if (!targetEmp) {
      setToast('Increment saved, but matching staff profile in Employee Master could not be found.');
      return false;
    }

    const updatedEmp: Record<string, any> = {
      ...targetEmp,
      basic_salary: Number(inc.new_basic_salary || 0),
      updated_at: new Date().toISOString(),
    };
    if (inc.new_designation && inc.new_designation.trim()) {
      updatedEmp.designation = inc.new_designation.trim();
    }

    const matchKey = targetEmp.emp_code ? 'emp_code' : 'emp_id';
    const empRes = await saveDocument('employee_master', matchKey, updatedEmp);
    if (!empRes.success) {
      throw new Error(empRes.error || 'Failed to update Basic Salary in Employee Master');
    }
    return true;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.employee_name || !formState.emp_id) {
      setToast('Please select an active staff member.');
      return;
    }
    if (Number(formState.new_basic_salary || 0) <= 0) {
      setToast('Revised Basic Salary must be greater than ₹0.');
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const shouldApplyToMaster = formState.status === 'Applied';

      const payload: Record<string, any> = {
        ...formState,
        increment_id: editingId || undefined,
        previous_basic_salary: Number(formState.previous_basic_salary || 0),
        increment_value: Number(formState.increment_value || 0),
        increment_amount: Number(formState.increment_amount || 0),
        increment_percentage: Number(formState.increment_percentage || 0),
        new_basic_salary: Number(formState.new_basic_salary || 0),
        applied_to_master: shouldApplyToMaster ? true : Boolean(formState.applied_to_master),
        applied_at: shouldApplyToMaster ? nowIso : formState.applied_at || null,
        updated_at: nowIso,
      };
      if (!editingId) {
        delete payload.increment_id;
        payload.created_at = nowIso;
      }

      const res = await saveDocument('salary_increment', 'increment_id', payload);
      if (!res.success) {
        if (/does not exist|Could not find the table/i.test(res.error || '')) {
          setTableMissing(true);
        }
        throw new Error(res.error || 'Failed to save salary increment');
      }

      let syncedMaster = false;
      if (shouldApplyToMaster) {
        syncedMaster = await syncIncrementToEmployeeMaster(formState);
      }

      await logActivity({
        action: `${editingId ? 'Updated' : 'Recorded'} salary increment for ${formState.employee_name} (${formatInr(formState.previous_basic_salary)} → ${formatInr(formState.new_basic_salary)})${syncedMaster ? ' & auto-updated Employee Master salary' : ''}`,
        module: 'salary_increment',
      });

      setToast(
        syncedMaster
          ? `✓ Saved increment & automatically updated ${formState.employee_name}'s Employee Master Basic Salary to ${formatInr(formState.new_basic_salary)}`
          : `✓ Salary increment saved as '${formState.status}'`
      );
      setModalOpen(false);
      await loadData();
    } catch (err: any) {
      setToast(`❌ ${err?.message || 'Could not save salary increment'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleApplyDraftNow = async (rec: SalaryIncrementRecord) => {
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updatedInc: SalaryIncrementRecord = {
        ...rec,
        status: 'Applied',
        applied_to_master: true,
        applied_at: nowIso,
        updated_at: nowIso,
      };
      const res = await saveDocument('salary_increment', 'increment_id', updatedInc);
      if (!res.success) throw new Error(res.error || 'Failed to update increment status');

      const synced = await syncIncrementToEmployeeMaster(updatedInc);
      await logActivity({
        action: `Applied salary increment for ${rec.employee_name} (${formatInr(rec.new_basic_salary)}) to Employee Master`,
        module: 'salary_increment',
      });
      setToast(
        synced
          ? `✓ Applied & updated ${rec.employee_name}'s Basic Salary in Employee Master to ${formatInr(rec.new_basic_salary)}`
          : 'Marked Applied'
      );
      await loadData();
    } catch (err: any) {
      setToast(`❌ ${err?.message || 'Failed to apply increment'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (rec: SalaryIncrementRecord) => {
    if (!rec.increment_id) return;
    setDeleteConfirmRec(rec);
  };

  const confirmDeleteIncrement = async () => {
    const rec = deleteConfirmRec;
    if (!rec || !rec.increment_id) return;
    setDeletingRec(true);
    try {
      const res = await deleteDocument('salary_increment', rec.increment_id, rec, 'increment_id');
      if (!res.success) {
        setToast(`❌ ${res.error || 'Delete failed'}`);
        return;
      }
      await logActivity({
        action: `Deleted salary increment record for ${rec.employee_name}`,
        module: 'salary_increment',
      });
      setDeleteConfirmRec(null);
      setToast('Increment record deleted');
      await loadData();
    } finally {
      setDeletingRec(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `Salary_Increments_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Emp Code',
        'Employee Name',
        'Department',
        'Designation',
        'Academic Year',
        'Appraisal Cycle',
        'Previous Basic (INR)',
        'Increment Amount (INR)',
        'Increment (%)',
        'New Basic Salary (INR)',
        'Effective Date',
        'New Designation',
        'Status',
        'Applied To Master',
        'Approved By',
        'Remarks',
      ],
      filteredRecords.map((r) => [
        r.emp_code || '',
        r.employee_name,
        r.department || '',
        r.designation || '',
        r.academic_year || '',
        r.appraisal_cycle || '',
        r.previous_basic_salary,
        r.increment_amount,
        r.increment_percentage,
        r.new_basic_salary,
        r.effective_date,
        r.new_designation || '',
        r.status,
        r.applied_to_master ? 'Yes' : 'No',
        r.approved_by || '',
        r.remarks || '',
      ])
    );
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(INCREMENT_SQL_SNIPPET);
      setToast('✓ SQL migration copied! Paste & run in Supabase SQL Editor, then click Re-check Table.');
    } catch {
      setToast('Copy failed — run supabase/migrations/202612030002_salary_increment.sql in Supabase SQL Editor.');
    }
  };

  return (
    <div style={{ display: 'grid', gap: '14px' }}>
      {/* Hero Banner */}
      <div className="module-hero no-print">
        <div className="hero-left">
          <div className="hero-title-row">
            <h1>Salary Increment &amp; Appraisal Studio</h1>
            <span className="count-badge">{increments.length} Revisions</span>
          </div>
          <p>
            Manage annual appraisals &amp; salary revisions with automatic Employee Master basic salary updates
          </p>
        </div>
        <div className="hero-actions">
          <button className="btn-secondary" onClick={handleExportCsv}>
            <Download size={15} /> Export CSV
          </button>
          <button className="btn-secondary" onClick={loadData}>
            <RefreshCw size={15} className={loading ? 'spin' : ''} /> Sync
          </button>
          <button className="btn-primary" onClick={openCreateModal} disabled={tableMissing}>
            <Plus size={15} /> New Increment
          </button>
        </div>
      </div>

      {/* Table Setup Notice if Supabase table hasn't been created yet */}
      {tableMissing && (
        <div
          className="no-print"
          style={{
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            borderRadius: '12px',
            padding: '16px 20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', maxWidth: '720px' }}>
            <AlertTriangle size={22} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <b style={{ color: '#92400e', fontSize: '14px' }}>
                One-Time Supabase Table Setup Required: <code>public.salary_increment</code>
              </b>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#b45309', lineHeight: 1.5 }}>
                Click <b>Copy SQL Setup</b>, run it in your Supabase Dashboard &rarr; SQL Editor (from{' '}
                <code>supabase/migrations/202612030002_salary_increment.sql</code>), then click{' '}
                <b>Re-check Table</b>.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={handleCopySql}
              style={{
                height: '36px',
                padding: '0 14px',
                borderRadius: '8px',
                border: '1px solid #f59e0b',
                background: '#fff',
                color: '#92400e',
                fontWeight: 700,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Copy size={14} /> Copy SQL Setup
            </button>
            <button
              type="button"
              onClick={loadData}
              style={{
                height: '36px',
                padding: '0 14px',
                borderRadius: '8px',
                border: 0,
                background: '#d97706',
                color: '#fff',
                fontWeight: 700,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <RefreshCw size={14} /> Re-check Table
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="stats-strip no-print" style={{ marginBottom: 0 }}>
        <div className="stat-card blue">
          <div className="stat-icon">
            <TrendingUp />
          </div>
          <div className="stat-copy">
            <span>Total Revisions</span>
            <b>{kpis.total}</b>
            <small>All recorded appraisals</small>
          </div>
        </div>
        <div className="stat-card green">
          <div className="stat-icon">
            <CheckCircle2 />
          </div>
          <div className="stat-copy">
            <span>Synced to Employee Master</span>
            <b>{kpis.appliedCount}</b>
            <small>Live basic salary updated</small>
          </div>
        </div>
        <div className="stat-card amber">
          <div className="stat-icon">
            <Clock />
          </div>
          <div className="stat-copy">
            <span>Draft / Pending Apply</span>
            <b>{kpis.pendingCount}</b>
            <small>Awaiting master sync</small>
          </div>
        </div>
        <div className="stat-card violet">
          <div className="stat-icon">
            <IndianRupee />
          </div>
          <div className="stat-copy">
            <span>Monthly Increment Outlay</span>
            <b>+{formatInr(kpis.monthlyOutlayIncrease)}</b>
            <small>Applied monthly addition</small>
          </div>
        </div>
      </div>

      {/* Filters & Register Table */}
      <section className="data-card no-print">
        <div className="toolbar" style={{ flexWrap: 'wrap', gap: '10px' }}>
          <div className="table-search">
            <Search />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search staff name, emp code, department or cycle... (${filteredRecords.length} records)`}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              height: '39px',
              padding: '0 12px',
              borderRadius: '9px',
              border: '1px solid #d9e2ec',
              fontSize: '12px',
              fontWeight: 700,
              color: '#1e3a8a',
              background: '#fff',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="Applied">Applied (Synced)</option>
            <option value="Draft">Draft</option>
            <option value="Approved">Approved</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            style={{
              height: '39px',
              padding: '0 12px',
              borderRadius: '9px',
              border: '1px solid #d9e2ec',
              fontSize: '12px',
              fontWeight: 700,
              color: '#1e3a8a',
              background: '#fff',
            }}
          >
            <option value="ALL">All Sessions</option>
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Emp Code</th>
                <th>Employee</th>
                <th>Department / Role</th>
                <th>Previous Basic</th>
                <th>Increment</th>
                <th>New Basic Salary</th>
                <th>Effective Date</th>
                <th>Master Sync</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '44px 16px', color: '#64748b' }}>
                    {tableMissing
                      ? 'Create the salary_increment table in Supabase SQL Editor above to start managing salary increments.'
                      : 'No salary increments recorded yet. Click "+ New Increment" to revise an employee\'s salary.'}
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const isApplied = rec.status === 'Applied' || Boolean(rec.applied_to_master);
                  return (
                    <tr key={rec.increment_id || `${rec.emp_code}_${rec.effective_date}`}>
                      <td>
                        <span
                          style={{
                            fontWeight: 800,
                            color: '#1d4ed8',
                            background: '#eff6ff',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '11px',
                          }}
                        >
                          {rec.emp_code || '—'}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{rec.employee_name}</div>
                        <small style={{ color: '#64748b', fontSize: '11px' }}>
                          {rec.appraisal_cycle || 'Annual Appraisal'}
                        </small>
                      </td>
                      <td>
                        <div>{rec.department || '—'}</div>
                        <small style={{ color: '#64748b', fontSize: '11px' }}>
                          {rec.new_designation
                            ? `${rec.designation || 'Staff'} → ${rec.new_designation}`
                            : rec.designation || '—'}
                        </small>
                      </td>
                      <td style={{ fontWeight: 600 }}>{formatInr(rec.previous_basic_salary)}</td>
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: '#ecfdf5',
                            color: '#047857',
                            padding: '3px 9px',
                            borderRadius: '999px',
                            fontWeight: 800,
                            fontSize: '11px',
                          }}
                        >
                          <ArrowUpRight size={12} />+{formatInr(rec.increment_amount)} ({rec.increment_percentage}%)
                        </span>
                      </td>
                      <td>
                        <strong style={{ color: '#0f172a', fontSize: '14px' }}>
                          {formatInr(rec.new_basic_salary)}
                        </strong>
                      </td>
                      <td>{rec.effective_date}</td>
                      <td>
                        {isApplied ? (
                          <span
                            className="status"
                            style={{ background: '#dcfce7', color: '#15803d', fontWeight: 800 }}
                          >
                            <i style={{ background: '#16a34a' }} />
                            Synced to Master
                          </span>
                        ) : (
                          <span
                            className="status"
                            style={{ background: '#fef3c7', color: '#b45309', fontWeight: 800 }}
                          >
                            <i style={{ background: '#d97706' }} />
                            {rec.status}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          {!isApplied && rec.status !== 'Cancelled' && (
                            <button
                              type="button"
                              className="action-pill"
                              onClick={() => handleApplyDraftNow(rec)}
                              title="Apply increment & update Employee Master Basic Salary now"
                              style={{ background: '#ecfdf5', borderColor: '#6ee7b7', color: '#047857' }}
                            >
                              <Sparkles size={13} />
                              <span>Apply</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="action-pill"
                            onClick={() => setPrintRecord(rec)}
                            title="Print Salary Increment Letter"
                          >
                            <Printer size={13} />
                            <span>Letter</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(rec)}
                            title="Edit Increment"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => handleDelete(rec)}
                            title="Delete Increment"
                          >
                            <Trash2 size={13} />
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
      </section>

      {/* Add / Edit Increment Modal */}
      {modalOpen && (
        <div className="modal-bg no-print" onClick={() => setModalOpen(false)}>
          <form
            className="record-modal"
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
          >
            <header>
              <div>
                <span>SALARY REVISION &amp; EMPLOYEE MASTER AUTO-SYNC</span>
                <h2>{editingId ? 'Edit Salary Increment' : 'Grant Salary Increment'}</h2>
                <p>
                  Active staff only. Saving as Applied automatically updates Employee Master&apos;s Salary section.
                </p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close">
                <X />
              </button>
            </header>

            <div className="form-grid">
              <label className="full">
                <span>
                  Select Active Employee <b>*</b>
                </span>
                <select
                  required
                  disabled={Boolean(editingId)}
                  value={formState.emp_id || ''}
                  onChange={(e) => handleSelectEmployee(e.target.value)}
                >
                  <option value="">-- Choose Active Employee --</option>
                  {activeEmployees.map((emp) => {
                    const name = `${emp.first_name || ''} ${emp.last_name || ''}`.trim();
                    return (
                      <option key={emp.emp_id || emp.emp_code} value={String(emp.emp_id || emp.emp_code)}>
                        {emp.emp_code} · {name} — {emp.designation || emp.department || 'Staff'} (Current Basic: {formatInr(emp.basic_salary)})
                      </option>
                    );
                  })}
                </select>
              </label>

              <label>
                <span>Previous Basic Salary (₹)</span>
                <input
                  type="number"
                  required
                  min={0}
                  value={formState.previous_basic_salary}
                  onChange={(e) => updateCalculation({ previous_basic_salary: Number(e.target.value) })}
                />
              </label>

              <label>
                <span>
                  Increment Basis <b>*</b>
                </span>
                <select
                  value={formState.increment_type}
                  onChange={(e) =>
                    updateCalculation({ increment_type: e.target.value as 'Amount' | 'Percentage' })
                  }
                >
                  <option value="Amount">Fixed Monthly Amount (+ ₹)</option>
                  <option value="Percentage">Percentage Hike (+ %)</option>
                </select>
              </label>

              <label>
                <span>
                  {formState.increment_type === 'Percentage'
                    ? 'Increment Percentage (%)'
                    : 'Increment Amount (₹)'}{' '}
                  <b>*</b>
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  step="any"
                  value={formState.increment_value}
                  onChange={(e) => updateCalculation({ increment_value: Number(e.target.value) })}
                />
              </label>

              <label>
                <span>
                  New Basic Salary (₹) <b>*</b>
                </span>
                <input
                  type="number"
                  required
                  min={0}
                  value={formState.new_basic_salary}
                  onChange={(e) => updateCalculation({ new_basic_salary: Number(e.target.value) })}
                />
              </label>

              {/* Live Comparison Preview Banner */}
              <div
                className="full"
                style={{
                  gridColumn: '1 / -1',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  color: '#065f46',
                }}
              >
                <div style={{ fontSize: '13px', fontWeight: 700 }}>
                  Salary Revision Preview: {formatInr(formState.previous_basic_salary)} &rarr;{' '}
                  <strong style={{ fontSize: '15px' }}>{formatInr(formState.new_basic_salary)}</strong>
                </div>
                <div style={{ fontSize: '12px', fontWeight: 800 }}>
                  Increment: +{formatInr(formState.increment_amount)} (+{formState.increment_percentage}%)
                </div>
              </div>

              <label>
                <span>
                  Effective Date <b>*</b>
                </span>
                <input
                  type="date"
                  required
                  value={formState.effective_date}
                  onChange={(e) => setFormState((p) => ({ ...p, effective_date: e.target.value }))}
                />
              </label>

              <label>
                <span>Academic Session</span>
                <select
                  value={formState.academic_year || getCurrentAcademicYear()}
                  onChange={(e) => setFormState((p) => ({ ...p, academic_year: e.target.value }))}
                >
                  {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Appraisal Cycle</span>
                <select
                  value={formState.appraisal_cycle || 'Annual Appraisal'}
                  onChange={(e) => setFormState((p) => ({ ...p, appraisal_cycle: e.target.value }))}
                >
                  {APPRAISAL_CYCLES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>New Designation (Optional Promotion)</span>
                <input
                  type="text"
                  placeholder={formState.designation ? `Keep ${formState.designation}` : 'Optional new role'}
                  value={formState.new_designation || ''}
                  onChange={(e) => setFormState((p) => ({ ...p, new_designation: e.target.value }))}
                />
              </label>

              <label>
                <span>
                  Status &amp; Master Sync <b>*</b>
                </span>
                <select
                  value={formState.status}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      status: e.target.value as SalaryIncrementRecord['status'],
                    }))
                  }
                >
                  <option value="Applied">Applied (Auto-update Employee Master Salary Now)</option>
                  <option value="Draft">Draft (Save without updating Master yet)</option>
                  <option value="Approved">Approved (Pending Apply)</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </label>

              <label>
                <span>Approved By</span>
                <input
                  type="text"
                  value={formState.approved_by || ''}
                  onChange={(e) => setFormState((p) => ({ ...p, approved_by: e.target.value }))}
                />
              </label>

              <label className="full">
                <span>Remarks / Appraisal Note</span>
                <textarea
                  placeholder="Performance note or increment justification..."
                  value={formState.remarks || ''}
                  onChange={(e) => setFormState((p) => ({ ...p, remarks: e.target.value }))}
                />
              </label>
            </div>

            <footer>
              <button type="button" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button className="save" type="submit" disabled={saving}>
                {saving
                  ? 'Saving & Syncing...'
                  : formState.status === 'Applied'
                  ? 'Save & Update Employee Master Salary'
                  : 'Save Increment'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* Printable Official Increment Letter */}
      {printRecord && (
        <div
          className="printable-modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 23, 44, 0.65)',
            backdropFilter: 'blur(4px)',
            zIndex: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setPrintRecord(null)}
        >
          <div
            className="printable-modal-card"
            style={{
              background: '#fff',
              borderRadius: '14px',
              width: '100%',
              maxWidth: '720px',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="no-print"
              style={{
                padding: '14px 22px',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#f8fafc',
              }}
            >
              <strong style={{ color: '#0f172a' }}>Official Salary Increment Letter Preview</strong>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{
                    height: '36px',
                    padding: '0 14px',
                    borderRadius: '8px',
                    border: 0,
                    background: '#1d4ed8',
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPrintRecord(null)}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div style={{ padding: '36px 40px', color: '#0f172a', fontSize: '14px', lineHeight: 1.65 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  borderBottom: '2px solid #09233f',
                  paddingBottom: '16px',
                  marginBottom: '22px',
                }}
              >
                <img
                  src="https://res.cloudinary.com/oilisvfi/image/upload/v1786000074/logo_final_frchld.jpg"
                  alt="School Logo"
                  style={{ width: '64px', height: '64px', objectFit: 'contain' }}
                />
                <div>
                  <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: '#09233f' }}>
                    ST. JOHN&apos;S ENGLISH SCHOOL
                  </h2>
                  <div style={{ fontSize: '12px', color: '#475569' }}>
                    Dankuni, Hooghly 712311 · West Bengal · Official HR &amp; Payroll Office
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '18px', fontSize: '13px' }}>
                <div>
                  <b>Ref:</b> SJES/HR/INC/{printRecord.emp_code || 'STAFF'}/{printRecord.academic_year || '2026-27'}
                </div>
                <div>
                  <b>Effective Date:</b> {printRecord.effective_date}
                </div>
              </div>

              <h3
                style={{
                  textAlign: 'center',
                  textTransform: 'uppercase',
                  letterSpacing: '1px',
                  fontSize: '15px',
                  margin: '12px 0 20px',
                  color: '#09233f',
                }}
              >
                LETTER OF SALARY REVISION &amp; INCREMENT
              </h3>

              <p>
                Dear <b>{printRecord.employee_name}</b> ({printRecord.emp_code || 'Staff'},{' '}
                {printRecord.department || 'Faculty'}),
              </p>
              <p>
                In recognition of your dedicated service and contribution during the{' '}
                <b>{printRecord.appraisal_cycle || 'Annual Appraisal'}</b> ({printRecord.academic_year || '2026-27'}),
                Management is pleased to revise your monthly compensation effective from{' '}
                <b>{printRecord.effective_date}</b>:
              </p>

              <table style={{ width: '100%', borderCollapse: 'collapse', margin: '18px 0' }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', fontWeight: 600 }}>
                      Previous Basic Monthly Salary
                    </td>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', textAlign: 'right' }}>
                      {formatInr(printRecord.previous_basic_salary)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', fontWeight: 600 }}>
                      Monthly Increment ({printRecord.increment_percentage}%)
                    </td>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', textAlign: 'right', color: '#047857', fontWeight: 700 }}>
                      + {formatInr(printRecord.increment_amount)}
                    </td>
                  </tr>
                  <tr style={{ background: '#f1f5f9' }}>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', fontWeight: 800 }}>
                      Revised Basic Monthly Salary
                    </td>
                    <td style={{ padding: '10px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 800, fontSize: '16px' }}>
                      {formatInr(printRecord.new_basic_salary)}
                    </td>
                  </tr>
                  {printRecord.new_designation && (
                    <tr>
                      <td style={{ padding: '10px', border: '1px solid #cbd5e1', fontWeight: 600 }}>
                        Revised Designation
                      </td>
                      <td style={{ padding: '10px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>
                        {printRecord.new_designation}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {printRecord.remarks && (
                <p style={{ fontSize: '13px', color: '#334155' }}>
                  <b>Remarks:</b> {printRecord.remarks}
                </p>
              )}

              <p>We wish you continued success and growth with St. John&apos;s English School.</p>

              <div style={{ marginTop: '36px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div style={{ fontSize: '12px', color: '#475569' }}>
                  Approved By: <b>{printRecord.approved_by || 'Principal'}</b>
                </div>
                <div style={{ textAlign: 'center', minWidth: '170px' }}>
                  <div style={{ height: '48px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <AuthorisedSignatureSvg />
                  </div>
                  <div style={{ borderTop: '1px solid #09233f', paddingTop: '4px', fontSize: '12px', fontWeight: 700 }}>
                    Authorised Signatory / Principal
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {deleteConfirmRec && (
        <div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !deletingRec && setDeleteConfirmRec(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-slate-900">Delete Increment Record</h3>
            <p className="mt-2 text-xs text-slate-600">
              Delete increment record for <b>{deleteConfirmRec.employee_name}</b>? Note: deleting history will not revert Employee Master basic salary.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingRec}
                onClick={() => setDeleteConfirmRec(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingRec}
                onClick={() => void confirmDeleteIncrement()}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingRec ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
