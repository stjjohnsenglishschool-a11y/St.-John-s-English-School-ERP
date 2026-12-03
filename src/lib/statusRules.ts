/**
 * Canonical Active/Exited Status Rules for St. John's English School ERP
 * Single source of truth used across Attendance, HR, Payroll, ID Cards, Dashboard, and Supabase persistence.
 */

export const EXITED_EMPLOYEE_STATUSES = [
  'terminated',
  'inactive',
  'resigned',
  'retired',
  'left',
  'suspended',
  'absconded',
  'dismissed',
] as const

export const EXITED_STUDENT_STATUSES = [
  'inactive',
  'left',
  'tc issued',
  'alumni',
  'passed out',
  'withdrawn',
  'expelled',
] as const

/**
 * Returns true when an employee is exited/inactive and must be excluded
 * from active duty rosters (attendance, ID cards, active headcount, PL sync, etc.).
 */
export function isInactiveOrExitedEmployee(employee: Record<string, any> | null | undefined): boolean {
  if (!employee) return false
  if (employee.is_active === false) return true
  const status = String(employee.employment_status || '').trim().toLowerCase()
  return (EXITED_EMPLOYEE_STATUSES as readonly string[]).includes(status)
}

/**
 * Resolves an employee's last working / leaving date (YYYY-MM-DD) from direct fields or document_url JSON metadata.
 */
export function getEmployeeLastWorkingDate(employee: Record<string, any> | null | undefined): string {
  if (!employee) return ''
  const direct = String(employee.last_working_date || employee.date_of_leaving || '').trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(direct)) return direct.slice(0, 10)
  const rawDoc = typeof employee.document_url === 'string' ? employee.document_url.trim() : ''
  if (rawDoc.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawDoc)
      const nested = String(parsed?.exit_meta?.last_working_date || parsed?.last_working_date || '').trim()
      if (/^\d{4}-\d{2}-\d{2}/.test(nested)) return nested.slice(0, 10)
    } catch {
      // Ignore malformed JSON metadata
    }
  }
  return ''
}

/**
 * Determines whether an employee should appear in daily staff attendance for a given duty date (YYYY-MM-DD).
 * - Excludes Terminated, Resigned, Inactive, Retired, Left, Suspended, Absconded, Dismissed.
 * - Excludes Notice Period employees after their Last Working Date.
 * - Excludes employees whose Date of Joining is after the duty date.
 */
export function isEmployeeEligibleForAttendance(
  employee: Record<string, any> | null | undefined,
  dutyDate?: string
): boolean {
  if (!employee || isInactiveOrExitedEmployee(employee)) return false
  const targetDate = String(dutyDate || new Date().toISOString().slice(0, 10)).slice(0, 10)
  const doj = String(employee.date_of_joining || '').trim().slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(doj) && doj > targetDate) return false
  const status = String(employee.employment_status || '').trim().toLowerCase()
  if (status === 'notice period') {
    const lwd = getEmployeeLastWorkingDate(employee)
    if (/^\d{4}-\d{2}-\d{2}$/.test(lwd) && lwd < targetDate) return false
  }
  return true
}

/**
 * Returns true when a student is exited/inactive (TC issued, Left, Alumni, Inactive, etc.).
 */
export function isInactiveOrExitedStudent(student: Record<string, any> | null | undefined): boolean {
  if (!student) return false
  if (student.is_active === false) return true
  const status = String(student.student_status || '').trim().toLowerCase()
  return (EXITED_STUDENT_STATUSES as readonly string[]).includes(status)
}
