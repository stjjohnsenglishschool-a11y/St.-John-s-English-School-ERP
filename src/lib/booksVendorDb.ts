import { supabase, uploadToSupabaseStorage } from './supabase';
import { BOOKS_VENDOR_TABLES, BOOKS_VENDOR_VIEWS } from './booksVendorSql';
import { computeBillSummary, round2 } from './booksVendorEngine';
import {
  BookBillPayment,
  BookBillReturn,
  BookPurchaseBill,
  BookVendor,
  BookVendorAuditLog,
  BookVendorCreditAdjustment,
  BookVendorType,
} from './booksVendorTypes';

export { exportToCsv, exportToXlsx, exportReportToPdf } from './excelExport';

export interface BooksVendorState {
  vendors: BookVendor[];
  bills: BookPurchaseBill[];
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
  auditLogs: BookVendorAuditLog[];
  schemaReady: boolean;
  missingObjects: string[];
}

export const EMPTY_BOOKS_VENDOR_STATE: BooksVendorState = {
  vendors: [],
  bills: [],
  payments: [],
  returns: [],
  creditAdjustments: [],
  auditLogs: [],
  schemaReady: true,
  missingObjects: [],
};

const STORAGE_PREFIX = 'sjes_bv_v2_';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readLocal<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(key: string, rows: T[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

async function safeSelectTable<T>(tableName: string): Promise<{ rows: T[]; exists: boolean }> {
  try {
    const { data, error } = await supabase.from(tableName).select('*');
    if (!error && Array.isArray(data)) {
      writeLocal(tableName, data);
      return { rows: data as T[], exists: true };
    }
    if (error && (error.code === 'PGRST205' || error.code === '42P01' || /does not exist|schema cache/i.test(error.message))) {
      return { rows: readLocal<T>(tableName), exists: false };
    }
  } catch {
    // fallback below
  }
  return { rows: readLocal<T>(tableName), exists: false };
}

function normalizeVendorRow(raw: any): BookVendor {
  return {
    vendor_id: String(raw.vendor_id || generateUuid()),
    vendor_code: String(raw.vendor_code || ''),
    vendor_name: String(raw.vendor_name || ''),
    vendor_type: (raw.vendor_type as BookVendorType) || 'Distributor',
    contact_person: String(raw.contact_person || ''),
    mobile: String(raw.mobile || raw.phone_primary || ''),
    whatsapp: raw.whatsapp ? String(raw.whatsapp) : undefined,
    email: raw.email ? String(raw.email) : undefined,
    address: raw.address ? String(raw.address) : undefined,
    gstin: raw.gstin ? String(raw.gstin) : undefined,
    default_discount_pct: round2(raw.default_discount_pct ?? 0),
    bank_name: raw.bank_name ? String(raw.bank_name) : undefined,
    account_number: raw.account_number ? String(raw.account_number) : undefined,
    ifsc_code: raw.ifsc_code ? String(raw.ifsc_code) : undefined,
    upi_id: raw.upi_id ? String(raw.upi_id) : undefined,
    remarks: raw.remarks ? String(raw.remarks) : undefined,
    status: raw.is_active === false || raw.status === 'Inactive' ? 'Inactive' : 'Active',
    is_active: raw.is_active !== false && raw.status !== 'Inactive',
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

function normalizeBillRow(raw: any): BookPurchaseBill {
  const gross = round2(raw.gross_amount ?? 0);
  const discAmt = round2(raw.discount_amount ?? 0);
  let discPct = round2(raw.discount_percentage ?? 0);
  if (discPct === 0 && gross > 0 && discAmt > 0) {
    discPct = round2((discAmt / gross) * 100);
  }
  return {
    bill_id: String(raw.bill_id || generateUuid()),
    internal_bill_no: String(raw.internal_bill_no || ''),
    vendor_bill_no: String(raw.vendor_bill_no || raw.bill_number || ''),
    bill_date: String(raw.bill_date || '').split('T')[0],
    academic_year: String(raw.academic_year || '2026-27'),
    vendor_id: String(raw.vendor_id || ''),
    vendor_name: String(raw.vendor_name || ''),
    gross_amount: gross,
    discount_percentage: discPct,
    discount_amount: discAmt,
    net_bill_amount: round2(raw.net_bill_amount ?? gross - discAmt),
    manual_net_override: Boolean(raw.manual_net_override),
    manual_net_amount:
      raw.manual_net_amount !== undefined && raw.manual_net_amount !== null
        ? round2(raw.manual_net_amount)
        : null,
    override_reason: raw.override_reason ? String(raw.override_reason) : undefined,
    override_by: raw.override_by ? String(raw.override_by) : undefined,
    override_at: raw.override_at ? String(raw.override_at) : undefined,
    bill_attachment_url: raw.bill_attachment_url ? String(raw.bill_attachment_url) : undefined,
    remarks: raw.remarks ? String(raw.remarks) : undefined,
    record_status: raw.record_status === 'Cancelled' ? 'Cancelled' : 'Active',
    paid_amount: round2(raw.paid_amount ?? 0),
    credit_adjusted_amount: round2(raw.credit_adjusted_amount ?? 0),
    outstanding_amount: round2(raw.outstanding_amount ?? 0),
    payment_status: raw.payment_status ? String(raw.payment_status) : undefined,
    created_by: raw.created_by ? String(raw.created_by) : undefined,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

export async function checkBooksVendorSchemaStatus(): Promise<{
  schemaReady: boolean;
  missingObjects: string[];
}> {
  const missing: string[] = [];
  const allTargets = [...BOOKS_VENDOR_TABLES, ...BOOKS_VENDOR_VIEWS];
  const results = await Promise.all(
    allTargets.map(async (name) => {
      try {
        const { error } = await supabase.from(name).select('*').limit(1);
        if (error) return { name, ok: false };
        return { name, ok: true };
      } catch {
        return { name, ok: false };
      }
    })
  );
  for (const r of results) {
    if (!r.ok) missing.push(r.name);
  }
  return { schemaReady: missing.length === 0, missingObjects: missing };
}

export async function loadAllBooksVendorData(): Promise<BooksVendorState> {
  const [vendorsRes, billsRes, payRes, retRes, adjRes, auditRes, schemaStatus] = await Promise.all([
    safeSelectTable<any>('book_vendors'),
    safeSelectTable<any>('book_purchase_bills'),
    safeSelectTable<BookBillPayment>('book_bill_payments'),
    safeSelectTable<BookBillReturn>('book_bill_returns'),
    safeSelectTable<BookVendorCreditAdjustment>('book_vendor_credit_adjustments'),
    safeSelectTable<BookVendorAuditLog>('book_vendor_audit_logs'),
    checkBooksVendorSchemaStatus(),
  ]);

  let vendors = vendorsRes.rows.map(normalizeVendorRow);
  const bills = billsRes.rows.map(normalizeBillRow);
  let payments = payRes.rows;
  let returns = retRes.rows;
  const creditAdjustments = adjRes.rows;
  const auditLogs = auditRes.rows;

  // If book_vendors is empty or missing some school vendor_master records, pull non-duplicates in memory (or sync safely)
  try {
    const { data: schoolVendors } = await supabase.from('vendor_master').select('*');
    if (Array.isArray(schoolVendors) && schoolVendors.length > 0) {
      const existingNames = new Set(vendors.map((v) => v.vendor_name.trim().toLowerCase()));
      const existingIds = new Set(vendors.map((v) => v.vendor_id));
      const newOnes: BookVendor[] = [];
      for (const sv of schoolVendors) {
        const nm = String(sv.vendor_name || '').trim();
        if (!nm) continue;
        if (existingNames.has(nm.toLowerCase()) || existingIds.has(String(sv.vendor_id))) continue;
        newOnes.push(
          normalizeVendorRow({
            vendor_id: sv.vendor_id || generateUuid(),
            vendor_code: sv.vendor_code || `BV-${String(vendors.length + newOnes.length + 1).padStart(4, '0')}`,
            vendor_name: nm,
            vendor_type: sv.vendor_type || 'Distributor',
            contact_person: sv.contact_person || '',
            mobile: sv.phone_primary || '',
            whatsapp: sv.whatsapp_number || '',
            email: sv.email || '',
            address: sv.address || '',
            default_discount_pct: 0,
            is_active: sv.is_active !== false,
            status: sv.is_active === false ? 'Inactive' : 'Active',
          })
        );
      }
      if (newOnes.length > 0 && vendorsRes.exists) {
        try {
          await supabase.from('book_vendors').upsert(newOnes as any[]);
        } catch {
          // non-blocking
        }
        vendors = [...vendors, ...newOnes];
        writeLocal('book_vendors', vendors);
      } else if (newOnes.length > 0 && !vendorsRes.exists) {
        vendors = [...vendors, ...newOnes];
      }
    }
  } catch {
    // ignore if vendor_master is unreachable
  }

  // Fallback bridge: if new book_bill_payments table doesn't exist yet on remote DB, read legacy book_payments
  if (!payRes.exists && payments.length === 0) {
    try {
      const { data: legacyPays } = await supabase.from('book_payments').select('*');
      if (Array.isArray(legacyPays) && legacyPays.length > 0) {
        const converted: BookBillPayment[] = [];
        for (const lp of legacyPays) {
          const allocs = Array.isArray(lp.allocations) ? lp.allocations : [];
          allocs.forEach((al: any, idx: number) => {
            if (!al?.bill_id) return;
            converted.push({
              payment_id: `${lp.payment_id}_${idx + 1}`,
              bill_id: String(al.bill_id),
              vendor_id: String(lp.vendor_id || ''),
              academic_year: String(lp.academic_year || '2026-27'),
              installment_no: idx + 1,
              payment_date: String(lp.payment_date || '').split('T')[0],
              payment_amount: round2(al.allocated_amount ?? lp.paid_amount ?? 0),
              payment_mode: (lp.payment_mode || 'Other') as any,
              reference_no: lp.reference_no ? String(lp.reference_no) : undefined,
              remarks: lp.remarks ? String(lp.remarks) : undefined,
              status: lp.status === 'Reversed' ? 'Reversed' : 'Completed',
              reversed_at: lp.reversed_at,
              reverse_reason: lp.reverse_reason,
              created_at: lp.created_at,
            });
          });
        }
        payments = converted;
      }
    } catch {
      // ignore
    }
  }

  if (!retRes.exists && returns.length === 0) {
    try {
      const { data: legacyRets } = await supabase.from('book_purchase_returns').select('*');
      if (Array.isArray(legacyRets) && legacyRets.length > 0) {
        returns = legacyRets
          .map((lr: any): BookBillReturn | null => {
            const firstItem = Array.isArray(lr.items) ? lr.items[0] : null;
            const matchedBillId =
              firstItem?.original_bill_id ||
              bills.find((b) => b.vendor_id === lr.vendor_id)?.bill_id;
            if (!matchedBillId) return null;
            return {
              return_id: String(lr.return_id),
              bill_id: String(matchedBillId),
              vendor_id: String(lr.vendor_id || ''),
              academic_year: String(lr.academic_year || '2026-27'),
              return_date: String(lr.return_date || '').split('T')[0],
              return_quantity: Number(lr.total_return_qty || 0),
              gross_return_amount: round2(lr.gross_return_amount ?? 0),
              return_discount_percentage: 0,
              return_credit_amount: round2(
                lr.vendor_acceptance_status === 'Accepted'
                  ? lr.approved_credit_amount ?? lr.net_return_amount ?? 0
                  : lr.net_return_amount ?? 0
              ),
              credit_note_number: lr.return_no ? String(lr.return_no) : undefined,
              return_reason: lr.return_category ? String(lr.return_category) : undefined,
              approval_status:
                lr.vendor_acceptance_status === 'Accepted'
                  ? 'Approved'
                  : lr.vendor_acceptance_status === 'Disputed'
                  ? 'Rejected'
                  : 'Pending',
              remarks: lr.remarks ? String(lr.remarks) : undefined,
              created_at: lr.created_at,
            };
          })
          .filter(Boolean) as BookBillReturn[];
      }
    } catch {
      // ignore
    }
  }

  return {
    vendors: vendors.sort((a, b) => a.vendor_name.localeCompare(b.vendor_name)),
    bills,
    payments,
    returns,
    creditAdjustments,
    auditLogs: auditLogs.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
    schemaReady: schemaStatus.schemaReady,
    missingObjects: schemaStatus.missingObjects,
  };
}

export async function appendAuditLog(
  entry: Omit<BookVendorAuditLog, 'audit_id' | 'created_at'>,
  currentLogs: BookVendorAuditLog[]
): Promise<BookVendorAuditLog[]> {
  const full: BookVendorAuditLog = {
    ...entry,
    audit_id: generateUuid(),
    created_at: new Date().toISOString(),
  };
  const next = [full, ...currentLogs];
  writeLocal('book_vendor_audit_logs', next);
  try {
    await supabase.from('book_vendor_audit_logs').insert([full as any]);
  } catch {
    // non-blocking local fallback
  }
  return next;
}

export async function saveVendorRecord(
  vendor: BookVendor,
  currentList: BookVendor[]
): Promise<{ list: BookVendor[]; syncedToSupabase: boolean; error?: string }> {
  const now = new Date().toISOString();
  const payload: BookVendor = {
    ...vendor,
    vendor_id: vendor.vendor_id || generateUuid(),
    vendor_code: vendor.vendor_code || `BV-${String(currentList.length + 1).padStart(4, '0')}`,
    status: vendor.is_active ? 'Active' : 'Inactive',
    created_at: vendor.created_at || now,
    updated_at: now,
  };

  const idx = currentList.findIndex((v) => v.vendor_id === payload.vendor_id);
  const nextList = (
    idx >= 0 ? currentList.map((v, i) => (i === idx ? payload : v)) : [payload, ...currentList]
  ).sort((a, b) => a.vendor_name.localeCompare(b.vendor_name));
  writeLocal('book_vendors', nextList);

  try {
    // Strip columns if older book_vendors table doesn't yet have remarks/updated_at
    const { error } = await supabase.from('book_vendors').upsert([payload as any]);
    if (!error) return { list: nextList, syncedToSupabase: true };
    if (/remarks|updated_at/i.test(error.message)) {
      const { remarks: _r, updated_at: _u, ...compatPayload } = payload as any;
      const retry = await supabase.from('book_vendors').upsert([compatPayload]);
      if (!retry.error) return { list: nextList, syncedToSupabase: true };
      return { list: nextList, syncedToSupabase: false, error: retry.error.message };
    }
    return { list: nextList, syncedToSupabase: false, error: error.message };
  } catch (err: any) {
    return { list: nextList, syncedToSupabase: false, error: err?.message };
  }
}

export async function syncSchoolVendorMaster(
  currentVendors: BookVendor[]
): Promise<{ list: BookVendor[]; addedCount: number }> {
  const { data: schoolVendors, error } = await supabase.from('vendor_master').select('*');
  if (error || !Array.isArray(schoolVendors) || schoolVendors.length === 0) {
    return { list: currentVendors, addedCount: 0 };
  }

  let nextList = [...currentVendors];
  let addedCount = 0;

  for (const sv of schoolVendors) {
    const nm = String(sv.vendor_name || '').trim();
    if (!nm) continue;
    const exists = nextList.some(
      (v) =>
        v.vendor_name.trim().toLowerCase() === nm.toLowerCase() ||
        v.vendor_id === String(sv.vendor_id)
    );
    if (exists) continue;

    const newV: BookVendor = {
      vendor_id: String(sv.vendor_id || generateUuid()),
      vendor_code: String(sv.vendor_code || `BV-${String(nextList.length + 1).padStart(4, '0')}`),
      vendor_name: nm,
      vendor_type: (sv.vendor_type as BookVendorType) || 'Distributor',
      contact_person: String(sv.contact_person || ''),
      mobile: String(sv.phone_primary || ''),
      whatsapp: sv.whatsapp_number ? String(sv.whatsapp_number) : undefined,
      email: sv.email ? String(sv.email) : undefined,
      address: sv.address ? String(sv.address) : undefined,
      default_discount_pct: 0,
      status: sv.is_active === false ? 'Inactive' : 'Active',
      is_active: sv.is_active !== false,
      created_at: new Date().toISOString(),
    };
    const res = await saveVendorRecord(newV, nextList);
    nextList = res.list;
    addedCount++;
  }

  return { list: nextList, addedCount };
}

export async function savePurchaseBillRecord(
  bill: BookPurchaseBill,
  currentBills: BookPurchaseBill[],
  stateContext?: {
    vendors: BookVendor[];
    payments: BookBillPayment[];
    returns: BookBillReturn[];
    creditAdjustments: BookVendorCreditAdjustment[];
  }
): Promise<{ list: BookPurchaseBill[]; syncedToSupabase: boolean; error?: string }> {
  const now = new Date().toISOString();
  const baseBill: BookPurchaseBill = {
    ...bill,
    bill_id: bill.bill_id || generateUuid(),
    internal_bill_no: bill.internal_bill_no || `SB-${Date.now().toString().slice(-6)}`,
    record_status: bill.record_status || 'Active',
    created_at: bill.created_at || now,
    updated_at: now,
  };

  // Recompute summary fields so persisted bill columns stay synchronized
  if (stateContext) {
    const summary = computeBillSummary({
      bill: baseBill,
      vendor: stateContext.vendors.find((v) => v.vendor_id === baseBill.vendor_id),
      payments: stateContext.payments,
      returns: stateContext.returns,
      creditAdjustments: stateContext.creditAdjustments,
    });
    baseBill.paid_amount = summary.total_payment;
    baseBill.credit_adjusted_amount = round2(
      summary.return_amount + summary.credit_applied_in - summary.credit_transferred_out
    );
    baseBill.outstanding_amount = summary.due_amount;
    baseBill.payment_status = summary.status;
  }

  const idx = currentBills.findIndex((b) => b.bill_id === baseBill.bill_id);
  const nextList =
    idx >= 0
      ? currentBills.map((b, i) => (i === idx ? baseBill : b))
      : [baseBill, ...currentBills];
  writeLocal('book_purchase_bills', nextList);

  try {
    const { error } = await supabase.from('book_purchase_bills').upsert([baseBill as any]);
    if (!error) return { list: nextList, syncedToSupabase: true };

    // Graceful fallback if simplified columns aren't added yet on remote table
    if (/discount_percentage|manual_net_override|record_status|override_/i.test(error.message)) {
      const legacyCompat: Record<string, any> = {
        bill_id: baseBill.bill_id,
        internal_bill_no: baseBill.internal_bill_no,
        vendor_bill_no: baseBill.vendor_bill_no,
        bill_date: baseBill.bill_date,
        due_date: baseBill.bill_date,
        academic_year: baseBill.academic_year,
        vendor_id: baseBill.vendor_id,
        vendor_name: baseBill.vendor_name,
        gross_amount: baseBill.gross_amount,
        discount_amount: baseBill.discount_amount,
        net_bill_amount: baseBill.net_bill_amount,
        paid_amount: baseBill.paid_amount ?? 0,
        credit_adjusted_amount: baseBill.credit_adjusted_amount ?? 0,
        outstanding_amount: baseBill.outstanding_amount ?? baseBill.net_bill_amount,
        payment_status: baseBill.payment_status || 'Unpaid',
        status: 'Posted',
        remarks: baseBill.remarks || '',
        created_at: baseBill.created_at,
      };
      const retry = await supabase.from('book_purchase_bills').upsert([legacyCompat]);
      if (!retry.error) return { list: nextList, syncedToSupabase: true };
      return { list: nextList, syncedToSupabase: false, error: retry.error.message };
    }
    return { list: nextList, syncedToSupabase: false, error: error.message };
  } catch (err: any) {
    return { list: nextList, syncedToSupabase: false, error: err?.message };
  }
}

export async function saveBillPaymentRecord(
  payment: BookBillPayment,
  currentPayments: BookBillPayment[],
  stateContext: {
    bills: BookPurchaseBill[];
    vendors: BookVendor[];
    returns: BookBillReturn[];
    creditAdjustments: BookVendorCreditAdjustment[];
  }
): Promise<{
  payments: BookBillPayment[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const now = new Date().toISOString();
  const payload: BookBillPayment = {
    ...payment,
    payment_id: payment.payment_id || generateUuid(),
    created_at: payment.created_at || now,
    updated_at: now,
  };

  const idx = currentPayments.findIndex((p) => p.payment_id === payload.payment_id);
  const nextPayments =
    idx >= 0
      ? currentPayments.map((p, i) => (i === idx ? payload : p))
      : [payload, ...currentPayments];
  writeLocal('book_bill_payments', nextPayments);

  // Sync parent bill cached totals
  let nextBills = stateContext.bills;
  const targetBill = stateContext.bills.find((b) => b.bill_id === payload.bill_id);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase.from('book_bill_payments').upsert([payload as any]);
    if (!error) {
      synced = true;
      try {
        await supabase.rpc('recalculate_book_bill_totals', { p_bill_id: payload.bill_id });
      } catch {
        // RPC optional if view/client recalculates
      }
    } else {
      errMsg = error.message;
    }
  } catch (err: any) {
    errMsg = err?.message;
  }

  if (targetBill) {
    const bRes = await savePurchaseBillRecord(targetBill, stateContext.bills, {
      vendors: stateContext.vendors,
      payments: nextPayments,
      returns: stateContext.returns,
      creditAdjustments: stateContext.creditAdjustments,
    });
    nextBills = bRes.list;
  }

  return { payments: nextPayments, bills: nextBills, syncedToSupabase: synced, error: errMsg };
}

export async function saveBillReturnRecord(
  ret: BookBillReturn,
  currentReturns: BookBillReturn[],
  stateContext: {
    bills: BookPurchaseBill[];
    vendors: BookVendor[];
    payments: BookBillPayment[];
    creditAdjustments: BookVendorCreditAdjustment[];
  }
): Promise<{
  returns: BookBillReturn[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const now = new Date().toISOString();
  const payload: BookBillReturn = {
    ...ret,
    return_id: ret.return_id || generateUuid(),
    created_at: ret.created_at || now,
    updated_at: now,
  };

  const idx = currentReturns.findIndex((r) => r.return_id === payload.return_id);
  const nextReturns =
    idx >= 0
      ? currentReturns.map((r, i) => (i === idx ? payload : r))
      : [payload, ...currentReturns];
  writeLocal('book_bill_returns', nextReturns);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase.from('book_bill_returns').upsert([payload as any]);
    if (!error) {
      synced = true;
      try {
        await supabase.rpc('recalculate_book_bill_totals', { p_bill_id: payload.bill_id });
      } catch {
        // optional
      }
    } else {
      errMsg = error.message;
    }
  } catch (err: any) {
    errMsg = err?.message;
  }

  let nextBills = stateContext.bills;
  const targetBill = stateContext.bills.find((b) => b.bill_id === payload.bill_id);
  if (targetBill) {
    const bRes = await savePurchaseBillRecord(targetBill, stateContext.bills, {
      vendors: stateContext.vendors,
      payments: stateContext.payments,
      returns: nextReturns,
      creditAdjustments: stateContext.creditAdjustments,
    });
    nextBills = bRes.list;
  }

  return { returns: nextReturns, bills: nextBills, syncedToSupabase: synced, error: errMsg };
}

export async function saveCreditAdjustmentRecord(
  adj: BookVendorCreditAdjustment,
  currentAdjustments: BookVendorCreditAdjustment[],
  stateContext: {
    bills: BookPurchaseBill[];
    vendors: BookVendor[];
    payments: BookBillPayment[];
    returns: BookBillReturn[];
  }
): Promise<{
  creditAdjustments: BookVendorCreditAdjustment[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const payload: BookVendorCreditAdjustment = {
    ...adj,
    adjustment_id: adj.adjustment_id || generateUuid(),
    created_at: adj.created_at || new Date().toISOString(),
  };

  const nextAdjustments = [payload, ...currentAdjustments];
  writeLocal('book_vendor_credit_adjustments', nextAdjustments);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase
      .from('book_vendor_credit_adjustments')
      .upsert([payload as any]);
    if (!error) {
      synced = true;
      try {
        await supabase.rpc('recalculate_book_bill_totals', { p_bill_id: payload.source_bill_id });
        await supabase.rpc('recalculate_book_bill_totals', { p_bill_id: payload.target_bill_id });
      } catch {
        // optional
      }
    } else {
      errMsg = error.message;
    }
  } catch (err: any) {
    errMsg = err?.message;
  }

  let nextBills = [...stateContext.bills];
  for (const bId of [payload.source_bill_id, payload.target_bill_id]) {
    const b = nextBills.find((x) => x.bill_id === bId);
    if (b) {
      const bRes = await savePurchaseBillRecord(b, nextBills, {
        vendors: stateContext.vendors,
        payments: stateContext.payments,
        returns: stateContext.returns,
        creditAdjustments: nextAdjustments,
      });
      nextBills = bRes.list;
    }
  }

  return {
    creditAdjustments: nextAdjustments,
    bills: nextBills,
    syncedToSupabase: synced,
    error: errMsg,
  };
}

export async function uploadBooksVendorAttachment(
  file: File,
  folder: 'bills' | 'payments' | 'returns'
): Promise<string> {
  return await uploadToSupabaseStorage(file, file.name, `books_vendor/${folder}`);
}
