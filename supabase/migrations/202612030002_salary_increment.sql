-- Salary Increment & Appraisal Studio Schema + Active Status Hygiene
-- Run this in Supabase Dashboard -> SQL Editor if not applied via Supabase CLI

CREATE TABLE IF NOT EXISTS public.salary_increment (
    increment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emp_id UUID REFERENCES public.employee_master(emp_id) ON DELETE SET NULL,
    emp_code VARCHAR(40),
    employee_name VARCHAR(255) NOT NULL,
    department VARCHAR(150),
    designation VARCHAR(150),
    academic_year VARCHAR(20) DEFAULT '2026-27',
    previous_basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_type VARCHAR(30) NOT NULL DEFAULT 'Amount',
    increment_value NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    increment_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    new_basic_salary NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    effective_date DATE NOT NULL DEFAULT CURRENT_DATE,
    appraisal_cycle VARCHAR(100) DEFAULT 'Annual Appraisal',
    new_designation VARCHAR(150),
    status VARCHAR(30) NOT NULL DEFAULT 'Applied',
    approved_by VARCHAR(200),
    remarks TEXT,
    applied_to_master BOOLEAN NOT NULL DEFAULT FALSE,
    applied_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS salary_increment_emp_id_idx
    ON public.salary_increment (emp_id, effective_date DESC);

CREATE INDEX IF NOT EXISTS salary_increment_status_idx
    ON public.salary_increment (status, academic_year);

ALTER TABLE public.salary_increment ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE tablename = 'salary_increment' AND policyname = 'Allow all access to salary_increment'
    ) THEN
        CREATE POLICY "Allow all access to salary_increment" ON public.salary_increment
            FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

-- Sync legacy employee_master rows so Terminated / Resigned / Inactive staff always have is_active = false
UPDATE public.employee_master
SET is_active = FALSE,
    updated_at = NOW()
WHERE LOWER(TRIM(COALESCE(employment_status, ''))) IN (
    'terminated', 'inactive', 'resigned', 'retired', 'left', 'suspended', 'absconded', 'dismissed'
)
AND is_active IS DISTINCT FROM FALSE;
