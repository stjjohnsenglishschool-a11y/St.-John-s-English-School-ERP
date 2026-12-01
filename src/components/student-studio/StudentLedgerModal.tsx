import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  IndianRupee,
  Printer,
  Search,
  X,
} from 'lucide-react';
import { ACADEMIC_MONTHS } from '../fee-collection/constants';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import { downloadCsvFile, formatInr } from '../reports/reportExports';

export interface StudentLedgerModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: Array<Record<string, any>>;
  feeStructures: Array<Record<string, any>>;
  feeReceipts: Array<Record<string, any>>;
  initialStudent?: Record<string, any> | null;
  initialTab?: 'outstanding' | 'ledger';
  onCollectFee?: (studentId: string) => void;
}

export function getSessionElapsedMonths(academicYear: string): number {
  const currentSession = getCurrentAcademicYear();
  if (academicYear === currentSession) {
    const m = new Date().getMonth() + 1;
    return m >= 4 ? m - 3 : m + 9;
  }
  const selStart = parseInt(academicYear.split('-')[0], 10);
  const curStart = parseInt(currentSession.split('-')[0], 10);
  if (!isNaN(selStart) && !isNaN(curStart)) {
    return selStart < curStart ? 12 : 1;
  }
  return 12;
}

export function resolveStudentMonthlyTuition(
  className: string,
  feeStructures: Array<Record<string, any>>
): number {
  const cls = String(className || '').trim().toUpperCase();
  const match = feeStructures.find((fs) => {
    const fsCls = String(fs.class_name || '').trim().toUpperCase();
    const fType = String(fs.fee_type || '').toLowerCase();
    return fsCls === cls && (fType.includes('tuition') || fType.includes('monthly'));
  });
  if (match) return Number(match.monthly_fee ?? match.amount ?? 800);
  const anyClassMatch = feeStructures.find(
    (fs) => String(fs.class_name || '').trim().toUpperCase() === cls
  );
  if (anyClassMatch) return Number(anyClassMatch.monthly_fee ?? anyClassMatch.amount ?? 800);
  return 800;
}

export function computeStudentFinancialLedger(
  student: Record<string, any>,
  feeStructures: Array<Record<string, any>>,
  feeReceipts: Array<Record<string, any>>,
  session: string
) {
  const admNo = String(student.admission_no || '').trim().toUpperCase();
  const stuId = String(student.student_id || '').trim().toUpperCase();
  const stuName = String(student.full_name || '').trim().toUpperCase();
  const monthlyRate = resolveStudentMonthlyTuition(String(student.class_name || ''), feeStructures);
  const elapsedMonths = getSessionElapsedMonths(session);
  const isLeft = student.student_status === 'Left' || student.is_active === false;

  const studentReceipts = feeReceipts
    .filter((r) => {
      if (String(r.receipt_scope || '') === 'general') return false;
      const rSession = String(r.academic_year || session);
      if (session && rSession && rSession !== session) return false;
      const rAdm = String(r.admission_no || '').trim().toUpperCase();
      const rId = String(r.student_id || '').trim().toUpperCase();
      const rName = String(r.student_name || '').trim().toUpperCase();
      return (
        (admNo && (rAdm === admNo || rId === admNo)) ||
        (stuId && (rId === stuId || rAdm === stuId)) ||
        (stuName && rName === stuName)
      );
    })
    .sort((a, b) =>
      String(a.payment_date || a.created_at || '').localeCompare(
        String(b.payment_date || b.created_at || '')
      )
    );

  // Month-by-month breakdown (April .. March)
  const monthRows = ACADEMIC_MONTHS.map((month, idx) => {
    const monthReceipts = studentReceipts.filter(
      (r) => String(r.due_month || '').toLowerCase() === month.toLowerCase()
    );
    const hasReceipt = monthReceipts.length > 0;
    const isElapsed = idx + 1 <= elapsedMonths;
    const billed = hasReceipt
      ? monthReceipts.reduce(
          (sum, r) => sum + Number(r.total_payable ?? r.amount_due ?? r.fees_amount ?? 0),
          0
        )
      : isElapsed && !isLeft
      ? monthlyRate
      : 0;
    const paid = monthReceipts.reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);
    const fine = monthReceipts.reduce((sum, r) => {
      const waived = Boolean(r.fine_waived && r.waive_approved_by_principal);
      return sum + (waived ? 0 : Number(r.fine_amount || 0));
    }, 0);
    const balance = Math.max(0, billed - paid);

    let status: 'Paid' | 'Partial' | 'Unpaid' | 'Upcoming' = 'Upcoming';
    if (hasReceipt) {
      status = balance <= 0 ? 'Paid' : 'Partial';
    } else if (isElapsed && !isLeft) {
      status = 'Unpaid';
    }

    return {
      month,
      monthNo: idx + 1,
      expectedTuition: monthlyRate,
      billed,
      paid,
      fine,
      balance,
      status,
      receipts: monthReceipts,
    };
  });

  // Receipts not tied to one of the 12 month labels (e.g., 'One-Time / Annual', 'Other / General')
  const nonMonthlyReceipts = studentReceipts.filter(
    (r) => !ACADEMIC_MONTHS.some((m) => m.toLowerCase() === String(r.due_month || '').toLowerCase())
  );
  const nonMonthlyBilled = nonMonthlyReceipts.reduce(
    (sum, r) => sum + Number(r.total_payable ?? r.amount_due ?? r.fees_amount ?? 0),
    0
  );
  const nonMonthlyPaid = nonMonthlyReceipts.reduce((sum, r) => sum + Number(r.amount_paid || 0), 0);

  const totalBilled = monthRows.reduce((s, m) => s + m.billed, 0) + nonMonthlyBilled;
  const totalPaid = monthRows.reduce((s, m) => s + m.paid, 0) + nonMonthlyPaid;
  const totalOutstanding = Math.max(0, totalBilled - totalPaid);
  const unpaidMonths = monthRows.filter((m) => m.status === 'Unpaid' || m.status === 'Partial').map((m) => m.month.slice(0, 3));

  return {
    monthlyRate,
    elapsedMonths,
    monthRows,
    studentReceipts,
    nonMonthlyReceipts,
    totalBilled,
    totalPaid,
    totalOutstanding,
    unpaidMonths,
  };
}

