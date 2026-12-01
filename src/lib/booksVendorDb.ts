import { supabase } from './supabase';
import { BOOKS_VENDOR_TABLES } from './booksVendorSql';
import {
  BookBillAdjustment,
  BookGoodsReceipt,
  BookMasterItem,
  BookPublisher,
  BookPurchaseBill,
  BookPurchaseOrder,
  BookPurchaseReturn,
  BookRequirementItem,
  BookStockMovement,
  BookVendor,
  BookVendorRefund,
  PaymentInstallment,
  VendorAgreement,
  VendorLedgerEntry,
  VendorPayment,
} from './booksVendorTypes';

export interface BooksVendorState {
  publishers: BookPublisher[];
  books: BookMasterItem[];
  vendors: BookVendor[];
  agreements: VendorAgreement[];
  requirements: BookRequirementItem[];
  purchaseOrders: BookPurchaseOrder[];
  goodsReceipts: BookGoodsReceipt[];
  stockLedger: BookStockMovement[];
  bills: BookPurchaseBill[];
  installments: PaymentInstallment[];
  payments: VendorPayment[];
  returns: BookPurchaseReturn[];
  adjustments: BookBillAdjustment[];
  refunds: BookVendorRefund[];
  vendorLedger: VendorLedgerEntry[];
}

export const EMPTY_BOOKS_VENDOR_STATE: BooksVendorState = {
  publishers: [],
  books: [],
  vendors: [],
  agreements: [],
  requirements: [],
  purchaseOrders: [],
  goodsReceipts: [],
  stockLedger: [],
  bills: [],
  installments: [],
  payments: [],
  returns: [],
  adjustments: [],
  refunds: [],
  vendorLedger: [],
};

const STORAGE_PREFIX = 'sjes_bv_';

