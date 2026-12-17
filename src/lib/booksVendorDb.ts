import { supabase, uploadToSupabaseStorage } from './supabase';
import {
  BOOKS_VENDOR_TABLES,
  BOOKS_VENDOR_VIEWS,
  OTHER_VENDOR_TABLES,
  OTHER_VENDOR_VIEWS,
} from './booksVendorSql';
import { computeBillSummary, round2 } from './booksVendorEngine';
import {
  BookBillPayment,
  BookBillReturn,
  BookPurchaseBill,
  BookVendor,
  BookVendorAuditLog,
  BookVendorCreditAdjustment,
  BookVendorType,
  VendorModuleKey,
} from './booksVendorTypes';

export { exportToCsv, exportToXlsx, exportReportToPdf } from './excelExport';

export interface BooksVendorState {
  moduleKey: VendorModuleKey;
  vendors: BookVendor[];
  bills: BookPurchaseBill[];
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
  auditLogs: BookVendorAuditLog[];
  schemaReady: boolean;
  missingObjects: string[];
  pendingSyncCount: number;
  recoveredLegacyCount: number;
}

export const EMPTY_BOOKS_VENDOR_STATE: BooksVendorState = {
  moduleKey: 'books_vendor',
  vendors: [],
  bills: [],
  payments: [],
  returns: [],
  creditAdjustments: [],
  auditLogs: [],
  schemaReady: true,
  missingObjects: [],
  pendingSyncCount: 0,
  recoveredLegacyCount: 0,
};

export function createEmptyVendorState(moduleKey: VendorModuleKey = 'books_vendor'): BooksVendorState {
  return {
    ...EMPTY_BOOKS_VENDOR_STATE,
    moduleKey,
  };
}

export interface VendorModuleDbConfig {
  moduleKey: VendorModuleKey;
  storagePrefix: string;
  deletedIdsKey: string;
  pendingIdsKey: string;
  codePrefix: string;
  internalBillPrefix: string;
  storageFolder: string;
  defaultVendorType: BookVendorType;
  autoSyncSchoolMaster: boolean;
  rpcRecalculate: string;
  tables: {
    vendors: string;
    bills: string;
    payments: string;
    returns: string;
    creditAdjustments: string;
    auditLogs: string;
  };
  allTables: readonly string[];
  views: readonly string[];
}

export function getVendorDbConfig(moduleKey: VendorModuleKey = 'books_vendor'): VendorModuleDbConfig {
  if (moduleKey === 'other_vendor') {
    const storagePrefix = 'sjes_ov_v2_';
    return {
      moduleKey: 'other_vendor',
      storagePrefix,
      deletedIdsKey: `${storagePrefix}deleted_ids`,
      pendingIdsKey: `${storagePrefix}pending_ids`,
      codePrefix: 'OV-',
      internalBillPrefix: 'OB-',
      storageFolder: 'other_vendor',
      defaultVendorType: 'Exercise Books',
      autoSyncSchoolMaster: false,
      rpcRecalculate: 'recalculate_other_bill_totals',
      tables: {
        vendors: 'other_vendors',
        bills: 'other_purchase_bills',
        payments: 'other_bill_payments',
        returns: 'other_bill_returns',
        creditAdjustments: 'other_vendor_credit_adjustments',
        auditLogs: 'other_vendor_audit_logs',
      },
      allTables: OTHER_VENDOR_TABLES,
      views: OTHER_VENDOR_VIEWS,
    };
  }
  const storagePrefix = 'sjes_bv_v2_';
  return {
    moduleKey: 'books_vendor',
    storagePrefix,
    deletedIdsKey: `${storagePrefix}deleted_ids`,
    pendingIdsKey: `${storagePrefix}pending_ids`,
    codePrefix: 'BV-',
    internalBillPrefix: 'SB-',
    storageFolder: 'books_vendor',
    defaultVendorType: 'Distributor',
    autoSyncSchoolMaster: true,
    rpcRecalculate: 'recalculate_book_bill_totals',
    tables: {
      vendors: 'book_vendors',
      bills: 'book_purchase_bills',
      payments: 'book_bill_payments',
      returns: 'book_bill_returns',
      creditAdjustments: 'book_vendor_credit_adjustments',
      auditLogs: 'book_vendor_audit_logs',
    },
    allTables: BOOKS_VENDOR_TABLES,
    views: BOOKS_VENDOR_VIEWS,
  };
}

function isSchemaMissingError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || '');
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /does not exist|schema cache|Could not find the table/i.test(msg)
  );
}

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