export default function StudentLedgerModal({
  isOpen,
  onClose,
  students,
  feeStructures,
  feeReceipts,
  initialStudent,
  initialTab = 'outstanding',
  onCollectFee,
}: StudentLedgerModalProps) {
  const [tab, setTab] = useState<'outstanding' | 'ledger'>(
    initialStudent ? 'ledger' : initialTab
  );
  const [session, setSession] = useState<string>(getCurrentAcademicYear());
  const [filterClass, setFilterClass] = useState<string>('');
  const [onlyDues, setOnlyDues] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    String(initialStudent?.admission_no || initialStudent?.student_id || '')
  );

  React.useEffect(() => {
    if (isOpen) {
      if (initialStudent) {
        setSelectedStudentId(String(initialStudent.admission_no || initialStudent.student_id || ''));
        setTab('ledger');
      } else {
        setTab(initialTab);
      }
    }
  }, [isOpen, initialStudent, initialTab]);

  const classOptions = useMemo(
    () => Array.from(new Set(students.map((s) => String(s.class_name || '')).filter(Boolean))),
    [students]
  );

  const outstandingRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (filterClass && String(s.class_name || '') !== filterClass) return false;
        if (q) {
          const text = `${s.full_name || ''} ${s.admission_no || ''} ${s.father_name || ''} ${s.father_mobile || ''}`.toLowerCase();
          if (!text.includes(q)) return false;
        }
        return true;
      })
      .map((s) => {
        const ledger = computeStudentFinancialLedger(s, feeStructures, feeReceipts, session);
        return {
          student: s,
          ...ledger,
        };
      })
      .filter((row) => (onlyDues ? row.totalOutstanding > 0 : true))
      .sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }, [students, feeStructures, feeReceipts, session, filterClass, onlyDues, search]);

  const totals = useMemo(() => {
    return outstandingRows.reduce(
      (acc, r) => {
        acc.billed += r.totalBilled;
        acc.paid += r.totalPaid;
        acc.due += r.totalOutstanding;
        return acc;
      },
      { billed: 0, paid: 0, due: 0 }
    );
  }, [outstandingRows]);

  const activeLedgerStudent = useMemo(() => {
    return (
      students.find(
        (s) =>
          String(s.admission_no || '') === selectedStudentId ||
          String(s.student_id || '') === selectedStudentId
      ) || students[0] || null
    );
  }, [students, selectedStudentId]);

  const activeLedger = useMemo(() => {
    if (!activeLedgerStudent) return null;
    return computeStudentFinancialLedger(activeLedgerStudent, feeStructures, feeReceipts, session);
  }, [activeLedgerStudent, feeStructures, feeReceipts, session]);

  const handleExportOutstandingCsv = () => {
    downloadCsvFile(
      `Student_Outstanding_Dues_${session}.csv`,
      [
        'Admission No',
        'Student Name',
        'Class',
        'Section',
        'Father Name',
        'Mobile',
        'Monthly Rate (INR)',
        'Total Demand (INR)',
        'Total Paid (INR)',
        'Outstanding Balance (INR)',
        'Unpaid Months',
      ],
      outstandingRows.map((r) => [
        r.student.admission_no,
        r.student.full_name,
        r.student.class_name,
        r.student.section || 'A',
        r.student.father_name || '',
        r.student.father_mobile || '',
        r.monthlyRate,
        r.totalBilled,
        r.totalPaid,
        r.totalOutstanding,
        r.unpaidMonths.join('; '),
      ])
    );
  };

  const handleExportLedgerCsv = () => {
    if (!activeLedgerStudent || !activeLedger) return;
    downloadCsvFile(
      `Student_Ledger_${activeLedgerStudent.admission_no || 'student'}_${session}.csv`,
      ['Month', 'Status', 'Expected Tuition', 'Total Billed', 'Fine', 'Paid', 'Carry Forward Due'],
      activeLedger.monthRows.map((m) => [
        m.month,
        m.status,
        m.expectedTuition,
        m.billed,
        m.fine,
        m.paid,
        m.balance,
      ])
    );
  };

  if (!isOpen) return null;

  return (
    <div className="modal-bg printable-modal-overlay" style={{ zIndex: 1100 }}>
      <div
        className="record-modal printable-modal-card"
        style={{
          maxWidth: '1080px',
          width: '96vw',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div
          className="no-print"
          style={{
            padding: '14px 22px',
            background: '#0f3661',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <BookOpen size={20} />
            <div>
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>
                Student Ledger &amp; Outstanding Dues
              </h2>
              <p style={{ margin: 0, fontSize: '12px', color: '#cbd5e1' }}>
                April – March session statement, unpaid dues directory, and carry-forward ledger
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              onClick={() => window.print()}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              <Printer size={14} /> Print / PDF
            </button>
            <button
              type="button"
              onClick={tab === 'outstanding' ? handleExportOutstandingCsv : handleExportLedgerCsv}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(255,255,255,0.12)',
                color: '#fff',
                fontWeight: 600,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              <Download size={14} /> Download CSV
            </button>
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'rgba(255,255,255,0.14)',
                border: 'none',
                color: '#fff',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Sub-nav & filters */}
        <div
          className="no-print"
          style={{
            padding: '12px 22px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => setTab('outstanding')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: tab === 'outstanding' ? '1.5px solid #0f3661' : '1px solid #cbd5e1',
                background: tab === 'outstanding' ? '#0f3661' : '#fff',
                color: tab === 'outstanding' ? '#fff' : '#334155',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              School-Wide Outstanding ({outstandingRows.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('ledger')}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                border: tab === 'ledger' ? '1.5px solid #0f3661' : '1px solid #cbd5e1',
                background: tab === 'ledger' ? '#0f3661' : '#fff',
                color: tab === 'ledger' ? '#fff' : '#334155',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Individual Student Ledger
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              value={session}
              onChange={(e) => setSession(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600 }}
            >
              {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                <option key={yr} value={yr}>Session {yr}</option>
              ))}
            </select>

            {tab === 'outstanding' ? (
              <>
                <select
                  value={filterClass}
                  onChange={(e) => setFilterClass(e.target.value)}
                  style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                >
                  <option value="">All Classes</option>
                  {classOptions.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <Search size={14} style={{ position: 'absolute', left: '8px', color: '#64748b' }} />
                  <input
                    type="text"
                    placeholder="Search student or Adm No..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    style={{ padding: '6px 10px 6px 28px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', width: '190px' }}
                  />
                </div>
                <label style={{ fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px', cursor: 'pointer', color: '#334155' }}>
                  <input type="checkbox" checked={onlyDues} onChange={(e) => setOnlyDues(e.target.checked)} />
                  Only Pending Dues
                </label>
              </>
            ) : (
              <select
                value={String(activeLedgerStudent?.admission_no || activeLedgerStudent?.student_id || '')}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', minWidth: '240px', fontWeight: 600 }}
              >
                {students.map((s) => {
                  const id = String(s.admission_no || s.student_id || '');
                  return (
                    <option key={id} value={id}>
                      {s.full_name} ({s.admission_no} · {s.class_name})
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        </div>

        <div className="printable-content" style={{ padding: '18px 22px', overflowY: 'auto', flex: 1 }}>
          {tab === 'outstanding' ? (
            <>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '12px',
                  marginBottom: '16px',
                }}
              >
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Students Listed</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{outstandingRows.length}</div>
                </div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Expected Demand ({session})</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#0f3661', fontVariantNumeric: 'tabular-nums' }}>{formatInr(totals.billed)}</div>
                </div>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#15803d', textTransform: 'uppercase' }}>Collected So Far</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#15803d', fontVariantNumeric: 'tabular-nums' }}>{formatInr(totals.paid)}</div>
                </div>
                <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#c2410c', textTransform: 'uppercase' }}>Total Outstanding Due</div>
                  <div style={{ fontSize: '20px', fontWeight: 800, color: '#c2410c', fontVariantNumeric: 'tabular-nums' }}>{formatInr(totals.due)}</div>
                </div>
              </div>

              <div className="table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Admission No</th>
                      <th>Student Name</th>
                      <th>Class</th>
                      <th>Father / Contact</th>
                      <th>Demand</th>
                      <th>Paid</th>
                      <th>Outstanding Due</th>
                      <th>Unpaid Months</th>
                      <th className="no-print" style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outstandingRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ textAlign: 'center', padding: '28px', color: '#64748b' }}>
                          No students match the current outstanding filter.
                        </td>
                      </tr>
                    ) : (
                      outstandingRows.map((row) => (
                        <tr key={String(row.student.admission_no || row.student.student_id)}>
                          <td style={{ fontWeight: 600, color: '#1e40af' }}>{row.student.admission_no}</td>
                          <td style={{ fontWeight: 600 }}>{row.student.full_name}</td>
                          <td>{row.student.class_name} - {row.student.section || 'A'}</td>
                          <td style={{ fontSize: '12px' }}>
                            <div>{row.student.father_name || '—'}</div>
                            <div style={{ color: '#64748b' }}>{row.student.father_mobile || ''}</div>
                          </td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(row.totalBilled)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(row.totalPaid)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: row.totalOutstanding > 0 ? '#c2410c' : '#15803d', fontWeight: 700 }}>
                            {formatInr(row.totalOutstanding)}
                          </td>
                          <td style={{ fontSize: '12px', color: '#475569' }}>
                            {row.unpaidMonths.length > 0 ? row.unpaidMonths.join(', ') : 'All Clear'}
                          </td>
                          <td className="no-print" style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '6px' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedStudentId(String(row.student.admission_no || row.student.student_id || ''));
                                  setTab('ledger');
                                }}
                                style={{ padding: '4px 9px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}
                              >
                                Ledger
                              </button>
                              {onCollectFee && (
                                <button
                                  type="button"
                                  onClick={() => onCollectFee(String(row.student.student_id || row.student.admission_no || ''))}
                                  style={{ padding: '4px 9px', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '11px', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                >
                                  <IndianRupee size={11} /> Collect
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : activeLedgerStudent && activeLedger ? (
            <>
              <div
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '16px',
                  marginBottom: '16px',
                  background: '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    St. John&apos;s English School · Student Fee Passbook ({session})
                  </div>
                  <h3 style={{ margin: '4px 0', fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
                    {activeLedgerStudent.full_name} ({activeLedgerStudent.admission_no})
                  </h3>
                  <div style={{ fontSize: '12px', color: '#475569' }}>
                    Class: <b>{activeLedgerStudent.class_name} - {activeLedgerStudent.section || 'A'}</b> · Father: <b>{activeLedgerStudent.father_name || '—'}</b> · Monthly Tuition: <b>{formatInr(activeLedger.monthlyRate)}</b>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>Total Demand</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{formatInr(activeLedger.totalBilled)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '11px', color: '#15803d', fontWeight: 600 }}>Total Paid</div>
                    <div style={{ fontSize: '16px', fontWeight: 800, color: '#15803d', fontVariantNumeric: 'tabular-nums' }}>{formatInr(activeLedger.totalPaid)}</div>
                  </div>
                  <div style={{ textAlign: 'right', padding: '6px 12px', borderRadius: '8px', background: activeLedger.totalOutstanding > 0 ? '#fff7ed' : '#f0fdf4', border: `1px solid ${activeLedger.totalOutstanding > 0 ? '#fed7aa' : '#bbf7d0'}` }}>
                    <div style={{ fontSize: '11px', color: activeLedger.totalOutstanding > 0 ? '#c2410c' : '#15803d', fontWeight: 700 }}>Net Carry-Forward Due</div>
                    <div style={{ fontSize: '17px', fontWeight: 800, color: activeLedger.totalOutstanding > 0 ? '#c2410c' : '#15803d', fontVariantNumeric: 'tabular-nums' }}>{formatInr(activeLedger.totalOutstanding)}</div>
                  </div>
                </div>
              </div>

              <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                Month-by-Month Schedule (April – March)
              </h4>
              <div className="table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: '10px', marginBottom: '18px' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Status</th>
                      <th>Base Tuition</th>
                      <th>Total Billed</th>
                      <th>Late Fine</th>
                      <th>Paid</th>
                      <th>Due Balance</th>
                      <th>Receipt Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeLedger.monthRows.map((m) => (
                      <tr key={m.month}>
                        <td style={{ fontWeight: 600 }}>{m.month}</td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              color:
                                m.status === 'Paid'
                                  ? '#15803d'
                                  : m.status === 'Partial'
                                  ? '#b45309'
                                  : m.status === 'Unpaid'
                                  ? '#b91c1c'
                                  : '#64748b',
                            }}
                          >
                            {m.status}
                          </span>
                        </td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(m.expectedTuition)}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(m.billed)}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(m.fine)}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(m.paid)}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: m.balance > 0 ? '#b91c1c' : '#475569', fontWeight: 700 }}>
                          {formatInr(m.balance)}
                        </td>
                        <td style={{ fontSize: '12px', color: '#475569' }}>
                          {m.receipts.length > 0
                            ? m.receipts.map((r) => `${r.receipt_no || r.fee_id} (${r.payment_date || ''})`).join(', ')
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h4 style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>
                Chronological Receipt &amp; Itemised Charges History ({activeLedger.studentReceipts.length} Transactions)
              </h4>
              <div className="table-wrap" style={{ border: '1px solid #e2e8f0', borderRadius: '10px' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Receipt No</th>
                      <th>Fee / Income Head</th>
                      <th>Month</th>
                      <th>Copies / Extra Items &amp; Prev Due</th>
                      <th>Total Bill</th>
                      <th>Paid</th>
                      <th>Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeLedger.studentReceipts.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                          No fee receipts recorded yet for this student in session {session}.
                        </td>
                      </tr>
                    ) : (
                      activeLedger.studentReceipts.map((r, i) => {
                        const extras = Array.isArray(r.extra_items) ? r.extra_items : [];
                        const prevDue = Number(r.previous_due_amount || 0);
                        return (
                          <tr key={String(r.fee_id || r.receipt_no || i)}>
                            <td>{r.payment_date || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{r.receipt_no || r.fee_id || '—'}</td>
                            <td style={{ fontWeight: 600 }}>{r.fee_type || 'Fee'}</td>
                            <td>{r.due_month || '—'}</td>
                            <td style={{ fontSize: '12px' }}>
                              {extras.length > 0
                                ? extras.map((it: any) => `${it.name} (₹${it.amount})`).join(', ')
                                : ''}
                              {prevDue > 0 ? `${extras.length ? ' · ' : ''}Prev Due ₹${prevDue}` : ''}
                              {extras.length === 0 && prevDue === 0 ? '—' : ''}
                            </td>
                            <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(Number(r.total_payable ?? r.amount_due ?? r.fees_amount ?? 0))}</td>
                            <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 700 }}>{formatInr(Number(r.amount_paid || 0))}</td>
                            <td>{r.payment_mode || 'Cash'}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