function readLocal<T>(table: string): T[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${table}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(table: string, rows: T[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${table}`, JSON.stringify(rows));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchBvTable<T>(tableName: string): Promise<T[]> {
  try {
    const { data, error } = await supabase.from(tableName).select('*');
    if (!error && Array.isArray(data)) {
      writeLocal(tableName, data);
      return data as T[];
    }
  } catch {
    // Fallback to local cache if Supabase table not yet created
  }
  return readLocal<T>(tableName);
}

export async function upsertBvRecord<T extends Record<string, any>>(
  tableName: string,
  primaryKey: string,
  record: T,
  currentList: T[]
): Promise<{ list: T[]; syncedToSupabase: boolean; error?: string }> {
  const idx = currentList.findIndex((r) => r[primaryKey] === record[primaryKey]);
  const nextList =
    idx >= 0
      ? currentList.map((r, i) => (i === idx ? record : r))
      : [record, ...currentList];

  writeLocal(tableName, nextList);

  try {
    const { error } = await supabase.from(tableName).upsert([record] as any[]).select();
    if (!error) {
      return { list: nextList, syncedToSupabase: true };
    }
    return { list: nextList, syncedToSupabase: false, error: error.message };
  } catch (err: any) {
    return { list: nextList, syncedToSupabase: false, error: err?.message };
  }
}

export async function upsertBvBatch<T extends Record<string, any>>(
  tableName: string,
  primaryKey: string,
  records: T[],
  currentList: T[]
): Promise<{ list: T[]; syncedToSupabase: boolean }> {
  const map = new Map<string, T>(currentList.map((r) => [String(r[primaryKey]), r]));
  for (const rec of records) {
    map.set(String(rec[primaryKey]), rec);
  }
  const nextList = Array.from(map.values());
  writeLocal(tableName, nextList);

  if (records.length > 0) {
    try {
      const { error } = await supabase.from(tableName).upsert(records as any[]).select();
      if (!error) return { list: nextList, syncedToSupabase: true };
    } catch {
      // local persisted
    }
  }
  return { list: nextList, syncedToSupabase: false };
}

export async function deleteBvRecord<T extends Record<string, any>>(
  tableName: string,
  primaryKey: string,
  id: string,
  currentList: T[]
): Promise<{ list: T[]; syncedToSupabase: boolean }> {
  const nextList = currentList.filter((r) => String(r[primaryKey]) !== String(id));
  writeLocal(tableName, nextList);

  try {
    const { error } = await supabase.from(tableName).delete().eq(primaryKey, id);
    if (!error) return { list: nextList, syncedToSupabase: true };
  } catch {
    // local updated
  }
  return { list: nextList, syncedToSupabase: false };
}

export async function loadAllBooksVendorData(): Promise<BooksVendorState> {
  // Probe a single table first so we don't fire 15 failing requests when book_* tables are not yet provisioned
  let tablesExist = false;
  try {
    const { error } = await supabase.from('book_vendors').select('vendor_id').limit(1);
    if (!error) {
      tablesExist = true;
    }
  } catch {
    tablesExist = false;
  }

  if (!tablesExist) {
    return {
      publishers: readLocal<BookPublisher>('book_publishers'),
      books: readLocal<BookMasterItem>('book_master'),
      vendors: readLocal<BookVendor>('book_vendors'),
      agreements: readLocal<VendorAgreement>('book_vendor_agreements'),
      requirements: readLocal<BookRequirementItem>('book_requirements'),
      purchaseOrders: readLocal<BookPurchaseOrder>('book_purchase_orders'),
      goodsReceipts: readLocal<BookGoodsReceipt>('book_goods_receipts'),
      stockLedger: readLocal<BookStockMovement>('book_stock_ledger'),
      bills: readLocal<BookPurchaseBill>('book_purchase_bills'),
      installments: readLocal<PaymentInstallment>('book_payment_installments'),
      payments: readLocal<VendorPayment>('book_payments'),
      returns: readLocal<BookPurchaseReturn>('book_purchase_returns'),
      adjustments: readLocal<BookBillAdjustment>('book_bill_adjustments'),
      refunds: readLocal<BookVendorRefund>('book_vendor_refunds'),
      vendorLedger: readLocal<VendorLedgerEntry>('book_vendor_ledger'),
    };
  }

  const [
    publishers,
    books,
    vendors,
    agreements,
    requirements,
    purchaseOrders,
    goodsReceipts,
    stockLedger,
    bills,
    installments,
    payments,
    returns,
    adjustments,
    refunds,
    vendorLedger,
  ] = await Promise.all([
    fetchBvTable<BookPublisher>('book_publishers'),
    fetchBvTable<BookMasterItem>('book_master'),
    fetchBvTable<BookVendor>('book_vendors'),
    fetchBvTable<VendorAgreement>('book_vendor_agreements'),
    fetchBvTable<BookRequirementItem>('book_requirements'),
    fetchBvTable<BookPurchaseOrder>('book_purchase_orders'),
    fetchBvTable<BookGoodsReceipt>('book_goods_receipts'),
    fetchBvTable<BookStockMovement>('book_stock_ledger'),
    fetchBvTable<BookPurchaseBill>('book_purchase_bills'),
    fetchBvTable<PaymentInstallment>('book_payment_installments'),
    fetchBvTable<VendorPayment>('book_payments'),
    fetchBvTable<BookPurchaseReturn>('book_purchase_returns'),
    fetchBvTable<BookBillAdjustment>('book_bill_adjustments'),
    fetchBvTable<BookVendorRefund>('book_vendor_refunds'),
    fetchBvTable<VendorLedgerEntry>('book_vendor_ledger'),
  ]);

  return {
    publishers,
    books,
    vendors,
    agreements,
    requirements,
    purchaseOrders,
    goodsReceipts,
    stockLedger,
    bills,
    installments,
    payments,
    returns,
    adjustments,
    refunds,
    vendorLedger,
  };
}

export async function checkBooksVendorTablesStatus(): Promise<{
  allReady: boolean;
  readyCount: number;
  totalCount: number;
  missingTables: string[];
}> {
  const checks = await Promise.all(
    BOOKS_VENDOR_TABLES.map(async (tbl) => {
      try {
        const { error } = await supabase.from(tbl).select('*').limit(1);
        if (error) return { tbl, ok: false };
        return { tbl, ok: true };
      } catch {
        return { tbl, ok: false };
      }
    })
  );
  const missingTables = checks.filter((c) => !c.ok).map((c) => c.tbl);
  return {
    allReady: missingTables.length === 0,
    readyCount: checks.length - missingTables.length,
    totalCount: checks.length,
    missingTables,
  };
}

export async function fetchSchoolClassesAndSubjects(): Promise<{
  classes: string[];
  subjects: string[];
  existingVendors: any[];
}> {
  const safeSelect = async (table: string, cols: string) => {
    try {
      const { data } = await supabase.from(table).select(cols);
      return data || [];
    } catch {
      return [];
    }
  };
  const [cRes, sRes, vRes] = await Promise.all([
    safeSelect('class_master', 'class_name'),
    safeSelect('subject_master', 'subject_name'),
    safeSelect('vendor_master', '*'),
  ]);

  const defaultClasses = [
    'PG',
    'NURSERY',
    'LKG',
    'UKG',
    'CLASS I',
    'CLASS II',
    'CLASS III',
    'CLASS IV',
    'CLASS V',
    'CLASS VI',
    'CLASS VII',
    'CLASS VIII',
  ];
  const classSet = new Set<string>([
    ...defaultClasses,
    ...cRes.map((c: any) => String(c.class_name || '').trim()).filter(Boolean),
  ]);
  const subjectSet = new Set<string>([
    'English',
    'Mathematics',
    'Science',
    'Social Studies',
    'Hindi',
    'Bengali',
    'Computer Science',
    'General Knowledge',
    'Drawing & Art',
    ...sRes.map((s: any) => String(s.subject_name || '').trim()).filter(Boolean),
  ]);

  return {
    classes: Array.from(classSet),
    subjects: Array.from(subjectSet),
    existingVendors: vRes,
  };
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number | boolean | undefined | null)[][]) {
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
