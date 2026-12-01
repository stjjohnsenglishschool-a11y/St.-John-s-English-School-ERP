export interface EmployeeExitClearance {
  id_card_returned: boolean;
  academic_handover: boolean;
  library_cleared: boolean;
  accounts_settled: boolean;
}

export interface EmployeeExitMeta {
  resignation_date?: string;
  notice_period_days?: number;
  last_working_date?: string;
  notice_status?: 'Serving Notice' | 'Notice Served' | 'Buyout / Waived' | 'Immediate / Terminated' | 'Retired';
  exit_reason?: string;
  exit_remarks?: string;
  relieving_letter_no?: string;
  relieving_issued_date?: string;
  clearance?: EmployeeExitClearance;
}

export const DEFAULT_CLEARANCE: EmployeeExitClearance = {
  id_card_returned: false,
  academic_handover: false,
  library_cleared: false,
  accounts_settled: false,
};

export function parseEmployeeDocumentField(rawDoc?: unknown): {
  docUrl: string;
  exitMeta: EmployeeExitMeta;
} {
  if (!rawDoc || typeof rawDoc !== 'string') {
    return { docUrl: '', exitMeta: {} };
  }
  const trimmed = rawDoc.trim();
  if (!trimmed.startsWith('{')) {
    return { docUrl: trimmed, exitMeta: {} };
  }
  try {
    const parsed = JSON.parse(trimmed);
    const docUrl = String(parsed.doc_link || parsed.file_url || '');
    const exitMeta: EmployeeExitMeta = parsed.exit_meta && typeof parsed.exit_meta === 'object'
      ? parsed.exit_meta
      : {
          resignation_date: parsed.resignation_date,
          notice_period_days: parsed.notice_period_days,
          last_working_date: parsed.last_working_date,
          notice_status: parsed.notice_status,
          exit_reason: parsed.exit_reason,
          exit_remarks: parsed.exit_remarks,
          relieving_letter_no: parsed.relieving_letter_no,
          relieving_issued_date: parsed.relieving_issued_date,
          clearance: parsed.clearance,
        };
    return { docUrl, exitMeta };
  } catch {
    return { docUrl: trimmed, exitMeta: {} };
  }
}

export function packEmployeeDocumentField(
  existingDoc: unknown,
  updates: Partial<{ docUrl: string; exitMeta: EmployeeExitMeta }>
): string {
  const current = parseEmployeeDocumentField(existingDoc);
  const nextDocUrl = updates.docUrl !== undefined ? updates.docUrl : current.docUrl;
  const nextExitMeta: EmployeeExitMeta = {
    ...current.exitMeta,
    ...(updates.exitMeta || {}),
  };

  const hasExitMeta = Object.values(nextExitMeta).some(
    (v) => v !== undefined && v !== '' && v !== null
  );
  if (!hasExitMeta) {
    return nextDocUrl;
  }
  return JSON.stringify({
    doc_link: nextDocUrl,
    exit_meta: nextExitMeta,
  });
}

export function addDaysToIsoDate(dateIso: string, days: number): string {
  if (!dateIso) return '';
  const dt = new Date(`${dateIso}T00:00:00`);
  if (isNaN(dt.getTime())) return '';
  dt.setDate(dt.getDate() + Math.max(0, Number(days || 0)));
  return dt.toISOString().slice(0, 10);
}

export function computeNoticeCountdown(
  resignationDate?: string,
  lastWorkingDate?: string,
  noticePeriodDays = 30
): {
  totalDays: number;
  daysElapsed: number;
  daysRemaining: number;
  isCompleted: boolean;
} {
  const totalDays = Math.max(0, Number(noticePeriodDays || 30));
  if (!resignationDate) {
    return { totalDays, daysElapsed: 0, daysRemaining: totalDays, isCompleted: false };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(`${resignationDate}T00:00:00`);
  const end = lastWorkingDate
    ? new Date(`${lastWorkingDate}T00:00:00`)
    : new Date(start.getTime() + totalDays * 86400000);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { totalDays, daysElapsed: 0, daysRemaining: totalDays, isCompleted: false };
  }

  const computedTotal = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));
  const elapsed = Math.max(0, Math.round((today.getTime() - start.getTime()) / 86400000));
  const remaining = Math.max(0, Math.round((end.getTime() - today.getTime()) / 86400000));
  return {
    totalDays: noticePeriodDays > 0 ? noticePeriodDays : computedTotal,
    daysElapsed: Math.min(computedTotal, elapsed),
    daysRemaining: remaining,
    isCompleted: today.getTime() >= end.getTime(),
  };
}
