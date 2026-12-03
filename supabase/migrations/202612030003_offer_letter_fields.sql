-- Extend public.offer_letter for full template fields, Supabase PDF storage URL & WhatsApp tracking
ALTER TABLE public.offer_letter
  ADD COLUMN IF NOT EXISTS offer_type VARCHAR(60) DEFAULT 'Offer',
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS offer_month VARCHAR(30),
  ADD COLUMN IF NOT EXISTS offer_year INTEGER,
  ADD COLUMN IF NOT EXISTS yearly_amount NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS reporting_to VARCHAR(200) DEFAULT 'MANDABI GANGULY (PRINCIPAL)',
  ADD COLUMN IF NOT EXISTS pdf_url TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp_status VARCHAR(30) DEFAULT 'Pending',
  ADD COLUMN IF NOT EXISTS whatsapp_sent_at TIMESTAMPTZ;

-- Ensure public 'uploads' storage bucket & policies exist for generated Offer Letter PDF links
INSERT INTO storage.buckets (id, name, public)
VALUES ('uploads', 'uploads', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read uploads'
  ) THEN
    CREATE POLICY "Public read uploads"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'uploads');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow erp uploads insert'
  ) THEN
    CREATE POLICY "Allow erp uploads insert"
      ON storage.objects FOR INSERT
      WITH CHECK (bucket_id = 'uploads');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow erp uploads update'
  ) THEN
    CREATE POLICY "Allow erp uploads update"
      ON storage.objects FOR UPDATE
      USING (bucket_id = 'uploads')
      WITH CHECK (bucket_id = 'uploads');
  END IF;
END $$;
