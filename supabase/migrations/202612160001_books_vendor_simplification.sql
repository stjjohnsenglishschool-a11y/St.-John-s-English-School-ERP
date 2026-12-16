-- Books Vendor Portal – Complete Simplification & Supabase Database Update
-- Non-destructive migration: preserves all existing procurement tables and records
-- while adding bill-wise purchase, installment-wise payment, book return, credit adjustment,
-- audit logging, summary views, atomic RPCs, indexes, and RLS policies.

-- ============================================================================
-- 1. CREATE / ENHANCE book_vendors & SYNC EXISTING vendor_master WITHOUT DUPLICATES
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_vendors (
  vendor_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  vendor_code VARCHAR(40) NOT NULL DEFAULT '',
  vendor_name VARCHAR(200) NOT NULL,
  legal_name VARCHAR(200),
  vendor_type VARCHAR(60) DEFAULT 'Distributor',
  contact_person VARCHAR(150),
  mobile VARCHAR(30),
  whatsapp VARCHAR(30),
  email VARCHAR(150),
  gstin VARCHAR(30),
  pan VARCHAR(20),
  bank_name VARCHAR(150),
  account_number VARCHAR(60),
  ifsc_code VARCHAR(30),
  upi_id VARCHAR(100),
  default_discount_pct NUMERIC(6, 2) DEFAULT 0.00,
  credit_period_days INT DEFAULT 45,
  address TEXT,
  remarks TEXT,
  status VARCHAR(30) DEFAULT 'Active',
  is_active BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.book_vendors ALTER COLUMN vendor_id SET DEFAULT (gen_random_uuid()::text);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS default_discount_pct NUMERIC(6, 2) DEFAULT 0.00;
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS gstin VARCHAR(30);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS bank_name VARCHAR(150);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS account_number VARCHAR(60);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS ifsc_code VARCHAR(30);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS upi_id VARCHAR(100);
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'Active';
ALTER TABLE public.book_vendors ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

DO $$ BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS book_vendors_name_ci_idx
    ON public.book_vendors (LOWER(TRIM(vendor_name)));
EXCEPTION WHEN unique_violation THEN NULL; END $$;

-- Sync non-duplicate vendors from school vendor_master into book_vendors (if vendor_master exists)
DO $$ BEGIN
  IF to_regclass('public.vendor_master') IS NOT NULL THEN
    INSERT INTO public.book_vendors (
      vendor_id, vendor_code, vendor_name, vendor_type, contact_person,
      mobile, whatsapp, email, address, default_discount_pct,
      credit_period_days, status, is_active, created_at, updated_at
    )
    SELECT
      vm.vendor_id::text,
      COALESCE(NULLIF(TRIM(vm.vendor_code), ''), 'BV-' || SUBSTRING(vm.vendor_id::text, 1, 6)),
      TRIM(vm.vendor_name),
      COALESCE(NULLIF(TRIM(vm.vendor_type), ''), 'Distributor'),
      COALESCE(vm.contact_person, ''),
      COALESCE(vm.phone_primary, ''),
      COALESCE(vm.whatsapp_number, ''),
      COALESCE(vm.email, ''),
      COALESCE(vm.address, ''),
      0.00,
      45,
      CASE WHEN COALESCE(vm.is_active, TRUE) THEN 'Active' ELSE 'Inactive' END,
      COALESCE(vm.is_active, TRUE),
      COALESCE(vm.created_at, NOW()),
      NOW()
    FROM public.vendor_master vm
    WHERE TRIM(COALESCE(vm.vendor_name, '')) <> ''
      AND NOT EXISTS (
        SELECT 1
        FROM public.book_vendors bv
        WHERE LOWER(TRIM(bv.vendor_name)) = LOWER(TRIM(vm.vendor_name))
           OR bv.vendor_id = vm.vendor_id::text
      )
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- ============================================================================
-- 2. CREATE / ENHANCE book_purchase_bills (DIRECT BILL ENTRY + MANUAL NET OVERRIDE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_purchase_bills (
  bill_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  internal_bill_no VARCHAR(60) NOT NULL DEFAULT ('SB-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS')),
  vendor_bill_no VARCHAR(80) NOT NULL,
  bill_date DATE NOT NULL,
  due_date DATE,
  academic_year VARCHAR(20) DEFAULT '2026-27',
  vendor_id TEXT REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  vendor_name VARCHAR(200),
  agreement_id TEXT,
  po_id TEXT,
  po_no VARCHAR(60),
  grn_id TEXT,
  grn_no VARCHAR(60),
  items JSONB DEFAULT '[]'::jsonb,
  gross_amount NUMERIC(14, 2) DEFAULT 0.00,
  discount_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
  discount_amount NUMERIC(14, 2) DEFAULT 0.00,
  tax_amount NUMERIC(14, 2) DEFAULT 0.00,
  net_bill_amount NUMERIC(14, 2) DEFAULT 0.00,
  manual_net_override BOOLEAN NOT NULL DEFAULT FALSE,
  manual_net_amount NUMERIC(14, 2),
  override_reason TEXT,
  override_by VARCHAR(150),
  override_at TIMESTAMPTZ,
  paid_amount NUMERIC(14, 2) DEFAULT 0.00,
  credit_adjusted_amount NUMERIC(14, 2) DEFAULT 0.00,
  outstanding_amount NUMERIC(14, 2) DEFAULT 0.00,
  verification_status VARCHAR(30) DEFAULT 'Matched',
  payment_status VARCHAR(30) DEFAULT 'Unpaid',
  status VARCHAR(30) DEFAULT 'Posted',
  bill_attachment_url TEXT,
  remarks TEXT,
  record_status VARCHAR(30) NOT NULL DEFAULT 'Active',
  created_by VARCHAR(150),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.book_purchase_bills ALTER COLUMN bill_id SET DEFAULT (gen_random_uuid()::text);
ALTER TABLE public.book_purchase_bills ALTER COLUMN internal_bill_no SET DEFAULT ('SB-' || TO_CHAR(NOW(), 'YYYYMMDDHH24MISS'));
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

-- Backfill discount_percentage on legacy bills where discount_percentage is 0 but gross > 0 and discount_amount > 0
UPDATE public.book_purchase_bills
SET discount_percentage = ROUND((discount_amount / gross_amount) * 100.0, 2)
WHERE COALESCE(discount_percentage, 0) = 0
  AND COALESCE(gross_amount, 0) > 0
  AND COALESCE(discount_amount, 0) > 0;

DO $$ BEGIN
  ALTER TABLE public.book_purchase_bills
    ADD CONSTRAINT book_purchase_bills_gross_nonneg CHECK (gross_amount >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.book_purchase_bills
    ADD CONSTRAINT book_purchase_bills_disc_pct_range CHECK (discount_percentage >= 0 AND discount_percentage <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS book_purchase_bills_vendor_session_idx
  ON public.book_purchase_bills (vendor_id, academic_year, bill_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS book_purchase_bills_vendor_bill_uniq
  ON public.book_purchase_bills (vendor_id, LOWER(TRIM(vendor_bill_no)), COALESCE(academic_year, '2026-27'))
  WHERE COALESCE(record_status, 'Active') <> 'Cancelled';

-- ============================================================================
-- 3. STREAMLINED TRANSACTION & AUDIT TABLES
-- ============================================================================

-- 3A. Installment-wise Payments (Unlimited independent installments per bill)
CREATE TABLE IF NOT EXISTS public.book_bill_payments (
  payment_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  installment_no INT NOT NULL CHECK (installment_no >= 1),
  payment_date DATE NOT NULL,
  payment_amount NUMERIC(14, 2) NOT NULL CHECK (payment_amount > 0),
  payment_mode VARCHAR(40) NOT NULL CHECK (
    payment_mode IN ('Cash', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'Cheque', 'Bank Transfer', 'Other')
  ),
  bank_name VARCHAR(150),
  reference_no VARCHAR(120),
  receipt_url TEXT,
  remarks TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Reversed')),
  is_imported BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_at TIMESTAMPTZ,
  reversed_by VARCHAR(150),
  reverse_reason TEXT,
  created_by VARCHAR(150),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS book_bill_payments_bill_idx
  ON public.book_bill_payments (bill_id, status, payment_date DESC);

CREATE INDEX IF NOT EXISTS book_bill_payments_vendor_session_idx
  ON public.book_bill_payments (vendor_id, academic_year, payment_date DESC);

-- 3B. Bill-wise Book Returns (No book SKU inventory required)
CREATE TABLE IF NOT EXISTS public.book_bill_returns (
  return_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  return_date DATE NOT NULL,
  return_quantity INT NOT NULL DEFAULT 0 CHECK (return_quantity >= 0),
  gross_return_amount NUMERIC(14, 2) DEFAULT 0.00,
  return_discount_percentage NUMERIC(6, 2) DEFAULT 0.00 CHECK (return_discount_percentage >= 0 AND return_discount_percentage <= 100),
  return_credit_amount NUMERIC(14, 2) NOT NULL CHECK (return_credit_amount >= 0),
  credit_note_number VARCHAR(100),
  return_reason TEXT,
  approval_status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (approval_status IN ('Pending', 'Approved', 'Rejected')),
  approved_by VARCHAR(150),
  approved_at TIMESTAMPTZ,
  document_url TEXT,
  remarks TEXT,
  is_imported BOOLEAN NOT NULL DEFAULT FALSE,
  created_by VARCHAR(150),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS book_bill_returns_bill_idx
  ON public.book_bill_returns (bill_id, approval_status, return_date DESC);

CREATE INDEX IF NOT EXISTS book_bill_returns_vendor_session_idx
  ON public.book_bill_returns (vendor_id, academic_year, return_date DESC);

-- 3C. Cross-Bill Vendor Credit Adjustments (Authorized transfer of excess/return credit to another bill)
CREATE TABLE IF NOT EXISTS public.book_vendor_credit_adjustments (
  adjustment_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
  vendor_id TEXT NOT NULL REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
  source_bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  target_bill_id TEXT NOT NULL REFERENCES public.book_purchase_bills(bill_id) ON DELETE RESTRICT,
  academic_year VARCHAR(20) NOT NULL DEFAULT '2026-27',
  adjustment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  adjusted_amount NUMERIC(14, 2) NOT NULL CHECK (adjusted_amount > 0),
  remarks TEXT,
  status VARCHAR(30) NOT NULL DEFAULT 'Applied' CHECK (status IN ('Applied', 'Reversed')),
  created_by VARCHAR(150),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT book_vendor_credit_adj_diff_bills CHECK (source_bill_id <> target_bill_id)
);

CREATE INDEX IF NOT EXISTS book_vendor_credit_adj_vendor_idx
  ON public.book_vendor_credit_adjustments (vendor_id, source_bill_id, target_bill_id);

-- 3D. Comprehensive Audit Log for Vendors, Bills, Overrides, Payments, Reversals & Adjustments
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

CREATE INDEX IF NOT EXISTS book_vendor_audit_logs_entity_idx
  ON public.book_vendor_audit_logs (entity_type, entity_id, created_at DESC);

-- ============================================================================
-- 4. NON-DESTRUCTIVE DATA MIGRATION FROM LEGACY book_* TABLES (IF PRESENT)
-- ============================================================================

DO $$ BEGIN
  IF to_regclass('public.book_payments') IS NOT NULL THEN
    INSERT INTO public.book_bill_payments (
      payment_id, bill_id, vendor_id, academic_year, installment_no,
      payment_date, payment_amount, payment_mode, bank_name, reference_no,
      remarks, status, reversed_at, reverse_reason, created_at
    )
    SELECT
      bp.payment_id || '_' || ROW_NUMBER() OVER (PARTITION BY bp.payment_id ORDER BY (alloc->>'bill_id'))::text,
      alloc->>'bill_id',
      bp.vendor_id,
      COALESCE(bp.academic_year, '2026-27'),
      ROW_NUMBER() OVER (PARTITION BY alloc->>'bill_id' ORDER BY bp.payment_date, bp.created_at, bp.payment_id),
      bp.payment_date,
      GREATEST(0.01, ROUND(COALESCE((alloc->>'allocated_amount')::numeric, bp.paid_amount, 0), 2)),
      CASE
        WHEN bp.payment_mode IN ('Cash', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'Cheque', 'Bank Transfer', 'Other')
          THEN bp.payment_mode
        ELSE 'Other'
      END,
      NULL,
      bp.reference_no,
      COALESCE(bp.remarks, 'Migrated from voucher ' || bp.voucher_no),
      CASE WHEN bp.status = 'Reversed' THEN 'Reversed' ELSE 'Completed' END,
      bp.reversed_at,
      bp.reverse_reason,
      COALESCE(bp.created_at, NOW())
    FROM public.book_payments bp
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(bp.allocations) = 'array' AND jsonb_array_length(bp.allocations) > 0
           THEN bp.allocations ELSE '[]'::jsonb END
    ) AS alloc
    WHERE EXISTS (SELECT 1 FROM public.book_purchase_bills b WHERE b.bill_id = alloc->>'bill_id')
      AND EXISTS (SELECT 1 FROM public.book_vendors v WHERE v.vendor_id = bp.vendor_id)
      AND ROUND(COALESCE((alloc->>'allocated_amount')::numeric, 0), 2) > 0
      AND NOT EXISTS (
        SELECT 1 FROM public.book_bill_payments p
        WHERE p.payment_id LIKE bp.payment_id || '%'
      );
  END IF;

  IF to_regclass('public.book_purchase_returns') IS NOT NULL THEN
    INSERT INTO public.book_bill_returns (
      return_id, bill_id, vendor_id, academic_year, return_date,
      return_quantity, gross_return_amount, return_discount_percentage,
      return_credit_amount, credit_note_number, return_reason,
      approval_status, remarks, created_at
    )
    SELECT
      bpr.return_id,
      COALESCE(
        (SELECT item->>'original_bill_id' FROM jsonb_array_elements(COALESCE(bpr.items, '[]'::jsonb)) item
         WHERE EXISTS (SELECT 1 FROM public.book_purchase_bills b WHERE b.bill_id = item->>'original_bill_id')
         LIMIT 1),
        (SELECT b.bill_id FROM public.book_purchase_bills b WHERE b.vendor_id = bpr.vendor_id ORDER BY b.bill_date DESC LIMIT 1)
      ) AS bill_id,
      bpr.vendor_id,
      COALESCE(bpr.academic_year, '2026-27'),
      bpr.return_date,
      GREATEST(0, COALESCE(bpr.total_return_qty, 0)),
      ROUND(COALESCE(bpr.gross_return_amount, 0), 2),
      0.00,
      ROUND(CASE
        WHEN bpr.vendor_acceptance_status = 'Accepted' THEN COALESCE(bpr.approved_credit_amount, bpr.net_return_amount, 0)
        ELSE COALESCE(bpr.net_return_amount, 0)
      END, 2),
      bpr.return_no,
      bpr.return_category,
      CASE
        WHEN bpr.vendor_acceptance_status = 'Accepted' THEN 'Approved'
        WHEN bpr.vendor_acceptance_status = 'Disputed' THEN 'Rejected'
        ELSE 'Pending'
      END,
      bpr.remarks,
      COALESCE(bpr.created_at, NOW())
    FROM public.book_purchase_returns bpr
    WHERE EXISTS (SELECT 1 FROM public.book_vendors v WHERE v.vendor_id = bpr.vendor_id)
      AND EXISTS (SELECT 1 FROM public.book_purchase_bills b WHERE b.vendor_id = bpr.vendor_id)
      AND NOT EXISTS (SELECT 1 FROM public.book_bill_returns r WHERE r.return_id = bpr.return_id);
  END IF;
END $$;

-- ============================================================================
-- 5. REPORTING & SUMMARY VIEWS (EXACT 2-DECIMAL ARITHMETIC)
-- ============================================================================

-- 5A. Bill-wise Summary View (powers Purchase Bills grid & reports)
CREATE OR REPLACE VIEW public.book_purchase_bill_summary AS
WITH pay_agg AS (
  SELECT
    p.bill_id,
    ROUND(COALESCE(SUM(CASE WHEN p.status = 'Completed' THEN p.payment_amount ELSE 0 END), 0), 2) AS total_payment,
    COUNT(*) FILTER (WHERE p.status = 'Completed') AS completed_payment_count,
    MAX(p.payment_date) FILTER (WHERE p.status = 'Completed') AS last_payment_date,
    COUNT(DISTINCT p.payment_mode) FILTER (WHERE p.status = 'Completed') AS distinct_mode_count,
    (ARRAY_AGG(p.payment_mode ORDER BY p.payment_date DESC, p.installment_no DESC, p.created_at DESC)
      FILTER (WHERE p.status = 'Completed'))[1] AS latest_payment_mode,
    (ARRAY_AGG(NULLIF(TRIM(p.bank_name), '') ORDER BY p.payment_date DESC, p.installment_no DESC, p.created_at DESC)
      FILTER (WHERE p.status = 'Completed' AND NULLIF(TRIM(p.bank_name), '') IS NOT NULL))[1] AS latest_bank_name
  FROM public.book_bill_payments p
  GROUP BY p.bill_id
),
ret_agg AS (
  SELECT
    r.bill_id,
    COALESCE(SUM(CASE WHEN r.approval_status = 'Approved' THEN r.return_quantity ELSE 0 END), 0) AS return_pcs,
    ROUND(COALESCE(SUM(CASE WHEN r.approval_status = 'Approved' THEN r.return_credit_amount ELSE 0 END), 0), 2) AS approved_return_amount,
    ROUND(COALESCE(SUM(CASE WHEN r.approval_status = 'Pending' THEN r.return_credit_amount ELSE 0 END), 0), 2) AS pending_return_amount
  FROM public.book_bill_returns r
  GROUP BY r.bill_id
),
adj_in AS (
  SELECT
    a.target_bill_id AS bill_id,
    ROUND(COALESCE(SUM(a.adjusted_amount), 0), 2) AS credit_applied_in
  FROM public.book_vendor_credit_adjustments a
  WHERE a.status = 'Applied'
  GROUP BY a.target_bill_id
),
adj_out AS (
  SELECT
    a.source_bill_id AS bill_id,
    ROUND(COALESCE(SUM(a.adjusted_amount), 0), 2) AS credit_transferred_out
  FROM public.book_vendor_credit_adjustments a
  WHERE a.status = 'Applied'
  GROUP BY a.source_bill_id
),
calc AS (
  SELECT
    b.bill_id,
    b.internal_bill_no,
    b.vendor_bill_no AS bill_number,
    b.bill_date,
    b.academic_year,
    b.vendor_id,
    COALESCE(v.vendor_name, b.vendor_name) AS vendor_name,
    ROUND(COALESCE(b.gross_amount, 0), 2) AS gross_amount,
    ROUND(COALESCE(b.discount_percentage, 0), 2) AS discount_percentage,
    ROUND(
      CASE
        WHEN COALESCE(b.gross_amount, 0) > 0 AND COALESCE(b.discount_percentage, 0) > 0
          THEN (b.gross_amount * b.discount_percentage) / 100.0
        ELSE COALESCE(b.discount_amount, 0)
      END,
      2
    ) AS discount_amount,
    ROUND(
      CASE
        WHEN COALESCE(b.manual_net_override, FALSE) AND b.manual_net_amount IS NOT NULL
          THEN b.manual_net_amount
        WHEN COALESCE(b.net_bill_amount, 0) > 0 AND COALESCE(b.manual_net_override, FALSE) = FALSE
          THEN COALESCE(b.net_bill_amount, 0)
        ELSE ROUND(COALESCE(b.gross_amount, 0) - ROUND((COALESCE(b.gross_amount, 0) * COALESCE(b.discount_percentage, 0)) / 100.0, 2), 2)
      END,
      2
    ) AS net_bill_amount,
    COALESCE(b.manual_net_override, FALSE) AS manual_net_override,
    b.override_reason,
    b.override_by,
    b.override_at,
    COALESCE(ra.return_pcs, 0)::INT AS return_pcs,
    COALESCE(ra.approved_return_amount, 0.00) AS return_amount,
    COALESCE(ra.pending_return_amount, 0.00) AS pending_return_amount,
    COALESCE(pa.total_payment, 0.00) AS total_payment,
    COALESCE(pa.completed_payment_count, 0)::INT AS payment_count,
    pa.last_payment_date,
    CASE
      WHEN COALESCE(pa.distinct_mode_count, 0) > 1 THEN 'Multiple'
      ELSE COALESCE(pa.latest_payment_mode, '—')
    END AS payment_mode,
    COALESCE(pa.latest_bank_name, v.bank_name, '—') AS bank_name,
    COALESCE(ai.credit_applied_in, 0.00) AS credit_applied_in,
    COALESCE(ao.credit_transferred_out, 0.00) AS credit_transferred_out,
    b.bill_attachment_url,
    b.remarks,
    COALESCE(b.record_status, 'Active') AS record_status,
    b.created_at,
    b.updated_at
  FROM public.book_purchase_bills b
  LEFT JOIN public.book_vendors v ON v.vendor_id = b.vendor_id
  LEFT JOIN pay_agg pa ON pa.bill_id = b.bill_id
  LEFT JOIN ret_agg ra ON ra.bill_id = b.bill_id
  LEFT JOIN adj_in ai ON ai.bill_id = b.bill_id
  LEFT JOIN adj_out ao ON ao.bill_id = b.bill_id
  WHERE COALESCE(b.record_status, 'Active') <> 'Cancelled'
)
SELECT
  c.*,
  ROUND(c.net_bill_amount - c.return_amount, 2) AS adjusted_bill_amount,
  ROUND((c.net_bill_amount - c.return_amount) - c.total_payment - c.credit_applied_in + c.credit_transferred_out, 2) AS due_amount,
  CASE
    WHEN ROUND((c.net_bill_amount - c.return_amount) - c.total_payment - c.credit_applied_in + c.credit_transferred_out, 2) < 0 THEN 'Credit'
    WHEN ROUND((c.net_bill_amount - c.return_amount) - c.total_payment - c.credit_applied_in + c.credit_transferred_out, 2) = 0 THEN 'Paid'
    WHEN c.total_payment > 0 OR c.credit_applied_in > 0 THEN 'Partial'
    ELSE 'Unpaid'
  END AS payment_status
FROM calc c;

-- 5B. Vendor-wise Outstanding Summary View
CREATE OR REPLACE VIEW public.book_vendor_outstanding_summary AS
SELECT
  v.vendor_id,
  v.vendor_code,
  v.vendor_name,
  v.contact_person,
  v.mobile,
  v.email,
  v.gstin,
  v.default_discount_pct,
  v.is_active,
  s.academic_year,
  COUNT(s.bill_id)::INT AS total_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Paid')::INT AS paid_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Partial')::INT AS partial_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Unpaid')::INT AS unpaid_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Credit')::INT AS credit_bills,
  ROUND(COALESCE(SUM(s.gross_amount), 0), 2) AS total_gross_purchase,
  ROUND(COALESCE(SUM(s.discount_amount), 0), 2) AS total_discount,
  ROUND(COALESCE(SUM(s.net_bill_amount), 0), 2) AS total_net_purchase,
  COALESCE(SUM(s.return_pcs), 0)::INT AS total_return_pcs,
  ROUND(COALESCE(SUM(s.return_amount), 0), 2) AS total_return_amount,
  ROUND(COALESCE(SUM(s.total_payment), 0), 2) AS total_payment_amount,
  ROUND(COALESCE(SUM(s.due_amount), 0), 2) AS net_outstanding_amount,
  ROUND(COALESCE(SUM(CASE WHEN s.due_amount < 0 THEN ABS(s.due_amount) ELSE 0 END), 0), 2) AS available_credit_amount
FROM public.book_vendors v
LEFT JOIN public.book_purchase_bill_summary s ON s.vendor_id = v.vendor_id
GROUP BY v.vendor_id, v.vendor_code, v.vendor_name, v.contact_person, v.mobile, v.email, v.gstin, v.default_discount_pct, v.is_active, s.academic_year;

-- 5C. Vendor Chronological Transaction Ledger View
CREATE OR REPLACE VIEW public.book_vendor_transaction_ledger AS
SELECT
  'bill_' || s.bill_id AS entry_id,
  s.vendor_id,
  s.vendor_name,
  s.academic_year,
  s.bill_date AS entry_date,
  'Purchase Bill'::TEXT AS entry_type,
  s.bill_id,
  s.bill_number AS reference_no,
  NULL::TEXT AS payment_mode,
  NULL::TEXT AS bank_name,
  0.00::NUMERIC(14,2) AS debit_amount,
  s.net_bill_amount AS credit_amount,
  COALESCE(s.remarks, 'Purchase Bill ' || s.bill_number) AS narration,
  s.created_at
FROM public.book_purchase_bill_summary s
UNION ALL
SELECT
  'pay_' || p.payment_id AS entry_id,
  p.vendor_id,
  v.vendor_name,
  p.academic_year,
  p.payment_date AS entry_date,
  CASE WHEN p.status = 'Reversed' THEN 'Payment Reversed' ELSE 'Payment' END AS entry_type,
  p.bill_id,
  COALESCE(NULLIF(p.reference_no, ''), b.vendor_bill_no || ' (Inst #' || p.installment_no || ')') AS reference_no,
  p.payment_mode,
  p.bank_name,
  CASE WHEN p.status = 'Completed' THEN p.payment_amount ELSE 0.00 END AS debit_amount,
  0.00::NUMERIC(14,2) AS credit_amount,
  'Bill ' || COALESCE(b.vendor_bill_no, '') || ' · Installment #' || p.installment_no ||
    CASE WHEN p.status = 'Reversed' THEN ' [REVERSED: ' || COALESCE(p.reverse_reason, '') || ']' ELSE '' END ||
    COALESCE(' · ' || NULLIF(p.remarks, ''), '') AS narration,
  p.created_at
FROM public.book_bill_payments p
JOIN public.book_purchase_bills b ON b.bill_id = p.bill_id
JOIN public.book_vendors v ON v.vendor_id = p.vendor_id
WHERE COALESCE(b.record_status, 'Active') <> 'Cancelled'
UNION ALL
SELECT
  'ret_' || r.return_id AS entry_id,
  r.vendor_id,
  v.vendor_name,
  r.academic_year,
  r.return_date AS entry_date,
  'Book Return (' || r.approval_status || ')' AS entry_type,
  r.bill_id,
  COALESCE(NULLIF(r.credit_note_number, ''), 'RET-' || b.vendor_bill_no) AS reference_no,
  NULL::TEXT AS payment_mode,
  NULL::TEXT AS bank_name,
  CASE WHEN r.approval_status = 'Approved' THEN r.return_credit_amount ELSE 0.00 END AS debit_amount,
  0.00::NUMERIC(14,2) AS credit_amount,
  'Return ' || r.return_quantity || ' pcs against Bill ' || COALESCE(b.vendor_bill_no, '') ||
    COALESCE(' · ' || NULLIF(r.return_reason, ''), '') AS narration,
  r.created_at
FROM public.book_bill_returns r
JOIN public.book_purchase_bills b ON b.bill_id = r.bill_id
JOIN public.book_vendors v ON v.vendor_id = r.vendor_id
WHERE COALESCE(b.record_status, 'Active') <> 'Cancelled';

-- 5D. Academic Session Financial Summary View
CREATE OR REPLACE VIEW public.book_vendor_session_summary AS
SELECT
  s.academic_year,
  COUNT(DISTINCT s.vendor_id)::INT AS active_vendors_with_bills,
  COUNT(s.bill_id)::INT AS total_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Paid')::INT AS paid_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Partial')::INT AS partial_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Unpaid')::INT AS unpaid_bills,
  COUNT(s.bill_id) FILTER (WHERE s.payment_status = 'Credit')::INT AS credit_bills,
  ROUND(COALESCE(SUM(s.gross_amount), 0), 2) AS total_gross_purchase,
  ROUND(COALESCE(SUM(s.discount_amount), 0), 2) AS total_discount,
  ROUND(COALESCE(SUM(s.net_bill_amount), 0), 2) AS total_net_purchase,
  COALESCE(SUM(s.return_pcs), 0)::INT AS total_return_pcs,
  ROUND(COALESCE(SUM(s.return_amount), 0), 2) AS total_return_amount,
  ROUND(COALESCE(SUM(s.total_payment), 0), 2) AS total_payment_amount,
  ROUND(COALESCE(SUM(s.due_amount), 0), 2) AS total_outstanding_amount
FROM public.book_purchase_bill_summary s
GROUP BY s.academic_year
ORDER BY s.academic_year DESC;

-- ============================================================================
-- 6. ATOMIC POSTGRES FUNCTIONS FOR BALANCE SYNC, PAYMENTS, REVERSALS & CREDITS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.recalculate_book_bill_totals(p_bill_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_net NUMERIC(14,2);
  v_ret NUMERIC(14,2);
  v_paid NUMERIC(14,2);
  v_adj_in NUMERIC(14,2);
  v_adj_out NUMERIC(14,2);
  v_due NUMERIC(14,2);
  v_status VARCHAR(30);
BEGIN
  SELECT
    CASE
      WHEN COALESCE(manual_net_override, FALSE) AND manual_net_amount IS NOT NULL THEN manual_net_amount
      ELSE COALESCE(net_bill_amount, 0)
    END
  INTO v_net
  FROM public.book_purchase_bills
  WHERE bill_id = p_bill_id;

  IF v_net IS NULL THEN
    RETURN;
  END IF;

  SELECT ROUND(COALESCE(SUM(return_credit_amount), 0), 2)
  INTO v_ret
  FROM public.book_bill_returns
  WHERE bill_id = p_bill_id AND approval_status = 'Approved';

  SELECT ROUND(COALESCE(SUM(payment_amount), 0), 2)
  INTO v_paid
  FROM public.book_bill_payments
  WHERE bill_id = p_bill_id AND status = 'Completed';

  SELECT ROUND(COALESCE(SUM(adjusted_amount), 0), 2)
  INTO v_adj_in
  FROM public.book_vendor_credit_adjustments
  WHERE target_bill_id = p_bill_id AND status = 'Applied';

  SELECT ROUND(COALESCE(SUM(adjusted_amount), 0), 2)
  INTO v_adj_out
  FROM public.book_vendor_credit_adjustments
  WHERE source_bill_id = p_bill_id AND status = 'Applied';

  v_due := ROUND((v_net - v_ret) - v_paid - v_adj_in + v_adj_out, 2);

  IF v_due < 0 THEN
    v_status := 'Credit';
  ELSIF v_due = 0 THEN
    v_status := 'Paid';
  ELSIF v_paid > 0 OR v_adj_in > 0 THEN
    v_status := 'Partial';
  ELSE
    v_status := 'Unpaid';
  END IF;

  UPDATE public.book_purchase_bills
  SET
    paid_amount = v_paid,
    credit_adjusted_amount = ROUND(v_ret + v_adj_in - v_adj_out, 2),
    outstanding_amount = v_due,
    payment_status = v_status,
    updated_at = NOW()
  WHERE bill_id = p_bill_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_book_bill_payment(
  p_bill_id TEXT,
  p_payment_date DATE,
  p_payment_amount NUMERIC,
  p_payment_mode VARCHAR,
  p_bank_name VARCHAR DEFAULT NULL,
  p_reference_no VARCHAR DEFAULT NULL,
  p_receipt_url TEXT DEFAULT NULL,
  p_remarks TEXT DEFAULT NULL,
  p_created_by VARCHAR DEFAULT 'Accounts',
  p_is_imported BOOLEAN DEFAULT FALSE
)
RETURNS public.book_bill_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_bill RECORD;
  v_amt NUMERIC(14,2);
  v_due NUMERIC(14,2);
  v_next_inst INT;
  v_dup_count INT;
  v_row public.book_bill_payments;
BEGIN
  v_amt := ROUND(COALESCE(p_payment_amount, 0), 2);
  IF v_amt <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0.';
  END IF;

  SELECT * INTO v_bill FROM public.book_purchase_bills WHERE bill_id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase bill not found.';
  END IF;

  PERFORM public.recalculate_book_bill_totals(p_bill_id);

  SELECT outstanding_amount INTO v_due
  FROM public.book_purchase_bills WHERE bill_id = p_bill_id;

  IF NOT p_is_imported AND v_amt > GREATEST(0, v_due) THEN
    RAISE EXCEPTION 'Payment amount (₹%) exceeds current outstanding amount (₹%).', v_amt, GREATEST(0, v_due);
  END IF;

  -- Duplicate safeguard: same bill, date, amount, and non-empty reference
  IF NOT p_is_imported AND NULLIF(TRIM(COALESCE(p_reference_no, '')), '') IS NOT NULL THEN
    SELECT COUNT(*) INTO v_dup_count
    FROM public.book_bill_payments
    WHERE bill_id = p_bill_id
      AND status = 'Completed'
      AND payment_date = p_payment_date
      AND payment_amount = v_amt
      AND LOWER(TRIM(reference_no)) = LOWER(TRIM(p_reference_no));
    IF v_dup_count > 0 THEN
      RAISE EXCEPTION 'Duplicate payment detected for this bill with matching date, amount, and reference number.';
    END IF;
  END IF;

  SELECT COALESCE(MAX(installment_no), 0) + 1 INTO v_next_inst
  FROM public.book_bill_payments WHERE bill_id = p_bill_id;

  INSERT INTO public.book_bill_payments (
    bill_id, vendor_id, academic_year, installment_no, payment_date,
    payment_amount, payment_mode, bank_name, reference_no,
    receipt_url, remarks, status, is_imported, created_by
  )
  VALUES (
    p_bill_id, v_bill.vendor_id, COALESCE(v_bill.academic_year, '2026-27'),
    v_next_inst, p_payment_date, v_amt, p_payment_mode,
    NULLIF(TRIM(p_bank_name), ''), NULLIF(TRIM(p_reference_no), ''),
    NULLIF(TRIM(p_receipt_url), ''), p_remarks, 'Completed', p_is_imported, p_created_by
  )
  RETURNING * INTO v_row;

  PERFORM public.recalculate_book_bill_totals(p_bill_id);

  INSERT INTO public.book_vendor_audit_logs (entity_type, entity_id, action, performed_by, new_values)
  VALUES ('payment', v_row.payment_id, 'CREATE_PAYMENT', p_created_by, to_jsonb(v_row));

  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.reverse_book_bill_payment(
  p_payment_id TEXT,
  p_reason TEXT,
  p_user VARCHAR DEFAULT 'Administrator',
  p_role VARCHAR DEFAULT 'admin'
)
RETURNS public.book_bill_payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.book_bill_payments;
  v_new public.book_bill_payments;
BEGIN
  IF NULLIF(TRIM(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Reversal reason is mandatory.';
  END IF;

  SELECT * INTO v_old FROM public.book_bill_payments WHERE payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment entry not found.';
  END IF;
  IF v_old.status = 'Reversed' THEN
    RAISE EXCEPTION 'Payment entry is already reversed.';
  END IF;

  UPDATE public.book_bill_payments
  SET
    status = 'Reversed',
    reversed_at = NOW(),
    reversed_by = p_user,
    reverse_reason = TRIM(p_reason),
    updated_at = NOW()
  WHERE payment_id = p_payment_id
  RETURNING * INTO v_new;

  PERFORM public.recalculate_book_bill_totals(v_old.bill_id);

  INSERT INTO public.book_vendor_audit_logs (
    entity_type, entity_id, action, performed_by, performed_role, reason, old_values, new_values
  )
  VALUES (
    'payment', p_payment_id, 'REVERSE_PAYMENT', p_user, p_role, TRIM(p_reason), to_jsonb(v_old), to_jsonb(v_new)
  );

  RETURN v_new;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_book_vendor_credit_adjustment(
  p_vendor_id TEXT,
  p_source_bill_id TEXT,
  p_target_bill_id TEXT,
  p_amount NUMERIC,
  p_adjustment_date DATE DEFAULT CURRENT_DATE,
  p_remarks TEXT DEFAULT NULL,
  p_user VARCHAR DEFAULT 'Administrator',
  p_role VARCHAR DEFAULT 'admin'
)
RETURNS public.book_vendor_credit_adjustments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amt NUMERIC(14,2);
  v_src RECORD;
  v_tgt RECORD;
  v_row public.book_vendor_credit_adjustments;
BEGIN
  v_amt := ROUND(COALESCE(p_amount, 0), 2);
  IF v_amt <= 0 THEN
    RAISE EXCEPTION 'Adjustment amount must be greater than 0.';
  END IF;
  IF p_source_bill_id = p_target_bill_id THEN
    RAISE EXCEPTION 'Source and target bills must be different.';
  END IF;

  PERFORM public.recalculate_book_bill_totals(p_source_bill_id);
  PERFORM public.recalculate_book_bill_totals(p_target_bill_id);

  SELECT * INTO v_src FROM public.book_purchase_bills WHERE bill_id = p_source_bill_id FOR UPDATE;
  SELECT * INTO v_tgt FROM public.book_purchase_bills WHERE bill_id = p_target_bill_id FOR UPDATE;

  IF NOT FOUND OR v_src.vendor_id <> p_vendor_id OR v_tgt.vendor_id <> p_vendor_id THEN
    RAISE EXCEPTION 'Both bills must belong to the selected vendor.';
  END IF;

  IF v_src.outstanding_amount >= 0 OR ABS(v_src.outstanding_amount) < v_amt THEN
    RAISE EXCEPTION 'Insufficient credit balance on source bill %.', v_src.vendor_bill_no;
  END IF;

  IF v_tgt.outstanding_amount <= 0 OR v_tgt.outstanding_amount < v_amt THEN
    RAISE EXCEPTION 'Adjustment exceeds target bill % due amount.', v_tgt.vendor_bill_no;
  END IF;

  INSERT INTO public.book_vendor_credit_adjustments (
    vendor_id, source_bill_id, target_bill_id, academic_year,
    adjustment_date, adjusted_amount, remarks, status, created_by
  )
  VALUES (
    p_vendor_id, p_source_bill_id, p_target_bill_id,
    COALESCE(v_tgt.academic_year, '2026-27'),
    COALESCE(p_adjustment_date, CURRENT_DATE),
    v_amt, p_remarks, 'Applied', p_user
  )
  RETURNING * INTO v_row;

  PERFORM public.recalculate_book_bill_totals(p_source_bill_id);
  PERFORM public.recalculate_book_bill_totals(p_target_bill_id);

  INSERT INTO public.book_vendor_audit_logs (
    entity_type, entity_id, action, performed_by, performed_role, reason, new_values
  )
  VALUES (
    'credit_adjustment', v_row.adjustment_id, 'APPLY_CREDIT', p_user, p_role, p_remarks, to_jsonb(v_row)
  );

  RETURN v_row;
END;
$$;

-- ============================================================================
-- 7. ROW LEVEL SECURITY POLICIES & GRANTS (COMPATIBLE WITH ERP PORTAL SESSION)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  new_tables TEXT[] := ARRAY[
    'book_vendors',
    'book_purchase_bills',
    'book_bill_payments',
    'book_bill_returns',
    'book_vendor_credit_adjustments',
    'book_vendor_audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY new_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = 'Allow all access to ' || tbl
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL USING (true) WITH CHECK (true);',
        'Allow all access to ' || tbl,
        tbl
      );
    END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated, anon;', tbl);
  END LOOP;
END $$;

GRANT SELECT ON public.book_purchase_bill_summary,
                public.book_vendor_outstanding_summary,
                public.book_vendor_transaction_ledger,
                public.book_vendor_session_summary
  TO authenticated, anon;

GRANT EXECUTE ON FUNCTION public.recalculate_book_bill_totals(TEXT),
                          public.record_book_bill_payment(TEXT, DATE, NUMERIC, VARCHAR, VARCHAR, VARCHAR, TEXT, TEXT, VARCHAR, BOOLEAN),
                          public.reverse_book_bill_payment(TEXT, TEXT, VARCHAR, VARCHAR),
                          public.apply_book_vendor_credit_adjustment(TEXT, TEXT, TEXT, NUMERIC, DATE, TEXT, VARCHAR, VARCHAR)
  TO authenticated, anon;