function readLocal<T>(cfg: VendorModuleDbConfig, key: string): T[] {
  try {
    const raw = localStorage.getItem(`${cfg.storagePrefix}${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(cfg: VendorModuleDbConfig, key: string, rows: T[]): void {
  try {
    localStorage.setItem(`${cfg.storagePrefix}${key}`, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

function readIdSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeIdSet(storageKey: string, ids: Set<string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore
  }
}

function markDeletedId(cfg: VendorModuleDbConfig, id: string): void {
  if (!id) return;
  const del = readIdSet(cfg.deletedIdsKey);
  del.add(id);
  writeIdSet(cfg.deletedIdsKey, del);

  const pend = readIdSet(cfg.pendingIdsKey);
  if (pend.delete(id)) {
    writeIdSet(cfg.pendingIdsKey, pend);
  }
}

function markPendingId(cfg: VendorModuleDbConfig, id: string, pending: boolean): void {
  if (!id) return;
  const pend = readIdSet(cfg.pendingIdsKey);
  if (pending) {
    pend.add(id);
    const del = readIdSet(cfg.deletedIdsKey);
    if (del.delete(id)) writeIdSet(cfg.deletedIdsKey, del);
  } else {
    pend.delete(id);
  }
  writeIdSet(cfg.pendingIdsKey, pend);
}

function purgeIdFromLegacyLocalKeys(cfg: VendorModuleDbConfig, id: string, idFields: string[]): void {
  if (cfg.moduleKey !== 'books_vendor') return;
  if (typeof window === 'undefined' || !window.localStorage || !id) return;
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('sjes_bv_v2_') || key.startsWith('sjes_ov_v2_')) continue;
      if (!/book|bv_|vendor_master/i.test(key)) continue;
      const raw = localStorage.getItem(key);
      if (!raw || !raw.trim().startsWith('[')) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) continue;
      const next = parsed.filter((row: any) => {
        if (!row || typeof row !== 'object') return true;
        return !idFields.some((f) => String(row[f] || '') === id);
      });
      if (next.length !== parsed.length) {
        localStorage.setItem(key, JSON.stringify(next));
      }
    }
  } catch {
    // ignore storage scan errors
  }
}

function normalizeVendorRow(raw: any, defaultType: BookVendorType = 'Distributor'): BookVendor {
  return {
    vendor_id: String(raw.vendor_id || generateUuid()),
    vendor_code: String(raw.vendor_code || ''),
    vendor_name: String(raw.vendor_name || ''),
    vendor_type: (raw.vendor_type as BookVendorType) || defaultType,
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

function recoverLegacyLocalBooksVendorData(
  cfg: VendorModuleDbConfig,
  deletedIds: Set<string>
): {
  vendors: BookVendor[];
  bills: BookPurchaseBill[];
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
  recoveredCount: number;
} {
  const empty = { vendors: [], bills: [], payments: [], returns: [], creditAdjustments: [], recoveredCount: 0 };
  if (cfg.moduleKey !== 'books_vendor') return empty;
  if (typeof window === 'undefined' || !window.localStorage) return empty;

  const vendorsMap = new Map<string, BookVendor>();
  const billsMap = new Map<string, BookPurchaseBill>();
  const paymentsMap = new Map<string, BookBillPayment>();
  const returnsMap = new Map<string, BookBillReturn>();
  const adjMap = new Map<string, BookVendorCreditAdjustment>();

  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('sjes_bv_v2_') || key.startsWith('sjes_ov_v2_')) continue;
      if (!/book|bv_|books_vendor/i.test(key)) continue;
      const raw = localStorage.getItem(key);
      if (!raw || !raw.trim().startsWith('[')) continue;
      let arr: any[];
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        arr = parsed;
      } catch {
        continue;
      }

      const lowerKey = key.toLowerCase();
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;

        if (lowerKey.includes('book_vendors') || (item.vendor_id && item.vendor_name && !item.bill_id && !item.payment_id && !item.return_id)) {
          const v = normalizeVendorRow(item, cfg.defaultVendorType);
          if (v.vendor_name && !deletedIds.has(v.vendor_id)) {
            vendorsMap.set(v.vendor_id, v);
          }
        } else if (lowerKey.includes('purchase_bills') || (item.bill_id && (item.vendor_bill_no || item.bill_number))) {
          const b = normalizeBillRow(item);
          if (b.vendor_bill_no && !deletedIds.has(b.bill_id)) {
            billsMap.set(b.bill_id, b);
          }
        } else if (lowerKey.includes('bill_payments') || (item.payment_id && item.bill_id)) {
          const pid = String(item.payment_id);
          if (!deletedIds.has(pid)) {
            paymentsMap.set(pid, {
              ...item,
              payment_id: pid,
              bill_id: String(item.bill_id),
              vendor_id: String(item.vendor_id || ''),
              academic_year: String(item.academic_year || '2026-27'),
              installment_no: Number(item.installment_no || 1),
              payment_date: String(item.payment_date || '').split('T')[0],
              payment_amount: round2(item.payment_amount ?? 0),
              payment_mode: (item.payment_mode || 'Other') as any,
              status: item.status === 'Reversed' ? 'Reversed' : 'Completed',
            });
          }
        } else if (lowerKey.includes('book_payments') && item.payment_id && Array.isArray(item.allocations)) {
          item.allocations.forEach((al: any, idx: number) => {
            if (!al?.bill_id) return;
            const pid = `${item.payment_id}_${idx + 1}`;
            if (deletedIds.has(pid)) return;
            paymentsMap.set(pid, {
              payment_id: pid,
              bill_id: String(al.bill_id),
              vendor_id: String(item.vendor_id || ''),
              academic_year: String(item.academic_year || '2026-27'),
              installment_no: idx + 1,
              payment_date: String(item.payment_date || '').split('T')[0],
              payment_amount: round2(al.allocated_amount ?? item.paid_amount ?? 0),
              payment_mode: (item.payment_mode || 'Other') as any,
              reference_no: item.reference_no ? String(item.reference_no) : undefined,
              remarks: item.remarks ? String(item.remarks) : undefined,
              status: item.status === 'Reversed' ? 'Reversed' : 'Completed',
              created_at: item.created_at,
            });
          });
        } else if (lowerKey.includes('returns') && item.return_id) {
          const rid = String(item.return_id);
          if (deletedIds.has(rid)) continue;
          const firstItem = Array.isArray(item.items) ? item.items[0] : null;
          const billId = String(item.bill_id || firstItem?.original_bill_id || '');
          if (billId) {
            returnsMap.set(rid, {
              return_id: rid,
              bill_id: billId,
              vendor_id: String(item.vendor_id || ''),
              academic_year: String(item.academic_year || '2026-27'),
              return_date: String(item.return_date || '').split('T')[0],
              return_quantity: Number(item.return_quantity ?? item.total_return_qty ?? 0),
              gross_return_amount: round2(item.gross_return_amount ?? 0),
              return_discount_percentage: round2(item.return_discount_percentage ?? 0),
              return_credit_amount: round2(
                item.return_credit_amount ?? item.approved_credit_amount ?? item.net_return_amount ?? 0
              ),
              credit_note_number: item.credit_note_number || item.return_no || undefined,
              return_reason: item.return_reason || item.return_category || undefined,
              approval_status:
                item.approval_status ||
                (item.vendor_acceptance_status === 'Accepted'
                  ? 'Approved'
                  : item.vendor_acceptance_status === 'Disputed'
                  ? 'Rejected'
                  : 'Pending'),
              remarks: item.remarks ? String(item.remarks) : undefined,
              created_at: item.created_at,
            });
          }
        } else if (lowerKey.includes('credit_adjustments') && item.adjustment_id) {
          const aid = String(item.adjustment_id);
          if (!deletedIds.has(aid)) adjMap.set(aid, item as BookVendorCreditAdjustment);
        }
      }
    }
  } catch {
    // ignore scan errors
  }

  const vendors = Array.from(vendorsMap.values());
  const bills = Array.from(billsMap.values());
  const payments = Array.from(paymentsMap.values());
  const returns = Array.from(returnsMap.values());
  const creditAdjustments = Array.from(adjMap.values());

  return {
    vendors,
    bills,
    payments,
    returns,
    creditAdjustments,
    recoveredCount: vendors.length + bills.length + payments.length + returns.length + creditAdjustments.length,
  };
}

async function safeSelectTable<T extends Record<string, any>>(
  cfg: VendorModuleDbConfig,
  tableName: string,
  idField: string,
  deletedIds: Set<string>,
  pendingIds: Set<string>,
  recoveredRows: T[] = []
): Promise<{ rows: T[]; exists: boolean; localOnlyCount: number }> {
  const localCurrent = readLocal<T>(cfg, tableName).filter((r) => !deletedIds.has(String(r?.[idField] || '')));
  const localMap = new Map<string, T>();
  for (const r of [...recoveredRows, ...localCurrent]) {
    const id = String(r?.[idField] || '');
    if (id && !deletedIds.has(id)) localMap.set(id, r);
  }

  try {
    const { data, error } = await supabase.from(tableName).select('*');
    if (!error && Array.isArray(data)) {
      const remoteRows = data.filter((r) => !deletedIds.has(String(r?.[idField] || ''))) as T[];
      const remoteIdSet = new Set(remoteRows.map((r) => String(r?.[idField] || '')));

      const localUnpushed: T[] = [];
      for (const [id, r] of localMap.entries()) {
        if (!remoteIdSet.has(id) && (remoteRows.length === 0 || pendingIds.has(id))) {
          localUnpushed.push(r);
        }
      }

      const merged = [...remoteRows, ...localUnpushed];
      writeLocal(cfg, tableName, merged);
      return { rows: merged, exists: true, localOnlyCount: localUnpushed.length };
    }
    if (error && isSchemaMissingError(error)) {
      const fallback = Array.from(localMap.values());
      if (recoveredRows.length > 0) writeLocal(cfg, tableName, fallback);
      return { rows: fallback, exists: false, localOnlyCount: fallback.length };
    }
  } catch {
    // fallback below
  }
  const fallback = Array.from(localMap.values());
  return { rows: fallback, exists: false, localOnlyCount: fallback.length };
}

export async function checkBooksVendorSchemaStatus(
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{
  schemaReady: boolean;
  missingObjects: string[];
}> {
  const cfg = getVendorDbConfig(moduleKey);
  const missing: string[] = [];
  const allTargets = [...cfg.allTables, ...cfg.views];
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

export async function loadAllBooksVendorData(
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<BooksVendorState> {
  const cfg = getVendorDbConfig(moduleKey);
  const deletedIds = readIdSet(cfg.deletedIdsKey);
  const pendingIds = readIdSet(cfg.pendingIdsKey);
  const recovered = recoverLegacyLocalBooksVendorData(cfg, deletedIds);

  const [vendorsRes, billsRes, payRes, retRes, adjRes, auditRes, schemaStatus] = await Promise.all([
    safeSelectTable<any>(cfg, cfg.tables.vendors, 'vendor_id', deletedIds, pendingIds, recovered.vendors),
    safeSelectTable<any>(cfg, cfg.tables.bills, 'bill_id', deletedIds, pendingIds, recovered.bills),
    safeSelectTable<BookBillPayment>(cfg, cfg.tables.payments, 'payment_id', deletedIds, pendingIds, recovered.payments),
    safeSelectTable<BookBillReturn>(cfg, cfg.tables.returns, 'return_id', deletedIds, pendingIds, recovered.returns),
    safeSelectTable<BookVendorCreditAdjustment>(cfg, cfg.tables.creditAdjustments, 'adjustment_id', deletedIds, pendingIds, recovered.creditAdjustments),
    safeSelectTable<BookVendorAuditLog>(cfg, cfg.tables.auditLogs, 'audit_id', deletedIds, pendingIds, []),
    checkBooksVendorSchemaStatus(moduleKey),
  ]);

  let vendors = vendorsRes.rows.map((r) => normalizeVendorRow(r, cfg.defaultVendorType));
  const bills = billsRes.rows.map(normalizeBillRow);
  let payments = payRes.rows;
  let returns = retRes.rows;
  const creditAdjustments = adjRes.rows;
  const auditLogs = auditRes.rows;

  // Only Books Vendor auto-syncs from legacy school vendor_master unless explicitly deleted
  if (cfg.autoSyncSchoolMaster) {
    try {
      const { data: schoolVendors } = await supabase.from('vendor_master').select('*');
      if (Array.isArray(schoolVendors) && schoolVendors.length > 0) {
        const existingNames = new Set(vendors.map((v) => v.vendor_name.trim().toLowerCase()));
        const existingIds = new Set(vendors.map((v) => v.vendor_id));
        const newOnes: BookVendor[] = [];
        for (const sv of schoolVendors) {
          const vid = String(sv.vendor_id || '');
          if (vid && deletedIds.has(vid)) continue;
          const nm = String(sv.vendor_name || '').trim();
          if (!nm) continue;
          if (existingNames.has(nm.toLowerCase()) || (vid && existingIds.has(vid))) continue;
          newOnes.push(
            normalizeVendorRow(
              {
                vendor_id: vid || generateUuid(),
                vendor_code: sv.vendor_code || `${cfg.codePrefix}${String(vendors.length + newOnes.length + 1).padStart(4, '0')}`,
                vendor_name: nm,
                vendor_type: sv.vendor_type || cfg.defaultVendorType,
                contact_person: sv.contact_person || '',
                mobile: sv.phone_primary || '',
                whatsapp: sv.whatsapp_number || '',
                email: sv.email || '',
                address: sv.address || '',
                default_discount_pct: 0,
                is_active: sv.is_active !== false,
                status: sv.is_active === false ? 'Inactive' : 'Active',
              },
              cfg.defaultVendorType
            )
          );
        }
        if (newOnes.length > 0 && vendorsRes.exists) {
          try {
            await supabase.from(cfg.tables.vendors).upsert(newOnes as any[]);
          } catch {
            // non-blocking
          }
          vendors = [...vendors, ...newOnes];
          writeLocal(cfg, cfg.tables.vendors, vendors);
        } else if (newOnes.length > 0 && !vendorsRes.exists) {
          vendors = [...vendors, ...newOnes];
        }
      }
    } catch {
      // ignore if vendor_master is unreachable
    }
  }

  // Fallback bridge: read legacy book_payments/book_purchase_returns ONLY for books_vendor
  if (moduleKey === 'books_vendor' && !payRes.exists && payments.length === 0) {
    try {
      const { data: legacyPays } = await supabase.from('book_payments').select('*');
      if (Array.isArray(legacyPays) && legacyPays.length > 0) {
        const converted: BookBillPayment[] = [];
        for (const lp of legacyPays) {
          const allocs = Array.isArray(lp.allocations) ? lp.allocations : [];
          allocs.forEach((al: any, idx: number) => {
            if (!al?.bill_id) return;
            const pid = `${lp.payment_id}_${idx + 1}`;
            if (deletedIds.has(pid)) return;
            converted.push({
              payment_id: pid,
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

  if (moduleKey === 'books_vendor' && !retRes.exists && returns.length === 0) {
    try {
      const { data: legacyRets } = await supabase.from('book_purchase_returns').select('*');
      if (Array.isArray(legacyRets) && legacyRets.length > 0) {
        returns = legacyRets
          .map((lr: any): BookBillReturn | null => {
            if (deletedIds.has(String(lr.return_id))) return null;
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

  const pendingSyncCount =
    vendorsRes.localOnlyCount +
    billsRes.localOnlyCount +
    payRes.localOnlyCount +
    retRes.localOnlyCount +
    adjRes.localOnlyCount;

  return {
    moduleKey,
    vendors: vendors.sort((a, b) => a.vendor_name.localeCompare(b.vendor_name)),
    bills,
    payments,
    returns,
    creditAdjustments,
    auditLogs: auditLogs.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))),
    schemaReady: schemaStatus.schemaReady,
    missingObjects: schemaStatus.missingObjects,
    pendingSyncCount,
    recoveredLegacyCount: recovered.recoveredCount,
  };
}

export async function appendAuditLog(
  entry: Omit<BookVendorAuditLog, 'audit_id' | 'created_at'>,
  currentLogs: BookVendorAuditLog[],
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<BookVendorAuditLog[]> {
  const cfg = getVendorDbConfig(moduleKey);
  const full: BookVendorAuditLog = {
    ...entry,
    audit_id: generateUuid(),
    created_at: new Date().toISOString(),
  };
  const next = [full, ...currentLogs];
  writeLocal(cfg, cfg.tables.auditLogs, next);
  try {
    await supabase.from(cfg.tables.auditLogs).insert([full as any]);
  } catch {
    // non-blocking local fallback
  }
  return next;
}

export async function saveVendorRecord(
  vendor: BookVendor,
  currentList: BookVendor[],
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{ list: BookVendor[]; syncedToSupabase: boolean; error?: string }> {
  const cfg = getVendorDbConfig(moduleKey);
  const now = new Date().toISOString();
  const payload: BookVendor = {
    ...vendor,
    vendor_id: vendor.vendor_id || generateUuid(),
    vendor_code: vendor.vendor_code || `${cfg.codePrefix}${String(currentList.length + 1).padStart(4, '0')}`,
    status: vendor.is_active ? 'Active' : 'Inactive',
    created_at: vendor.created_at || now,
    updated_at: now,
  };

  const idx = currentList.findIndex((v) => v.vendor_id === payload.vendor_id);
  const nextList = (
    idx >= 0 ? currentList.map((v, i) => (i === idx ? payload : v)) : [payload, ...currentList]
  ).sort((a, b) => a.vendor_name.localeCompare(b.vendor_name));
  writeLocal(cfg, cfg.tables.vendors, nextList);

  try {
    const { error } = await supabase.from(cfg.tables.vendors).upsert([payload as any]);
    if (!error) {
      markPendingId(cfg, payload.vendor_id, false);
      return { list: nextList, syncedToSupabase: true };
    }
    if (/remarks|updated_at/i.test(error.message)) {
      const { remarks: _r, updated_at: _u, ...compatPayload } = payload as any;
      const retry = await supabase.from(cfg.tables.vendors).upsert([compatPayload]);
      if (!retry.error) {
        markPendingId(cfg, payload.vendor_id, false);
        return { list: nextList, syncedToSupabase: true };
      }
      markPendingId(cfg, payload.vendor_id, true);
      return { list: nextList, syncedToSupabase: false, error: retry.error.message };
    }
    markPendingId(cfg, payload.vendor_id, true);
    return { list: nextList, syncedToSupabase: false, error: error.message };
  } catch (err: any) {
    markPendingId(cfg, payload.vendor_id, true);
    return { list: nextList, syncedToSupabase: false, error: err?.message };
  }
}

export async function deleteVendorRecord(
  vendor: BookVendor,
  state: BooksVendorState
): Promise<{ ok: boolean; list?: BookVendor[]; error?: string }> {
  const cfg = getVendorDbConfig(state.moduleKey);
  const hasBills = state.bills.some((b) => b.vendor_id === vendor.vendor_id);
  const hasPays = state.payments.some((p) => p.vendor_id === vendor.vendor_id);
  const hasRets = state.returns.some((r) => r.vendor_id === vendor.vendor_id);

  if (hasBills || hasPays || hasRets) {
    return {
      ok: false,
      error: `Cannot delete "${vendor.vendor_name}" because financial records exist. Use Deactivate instead.`,
    };
  }

  try {
    const { error } = await supabase
      .from(cfg.tables.vendors)
      .delete()
      .eq('vendor_id', vendor.vendor_id);

    if (error && !isSchemaMissingError(error)) {
      return { ok: false, error: error.message };
    }

    if (cfg.autoSyncSchoolMaster) {
      try {
        await supabase.from('vendor_master').delete().eq('vendor_id', vendor.vendor_id);
        if (vendor.vendor_code) {
          await supabase.from('vendor_master').delete().eq('vendor_code', vendor.vendor_code);
        }
      } catch {
        // non-fatal
      }
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Could not reach database to delete vendor.' };
  }

  const nextList = state.vendors.filter((item) => item.vendor_id !== vendor.vendor_id);
  writeLocal(cfg, cfg.tables.vendors, nextList);
  markDeletedId(cfg, vendor.vendor_id);
  purgeIdFromLegacyLocalKeys(cfg, vendor.vendor_id, ['vendor_id', '_docId']);

  return { ok: true, list: nextList };
}

export async function syncSchoolVendorMaster(
  currentVendors: BookVendor[],
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{ list: BookVendor[]; addedCount: number }> {
  const cfg = getVendorDbConfig(moduleKey);
  const deletedIds = readIdSet(cfg.deletedIdsKey);
  const { data: schoolVendors, error } = await supabase.from('vendor_master').select('*');
  if (error || !Array.isArray(schoolVendors) || schoolVendors.length === 0) {
    return { list: currentVendors, addedCount: 0 };
  }

  let nextList = [...currentVendors];
  let addedCount = 0;

  for (const sv of schoolVendors) {
    const vid = String(sv.vendor_id || '');
    if (vid && deletedIds.has(vid)) continue;
    const nm = String(sv.vendor_name || '').trim();
    if (!nm) continue;
    const exists = nextList.some(
      (v) =>
        v.vendor_name.trim().toLowerCase() === nm.toLowerCase() ||
        (vid && v.vendor_id === vid)
    );
    if (exists) continue;

    const newV: BookVendor = {
      vendor_id: vid || generateUuid(),
      vendor_code: String(sv.vendor_code || `${cfg.codePrefix}${String(nextList.length + 1).padStart(4, '0')}`),
      vendor_name: nm,
      vendor_type: (sv.vendor_type as BookVendorType) || cfg.defaultVendorType,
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
    const res = await saveVendorRecord(newV, nextList, moduleKey);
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
  },
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{ list: BookPurchaseBill[]; syncedToSupabase: boolean; error?: string }> {
  const cfg = getVendorDbConfig(moduleKey);
  const now = new Date().toISOString();
  const baseBill: BookPurchaseBill = {
    ...bill,
    bill_id: bill.bill_id || generateUuid(),
    internal_bill_no: bill.internal_bill_no || `${cfg.internalBillPrefix}${Date.now().toString().slice(-6)}`,
    record_status: bill.record_status || 'Active',
    created_at: bill.created_at || now,
    updated_at: now,
  };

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
  writeLocal(cfg, cfg.tables.bills, nextList);

  try {
    const { error } = await supabase.from(cfg.tables.bills).upsert([baseBill as any]);
    if (!error) {
      markPendingId(cfg, baseBill.bill_id, false);
      return { list: nextList, syncedToSupabase: true };
    }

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
      const retry = await supabase.from(cfg.tables.bills).upsert([legacyCompat]);
      if (!retry.error) {
        markPendingId(cfg, baseBill.bill_id, false);
        return { list: nextList, syncedToSupabase: true };
      }
      markPendingId(cfg, baseBill.bill_id, true);
      return { list: nextList, syncedToSupabase: false, error: retry.error.message };
    }
    markPendingId(cfg, baseBill.bill_id, true);
    return { list: nextList, syncedToSupabase: false, error: error.message };
  } catch (err: any) {
    markPendingId(cfg, baseBill.bill_id, true);
    return { list: nextList, syncedToSupabase: false, error: err?.message };
  }
}

export async function deletePurchaseBillRecord(
  billId: string,
  state: BooksVendorState
): Promise<{
  ok: boolean;
  bills?: BookPurchaseBill[];
  payments?: BookBillPayment[];
  returns?: BookBillReturn[];
  creditAdjustments?: BookVendorCreditAdjustment[];
  error?: string;
}> {
  const cfg = getVendorDbConfig(state.moduleKey);
  try {
    const { error: adjErr1 } = await supabase
      .from(cfg.tables.creditAdjustments)
      .delete()
      .eq('source_bill_id', billId);
    if (adjErr1 && !isSchemaMissingError(adjErr1)) return { ok: false, error: adjErr1.message };

    const { error: adjErr2 } = await supabase
      .from(cfg.tables.creditAdjustments)
      .delete()
      .eq('target_bill_id', billId);
    if (adjErr2 && !isSchemaMissingError(adjErr2)) return { ok: false, error: adjErr2.message };

    const { error: payErr } = await supabase
      .from(cfg.tables.payments)
      .delete()
      .eq('bill_id', billId);
    if (payErr && !isSchemaMissingError(payErr)) return { ok: false, error: payErr.message };

    const { error: retErr } = await supabase
      .from(cfg.tables.returns)
      .delete()
      .eq('bill_id', billId);
    if (retErr && !isSchemaMissingError(retErr)) return { ok: false, error: retErr.message };

    const { error: billErr } = await supabase
      .from(cfg.tables.bills)
      .delete()
      .eq('bill_id', billId);
    if (billErr && !isSchemaMissingError(billErr)) return { ok: false, error: billErr.message };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to delete bill from Supabase.' };
  }

  const removedPayments = state.payments.filter((p) => p.bill_id === billId);
  const removedReturns = state.returns.filter((r) => r.bill_id === billId);
  const removedAdjs = state.creditAdjustments.filter(
    (a) => a.source_bill_id === billId || a.target_bill_id === billId
  );

  const nextBills = state.bills.filter((b) => b.bill_id !== billId);
  const nextPayments = state.payments.filter((p) => p.bill_id !== billId);
  const nextReturns = state.returns.filter((r) => r.bill_id !== billId);
  const nextAdjs = state.creditAdjustments.filter(
    (a) => a.source_bill_id !== billId && a.target_bill_id !== billId
  );

  writeLocal(cfg, cfg.tables.bills, nextBills);
  writeLocal(cfg, cfg.tables.payments, nextPayments);
  writeLocal(cfg, cfg.tables.returns, nextReturns);
  writeLocal(cfg, cfg.tables.creditAdjustments, nextAdjs);

  markDeletedId(cfg, billId);
  purgeIdFromLegacyLocalKeys(cfg, billId, ['bill_id']);
  removedPayments.forEach((p) => {
    markDeletedId(cfg, p.payment_id);
    purgeIdFromLegacyLocalKeys(cfg, p.payment_id, ['payment_id']);
  });
  removedReturns.forEach((r) => {
    markDeletedId(cfg, r.return_id);
    purgeIdFromLegacyLocalKeys(cfg, r.return_id, ['return_id']);
  });
  removedAdjs.forEach((a) => markDeletedId(cfg, a.adjustment_id));

  return {
    ok: true,
    bills: nextBills,
    payments: nextPayments,
    returns: nextReturns,
    creditAdjustments: nextAdjs,
  };
}

export async function saveBillPaymentRecord(
  payment: BookBillPayment,
  currentPayments: BookBillPayment[],
  stateContext: {
    bills: BookPurchaseBill[];
    vendors: BookVendor[];
    returns: BookBillReturn[];
    creditAdjustments: BookVendorCreditAdjustment[];
  },
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{
  payments: BookBillPayment[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const cfg = getVendorDbConfig(moduleKey);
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
  writeLocal(cfg, cfg.tables.payments, nextPayments);

  let nextBills = stateContext.bills;
  const targetBill = stateContext.bills.find((b) => b.bill_id === payload.bill_id);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase.from(cfg.tables.payments).upsert([payload as any]);
    if (!error) {
      synced = true;
      markPendingId(cfg, payload.payment_id, false);
      try {
        await supabase.rpc(cfg.rpcRecalculate, { p_bill_id: payload.bill_id });
      } catch {
        // RPC optional if view/client recalculates
      }
    } else {
      errMsg = error.message;
      markPendingId(cfg, payload.payment_id, true);
    }
  } catch (err: any) {
    errMsg = err?.message;
    markPendingId(cfg, payload.payment_id, true);
  }

  if (targetBill) {
    const bRes = await savePurchaseBillRecord(
      targetBill,
      stateContext.bills,
      {
        vendors: stateContext.vendors,
        payments: nextPayments,
        returns: stateContext.returns,
        creditAdjustments: stateContext.creditAdjustments,
      },
      moduleKey
    );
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
  },
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{
  returns: BookBillReturn[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const cfg = getVendorDbConfig(moduleKey);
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
  writeLocal(cfg, cfg.tables.returns, nextReturns);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase.from(cfg.tables.returns).upsert([payload as any]);
    if (!error) {
      synced = true;
      markPendingId(cfg, payload.return_id, false);
      try {
        await supabase.rpc(cfg.rpcRecalculate, { p_bill_id: payload.bill_id });
      } catch {
        // optional
      }
    } else {
      errMsg = error.message;
      markPendingId(cfg, payload.return_id, true);
    }
  } catch (err: any) {
    errMsg = err?.message;
    markPendingId(cfg, payload.return_id, true);
  }

  let nextBills = stateContext.bills;
  const targetBill = stateContext.bills.find((b) => b.bill_id === payload.bill_id);
  if (targetBill) {
    const bRes = await savePurchaseBillRecord(
      targetBill,
      stateContext.bills,
      {
        vendors: stateContext.vendors,
        payments: stateContext.payments,
        returns: nextReturns,
        creditAdjustments: stateContext.creditAdjustments,
      },
      moduleKey
    );
    nextBills = bRes.list;
  }

  return { returns: nextReturns, bills: nextBills, syncedToSupabase: synced, error: errMsg };
}

export async function deleteBillReturnRecord(
  ret: BookBillReturn,
  state: BooksVendorState
): Promise<{
  ok: boolean;
  returns?: BookBillReturn[];
  bills?: BookPurchaseBill[];
  error?: string;
}> {
  const cfg = getVendorDbConfig(state.moduleKey);
  try {
    const { error } = await supabase
      .from(cfg.tables.returns)
      .delete()
      .eq('return_id', ret.return_id);
    if (error && !isSchemaMissingError(error)) {
      return { ok: false, error: error.message };
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to delete return entry.' };
  }

  const nextReturns = state.returns.filter((r) => r.return_id !== ret.return_id);
  writeLocal(cfg, cfg.tables.returns, nextReturns);
  markDeletedId(cfg, ret.return_id);
  purgeIdFromLegacyLocalKeys(cfg, ret.return_id, ['return_id']);

  let nextBills = state.bills;
  const targetBill = state.bills.find((b) => b.bill_id === ret.bill_id);
  if (targetBill) {
    const bRes = await savePurchaseBillRecord(
      targetBill,
      state.bills,
      {
        vendors: state.vendors,
        payments: state.payments,
        returns: nextReturns,
        creditAdjustments: state.creditAdjustments,
      },
      state.moduleKey
    );
    nextBills = bRes.list;
  }

  return { ok: true, returns: nextReturns, bills: nextBills };
}

export async function saveCreditAdjustmentRecord(
  adj: BookVendorCreditAdjustment,
  currentAdjustments: BookVendorCreditAdjustment[],
  stateContext: {
    bills: BookPurchaseBill[];
    vendors: BookVendor[];
    payments: BookBillPayment[];
    returns: BookBillReturn[];
  },
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<{
  creditAdjustments: BookVendorCreditAdjustment[];
  bills: BookPurchaseBill[];
  syncedToSupabase: boolean;
  error?: string;
}> {
  const cfg = getVendorDbConfig(moduleKey);
  const payload: BookVendorCreditAdjustment = {
    ...adj,
    adjustment_id: adj.adjustment_id || generateUuid(),
    created_at: adj.created_at || new Date().toISOString(),
  };

  const nextAdjustments = [payload, ...currentAdjustments];
  writeLocal(cfg, cfg.tables.creditAdjustments, nextAdjustments);

  let synced = false;
  let errMsg: string | undefined;

  try {
    const { error } = await supabase
      .from(cfg.tables.creditAdjustments)
      .upsert([payload as any]);
    if (!error) {
      synced = true;
      markPendingId(cfg, payload.adjustment_id, false);
      try {
        await supabase.rpc(cfg.rpcRecalculate, { p_bill_id: payload.source_bill_id });
        await supabase.rpc(cfg.rpcRecalculate, { p_bill_id: payload.target_bill_id });
      } catch {
        // optional
      }
    } else {
      errMsg = error.message;
      markPendingId(cfg, payload.adjustment_id, true);
    }
  } catch (err: any) {
    errMsg = err?.message;
    markPendingId(cfg, payload.adjustment_id, true);
  }

  let nextBills = [...stateContext.bills];
  for (const bId of [payload.source_bill_id, payload.target_bill_id]) {
    const b = nextBills.find((x) => x.bill_id === bId);
    if (b) {
      const bRes = await savePurchaseBillRecord(
        b,
        nextBills,
        {
          vendors: stateContext.vendors,
          payments: stateContext.payments,
          returns: stateContext.returns,
          creditAdjustments: nextAdjustments,
        },
        moduleKey
      );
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

export async function pushLocalBooksVendorToSupabase(
  state: BooksVendorState
): Promise<{ syncedCount: number; errors: string[] }> {
  const cfg = getVendorDbConfig(state.moduleKey);
  const errors: string[] = [];
  let syncedCount = 0;

  const vendorIdRemap = new Map<string, string>();
  const { data: existingVendors } = await supabase.from(cfg.tables.vendors).select('vendor_id, vendor_name');
  const existingByName = new Map<string, string>();
  const existingById = new Set<string>();
  if (Array.isArray(existingVendors)) {
    for (const ev of existingVendors) {
      if (ev?.vendor_id) existingById.add(String(ev.vendor_id));
      if (ev?.vendor_name) existingByName.set(String(ev.vendor_name).trim().toLowerCase(), String(ev.vendor_id));
    }
  }

  for (const v of state.vendors) {
    const normName = v.vendor_name.trim().toLowerCase();
    const matchedDbId = !existingById.has(v.vendor_id) ? existingByName.get(normName) : undefined;
    if (matchedDbId && matchedDbId !== v.vendor_id) {
      vendorIdRemap.set(v.vendor_id, matchedDbId);
      markPendingId(cfg, v.vendor_id, false);
      continue;
    }
    const { error } = await supabase.from(cfg.tables.vendors).upsert([v as any]);
    if (error) {
      errors.push(`Vendor ${v.vendor_name}: ${error.message}`);
    } else {
      syncedCount += 1;
      markPendingId(cfg, v.vendor_id, false);
    }
  }

  for (const b of state.bills) {
    const resolvedBill = vendorIdRemap.has(b.vendor_id)
      ? { ...b, vendor_id: vendorIdRemap.get(b.vendor_id)! }
      : b;
    const { error } = await supabase.from(cfg.tables.bills).upsert([resolvedBill as any]);
    if (error) {
      errors.push(`Bill ${b.vendor_bill_no}: ${error.message}`);
    } else {
      syncedCount += 1;
      markPendingId(cfg, b.bill_id, false);
    }
  }

  for (const p of state.payments) {
    const resolvedPay = vendorIdRemap.has(p.vendor_id)
      ? { ...p, vendor_id: vendorIdRemap.get(p.vendor_id)! }
      : p;
    const { error } = await supabase.from(cfg.tables.payments).upsert([resolvedPay as any]);
    if (error) {
      errors.push(`Payment ${p.payment_id}: ${error.message}`);
    } else {
      syncedCount += 1;
      markPendingId(cfg, p.payment_id, false);
    }
  }

  for (const r of state.returns) {
    const resolvedRet = vendorIdRemap.has(r.vendor_id)
      ? { ...r, vendor_id: vendorIdRemap.get(r.vendor_id)! }
      : r;
    const { error } = await supabase.from(cfg.tables.returns).upsert([resolvedRet as any]);
    if (error) {
      errors.push(`Return ${r.return_id}: ${error.message}`);
    } else {
      syncedCount += 1;
      markPendingId(cfg, r.return_id, false);
    }
  }

  for (const a of state.creditAdjustments) {
    const resolvedAdj = vendorIdRemap.has(a.vendor_id)
      ? { ...a, vendor_id: vendorIdRemap.get(a.vendor_id)! }
      : a;
    const { error } = await supabase.from(cfg.tables.creditAdjustments).upsert([resolvedAdj as any]);
    if (error) {
      errors.push(`Credit Adjustment ${a.adjustment_id}: ${error.message}`);
    } else {
      syncedCount += 1;
      markPendingId(cfg, a.adjustment_id, false);
    }
  }

  return { syncedCount, errors };
}

export async function uploadBooksVendorAttachment(
  file: File,
  folder: 'bills' | 'payments' | 'returns',
  moduleKey: VendorModuleKey = 'books_vendor'
): Promise<string> {
  const cfg = getVendorDbConfig(moduleKey);
  return await uploadToSupabaseStorage(file, file.name, `${cfg.storageFolder}/${folder}`);
}
