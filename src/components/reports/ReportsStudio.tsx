import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  ChevronRight,
  Download,
  IndianRupee,
  Package,
  Printer,
  RefreshCw,
  UsersRound,
} from 'lucide-react';
import { fetchCollectionData } from '../../lib/supabase';
import { ACADEMIC_YEAR_OPTIONS, getCurrentAcademicYear } from '../../lib/academicYear';
import { loadAllBooksVendorData } from '../../lib/booksVendorDb';
import { computeAllBillSummaries, computeVendorSummaries } from '../../lib/booksVendorEngine';
import { ACADEMIC_MONTHS } from '../fee-collection/constants';
import {
  computeStudentFinancialLedger,
  getSessionElapsedMonths,
  resolveStudentMonthlyTuition,
} from '../student-studio/StudentLedgerModal';
import { computeNoticeCountdown, parseEmployeeDocumentField } from '../../lib/employeeExitUtils';
import { downloadCsvFile, formatInr } from './reportExports';
import ReportDrilldownModal, { DrilldownDataset } from './ReportDrilldownModal';

export interface ReportsStudioProps {
  setToast: (msg: string) => void;
  onNavigate?: (modKey: string) => void;
}

type ReportTab = 'monthly' | 'fees' | 'attendance' | 'hr' | 'books_assets';

const MONTH_INDEX_TO_NAME: Record<number, string> = {
  1: 'January',
  2: 'February',
  3: 'March',
  4: 'April',
  5: 'May',
  6: 'June',
  7: 'July',
  8: 'August',
  9: 'September',
  10: 'October',
  11: 'November',
  12: 'December',
};

function resolveMonthName(dateStr?: unknown, monthHint?: unknown): string {
  const hint = String(monthHint || '').trim();
  const matchedHint = ACADEMIC_MONTHS.find((m) => m.toLowerCase() === hint.toLowerCase() || hint.toLowerCase().startsWith(m.toLowerCase().slice(0, 3)));
  if (matchedHint) return matchedHint;

  const raw = String(dateStr || '').trim();
  if (raw) {
    const dt = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
    if (!isNaN(dt.getTime())) {
      return MONTH_INDEX_TO_NAME[dt.getMonth() + 1] || 'April';
    }
  }
  return MONTH_INDEX_TO_NAME[new Date().getMonth() + 1] || 'April';
}

function getDateAcademicYear(dateStr?: unknown, explicitSession?: unknown): string {
  const s = String(explicitSession || '').trim();
  if (s && /^\d{4}-\d{2}$/.test(s)) return s;
  const raw = String(dateStr || '').trim();
  if (raw) {
    const dt = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
    if (!isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = dt.getMonth() + 1;
      const start = m >= 4 ? y : y - 1;
      return `${start}-${String(start + 1).slice(-2)}`;
    }
  }
  return getCurrentAcademicYear();
}

