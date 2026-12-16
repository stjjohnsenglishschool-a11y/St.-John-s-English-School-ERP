export const BOOKS_VENDOR_TABLES = [
  'book_vendors',
  'book_purchase_bills',
  'book_bill_payments',
  'book_bill_returns',
  'book_vendor_credit_adjustments',
  'book_vendor_audit_logs',
] as const;

export const BOOKS_VENDOR_VIEWS = [
  'book_purchase_bill_summary',
  'book_vendor_outstanding_summary',
  'book_vendor_transaction_ledger',
  'book_vendor_session_summary',
] as const;

export const SUPABASE_BOOKS_VENDOR_SQL = `-- Run in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new
-- Non-destructive migration for Books Vendor Simplified Purchase & Payment System
-- (Full version stored in supabase/migrations/202612160001_books_vendor_simplification.sql)

ALTER TABLE public.book_vendors ALTER COLUMN vendor_id SET DEFAULT (gen_random_uuid()::text);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.book_purchase_bills ALTER COLUMN bill_id SET DEFAULT (gen_random_uuid()::text);
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS discount_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0.00;
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS manual_net_override BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS manual_net_amount NUMERIC(14, 2);
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS override_reason TEXT;
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS override_by VARCHAR(150);
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS override_at TIMESTAMPTZ;
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS bill_attachment_url TEXT;
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS record_status VARCHAR(30) NOT NULL DEFAULT 'Active';
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
ALTER TABLE public.book_purchase_bills ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE TABLE IF NOT EXISTS public.book_bill_payments (
  payment_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  installment_no INT NOT NULL CHECK (installment_no >= 1),
  payment_date DATE NOT NULL,
  payment_amount NUMERIC(14, 2) NOT NULL CHECK (payment_amount > 0),
  payment_mode VARCHAR(40) NOT NULL CHECK (payment_mode IN ('Cash','UPI','NEFT','RTGS','IMPS','Cheque','Bank Transfer','Other')),
  bank_name VARCHAR(150),
  reference_no VARCHAR(120),
  receipt_url TEXT,
  remarks TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed','Reversed')),
  is_imported BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_at TIMESTAMPTZ,
  reversed_by VARCHAR(150),
  reverse_reason TEXT,
  created_by VARCHAR(150),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.book_bill_returns (
  return_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  return_date DATE NOT NULL,
  return_quantity INT NOT NULL DEFAULT 0 CHECK (return_quantity >= 0),
  gross_return_amount NUMERIC(14, 2) DEFAULT 0.00,
  return_discount_percentage NUMERIC(6, 2) DEFAULT 0.00,
  return_credit_amount NUMERIC(14, 2) NOT NULL CHECK (return_credit_amount >= 0),
  credit_note_number VARCHAR(100),
  return_reason TEXT,
  approval_status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (approval_status IN ('Pending','Approved','Rejected')),
  approved_by VARCHAR(150),
  approved_at TIMESTAMPTZ,
  document_url TEXT,
  remarks TEXT,
  is_imported BOOLEAN NOT NULL DEFAULT FALSE,
  created_by VARCHAR(150),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.book_vendor_credit_adjustments (
  adjustment_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  source_bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  target_bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  adjusted_amount NUMERIC(14, 2) NOT NULL CHECK (adjusted_amount > 0),
  remarks TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Applied' CHECK (status IN ('Applied','Reversed')),
  created_by VARCHAR(150),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.book_vendor_audit_logs (
  audit_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  entity_type VARCHAR(60) NOT NULL,
  entity_id TEXT NOT NULL,
  action VARCHAR(60) NOT NULL,
  performed_by VARCHAR(150),
  performed_role VARCHAR(60),
  reason TEXT,
  old_values JSONB,
  new_values JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
`;
