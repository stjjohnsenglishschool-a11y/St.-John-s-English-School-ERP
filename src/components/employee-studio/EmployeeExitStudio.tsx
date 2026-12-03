import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Plus,
  Printer,
  RefreshCw,
  Search,
  UserMinus,
  X,
} from 'lucide-react';
import { fetchCollectionData, logActivity, saveDocument } from '../../lib/supabase';
import {
  addDaysToIsoDate,
  computeNoticeCountdown,
  DEFAULT_CLEARANCE,
  EmployeeExitClearance,
  packEmployeeDocumentField,
  parseEmployeeDocumentField,
} from '../../lib/employeeExitUtils';
import { downloadCsvFile, formatInr } from '../reports/reportExports';

export interface EmployeeExitStudioProps {
  setToast: (msg: string) => void;
}

const EXIT_STATUSES = ['Notice Period', 'Resigned', 'Terminated', 'Retired', 'Left'];

export default function EmployeeExitStudio({ setToast }: EmployeeExitStudioProps) {
  const [employees, setEmployees] = useState<Array<Record<string, any>>>([]);
  const [leaveBalances, setLeaveBalances] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Initiate Notice Modal
  const [showInitiateModal, setShowInitiateModal] = useState(false);
  const [selectedEmpCode, setSelectedEmpCode] = useState('');
  const [resignationDate, setResignationDate] = useState(new Date().toISOString().slice(0, 10));
  const [noticeDays, setNoticeDays] = useState<number>(30);
  const [lastWorkingDate, setLastWorkingDate] = useState(() =>
    addDaysToIsoDate(new Date().toISOString().slice(0, 10), 30)
  );
  const [noticeStatus, setNoticeStatus] = useState<'Serving Notice' | 'Notice Served' | 'Buyout / Waived' | 'Immediate / Terminated' | 'Retired'>('Serving Notice');
  const [exitReason, setExitReason] = useState('Personal / Career Growth');
  const [exitRemarks, setExitRemarks] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);

  // Clearance & F&F Modal
  const [clearanceEmp, setClearanceEmp] = useState<Record<string, any> | null>(null);
  const [clearanceForm, setClearanceForm] = useState<EmployeeExitClearance>(DEFAULT_CLEARANCE);
  const [clearanceRemarks, setClearanceRemarks] = useState('');
  const [savingClearance, setSavingClearance] = useState(false);

  // Printable Relieving Letter Modal
  const [letterEmp, setLetterEmp] = useState<Record<string, any> | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empRows, balRows] = await Promise.all([
        fetchCollectionData('employee_master'),
        fetchCollectionData('leave_balance'),
      ]);
      setEmployees(Array.isArray(empRows) ? empRows : []);
      setLeaveBalances(Array.isArray(balRows) ? balRows : []);
    } catch {
      setToast('Failed to load employee exit records');
    } finally {
      setLoading(false);
    }
  }, [setToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeCandidates = useMemo(
    () =>
      employees.filter(
        (e) =>
          e.is_active !== false &&
          !EXIT_STATUSES.includes(String(e.employment_status || '')) &&
          String(e.employment_status || '') !== 'Inactive'
      ),
    [employees]
  );

  const exitRecords = useMemo(() => {
    return employees
      .filter((e) => {
        const status = String(e.employment_status || '');
        const parsed = parseEmployeeDocumentField(e.document_url);
        return (
          EXIT_STATUSES.includes(status) ||
          Boolean(e.resignation_date || parsed.exitMeta.resignation_date)
        );
      })
      .map((e) => {
        const parsed = parseEmployeeDocumentField(e.document_url);
        const meta = parsed.exitMeta || {};
        const rDate = String(e.resignation_date || meta.resignation_date || '');
        const nDays = Number(e.notice_period_days || meta.notice_period_days || 30);
        const lwd = String(
          e.last_working_date ||
            e.date_of_leaving ||
            meta.last_working_date ||
            (rDate ? addDaysToIsoDate(rDate, nDays) : '')
        );
        const nStatus = String(
          e.notice_status ||
            meta.notice_status ||
            (e.employment_status === 'Notice Period' ? 'Serving Notice' : 'Notice Served')
        );
        const clearance: EmployeeExitClearance = {
          ...DEFAULT_CLEARANCE,
          ...(meta.clearance || {}),
        };
        const clearedCount = Object.values(clearance).filter(Boolean).length;
        const countdown = computeNoticeCountdown(rDate, lwd, nDays);

        return {
          ...e,
          resignation_date: rDate,
          notice_period_days: nDays,
          last_working_date: lwd,
          notice_status: nStatus,
          exit_reason: String(e.exit_reason || meta.exit_reason || '—'),
          exit_remarks: String(e.exit_remarks || meta.exit_remarks || ''),
          relieving_letter_no: String(meta.relieving_letter_no || ''),
          relieving_issued_date: String(meta.relieving_issued_date || ''),
          clearance,
          clearedCount,
          countdown,
        };
      });
  }, [employees]);

  const filteredExitRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exitRecords.filter((r) => {
      if (statusFilter !== 'ALL' && r.notice_status !== statusFilter && r.employment_status !== statusFilter) {
        return false;
      }
      if (q) {
        const full = `${r.first_name || ''} ${r.last_name || ''} ${r.emp_code || ''} ${r.department || ''} ${r.designation || ''}`.toLowerCase();
        if (!full.includes(q)) return false;
      }
      return true;
    });
  }, [exitRecords, search, statusFilter]);

  const kpis = useMemo(() => {
    return {
      serving: exitRecords.filter((r) => r.notice_status === 'Serving Notice' || r.employment_status === 'Notice Period').length,
      relieved: exitRecords.filter((r) => r.notice_status === 'Notice Served' || r.employment_status === 'Resigned' || r.employment_status === 'Left').length,
      pendingClearance: exitRecords.filter((r) => r.clearedCount < 4).length,
      buyout: exitRecords.filter((r) => r.notice_status === 'Buyout / Waived').length,
    };
  }, [exitRecords]);

  const handleOpenInitiate = () => {
    setSelectedEmpCode(String(activeCandidates[0]?.emp_code || ''));
    const today = new Date().toISOString().slice(0, 10);
    setResignationDate(today);
    setNoticeDays(30);
    setLastWorkingDate(addDaysToIsoDate(today, 30));
    setNoticeStatus('Serving Notice');
    setExitReason('Personal / Career Growth');
    setExitRemarks('');
    setShowInitiateModal(true);
  };

  const handleSaveInitiate = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => String(x.emp_code || '') === selectedEmpCode);
    if (!emp) {
      setToast('Select a staff member first');
      return;
    }
    setSavingNotice(true);
    try {
      const isServing = noticeStatus === 'Serving Notice';
      const empStatus =
        noticeStatus === 'Retired'
          ? 'Retired'
          : noticeStatus === 'Immediate / Terminated'
          ? 'Terminated'
          : isServing
          ? 'Notice Period'
          : 'Resigned';

      const packedDoc = packEmployeeDocumentField(emp.document_url, {
        exitMeta: {
          resignation_date: resignationDate,
          notice_period_days: noticeDays,
          last_working_date: lastWorkingDate,
          notice_status: noticeStatus,
          exit_reason: exitReason,
          exit_remarks: exitRemarks,
          clearance: DEFAULT_CLEARANCE,
        },
      });

      const payload: Record<string, any> = {
        ...emp,
        employment_status: empStatus,
        is_active: isServing,
        resignation_date: resignationDate,
        last_working_date: lastWorkingDate,
        date_of_leaving: isServing ? null : lastWorkingDate,
        document_url: packedDoc,
        updated_at: new Date().toISOString(),
      };

      const res = await saveDocument('employee_master', 'emp_code', payload);
      if (!res.success) throw new Error(res.error || 'Failed to save notice record');

      await logActivity({
        action: `Initiated ${empStatus} (${noticeDays}d notice) for ${emp.first_name} ${emp.last_name} (${emp.emp_code})`,
        module: 'employee_master',
      });

      setToast(`Recorded ${empStatus} for ${emp.first_name} ${emp.last_name}`);
      setShowInitiateModal(false);
      await loadData();
    } catch (err: any) {
      setToast(err?.message || 'Failed to save notice period');
    } finally {
      setSavingNotice(false);
    }
  };

  const openClearanceModal = (emp: Record<string, any>) => {
    setClearanceEmp(emp);
    setClearanceForm({ ...DEFAULT_CLEARANCE, ...(emp.clearance || {}) });
    setClearanceRemarks(emp.exit_remarks || '');
  };

  const getEmployeePlBalance = (emp: Record<string, any>) => {
    const code = String(emp.emp_code || '').toUpperCase();
    const id = String(emp.emp_id || '').toUpperCase();
    const match = leaveBalances.find(
      (b) =>
        String(b.emp_code || '').toUpperCase() === code ||
        String(b.user_id || '').toUpperCase() === id ||
        String(b.employee_name || '').toLowerCase() ===
          `${emp.first_name || ''} ${emp.last_name || ''}`.trim().toLowerCase()
    );
    return Number(match?.current_pl_balance ?? match?.balance_remaining ?? 0);
  };

  const handleSaveClearance = async (markRelieved: boolean) => {
    if (!clearanceEmp) return;
    setSavingClearance(true);
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const letterNo =
        clearanceEmp.relieving_letter_no ||
        (markRelieved ? `REL-${new Date().getFullYear()}-${String(clearanceEmp.emp_code || 'EMP').replace(/[^A-Z0-9]/gi, '').slice(-4)}` : '');

      const packedDoc = packEmployeeDocumentField(clearanceEmp.document_url, {
        exitMeta: {
          resignation_date: clearanceEmp.resignation_date,
          notice_period_days: clearanceEmp.notice_period_days,
          last_working_date: clearanceEmp.last_working_date,
          notice_status: markRelieved ? 'Notice Served' : clearanceEmp.notice_status,
          exit_reason: clearanceEmp.exit_reason,
          exit_remarks: clearanceRemarks,
          relieving_letter_no: letterNo,
          relieving_issued_date: markRelieved ? todayIso : clearanceEmp.relieving_issued_date,
          clearance: clearanceForm,
        },
      });

      const payload: Record<string, any> = {
        ...clearanceEmp,
        employment_status: markRelieved ? 'Resigned' : clearanceEmp.employment_status,
        is_active: markRelieved ? false : clearanceEmp.is_active,
        date_of_leaving: markRelieved
          ? clearanceEmp.last_working_date || todayIso
          : clearanceEmp.date_of_leaving,
        document_url: packedDoc,
        updated_at: new Date().toISOString(),
      };

      const res = await saveDocument('employee_master', 'emp_code', payload);
      if (!res.success) throw new Error(res.error || 'Failed to update exit clearance');

      await logActivity({
        action: `${markRelieved ? 'Relieved & Deactivated' : 'Updated clearance for'} ${clearanceEmp.first_name} ${clearanceEmp.last_name} (${clearanceEmp.emp_code})`,
        module: 'employee_master',
      });

      setToast(
        markRelieved
          ? `${clearanceEmp.first_name} ${clearanceEmp.last_name} marked Relieved & Deactivated`
          : 'Clearance checklist saved'
      );
      setClearanceEmp(null);
      await loadData();
    } catch (err: any) {
      setToast(err?.message || 'Failed to update clearance');
    } finally {
      setSavingClearance(false);
    }
  };

  const handleExportExitCsv = () => {
    downloadCsvFile(
      `Employee_Exit_Notice_Register_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Emp Code',
        'Employee Name',
        'Department',
        'Designation',
        'Employment Status',
        'Notice Status',
        'Resignation Date',
        'Notice Days',
        'Last Working Date',
        'Days Remaining',
        'Clearance (x/4)',
        'Exit Reason',
      ],
      filteredExitRecords.map((r) => [
        r.emp_code,
        `${r.first_name || ''} ${r.last_name || ''}`.trim(),
        r.department || '',
        r.designation || '',
        r.employment_status || '',
        r.notice_status,
        r.resignation_date,
        r.notice_period_days,
        r.last_working_date,
        r.countdown.daysRemaining,
        `${r.clearedCount}/4`,
        r.exit_reason,
      ])
    );
  };

  return (
    <div className="module-view">
      <div className="module-hero no-print">
        <div className="hero-left">
          <div className="hero-title-row">
            <h1>Employee Exit &amp; Notice Period</h1>
            <span className="count-badge">{exitRecords.length} Exit Records</span>
          </div>
          <p>
            Resignation tracking, notice period countdown, departmental clearance, F&amp;F summary, and printable Relieving Letters
          </p>
        </div>
        <div className="hero-actions" style={{ flexWrap: 'wrap' }}>
          <button className="btn-secondary" onClick={handleExportExitCsv}>
            <Download size={16} /> Export CSV
          </button>
          <button className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print / PDF
          </button>
          <button className="btn-secondary" onClick={loadData}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <button className="btn-primary" onClick={handleOpenInitiate}>
            <Plus size={16} /> Initiate Resignation / Notice
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        className="no-print"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#c2410c', textTransform: 'uppercase' }}>Serving Notice</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#9a3412', fontVariantNumeric: 'tabular-nums' }}>{kpis.serving}</div>
          <div style={{ fontSize: '12px', color: '#7c2d12' }}>Active until Last Working Date</div>
        </div>
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#15803d', textTransform: 'uppercase' }}>Notice Served / Relieved</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#166534', fontVariantNumeric: 'tabular-nums' }}>{kpis.relieved}</div>
          <div style={{ fontSize: '12px', color: '#15803d' }}>Exited &amp; separated staff</div>
        </div>
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#1d4ed8', textTransform: 'uppercase' }}>Pending Clearance</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#1e40af', fontVariantNumeric: 'tabular-nums' }}>{kpis.pendingClearance}</div>
          <div style={{ fontSize: '12px', color: '#1e40af' }}>Awaiting ID / Library / Accounts</div>
        </div>
        <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '14px 16px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>Buyout / Waived</div>
          <div style={{ fontSize: '24px', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{kpis.buyout}</div>
          <div style={{ fontSize: '12px', color: '#64748b' }}>Shortened or waived notice</div>
        </div>
      </div>

      {/* Filters */}
      <div className="studio-filters-card no-print" style={{ marginBottom: '14px' }}>
        <div className="search-box">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search by employee name, code, department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="filter-group">
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="ALL">All Exit Statuses</option>
            <option value="Serving Notice">Serving Notice</option>
            <option value="Notice Served">Notice Served</option>
            <option value="Buyout / Waived">Buyout / Waived</option>
            <option value="Immediate / Terminated">Immediate / Terminated</option>
            <option value="Retired">Retired</option>
          </select>
        </div>
      </div>

      {/* Exit Register Table */}
      <div className={`data-card ${letterEmp ? 'no-print' : 'printable-content'}`}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Emp Code</th>
                <th>Employee</th>
                <th>Department / Role</th>
                <th>Status</th>
                <th>Resignation Date</th>
                <th>Notice Days</th>
                <th>Last Working Date</th>
                <th>Countdown</th>
                <th>Clearance</th>
                <th className="no-print" style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '32px' }}>
                    <RefreshCw size={20} className="spin" />
                  </td>
                </tr>
              ) : filteredExitRecords.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '36px', color: '#64748b' }}>
                    <UserMinus size={32} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                    <div style={{ fontWeight: 600 }}>No exit or notice period records found.</div>
                    <div style={{ fontSize: '12px', marginTop: '4px' }}>
                      Click &ldquo;Initiate Resignation / Notice&rdquo; to place an employee on notice period.
                    </div>
                  </td>
                </tr>
              ) : (
                filteredExitRecords.map((r) => (
                  <tr key={String(r.emp_code || r.emp_id)}>
                    <td style={{ fontWeight: 700, color: '#1e40af' }}>{r.emp_code}</td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>
                        {`${r.first_name || ''} ${r.last_name || ''}`.trim()}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{r.exit_reason}</div>
                    </td>
                    <td>
                      <div>{r.department || '—'}</div>
                      <div style={{ fontSize: '11px', color: '#64748b' }}>{r.designation || ''}</div>
                    </td>
                    <td>
                      <span
                        style={{
                          fontSize: '12px',
                          fontWeight: 700,
                          color:
                            r.notice_status === 'Serving Notice'
                              ? '#c2410c'
                              : r.notice_status === 'Notice Served'
                              ? '#15803d'
                              : '#475569',
                        }}
                      >
                        {r.notice_status}
                      </span>
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.resignation_date || '—'}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.notice_period_days}d</td>
                    <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{r.last_working_date || '—'}</td>
                    <td style={{ fontSize: '12px', fontVariantNumeric: 'tabular-nums' }}>
                      {r.notice_status === 'Serving Notice' ? (
                        r.countdown.isCompleted ? (
                          <span style={{ color: '#c2410c', fontWeight: 700 }}>Notice Completed (Due Relieving)</span>
                        ) : (
                          <span style={{ color: '#0f3661', fontWeight: 600 }}>
                            <Clock size={12} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                            {r.countdown.daysServed}d served · {r.countdown.daysRemaining}d left
                          </span>
                        )
                      ) : (
                        <span style={{ color: '#15803d', fontWeight: 600 }}>Completed</span>
                      )}
                    </td>
                    <td style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: r.clearedCount === 4 ? '#15803d' : '#b45309' }}>
                      {r.clearedCount}/4 Cleared
                    </td>
                    <td className="no-print" style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => openClearanceModal(r)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            background: '#fff',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Clearance &amp; F&amp;F
                        </button>
                        <button
                          type="button"
                          onClick={() => setLetterEmp(r)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: '6px',
                            border: 'none',
                            background: '#0f3661',
                            color: '#fff',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <FileCheck2 size={12} /> Letter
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

      {/* Initiate Resignation / Notice Modal */}
      {showInitiateModal && (
        <div className="modal-bg" style={{ zIndex: 1100 }}>
          <div className="record-modal" style={{ maxWidth: '580px', width: '94vw', overflow: 'hidden' }}>
            <div style={{ padding: '14px 20px', background: '#0f3661', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>Initiate Resignation / Notice Period</h2>
              <button type="button" onClick={() => setShowInitiateModal(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveInitiate} style={{ padding: '18px 20px', display: 'grid', gap: '12px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 700 }}>
                <span>Select Active Staff Member</span>
                <select
                  required
                  value={selectedEmpCode}
                  onChange={(e) => setSelectedEmpCode(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                >
                  {activeCandidates.map((e) => (
                    <option key={e.emp_code} value={e.emp_code}>
                      {e.first_name} {e.last_name} ({e.emp_code} · {e.department || 'Staff'})
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                  <span>Resignation Date</span>
                  <input
                    type="date"
                    required
                    value={resignationDate}
                    onChange={(e) => {
                      setResignationDate(e.target.value);
                      setLastWorkingDate(addDaysToIsoDate(e.target.value, noticeDays));
                    }}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                  <span>Notice Period</span>
                  <select
                    value={noticeDays}
                    onChange={(e) => {
                      const d = Number(e.target.value);
                      setNoticeDays(d);
                      setLastWorkingDate(addDaysToIsoDate(resignationDate, d));
                    }}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  >
                    <option value={15}>15 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={45}>45 Days</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                  <span>Last Working Date</span>
                  <input
                    type="date"
                    required
                    value={lastWorkingDate}
                    onChange={(e) => setLastWorkingDate(e.target.value)}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  />
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                  <span>Notice Status</span>
                  <select
                    value={noticeStatus}
                    onChange={(e) => setNoticeStatus(e.target.value as any)}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  >
                    <option value="Serving Notice">Serving Notice (Active)</option>
                    <option value="Buyout / Waived">Buyout / Waived (Exited)</option>
                    <option value="Notice Served">Notice Served (Exited)</option>
                    <option value="Immediate / Terminated">Immediate / Terminated</option>
                    <option value="Retired">Retired</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                  <span>Exit Reason</span>
                  <input
                    type="text"
                    value={exitReason}
                    onChange={(e) => setExitReason(e.target.value)}
                    style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                  />
                </label>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                <span>HR / Principal Remarks</span>
                <textarea
                  rows={2}
                  value={exitRemarks}
                  onChange={(e) => setExitRemarks(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                <button type="button" onClick={() => setShowInitiateModal(false)} style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button type="submit" disabled={savingNotice} style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', background: '#0f3661', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {savingNotice ? 'Saving...' : 'Save Notice Period'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clearance & F&F Modal */}
      {clearanceEmp && (
        <div className="modal-bg" style={{ zIndex: 1100 }}>
          <div className="record-modal" style={{ maxWidth: '580px', width: '94vw', overflow: 'hidden' }}>
            <div style={{ padding: '14px 20px', background: '#0f3661', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>
                  Exit Clearance &amp; F&amp;F Settlement
                </h2>
                <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1' }}>
                  {clearanceEmp.first_name} {clearanceEmp.last_name} ({clearanceEmp.emp_code})
                </p>
              </div>
              <button type="button" onClick={() => setClearanceEmp(null)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: '18px 20px', display: 'grid', gap: '14px' }}>
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <div>
                  <div style={{ color: '#64748b' }}>Basic Monthly Salary</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
                    {formatInr(Number(clearanceEmp.basic_salary || 0))}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b' }}>Current PL Balance</div>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#15803d', fontVariantNumeric: 'tabular-nums' }}>
                    {getEmployeePlBalance(clearanceEmp)} PL
                  </div>
                </div>
                <div>
                  <div style={{ color: '#64748b' }}>Last Working Date</div>
                  <div style={{ fontSize: '15px', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {clearanceEmp.last_working_date || '—'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gap: '8px' }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>Departmental Clearance Checklist</div>
                {(
                  [
                    ['id_card_returned', 'Staff ID Card, Keys & Biometric Token Returned'],
                    ['academic_handover', 'Class Registers, Syllabus & Exam Records Handed Over'],
                    ['library_cleared', 'Library Books & Lab Equipment Cleared'],
                    ['accounts_settled', 'Salary Advance, Loans & Accounts Settled'],
                  ] as const
                ).map(([key, text]) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={clearanceForm[key]}
                      onChange={(e) => setClearanceForm((p) => ({ ...p, [key]: e.target.checked }))}
                    />
                    <span>{text}</span>
                  </label>
                ))}
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12px', fontWeight: 600 }}>
                <span>Settlement / Handover Notes</span>
                <textarea
                  rows={2}
                  value={clearanceRemarks}
                  onChange={(e) => setClearanceRemarks(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1' }}
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => setClearanceEmp(null)} style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                  Close
                </button>
                <button
                  type="button"
                  disabled={savingClearance}
                  onClick={() => handleSaveClearance(false)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #0f3661', background: '#eff6ff', color: '#0f3661', fontWeight: 700, cursor: 'pointer' }}
                >
                  Save Checklist
                </button>
                <button
                  type="button"
                  disabled={savingClearance}
                  onClick={() => handleSaveClearance(true)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '8px',
                    border: 'none',
                    background: '#16a34a',
                    color: '#fff',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <CheckCircle2 size={15} /> Mark Relieved &amp; Deactivate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Relieving / Experience Letter Modal */}
      {letterEmp && (
        <div className="modal-bg printable-modal-overlay" style={{ zIndex: 1120 }}>
          <div className="record-modal printable-modal-card" style={{ maxWidth: '820px', width: '94vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="no-print" style={{ padding: '14px 20px', background: '#0f3661', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>Relieving &amp; Service Certificate</h2>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => window.print()}
                  style={{ padding: '6px 12px', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}
                >
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button type="button" onClick={() => setLetterEmp(null)} style={{ background: 'rgba(255,255,255,0.14)', border: 'none', color: '#fff', borderRadius: '8px', width: '32px', height: '32px', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="printable-content" style={{ padding: '34px 40px', overflowY: 'auto', background: '#fff', color: '#0f172a', lineHeight: 1.7 }}>
              <div style={{ textAlign: 'center', borderBottom: '2px solid #0f3661', paddingBottom: '12px', marginBottom: '22px' }}>
                <div style={{ fontSize: '21px', fontWeight: 800, color: '#0f3661' }}>ST. JOHN&apos;S ENGLISH SCHOOL</div>
                <div style={{ fontSize: '12px', color: '#475569' }}>Dankuni, Hooghly, West Bengal · Office of Human Resources</div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', fontWeight: 700, marginBottom: '20px' }}>
                <span>Ref No: {letterEmp.relieving_letter_no || `REL-${new Date().getFullYear()}-${String(letterEmp.emp_code || '001')}`}</span>
                <span>Date: {letterEmp.relieving_issued_date || new Date().toISOString().slice(0, 10)}</span>
              </div>
              <h3 style={{ textAlign: 'center', textDecoration: 'underline', fontSize: '16px', marginBottom: '22px' }}>
                RELIEVING &amp; EXPERIENCE CERTIFICATE
              </h3>
              <p>
                This is to certify that <b>{letterEmp.first_name} {letterEmp.last_name}</b> (Employee Code: <b>{letterEmp.emp_code}</b>) served in our institution in the capacity of <b>{letterEmp.designation || 'Staff Member'}</b> in the <b>{letterEmp.department || 'General'}</b> department from <b>{letterEmp.date_of_joining || '—'}</b> to <b>{letterEmp.last_working_date || '—'}</b>.
              </p>
              <p>
                Their resignation submitted on <b>{letterEmp.resignation_date || '—'}</b> with a notice period of <b>{letterEmp.notice_period_days} days</b> ({letterEmp.notice_status}) has been duly accepted by the management.
              </p>
              <p>
                During their tenure, their conduct and work performance were found to be sincere and satisfactory. They have completed all departmental handovers and accounts clearance ({letterEmp.clearedCount}/4 items cleared), and stand relieved from duties after school hours on <b>{letterEmp.last_working_date || '—'}</b>.
              </p>
              <p>We wish them every success in all future endeavours.</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '60px', fontSize: '13px', fontWeight: 700 }}>
                <div>HR Coordinator</div>
                <div>Principal / Management</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