export default function ReportsStudio({ setToast, onNavigate }: ReportsStudioProps) {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>('monthly');
  const [session, setSession] = useState<string>(getCurrentAcademicYear());
  const [monthFilter, setMonthFilter] = useState<string>('ALL');
  const [drilldown, setDrilldown] = useState<DrilldownDataset | null>(null);

  const [data, setData] = useState<{
    students: Array<Record<string, any>>;
    employees: Array<Record<string, any>>;
    feeStructures: Array<Record<string, any>>;
    feeReceipts: Array<Record<string, any>>;
    legacyIncomes: Array<Record<string, any>>;
    expenses: Array<Record<string, any>>;
    salarySlips: Array<Record<string, any>>;
    studentAttendance: Array<Record<string, any>>;
    employeeAttendance: Array<Record<string, any>>;
    leaveApplications: Array<Record<string, any>>;
    leaveBalances: Array<Record<string, any>>;
    assets: Array<Record<string, any>>;
    inventory: Array<Record<string, any>>;
    booksVendor: Awaited<ReturnType<typeof loadAllBooksVendorData>> | null;
    otherVendor: Awaited<ReturnType<typeof loadAllBooksVendorData>> | null;
  }>({
    students: [],
    employees: [],
    feeStructures: [],
    feeReceipts: [],
    legacyIncomes: [],
    expenses: [],
    salarySlips: [],
    studentAttendance: [],
    employeeAttendance: [],
    leaveApplications: [],
    leaveBalances: [],
    assets: [],
    inventory: [],
    booksVendor: null,
    otherVendor: null,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [
        students,
        employees,
        feeStructures,
        feeReceipts,
        legacyIncomes,
        expenses,
        salarySlips,
        studentAttendance,
        employeeAttendance,
        leaveApplications,
        leaveBalances,
        assets,
        inventory,
        booksVendor,
        otherVendor,
      ] = await Promise.all([
        fetchCollectionData('student_master'),
        fetchCollectionData('employee_master'),
        fetchCollectionData('fees_structure'),
        fetchCollectionData('fees_collection'),
        fetchCollectionData('income_master'),
        fetchCollectionData('expense_master'),
        fetchCollectionData('salary_slip'),
        fetchCollectionData('student_attendance'),
        fetchCollectionData('employee_attendance'),
        fetchCollectionData('leave_application'),
        fetchCollectionData('leave_balance'),
        fetchCollectionData('asset_master'),
        fetchCollectionData('inventory_master'),
        loadAllBooksVendorData('books_vendor').catch(() => null),
        loadAllBooksVendorData('other_vendor').catch(() => null),
      ]);

      setData({
        students: Array.isArray(students) ? students : [],
        employees: Array.isArray(employees) ? employees : [],
        feeStructures: Array.isArray(feeStructures) ? feeStructures : [],
        feeReceipts: Array.isArray(feeReceipts) ? feeReceipts : [],
        legacyIncomes: Array.isArray(legacyIncomes) ? legacyIncomes : [],
        expenses: Array.isArray(expenses) ? expenses : [],
        salarySlips: Array.isArray(salarySlips) ? salarySlips : [],
        studentAttendance: Array.isArray(studentAttendance) ? studentAttendance : [],
        employeeAttendance: Array.isArray(employeeAttendance) ? employeeAttendance : [],
        leaveApplications: Array.isArray(leaveApplications) ? leaveApplications : [],
        leaveBalances: Array.isArray(leaveBalances) ? leaveBalances : [],
        assets: Array.isArray(assets) ? assets : [],
        inventory: Array.isArray(inventory) ? inventory : [],
        booksVendor,
        otherVendor,
      });
    } catch {
      setToast('Error refreshing comprehensive reports');
    } finally {
      setLoading(false);
    }
  }, [setToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sessionMatch = useCallback(
    (dateStr?: unknown, explicitSession?: unknown) => {
      if (session === 'ALL') return true;
      return getDateAcademicYear(dateStr, explicitSession) === session;
    },
    [session]
  );

  // Active enrolled students in session
  const activeStudents = useMemo(
    () =>
      data.students.filter(
        (s) =>
          s.is_active !== false &&
          s.student_status !== 'Inactive' &&
          s.student_status !== 'Left' &&
          s.student_status !== 'Alumni'
      ),
    [data.students]
  );

  // Monthly baseline tuition expectancy (across active students)
  const monthlyTuitionExpectancyBaseline = useMemo(() => {
    return activeStudents.reduce(
      (sum, s) => sum + resolveStudentMonthlyTuition(String(s.class_name || ''), data.feeStructures),
      0
    );
  }, [activeStudents, data.feeStructures]);

  // 1. MONTH-WISE COLLECTION & EXPECTANCY (April - March)
  const monthlyRows = useMemo(() => {
    const elapsedMonths = session === 'ALL' ? 12 : getSessionElapsedMonths(session);

    return ACADEMIC_MONTHS.map((monthName, idx) => {
      const mReceipts = data.feeReceipts.filter(
        (r) =>
          sessionMatch(r.payment_date || r.created_at, r.academic_year) &&
          resolveMonthName(r.payment_date, r.due_month) === monthName
      );

      const tuitionCollected = mReceipts
        .filter((r) => String(r.receipt_scope || '') !== 'general')
        .reduce((sum, r) => {
          const isTuition = String(r.fee_type || '').toLowerCase().includes('tuition');
          const paid = Number(r.amount_paid || 0);
          if (isTuition) {
            const extraTotal = Number(r.extra_charges_total || 0);
            const prevDue = Number(r.previous_due_amount || 0);
            const tuitionPart = Math.max(0, paid - extraTotal - prevDue);
            return sum + tuitionPart;
          }
          return sum;
        }, 0);

      const feeOtherAndExtrasCollected = mReceipts.reduce((sum, r) => {
        const paid = Number(r.amount_paid || 0);
        if (String(r.receipt_scope || '') === 'general') return sum + paid;
        const isTuition = String(r.fee_type || '').toLowerCase().includes('tuition');
        if (!isTuition) return sum + paid;
        const extraTotal = Number(r.extra_charges_total || 0);
        const prevDue = Number(r.previous_due_amount || 0);
        return sum + Math.min(paid, extraTotal + prevDue);
      }, 0);

      const mLegacyIncome = data.legacyIncomes.filter(
        (inc) =>
          sessionMatch(inc.income_date || inc.created_at, inc.academic_year) &&
          resolveMonthName(inc.income_date || inc.created_at) === monthName
      );
      const legacyIncomeSum = mLegacyIncome.reduce((s, r) => s + Number(r.amount || 0), 0);

      const otherIncome = feeOtherAndExtrasCollected + legacyIncomeSum;
      const totalIncome = tuitionCollected + otherIncome;

      const expectedTuition =
        idx + 1 <= elapsedMonths ? monthlyTuitionExpectancyBaseline : monthlyTuitionExpectancyBaseline;
      const pendingExpectancy =
        idx + 1 <= elapsedMonths ? Math.max(0, expectedTuition - tuitionCollected) : 0;

      const mExpenses = data.expenses.filter(
        (ex) =>
          sessionMatch(ex.expense_date || ex.created_at) &&
          resolveMonthName(ex.expense_date || ex.created_at) === monthName
      );
      const expenseSum = mExpenses.reduce((s, r) => s + Number(r.amount || 0), 0);

      const mSalary = data.salarySlips.filter(
        (sl) =>
          sessionMatch(sl.payment_date || sl.created_at, sl.academic_year) &&
          resolveMonthName(sl.payment_date, sl.salary_month) === monthName
      );
      const salarySum = mSalary.reduce((s, r) => s + Number(r.net_salary ?? r.gross_salary ?? 0), 0);

      const allVendorPayments = [
        ...(data.booksVendor?.payments || []).map((p) => ({ ...p, _stream: 'Books Vendor (-)' })),
        ...(data.otherVendor?.payments || []).map((p) => ({ ...p, _stream: 'Other Vendor (-)' })),
      ];
      const mBooksPaid = allVendorPayments.filter(
        (p) =>
          p.status === 'Completed' &&
          sessionMatch(p.payment_date, p.academic_year) &&
          resolveMonthName(p.payment_date) === monthName
      );
      const booksPaidSum = mBooksPaid.reduce(
        (s, p) => s + Number((p as any).payment_amount ?? (p as any).amount_paid ?? 0),
        0
      );

      const totalOutflow = expenseSum + salarySum + booksPaidSum;
      const netCashFlow = totalIncome - totalOutflow;

      return {
        month: monthName,
        isElapsed: idx + 1 <= elapsedMonths,
        expectedTuition,
        tuitionCollected,
        otherIncome,
        totalIncome,
        pendingExpectancy,
        expenseSum,
        salarySum,
        booksPaidSum,
        totalOutflow,
        netCashFlow,
        mReceipts,
        mLegacyIncome,
        mExpenses,
        mSalary,
        mBooksPaid,
      };
    });
  }, [data, session, sessionMatch, monthlyTuitionExpectancyBaseline]);

  const visibleMonthlyRows = useMemo(
    () =>
      monthFilter === 'ALL'
        ? monthlyRows
        : monthlyRows.filter((r) => r.month === monthFilter),
    [monthlyRows, monthFilter]
  );

  const monthlyTotals = useMemo(
    () =>
      visibleMonthlyRows.reduce(
        (acc, r) => {
          acc.expectedTuition += r.expectedTuition;
          acc.tuitionCollected += r.tuitionCollected;
          acc.otherIncome += r.otherIncome;
          acc.totalIncome += r.totalIncome;
          acc.pendingExpectancy += r.pendingExpectancy;
          acc.expenseSum += r.expenseSum;
          acc.salarySum += r.salarySum;
          acc.booksPaidSum += r.booksPaidSum;
          acc.totalOutflow += r.totalOutflow;
          acc.netCashFlow += r.netCashFlow;
          return acc;
        },
        {
          expectedTuition: 0,
          tuitionCollected: 0,
          otherIncome: 0,
          totalIncome: 0,
          pendingExpectancy: 0,
          expenseSum: 0,
          salarySum: 0,
          booksPaidSum: 0,
          totalOutflow: 0,
          netCashFlow: 0,
        }
      ),
    [visibleMonthlyRows]
  );

  // 2. CLASS-WISE FEE COLLECTION & OUTSTANDING
  const classFeeSummary = useMemo(() => {
    const activeSession = session === 'ALL' ? getCurrentAcademicYear() : session;
    const byClass: Record<
      string,
      {
        className: string;
        students: Array<Record<string, any>>;
        billed: number;
        paid: number;
        outstanding: number;
        monthlyRate: number;
      }
    > = {};

    for (const stu of data.students) {
      const cls = String(stu.class_name || 'Unassigned');
      if (!byClass[cls]) {
        byClass[cls] = {
          className: cls,
          students: [],
          billed: 0,
          paid: 0,
          outstanding: 0,
          monthlyRate: resolveStudentMonthlyTuition(cls, data.feeStructures),
        };
      }
      const ledger = computeStudentFinancialLedger(stu, data.feeStructures, data.feeReceipts, activeSession);
      byClass[cls].students.push({ ...stu, ledger });
      byClass[cls].billed += ledger.totalBilled;
      byClass[cls].paid += ledger.totalPaid;
      byClass[cls].outstanding += ledger.totalOutstanding;
    }

    return Object.values(byClass).sort((a, b) => a.className.localeCompare(b.className));
  }, [data.students, data.feeStructures, data.feeReceipts, session]);

  const totalPendingStudentDues = useMemo(
    () => classFeeSummary.reduce((s, c) => s + c.outstanding, 0),
    [classFeeSummary]
  );

  // Income Head breakdown (merging fees_collection + extra_items + legacy income_master)
  const incomeHeadRows = useMemo(() => {
    const map: Record<string, { head: string; category: string; count: number; total: number; records: Array<Record<string, any>> }> = {};

    const addEntry = (head: string, category: string, amount: number, ref: Record<string, any>) => {
      const key = `${head}||${category}`;
      if (!map[key]) {
        map[key] = { head, category, count: 0, total: 0, records: [] };
      }
      map[key].count += 1;
      map[key].total += amount;
      map[key].records.push(ref);
    };

    for (const r of data.feeReceipts) {
      if (!sessionMatch(r.payment_date || r.created_at, r.academic_year)) continue;
      if (monthFilter !== 'ALL' && resolveMonthName(r.payment_date, r.due_month) !== monthFilter) continue;

      const paid = Number(r.amount_paid || 0);
      const extras = Array.isArray(r.extra_items) ? r.extra_items : [];
      const extraSum = Number(r.extra_charges_total || 0);
      const prevDue = Number(r.previous_due_amount || 0);
      const basePaid = Math.max(0, paid - extraSum - prevDue);

      if (basePaid > 0 || extras.length === 0) {
        addEntry(
          String(r.fee_type || 'Monthly Tuition Fee'),
          String(r.income_category || 'Fee Income'),
          extras.length > 0 ? basePaid : paid,
          {
            date: r.payment_date || '',
            ref: r.receipt_no || r.fee_id || '',
            party: r.receipt_scope === 'general' ? (r.received_from || r.student_name) : `${r.student_name} (${r.class_name || ''})`,
            amount: extras.length > 0 ? basePaid : paid,
            mode: r.payment_mode || 'Cash',
          }
        );
      }

      if (extras.length > 0 && paid > 0) {
        for (const it of extras) {
          addEntry(
            String(it.name || 'Extra Charge'),
            String(it.category || 'Uniform and Educational Materials'),
            Number(it.amount || 0),
            {
              date: r.payment_date || '',
              ref: r.receipt_no || r.fee_id || '',
              party: `${r.student_name || r.received_from || ''} (${r.class_name || ''})`,
              amount: Number(it.amount || 0),
              mode: r.payment_mode || 'Cash',
            }
          );
        }
      }
      if (prevDue > 0 && paid > 0) {
        addEntry('Previous Due / Carry Forward', 'Fee Income', prevDue, {
          date: r.payment_date || '',
          ref: r.receipt_no || r.fee_id || '',
          party: `${r.student_name || ''} (${r.class_name || ''})`,
          amount: prevDue,
          mode: r.payment_mode || 'Cash',
        });
      }
    }

    for (const inc of data.legacyIncomes) {
      if (!sessionMatch(inc.income_date || inc.created_at, inc.academic_year)) continue;
      if (monthFilter !== 'ALL' && resolveMonthName(inc.income_date || inc.created_at) !== monthFilter) continue;
      addEntry(
        String(inc.income_head || 'Other Income'),
        String(inc.income_category || 'Miscellaneous Revenue'),
        Number(inc.amount || 0),
        {
          date: inc.income_date || '',
          ref: inc.receipt_no || inc.income_id || '',
          party: inc.received_from || 'Counter',
          amount: Number(inc.amount || 0),
          mode: inc.payment_mode || 'Cash',
        }
      );
    }

    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [data.feeReceipts, data.legacyIncomes, sessionMatch, monthFilter]);

  // TC Issued Register
  const tcRegisterRows = useMemo(() => {
    return data.students.filter(
      (s) => Boolean(s.tc_number) || s.student_status === 'Left'
    );
  }, [data.students]);

  // 3. ATTENDANCE, LATE & LEAVE REPORTS
  const studentAttendanceByClass = useMemo(() => {
    const map: Record<string, { className: string; roll: number; present: number; absent: number; late: number; leave: number; logs: Array<Record<string, any>> }> = {};
    for (const s of activeStudents) {
      const cls = String(s.class_name || 'Unassigned');
      if (!map[cls]) map[cls] = { className: cls, roll: 0, present: 0, absent: 0, late: 0, leave: 0, logs: [] };
      map[cls].roll += 1;
    }

    for (const att of data.studentAttendance) {
      if (!sessionMatch(att.attendance_date)) continue;
      if (monthFilter !== 'ALL' && resolveMonthName(att.attendance_date) !== monthFilter) continue;
      const cls = String(att.class_name || 'Unassigned');
      if (!map[cls]) map[cls] = { className: cls, roll: 0, present: 0, absent: 0, late: 0, leave: 0, logs: [] };
      const st = String(att.status || '').toLowerCase();
      if (st === 'present') map[cls].present += 1;
      else if (st === 'absent') map[cls].absent += 1;
      else if (st === 'late') map[cls].late += 1;
      else if (st.includes('leave') || st === 'half_day') map[cls].leave += 1;
      map[cls].logs.push(att);
    }

    return Object.values(map).sort((a, b) => a.className.localeCompare(b.className));
  }, [activeStudents, data.studentAttendance, sessionMatch, monthFilter]);

  const staffAttendanceReport = useMemo(() => {
    return data.employees.map((emp) => {
      const code = String(emp.emp_code || '').toUpperCase();
      const fullName = `${emp.first_name || ''} ${emp.last_name || ''}`.trim();
      const logs = data.employeeAttendance.filter((a) => {
        if (!sessionMatch(a.attendance_date)) return false;
        if (monthFilter !== 'ALL' && resolveMonthName(a.attendance_date) !== monthFilter) return false;
        const aCode = String(a.emp_code || '').toUpperCase();
        const aName = String(a.employee_name || '').trim().toLowerCase();
        return (code && aCode === code) || (fullName && aName === fullName.toLowerCase());
      });

      let present = 0;
      let late = 0;
      let halfDay = 0;
      let absent = 0;
      let leave = 0;
      for (const l of logs) {
        const st = String(l.status || '').toLowerCase();
        if (st === 'present') present += 1;
        else if (st === 'late') late += 1;
        else if (st === 'half_day' || st === 'half day') halfDay += 1;
        else if (st === 'absent') absent += 1;
        else if (st.includes('leave')) leave += 1;
      }

      const empLeaves = data.leaveApplications.filter((lv) => {
        const lvCode = String(lv.emp_code || lv.emp_id || '').toUpperCase();
        const lvName = String(lv.employee_name || '').trim().toLowerCase();
        return ((code && lvCode === code) || (fullName && lvName === fullName.toLowerCase())) && String(lv.status || '').toLowerCase() === 'approved';
      });
      const approvedLeaveDays = empLeaves.reduce((s, lv) => s + Number(lv.total_days || 1), 0);

      const bal = data.leaveBalances.find(
        (b) =>
          (code && String(b.emp_code || '').toUpperCase() === code) ||
          (fullName && String(b.employee_name || '').trim().toLowerCase() === fullName.toLowerCase())
      );
      const plBalance = Number(bal?.current_pl_balance ?? bal?.balance_remaining ?? 0);

      return {
        emp,
        code,
        fullName,
        department: emp.department || '—',
        present,
        late,
        halfDay,
        absent,
        leave,
        approvedLeaveDays,
        plBalance,
        logs,
        empLeaves,
      };
    });
  }, [data.employees, data.employeeAttendance, data.leaveApplications, data.leaveBalances, sessionMatch, monthFilter]);

  // 4. HR PAYROLL & EXIT / NOTICE REPORT
  const hrDepartmentSummary = useMemo(() => {
    const map: Record<string, { dept: string; active: number; notice: number; exited: number; monthlyBasic: number; slipsPaid: number; staff: Array<Record<string, any>> }> = {};

    for (const emp of data.employees) {
      const dept = String(emp.department || 'General');
      if (!map[dept]) map[dept] = { dept, active: 0, notice: 0, exited: 0, monthlyBasic: 0, slipsPaid: 0, staff: [] };
      const st = String(emp.employment_status || 'Active');
      if (st === 'Notice Period') {
        map[dept].notice += 1;
        map[dept].monthlyBasic += Number(emp.basic_salary || 0);
      } else if (emp.is_active === false || ['Resigned', 'Inactive', 'Terminated', 'Retired', 'Left'].includes(st)) {
        map[dept].exited += 1;
      } else {
        map[dept].active += 1;
        map[dept].monthlyBasic += Number(emp.basic_salary || 0);
      }
      map[dept].staff.push(emp);
    }

    for (const slip of data.salarySlips) {
      if (!sessionMatch(slip.payment_date || slip.created_at, slip.academic_year)) continue;
      if (monthFilter !== 'ALL' && resolveMonthName(slip.payment_date, slip.salary_month) !== monthFilter) continue;
      const empMatch = data.employees.find(
        (e) =>
          String(e.emp_code || '').toUpperCase() === String(slip.emp_code || '').toUpperCase() ||
          `${e.first_name || ''} ${e.last_name || ''}`.trim().toLowerCase() === String(slip.employee_name || '').trim().toLowerCase()
      );
      const dept = String(empMatch?.department || slip.department || 'General');
      if (!map[dept]) map[dept] = { dept, active: 0, notice: 0, exited: 0, monthlyBasic: 0, slipsPaid: 0, staff: [] };
      map[dept].slipsPaid += Number(slip.net_salary ?? slip.gross_salary ?? 0);
    }

    return Object.values(map).sort((a, b) => b.active - a.active);
  }, [data.employees, data.salarySlips, sessionMatch, monthFilter]);

  const exitAndNoticeList = useMemo(() => {
    return data.employees
      .filter((e) => {
        const st = String(e.employment_status || '');
        const parsed = parseEmployeeDocumentField(e.document_url);
        return ['Notice Period', 'Resigned', 'Terminated', 'Retired', 'Left'].includes(st) || Boolean(e.resignation_date || parsed.exitMeta.resignation_date);
      })
      .map((e) => {
        const parsed = parseEmployeeDocumentField(e.document_url);
        const meta = parsed.exitMeta || {};
        const rDate = String(e.resignation_date || meta.resignation_date || '');
        const nDays = Number(e.notice_period_days || meta.notice_period_days || 30);
        const lwd = String(e.last_working_date || e.date_of_leaving || meta.last_working_date || '');
        const countdown = computeNoticeCountdown(rDate, lwd, nDays);
        const clearanceCount = meta.clearance ? Object.values(meta.clearance).filter(Boolean).length : 0;
        return {
          emp: e,
          fullName: `${e.first_name || ''} ${e.last_name || ''}`.trim(),
          rDate,
          nDays,
          lwd,
          noticeStatus: String(e.notice_status || meta.notice_status || e.employment_status || '—'),
          reason: String(e.exit_reason || meta.exit_reason || '—'),
          countdown,
          clearanceCount,
        };
      });
  }, [data.employees]);

  // 5. BOOKS VENDOR, OTHER VENDOR, ASSETS & INVENTORY
  const booksSummary = useMemo(() => {
    const bv = data.booksVendor;
    if (!bv) return [];
    const billSummaries = computeAllBillSummaries({
      bills: bv.bills || [],
      vendors: bv.vendors || [],
      payments: bv.payments || [],
      returns: bv.returns || [],
      creditAdjustments: bv.creditAdjustments || [],
    });
    const vendorRows = computeVendorSummaries({
      vendors: bv.vendors || [],
      billSummaries,
    });
    return vendorRows.map((vr) => ({
      vendor: vr.vendor,
      billCount: vr.totalBills,
      netBilled: vr.netPurchase,
      paid: vr.totalPayments,
      retCredit: vr.returnAmount,
      payable: vr.netOutstanding,
      bills: billSummaries.filter((b) => b.vendor_id === vr.vendor.vendor_id),
    }));
  }, [data.booksVendor]);

  const otherVendorSummary = useMemo(() => {
    const ov = data.otherVendor;
    if (!ov) return [];
    const billSummaries = computeAllBillSummaries({
      bills: ov.bills || [],
      vendors: ov.vendors || [],
      payments: ov.payments || [],
      returns: ov.returns || [],
      creditAdjustments: ov.creditAdjustments || [],
    });
    const vendorRows = computeVendorSummaries({
      vendors: ov.vendors || [],
      billSummaries,
    });
    return vendorRows.map((vr) => ({
      vendor: vr.vendor,
      billCount: vr.totalBills,
      netBilled: vr.netPurchase,
      paid: vr.totalPayments,
      retCredit: vr.returnAmount,
      payable: vr.netOutstanding,
      bills: billSummaries.filter((b) => b.vendor_id === vr.vendor.vendor_id),
    }));
  }, [data.otherVendor]);

  // Export CSV for currently active tab
  const handleExportActiveTabCsv = () => {
    if (activeTab === 'monthly') {
      downloadCsvFile(
        `Monthly_Collection_Expectancy_${session}.csv`,
        [
          'Month',
          'Expected Tuition (INR)',
          'Tuition Collected (INR)',
          'Other Income (INR)',
          'Total Income (INR)',
          'Pending Tuition Expectancy (INR)',
          'Expenses (INR)',
          'Payroll Salary (INR)',
          'Books Vendor Paid (INR)',
          'Total Outflow (INR)',
          'Net Cash Flow (INR)',
        ],
        visibleMonthlyRows.map((r) => [
          r.month,
          r.expectedTuition,
          r.tuitionCollected,
          r.otherIncome,
          r.totalIncome,
          r.pendingExpectancy,
          r.expenseSum,
          r.salarySum,
          r.booksPaidSum,
          r.totalOutflow,
          r.netCashFlow,
        ])
      );
    } else if (activeTab === 'fees') {
      downloadCsvFile(
        `Class_Fee_Expectancy_Dues_${session}.csv`,
        ['Class', 'Students', 'Monthly Rate', 'Session Demand', 'Collected', 'Outstanding Due'],
        classFeeSummary.map((c) => [c.className, c.students.length, c.monthlyRate, c.billed, c.paid, c.outstanding])
      );
    } else if (activeTab === 'attendance') {
      downloadCsvFile(
        `Staff_Attendance_Late_Leave_${session}.csv`,
        ['Emp Code', 'Staff Name', 'Department', 'Present', 'Late', 'Half Day', 'Absent', 'Approved Leave Days', 'PL Balance'],
        staffAttendanceReport.map((r) => [
          r.code,
          r.fullName,
          r.department,
          r.present,
          r.late,
          r.halfDay,
          r.absent,
          r.approvedLeaveDays,
          r.plBalance,
        ])
      );
    } else if (activeTab === 'hr') {
      downloadCsvFile(
        `HR_Payroll_Notice_Exit_${session}.csv`,
        ['Emp Code', 'Employee Name', 'Department', 'Status', 'Notice Status', 'Resignation Date', 'Notice Days', 'Last Working Date', 'Days Remaining', 'Clearance'],
        exitAndNoticeList.map((r) => [
          r.emp.emp_code,
          r.fullName,
          r.emp.department || '',
          r.emp.employment_status || '',
          r.noticeStatus,
          r.rDate,
          r.nDays,
          r.lwd,
          r.countdown.daysRemaining,
          `${r.clearanceCount}/4`,
        ])
      );
    } else {
      downloadCsvFile(
        `Books_Assets_Inventory_${session}.csv`,
        ['Type', 'Name / Vendor', 'Category / Code', 'Qty / Bills', 'Value / Billed (INR)', 'Balance / Stock Status'],
        [
          ...booksSummary.map((b) => [
            'Books Vendor',
            b.vendor.vendor_name,
            b.vendor.vendor_code || '',
            b.billCount,
            b.netBilled,
            `Payable: ${b.payable}`,
          ]),
          ...otherVendorSummary.map((b) => [
            'Other Vendor',
            b.vendor.vendor_name,
            b.vendor.vendor_code || '',
            b.billCount,
            b.netBilled,
            `Payable: ${b.payable}`,
          ]),
          ...data.assets.map((a) => [
            'Fixed Asset',
            a.asset_name,
            a.asset_category || '',
            a.quantity || 1,
            a.purchase_cost || 0,
            a.condition_status || 'Good',
          ]),
          ...data.inventory.map((i) => [
            'Inventory Item',
            i.item_name,
            i.item_category || '',
            i.stock_quantity || 0,
            Number(i.stock_quantity || 0) * Number(i.unit_cost || 0),
            Number(i.stock_quantity || 0) <= Number(i.reorder_level || 5) ? 'LOW STOCK' : 'In Stock',
          ]),
        ]
      );
    }
    setToast('Report exported as CSV');
  };

  return (
    <div className="module-view">
      {/* Header & Global Controls */}
      <div className="module-hero no-print">
        <div className="hero-left">
          <div className="hero-title-row">
            <h1>School Reports &amp; Financial Intelligence</h1>
            <span className="count-badge">{session === 'ALL' ? 'All Sessions' : `Session ${session}`}</span>
          </div>
          <p>
            Month-wise collection expectancy, income vs expense ledger, class dues, attendance &amp; late logs, HR exits, and vendor summaries — click any row for full drill-down
          </p>
        </div>

        <div className="hero-actions" style={{ flexWrap: 'wrap' }}>
          <select
            value={session}
            onChange={(e) => setSession(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 700, background: '#fff', color: '#0f172a' }}
          >
            <option value="ALL">All Academic Sessions</option>
            {ACADEMIC_YEAR_OPTIONS.map((yr) => (
              <option key={yr} value={yr}>Session {yr}</option>
            ))}
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 600, background: '#fff', color: '#0f172a' }}
          >
            <option value="ALL">All 12 Months (Apr – Mar)</option>
            {ACADEMIC_MONTHS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>

          <button className="btn-secondary" onClick={handleExportActiveTabCsv}>
            <Download size={16} /> Export CSV
          </button>
          <button className="btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Print / PDF
          </button>
          <button className="btn-primary" onClick={loadAll}>
            <RefreshCw size={16} className={loading ? 'spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {/* At-A-Glance Executive Summary Strip (Always visible, clickable) */}
      <div
        className="no-print"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('monthly')}
          style={{
            textAlign: 'left',
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Total Income ({monthFilter === 'ALL' ? '12M' : monthFilter})
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#15803d', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
            {loading ? '—' : formatInr(monthlyTotals.totalIncome)}
          </div>
          <div style={{ fontSize: '11px', color: '#475569' }}>
            Tuition {formatInr(monthlyTotals.tuitionCollected)} + Other {formatInr(monthlyTotals.otherIncome)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('monthly')}
          style={{
            textAlign: 'left',
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Total Outflow
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#b91c1c', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
            {loading ? '—' : formatInr(monthlyTotals.totalOutflow)}
          </div>
          <div style={{ fontSize: '11px', color: '#475569' }}>
            Exp {formatInr(monthlyTotals.expenseSum)} · Pay {formatInr(monthlyTotals.salarySum)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('monthly')}
          style={{
            textAlign: 'left',
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Net Cash Position
          </div>
          <div
            style={{
              fontSize: '20px',
              fontWeight: 800,
              color: monthlyTotals.netCashFlow >= 0 ? '#0f3661' : '#b91c1c',
              fontVariantNumeric: 'tabular-nums',
              marginTop: '2px',
            }}
          >
            {loading ? '—' : formatInr(monthlyTotals.netCashFlow)}
          </div>
          <div style={{ fontSize: '11px', color: '#475569' }}>
            Expected Tuition: {formatInr(monthlyTotals.expectedTuition)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fees')}
          style={{
            textAlign: 'left',
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Pending Student Dues
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#c2410c', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
            {loading ? '—' : formatInr(totalPendingStudentDues)}
          </div>
          <div style={{ fontSize: '11px', color: '#475569' }}>
            Across {activeStudents.length} enrolled · {tcRegisterRows.length} TC issued
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('hr')}
          style={{
            textAlign: 'left',
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            padding: '12px 14px',
            cursor: 'pointer',
          }}
        >
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Staff &amp; Notice Tracker
          </div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', marginTop: '2px' }}>
            {data.employees.filter((e) => e.is_active !== false).length} Active
          </div>
          <div style={{ fontSize: '11px', color: '#475569' }}>
            {exitAndNoticeList.filter((x) => x.noticeStatus === 'Serving Notice').length} Serving Notice · {exitAndNoticeList.length} Total Exits
          </div>
        </button>
      </div>

      {/* Report Tabs */}
      <div className="no-print" style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {(
          [
            ['monthly', 'Month-Wise Expectancy & P&L', BarChart3],
            ['fees', 'Fee Heads, Class Dues & TC', IndianRupee],
            ['attendance', 'Attendance, Late & Leave', CalendarCheck2],
            ['hr', 'HR Payroll & Exit / Notice', UsersRound],
            ['books_assets', 'Books Vendor, Assets & Stock', Package],
          ] as const
        ).map(([key, title, Icon]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: active ? '1.5px solid #0f3661' : '1px solid #cbd5e1',
                background: active ? '#0f3661' : '#fff',
                color: active ? '#fff' : '#334155',
                fontWeight: 700,
                fontSize: '12px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <Icon size={15} /> {title}
            </button>
          );
        })}
      </div>

      {/* Printable Report Content */}
      <div className={drilldown ? 'no-print' : 'printable-content'} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* TAB 1: MONTH-WISE COLLECTION EXPECTANCY & P&L */}
        {activeTab === 'monthly' && (
          <div className="data-card">
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
                  Month-Wise Collection Expectancy, Income &amp; Expense Statement (Apr – Mar)
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Baseline Monthly Tuition Expectancy: <b>{formatInr(monthlyTuitionExpectancyBaseline)}</b> across {activeStudents.length} active students. Click any month row to inspect line-item receipts &amp; expenses.
                </div>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Expected Tuition</th>
                    <th>Tuition Collected</th>
                    <th>Other / Copy / TC Income</th>
                    <th>Total Income</th>
                    <th>Pending Expectancy</th>
                    <th>Expenses</th>
                    <th>Payroll Salary</th>
                    <th>Vendor Payments</th>
                    <th>Net Cash Flow</th>
                    <th className="no-print">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMonthlyRows.map((row) => (
                    <tr
                      key={row.month}
                      onClick={() =>
                        setDrilldown({
                          title: `${row.month} — Complete Financial Transactions (${session})`,
                          subtitle: `Tuition Collected: ${formatInr(row.tuitionCollected)} · Other Income: ${formatInr(row.otherIncome)} · Expenses & Payroll: ${formatInr(row.totalOutflow)}`,
                          filename: `Month_Detail_${row.month}_${session}.csv`,
                          headers: ['Stream', 'Date', 'Ref / Receipt', 'Party / Head', 'Mode', 'Amount (INR)'],
                          summaryMetrics: [
                            { label: 'Expected Tuition', value: formatInr(row.expectedTuition) },
                            { label: 'Total Income', value: formatInr(row.totalIncome) },
                            { label: 'Total Outflow', value: formatInr(row.totalOutflow) },
                            { label: 'Net Cash Flow', value: formatInr(row.netCashFlow) },
                          ],
                          rows: [
                            ...row.mReceipts.map((r) => [
                              r.receipt_scope === 'general' ? 'Counter Income' : 'Fee Receipt',
                              r.payment_date || '',
                              r.receipt_no || r.fee_id || '',
                              `${r.received_from || r.student_name || ''} — ${r.fee_type || ''}`,
                              r.payment_mode || 'Cash',
                              Number(r.amount_paid || 0),
                            ]),
                            ...row.mLegacyIncome.map((i) => [
                              'Legacy Income',
                              i.income_date || '',
                              i.receipt_no || i.income_id || '',
                              `${i.received_from || ''} — ${i.income_head || ''}`,
                              i.payment_mode || 'Cash',
                              Number(i.amount || 0),
                            ]),
                            ...row.mExpenses.map((e) => [
                              'Expense (-)',
                              e.expense_date || '',
                              e.voucher_no || e.expense_id || '',
                              `${e.paid_to || e.vendor_name || ''} — ${e.expense_category || ''}${e.expense_subcategory ? ` / ${e.expense_subcategory}` : ''}`,
                              e.payment_mode || 'Cash',
                              -Number(e.amount || 0),
                            ]),
                            ...row.mSalary.map((s) => [
                              'Payroll (-)',
                              s.payment_date || '',
                              s.slip_id || s.emp_code || '',
                              `${s.employee_name || ''} (${s.salary_month || row.month})`,
                              s.payment_mode || 'Bank',
                              -Number(s.net_salary ?? s.gross_salary ?? 0),
                            ]),
                            ...row.mBooksPaid.map((b) => [
                              (b as any)._stream || 'Vendor (-)',
                              b.payment_date || '',
                              b.bill_number || b.payment_id || '',
                              b.vendor_name || b.vendor_id || 'Vendor Payment',
                              b.payment_mode || 'Bank',
                              -Number((b as any).payment_amount ?? (b as any).amount_paid ?? 0),
                            ]),
                          ],
                        })
                      }
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ fontWeight: 700 }}>{row.month}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(row.expectedTuition)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(row.tuitionCollected)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: '#1d4ed8' }}>{formatInr(row.otherIncome)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: '#0f3661' }}>{formatInr(row.totalIncome)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: row.pendingExpectancy > 0 ? '#c2410c' : '#64748b' }}>
                        {row.isElapsed ? formatInr(row.pendingExpectancy) : 'Upcoming'}
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(row.expenseSum)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(row.salarySum)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(row.booksPaidSum)}</td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: row.netCashFlow >= 0 ? '#15803d' : '#b91c1c' }}>
                        {formatInr(row.netCashFlow)}
                      </td>
                      <td className="no-print">
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: '#1d4ed8', fontWeight: 600, fontSize: '12px' }}>
                          View <ChevronRight size={13} />
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                    <td>TOTAL</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(monthlyTotals.expectedTuition)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d' }}>{formatInr(monthlyTotals.tuitionCollected)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#1d4ed8' }}>{formatInr(monthlyTotals.otherIncome)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#0f3661' }}>{formatInr(monthlyTotals.totalIncome)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#c2410c' }}>{formatInr(monthlyTotals.pendingExpectancy)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(monthlyTotals.expenseSum)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(monthlyTotals.salarySum)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatInr(monthlyTotals.booksPaidSum)}</td>
                    <td style={{ fontVariantNumeric: 'tabular-nums', color: monthlyTotals.netCashFlow >= 0 ? '#15803d' : '#b91c1c' }}>
                      {formatInr(monthlyTotals.netCashFlow)}
                    </td>
                    <td className="no-print" />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: FEE COLLECTION, INCOME HEADS, CLASS DUES & TC REGISTER */}
        {activeTab === 'fees' && (
          <>
            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Class-Wise Fee Collection Expectancy &amp; Pending Student Dues
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Click any class row to open student-by-student pending dues &amp; unpaid months breakdown.
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Students</th>
                      <th>Monthly Rate</th>
                      <th>Session Demand</th>
                      <th>Collected</th>
                      <th>Outstanding Balance</th>
                      <th>Collection %</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classFeeSummary.map((cls) => {
                      const pct = cls.billed > 0 ? Math.min(100, Math.round((cls.paid / cls.billed) * 100)) : 100;
                      return (
                        <tr
                          key={cls.className}
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setDrilldown({
                              title: `${cls.className} — Student Dues & Collection Breakdown`,
                              subtitle: `Monthly Rate: ${formatInr(cls.monthlyRate)} · Total Demand: ${formatInr(cls.billed)} · Pending: ${formatInr(cls.outstanding)}`,
                              filename: `Class_Dues_${cls.className}_${session}.csv`,
                              headers: ['Admission No', 'Student Name', 'Status', 'Demand', 'Paid', 'Outstanding Due', 'Unpaid Months'],
                              rows: cls.students.map((st) => [
                                st.admission_no,
                                st.full_name,
                                st.student_status || 'Active',
                                st.ledger.totalBilled,
                                st.ledger.totalPaid,
                                st.ledger.totalOutstanding,
                                st.ledger.unpaidMonths.join(', ') || 'Clear',
                              ]),
                            })
                          }
                        >
                          <td style={{ fontWeight: 700 }}>{cls.className}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{cls.students.length}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(cls.monthlyRate)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(cls.billed)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(cls.paid)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: cls.outstanding > 0 ? '#c2410c' : '#15803d', fontWeight: 700 }}>{formatInr(cls.outstanding)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{pct}%</td>
                          <td className="no-print">
                            <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              Students <ChevronRight size={13} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Income Head &amp; Fee Category Breakdown (Copies, Annual, Sports, Events, TC &amp; Counter Income)
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Consolidates all receipts from Fee &amp; Income Collection and historical Income entries. Click any head to see all receipts.
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Fee / Income Head</th>
                      <th>Income Category</th>
                      <th>Transactions</th>
                      <th>Total Amount Collected</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incomeHeadRows.map((ih) => (
                      <tr
                        key={`${ih.head}-${ih.category}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          setDrilldown({
                            title: `Income Head Detail: ${ih.head}`,
                            subtitle: `Category: ${ih.category} · Total: ${formatInr(ih.total)}`,
                            filename: `Income_Head_${ih.head.replace(/[^a-z0-9]/gi, '_')}.csv`,
                            headers: ['Date', 'Receipt No', 'Student / Payer', 'Mode', 'Amount (INR)'],
                            rows: ih.records.map((r) => [r.date, r.ref, r.party, r.mode, r.amount]),
                          })
                        }
                      >
                        <td style={{ fontWeight: 700 }}>{ih.head}</td>
                        <td>{ih.category}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{ih.count}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: '#15803d' }}>{formatInr(ih.total)}</td>
                        <td className="no-print">
                          <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            Receipts <ChevronRight size={13} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    Transfer Certificate (TC) &amp; ₹500 Fee Register ({tcRegisterRows.length})
                  </h2>
                </div>
                {onNavigate && (
                  <button type="button" className="btn-secondary no-print" onClick={() => onNavigate('student_master')}>
                    Open Student TC Studio
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Admission No</th>
                      <th>Student Name</th>
                      <th>Class</th>
                      <th>TC Number</th>
                      <th>Issue Date</th>
                      <th>TC Fee Receipt (₹500)</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tcRegisterRows.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                          No Transfer Certificates issued yet.
                        </td>
                      </tr>
                    ) : (
                      tcRegisterRows.map((s) => (
                        <tr key={String(s.admission_no || s.student_id)}>
                          <td style={{ fontWeight: 700 }}>{s.admission_no}</td>
                          <td style={{ fontWeight: 600 }}>{s.full_name}</td>
                          <td>{s.class_name}</td>
                          <td style={{ fontWeight: 700, color: '#0f3661' }}>{s.tc_number || 'Pending TC Issue'}</td>
                          <td>{s.tc_issue_date || '—'}</td>
                          <td>{s.tc_fee_receipt_no ? `₹${s.tc_fee_amount || 500} (${s.tc_fee_receipt_no})` : 'Check Fee Collection'}</td>
                          <td>{s.tc_leaving_reason || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 3: ATTENDANCE, LATE & LEAVE */}
        {activeTab === 'attendance' && (
          <>
            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Student Attendance, Late Arrival &amp; Leave Summary by Class
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Click any class row to view individual daily attendance &amp; late records.
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Class</th>
                      <th>Active Roll</th>
                      <th>Present Marks</th>
                      <th>Absent Marks</th>
                      <th>Late Marks</th>
                      <th>Leave Marks</th>
                      <th>Attendance Rate</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentAttendanceByClass.map((c) => {
                      const totalMarks = c.present + c.absent + c.late + c.leave;
                      const pct = totalMarks > 0 ? Math.round(((c.present + c.late) / totalMarks) * 100) : 0;
                      return (
                        <tr
                          key={c.className}
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setDrilldown({
                              title: `${c.className} — Student Attendance & Late Logs`,
                              subtitle: `Total Entries: ${c.logs.length}`,
                              filename: `Student_Attendance_${c.className}.csv`,
                              headers: ['Date', 'Student Name', 'Admission No', 'Status', 'Remarks'],
                              rows: c.logs.map((l) => [
                                l.attendance_date || '',
                                l.student_name || '',
                                l.admission_no || l.student_id || '',
                                l.status || '',
                                l.remarks || '',
                              ]),
                            })
                          }
                        >
                          <td style={{ fontWeight: 700 }}>{c.className}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{c.roll}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{c.present}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{c.absent}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#c2410c', fontWeight: 600 }}>{c.late}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{c.leave}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{pct}%</td>
                          <td className="no-print">
                            <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              Logs <ChevronRight size={13} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Staff Attendance, Late Check-In &amp; Leave Balance Report
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Click any staff member to inspect daily punch/check-in timestamps and approved leave history.
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Emp Code</th>
                      <th>Employee Name</th>
                      <th>Department</th>
                      <th>Present</th>
                      <th>Late</th>
                      <th>Half Day</th>
                      <th>Absent</th>
                      <th>Approved Leaves</th>
                      <th>PL Balance</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffAttendanceReport.map((r) => (
                      <tr
                        key={String(r.emp.emp_code || r.emp.emp_id)}
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          setDrilldown({
                            title: `${r.fullName} (${r.code}) — Attendance, Late & Leave Logs`,
                            subtitle: `${r.department} · PL Balance: ${r.plBalance} · Approved Leaves: ${r.approvedLeaveDays} days`,
                            filename: `Staff_Attendance_${r.code}.csv`,
                            headers: ['Date', 'Type', 'Status / Leave Type', 'Check-In', 'Check-Out', 'Reason / Remarks'],
                            rows: [
                              ...r.logs.map((l) => [
                                l.attendance_date || '',
                                'Daily Attendance',
                                l.status || '',
                                l.check_in_time || l.in_time || '—',
                                l.check_out_time || l.out_time || '—',
                                l.remarks || '',
                              ]),
                              ...r.empLeaves.map((lv) => [
                                `${lv.from_date || ''} to ${lv.to_date || ''}`,
                                'Leave Application',
                                `${lv.leave_type || 'Leave'} (${lv.total_days || 1}d)`,
                                '—',
                                '—',
                                lv.reason || '',
                              ]),
                            ],
                          })
                        }
                      >
                        <td style={{ fontWeight: 700, color: '#1e40af' }}>{r.code}</td>
                        <td style={{ fontWeight: 600 }}>{r.fullName}</td>
                        <td>{r.department}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{r.present}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: r.late > 0 ? '#c2410c' : '#64748b', fontWeight: 700 }}>{r.late}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.halfDay}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: r.absent > 0 ? '#b91c1c' : '#64748b' }}>{r.absent}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.approvedLeaveDays}d</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: '#0f3661' }}>{r.plBalance} PL</td>
                        <td className="no-print">
                          <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            Inspect <ChevronRight size={13} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 4: HR PAYROLL, STAFF & NOTICE / EXIT */}
        {activeTab === 'hr' && (
          <>
            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Department Headcount &amp; Payroll Outlay
                </h2>
                <div style={{ fontSize: '12px', color: '#64748b' }}>
                  Click any department to view staff roster &amp; basic salaries.
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Active Staff</th>
                      <th>Serving Notice</th>
                      <th>Exited / Left</th>
                      <th>Monthly Basic Payroll</th>
                      <th>Salary Slips Paid ({monthFilter === 'ALL' ? session : monthFilter})</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hrDepartmentSummary.map((d) => (
                      <tr
                        key={d.dept}
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          setDrilldown({
                            title: `${d.dept} — Staff & Payroll Roster`,
                            subtitle: `Active: ${d.active} · Notice Period: ${d.notice} · Monthly Basic: ${formatInr(d.monthlyBasic)}`,
                            filename: `HR_Department_${d.dept}.csv`,
                            headers: ['Emp Code', 'Name', 'Designation', 'Status', 'Date of Joining', 'Basic Salary (INR)'],
                            rows: d.staff.map((e) => [
                              e.emp_code,
                              `${e.first_name || ''} ${e.last_name || ''}`.trim(),
                              e.designation || '',
                              e.employment_status || 'Active',
                              e.date_of_joining || '',
                              Number(e.basic_salary || 0),
                            ]),
                          })
                        }
                      >
                        <td style={{ fontWeight: 700 }}>{d.dept}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 700 }}>{d.active}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', color: '#c2410c', fontWeight: 700 }}>{d.notice}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{d.exited}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(d.monthlyBasic)}</td>
                        <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: '#0f3661' }}>{formatInr(d.slipsPaid)}</td>
                        <td className="no-print">
                          <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            Roster <ChevronRight size={13} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    Employee Exit &amp; Notice Period Report ({exitAndNoticeList.length})
                  </h2>
                </div>
                {onNavigate && (
                  <button type="button" className="btn-secondary no-print" onClick={() => onNavigate('employee_exit')}>
                    Open Exit &amp; Notice Module
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Emp Code</th>
                      <th>Employee Name</th>
                      <th>Department</th>
                      <th>Notice Status</th>
                      <th>Resignation Date</th>
                      <th>Notice Days</th>
                      <th>Last Working Date</th>
                      <th>Days Remaining</th>
                      <th>Clearance</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exitAndNoticeList.length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                          No staff currently on notice period or exited.
                        </td>
                      </tr>
                    ) : (
                      exitAndNoticeList.map((r) => (
                        <tr key={String(r.emp.emp_code || r.emp.emp_id)}>
                          <td style={{ fontWeight: 700, color: '#1e40af' }}>{r.emp.emp_code}</td>
                          <td style={{ fontWeight: 600 }}>{r.fullName}</td>
                          <td>{r.emp.department || '—'}</td>
                          <td style={{ fontWeight: 700, color: r.noticeStatus === 'Serving Notice' ? '#c2410c' : '#15803d' }}>
                            {r.noticeStatus}
                          </td>
                          <td>{r.rDate || '—'}</td>
                          <td>{r.nDays}d</td>
                          <td style={{ fontWeight: 600 }}>{r.lwd || '—'}</td>
                          <td>{r.noticeStatus === 'Serving Notice' ? `${r.countdown.daysRemaining}d left` : 'Completed'}</td>
                          <td>{r.clearanceCount}/4</td>
                          <td>{r.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 5: BOOKS VENDOR, ASSETS & INVENTORY */}
        {activeTab === 'books_assets' && (
          <>
            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Books Vendor Procurement, Payments &amp; Payable Summary
                </h2>
                {onNavigate && (
                  <button type="button" className="btn-secondary no-print" onClick={() => onNavigate('books_vendor')}>
                    Open Books Vendor
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Vendor Name</th>
                      <th>Bills</th>
                      <th>Net Billed</th>
                      <th>Payments Made</th>
                      <th>Approved Returns</th>
                      <th>Outstanding Payable</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {booksSummary.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                          No Books Vendor records created yet.
                        </td>
                      </tr>
                    ) : (
                      booksSummary.map((b) => (
                        <tr
                          key={b.vendor.vendor_id}
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setDrilldown({
                              title: `${b.vendor.vendor_name} — Purchase Bills`,
                              subtitle: `Net Billed: ${formatInr(b.netBilled)} · Paid: ${formatInr(b.paid)} · Payable: ${formatInr(b.payable)}`,
                              filename: `Books_Vendor_${b.vendor.vendor_code || b.vendor.vendor_id}.csv`,
                              headers: ['Bill Number', 'Bill Date', 'Gross Amount', 'Discount', 'Net Bill', 'Paid', 'Due / Credit', 'Status'],
                              rows: b.bills.map((bill) => [
                                bill.bill_number,
                                bill.bill_date,
                                bill.gross_amount,
                                bill.discount_amount,
                                bill.net_bill_amount,
                                bill.total_payment,
                                bill.due_amount,
                                bill.status,
                              ]),
                            })
                          }
                        >
                          <td style={{ fontWeight: 700 }}>{b.vendor.vendor_name}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{b.billCount}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(b.netBilled)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(b.paid)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(b.retCredit)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: b.payable > 0 ? '#c2410c' : '#15803d', fontWeight: 700 }}>{formatInr(b.payable)}</td>
                          <td className="no-print">
                            <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              Bills <ChevronRight size={13} />
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Other Vendor Procurement, Payments &amp; Payable Summary
                </h2>
                {onNavigate && (
                  <button type="button" className="btn-secondary no-print" onClick={() => onNavigate('other_vendor')}>
                    Open Other Vendor
                  </button>
                )}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Vendor Name</th>
                      <th>Bills</th>
                      <th>Net Billed</th>
                      <th>Payments Made</th>
                      <th>Approved Returns</th>
                      <th>Outstanding Payable</th>
                      <th className="no-print">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {otherVendorSummary.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ textAlign: 'center', padding: '20px', color: '#64748b' }}>
                          No Other Vendor records created yet.
                        </td>
                      </tr>
                    ) : (
                      otherVendorSummary.map((b) => (
                        <tr
                          key={b.vendor.vendor_id}
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setDrilldown({
                              title: `${b.vendor.vendor_name} — Purchase Bills`,
                              subtitle: `Net Billed: ${formatInr(b.netBilled)} · Paid: ${formatInr(b.paid)} · Payable: ${formatInr(b.payable)}`,
                              filename: `Other_Vendor_${b.vendor.vendor_code || b.vendor.vendor_id}.csv`,
                              headers: ['Bill Number', 'Bill Date', 'Gross Amount', 'Discount', 'Net Bill', 'Paid', 'Due / Credit', 'Status'],
                              rows: b.bills.map((bill) => [
                                bill.bill_number,
                                bill.bill_date,
                                bill.gross_amount,
                                bill.discount_amount,
                                bill.net_bill_amount,
                                bill.total_payment,
                                bill.due_amount,
                                bill.status,
                              ]),
                            })
                          }
                        >
                          <td style={{ fontWeight: 700 }}>{b.vendor.vendor_name}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{b.billCount}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(b.netBilled)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: '#15803d', fontWeight: 600 }}>{formatInr(b.paid)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(b.retCredit)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', color: b.payable > 0 ? '#c2410c' : '#15803d', fontWeight: 700 }}>{formatInr(b.payable)}</td>
                          <td className="no-print">
                            <span style={{ color: '#1d4ed8', fontWeight: 600, fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              Bills <ChevronRight size={13} />
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="data-card">
              <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0' }}>
                <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Inventory Stock &amp; Fixed Assets Valuation ({data.inventory.length} Items · {data.assets.length} Assets)
                </h2>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Register</th>
                      <th>Item / Asset Name</th>
                      <th>Category</th>
                      <th>Qty / Stock</th>
                      <th>Unit / Purchase Cost</th>
                      <th>Total Value</th>
                      <th>Status / Alert</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.inventory.map((i, idx) => {
                      const qty = Number(i.stock_quantity || 0);
                      const reorder = Number(i.reorder_level || 5);
                      const cost = Number(i.unit_cost || 0);
                      const low = qty <= reorder;
                      return (
                        <tr key={`inv-${idx}`}>
                          <td>Inventory</td>
                          <td style={{ fontWeight: 600 }}>{i.item_name}</td>
                          <td>{i.item_category || '—'}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{qty}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(cost)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{formatInr(qty * cost)}</td>
                          <td style={{ color: low ? '#b91c1c' : '#15803d', fontWeight: 700 }}>
                            {low ? `Low Stock (Reorder <= ${reorder})` : 'In Stock'}
                          </td>
                        </tr>
                      );
                    })}
                    {data.assets.map((a, idx) => {
                      const qty = Number(a.quantity || 1);
                      const cost = Number(a.purchase_cost || 0);
                      return (
                        <tr key={`asset-${idx}`}>
                          <td>Fixed Asset</td>
                          <td style={{ fontWeight: 600 }}>{a.asset_name}</td>
                          <td>{a.asset_category || '—'}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{qty}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInr(cost)}</td>
                          <td style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{formatInr(qty * cost)}</td>
                          <td>{a.condition_status || 'Good'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Drill-down Details Modal */}
      <ReportDrilldownModal dataset={drilldown} onClose={() => setDrilldown(null)} />
    </div>
  );
}
