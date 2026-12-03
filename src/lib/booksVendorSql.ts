export const BOOKS_VENDOR_TABLES = [
  'book_publishers',
  'book_master',
  'book_vendors',
  'book_vendor_agreements',
  'book_requirements',
  'book_purchase_orders',
  'book_goods_receipts',
  'book_stock_ledger',
  'book_purchase_bills',
  'book_payment_installments',
  'book_payments',
  'book_purchase_returns',
  'book_bill_adjustments',
  'book_vendor_refunds',
  'book_vendor_ledger',
] as const;

export const SUPABASE_BOOKS_VENDOR_SQL = `-- Run this in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new
-- School Book Procurement, Vendor Agreement, Inventory, Bill Adjustment & Payment Management ERP

-- 1. Publishers Master
CREATE TABLE IF NOT EXISTS public.book_publishers (
    publisher_id TEXT PRIMARY KEY,
    publisher_code VARCHAR(40) NOT NULL,
    publisher_name VARCHAR(200) NOT NULL,
    contact_person VARCHAR(150),
    phone VARCHAR(30),
    email VARCHAR(150),
    gstin VARCHAR(30),
    address TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Book Master & Inventory Snapshot
CREATE TABLE IF NOT EXISTS public.book_master (
    book_id TEXT PRIMARY KEY,
    book_code VARCHAR(40) NOT NULL,
    isbn VARCHAR(40),
    title VARCHAR(250) NOT NULL,
    publisher_id TEXT REFERENCES public.book_publishers(publisher_id) ON DELETE SET NULL,
    publisher_name VARCHAR(200),
    author VARCHAR(150),
    edition VARCHAR(80),
    class_name VARCHAR(60),
    subject_name VARCHAR(120),
    category VARCHAR(80) DEFAULT 'Textbook',
    mrp NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    default_purchase_rate NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    hsn_code VARCHAR(30) DEFAULT '4901',
    tax_rate NUMERIC(5, 2) DEFAULT 0.00,
    current_stock INT DEFAULT 0,
    damaged_stock INT DEFAULT 0,
    rejected_stock INT DEFAULT 0,
    returnable BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Book Vendors Master
CREATE TABLE IF NOT EXISTS public.book_vendors (
    vendor_id TEXT PRIMARY KEY,
    vendor_code VARCHAR(40) NOT NULL,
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
    default_discount_pct NUMERIC(5, 2) DEFAULT 25.00,
    credit_period_days INT DEFAULT 45,
    address TEXT,
    status VARCHAR(30) DEFAULT 'Active',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Vendor Commercial Agreements (Discounts, Installments & Return Policy)
CREATE TABLE IF NOT EXISTS public.book_vendor_agreements (
    agreement_id TEXT PRIMARY KEY,
    agreement_no VARCHAR(60) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    vendor_id TEXT REFERENCES public.book_vendors(vendor_id) ON DELETE CASCADE,
    vendor_name VARCHAR(200),
    academic_year VARCHAR(20) DEFAULT '2026-27',
    title VARCHAR(250) NOT NULL,
    effective_from DATE NOT NULL,
    effective_to DATE NOT NULL,
    default_discount_pct NUMERIC(5, 2) DEFAULT 0.00,
    discount_rules JSONB DEFAULT '[]'::jsonb,
    payment_terms JSONB DEFAULT '[]'::jsonb,
    return_allowed BOOLEAN DEFAULT TRUE,
    max_return_pct NUMERIC(5, 2) DEFAULT 20.00,
    return_deadline DATE,
    return_deduction_pct NUMERIC(5, 2) DEFAULT 0.00,
    return_adjustment_method VARCHAR(80) DEFAULT 'Adjust Final Unpaid Installment',
    status VARCHAR(30) DEFAULT 'Active',
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Academic Book Requirement Planning
CREATE TABLE IF NOT EXISTS public.book_requirements (
    requirement_id TEXT PRIMARY KEY,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    class_name VARCHAR(60) NOT NULL,
    subject_name VARCHAR(120),
    book_id TEXT REFERENCES public.book_master(book_id) ON DELETE CASCADE,
    book_title VARCHAR(250),
    student_count INT DEFAULT 0,
    qty_per_student INT DEFAULT 1,
    teacher_copies INT DEFAULT 2,
    buffer_qty INT DEFAULT 0,
    total_requirement INT DEFAULT 0,
    available_stock INT DEFAULT 0,
    net_purchase_qty INT DEFAULT 0,
    estimated_mrp NUMERIC(12, 2) DEFAULT 0.00,
    estimated_cost NUMERIC(14, 2) DEFAULT 0.00,
    status VARCHAR(30) DEFAULT 'Planned'
);

-- 6. Book Purchase Orders
CREATE TABLE IF NOT EXISTS public.book_purchase_orders (
    po_id TEXT PRIMARY KEY,
    po_no VARCHAR(60) NOT NULL,
    po_date DATE NOT NULL,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    vendor_id TEXT REFERENCES public.book_vendors(vendor_id) ON DELETE RESTRICT,
    vendor_name VARCHAR(200),
    agreement_id TEXT,
    agreement_no VARCHAR(60),
    expected_delivery_date DATE,
    items JSONB DEFAULT '[]'::jsonb,
    gross_amount NUMERIC(14, 2) DEFAULT 0.00,
    discount_amount NUMERIC(14, 2) DEFAULT 0.00,
    tax_amount NUMERIC(14, 2) DEFAULT 0.00,
    net_amount NUMERIC(14, 2) DEFAULT 0.00,
    status VARCHAR(30) DEFAULT 'Approved',
    receipt_status VARCHAR(30) DEFAULT 'Pending',
    billing_status VARCHAR(30) DEFAULT 'Unbilled',
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Goods Receipt & Inspection (GRN)
CREATE TABLE IF NOT EXISTS public.book_goods_receipts (
    grn_id TEXT PRIMARY KEY,
    grn_no VARCHAR(60) NOT NULL,
    grn_date DATE NOT NULL,
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    po_id TEXT,
    po_no VARCHAR(60),
    challan_no VARCHAR(80),
    warehouse VARCHAR(80) DEFAULT 'Main Book Store',
    items JSONB DEFAULT '[]'::jsonb,
    total_ordered INT DEFAULT 0,
    total_accepted INT DEFAULT 0,
    total_damaged INT DEFAULT 0,
    total_wrong_edition INT DEFAULT 0,
    total_short INT DEFAULT 0,
    inspected_by VARCHAR(150),
    status VARCHAR(30) DEFAULT 'Posted',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Immutable Book Stock Movement Ledger
CREATE TABLE IF NOT EXISTS public.book_stock_ledger (
    movement_id TEXT PRIMARY KEY,
    movement_date DATE NOT NULL,
    book_id TEXT,
    book_title VARCHAR(250),
    isbn VARCHAR(40),
    edition VARCHAR(80),
    warehouse VARCHAR(80) DEFAULT 'Main Book Store',
    movement_type VARCHAR(60) NOT NULL,
    reference_no VARCHAR(80),
    qty_in INT DEFAULT 0,
    qty_out INT DEFAULT 0,
    unit_cost NUMERIC(12, 2) DEFAULT 0.00,
    value_amount NUMERIC(14, 2) DEFAULT 0.00,
    created_by VARCHAR(120),
    remarks TEXT
);

-- 9. Purchase Bills (Original Posted Bill Amount Preserved)
CREATE TABLE IF NOT EXISTS public.book_purchase_bills (
    bill_id TEXT PRIMARY KEY,
    internal_bill_no VARCHAR(60) NOT NULL,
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
    discount_amount NUMERIC(14, 2) DEFAULT 0.00,
    tax_amount NUMERIC(14, 2) DEFAULT 0.00,
    net_bill_amount NUMERIC(14, 2) DEFAULT 0.00,
    paid_amount NUMERIC(14, 2) DEFAULT 0.00,
    credit_adjusted_amount NUMERIC(14, 2) DEFAULT 0.00,
    outstanding_amount NUMERIC(14, 2) DEFAULT 0.00,
    verification_status VARCHAR(30) DEFAULT 'Matched',
    payment_status VARCHAR(30) DEFAULT 'Unpaid',
    status VARCHAR(30) DEFAULT 'Posted',
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Installment Payment Schedule
CREATE TABLE IF NOT EXISTS public.book_payment_installments (
    installment_id TEXT PRIMARY KEY,
    schedule_no VARCHAR(60) NOT NULL,
    bill_id TEXT REFERENCES public.book_purchase_bills(bill_id) ON DELETE CASCADE,
    vendor_bill_no VARCHAR(80),
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    installment_no INT NOT NULL,
    installment_name VARCHAR(120),
    percentage NUMERIC(5, 2) DEFAULT 0.00,
    original_amount NUMERIC(14, 2) DEFAULT 0.00,
    credit_adjustment_amount NUMERIC(14, 2) DEFAULT 0.00,
    revised_amount NUMERIC(14, 2) DEFAULT 0.00,
    paid_amount NUMERIC(14, 2) DEFAULT 0.00,
    outstanding_amount NUMERIC(14, 2) DEFAULT 0.00,
    due_date DATE NOT NULL,
    status VARCHAR(30) DEFAULT 'Upcoming'
);

-- 11. Vendor Payments & Allocations
CREATE TABLE IF NOT EXISTS public.book_payments (
    payment_id TEXT PRIMARY KEY,
    voucher_no VARCHAR(60) NOT NULL,
    payment_date DATE NOT NULL,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    payment_type VARCHAR(40) DEFAULT 'Bill Payment',
    payment_mode VARCHAR(40) DEFAULT 'NEFT',
    reference_no VARCHAR(100),
    paid_amount NUMERIC(14, 2) DEFAULT 0.00,
    unallocated_amount NUMERIC(14, 2) DEFAULT 0.00,
    allocations JSONB DEFAULT '[]'::jsonb,
    status VARCHAR(30) DEFAULT 'Posted',
    reversed_at TIMESTAMPTZ,
    reverse_reason TEXT,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. Purchase Returns & Credit Notes
CREATE TABLE IF NOT EXISTS public.book_purchase_returns (
    return_id TEXT PRIMARY KEY,
    return_no VARCHAR(60) NOT NULL,
    return_date DATE NOT NULL,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    return_category VARCHAR(60) DEFAULT 'Unsold Books',
    challan_no VARCHAR(80),
    items JSONB DEFAULT '[]'::jsonb,
    total_return_qty INT DEFAULT 0,
    gross_return_amount NUMERIC(14, 2) DEFAULT 0.00,
    discount_amount NUMERIC(14, 2) DEFAULT 0.00,
    net_return_amount NUMERIC(14, 2) DEFAULT 0.00,
    deduction_amount NUMERIC(14, 2) DEFAULT 0.00,
    approved_credit_amount NUMERIC(14, 2) DEFAULT 0.00,
    vendor_acceptance_status VARCHAR(30) DEFAULT 'Pending',
    credit_adjustment_status VARCHAR(30) DEFAULT 'Pending',
    adjusted_amount NUMERIC(14, 2) DEFAULT 0.00,
    refunded_amount NUMERIC(14, 2) DEFAULT 0.00,
    unadjusted_credit NUMERIC(14, 2) DEFAULT 0.00,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. Existing Bill Adjustment Engine Logs
CREATE TABLE IF NOT EXISTS public.book_bill_adjustments (
    adjustment_id TEXT PRIMARY KEY,
    adjustment_no VARCHAR(60) NOT NULL,
    adjustment_date DATE NOT NULL,
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    return_id TEXT,
    return_no VARCHAR(60),
    adjustment_method VARCHAR(80),
    available_credit_before NUMERIC(14, 2) DEFAULT 0.00,
    total_adjusted_amount NUMERIC(14, 2) DEFAULT 0.00,
    remaining_credit_after NUMERIC(14, 2) DEFAULT 0.00,
    allocations JSONB DEFAULT '[]'::jsonb,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. Vendor Refunds
CREATE TABLE IF NOT EXISTS public.book_vendor_refunds (
    refund_id TEXT PRIMARY KEY,
    refund_no VARCHAR(60) NOT NULL,
    refund_date DATE NOT NULL,
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    return_id TEXT,
    return_no VARCHAR(60),
    refund_amount NUMERIC(14, 2) DEFAULT 0.00,
    refund_mode VARCHAR(40),
    reference_no VARCHAR(100),
    remarks TEXT
);

-- 15. Vendor Accounts Payable Subledger
CREATE TABLE IF NOT EXISTS public.book_vendor_ledger (
    ledger_id TEXT PRIMARY KEY,
    entry_date DATE NOT NULL,
    vendor_id TEXT,
    vendor_name VARCHAR(200),
    doc_type VARCHAR(60) NOT NULL,
    doc_no VARCHAR(80) NOT NULL,
    reference_no VARCHAR(80),
    debit_amount NUMERIC(14, 2) DEFAULT 0.00,
    credit_amount NUMERIC(14, 2) DEFAULT 0.00,
    running_balance NUMERIC(14, 2) DEFAULT 0.00,
    narration TEXT
);

-- Enable Row Level Security with permissive policy matching existing ERP modules
DO $$
DECLARE
    tbl TEXT;
    tables TEXT[] := ARRAY[
        'book_publishers', 'book_master', 'book_vendors', 'book_vendor_agreements',
        'book_requirements', 'book_purchase_orders', 'book_goods_receipts',
        'book_stock_ledger', 'book_purchase_bills', 'book_payment_installments',
        'book_payments', 'book_purchase_returns', 'book_bill_adjustments',
        'book_vendor_refunds', 'book_vendor_ledger'
    ];
BEGIN
    FOREACH tbl IN ARRAY tables LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = 'Allow all access to ' || tbl
        ) THEN
            EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL USING (true) WITH CHECK (true);', 'Allow all access to ' || tbl, tbl);
        END IF;
    END LOOP;
END $$;
`;
