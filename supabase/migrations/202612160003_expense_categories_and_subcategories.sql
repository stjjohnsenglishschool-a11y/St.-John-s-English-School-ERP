-- Migration: 202612160003_expense_categories_and_subcategories.sql
-- Purpose: School Expense Category & Subcategory Master + Extended Expense Columns for St. John's English School

CREATE TABLE IF NOT EXISTS public.expense_category_master (
    category_id TEXT PRIMARY KEY DEFAULT (gen_random_uuid()::text),
    category_name VARCHAR(120) NOT NULL,
    subcategory_name VARCHAR(160) NOT NULL DEFAULT 'General',
    category_code VARCHAR(40),
    description TEXT,
    is_system BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    sort_order INTEGER DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS expense_category_master_pair_idx
    ON public.expense_category_master (LOWER(TRIM(category_name)), LOWER(TRIM(subcategory_name)));

-- Add optional convenience columns to existing expense_master (app also syncs cleanly via remarks JSON)
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS expense_subcategory VARCHAR(160);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20) DEFAULT '2026-27';
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS voucher_no VARCHAR(60);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS paid_to VARCHAR(200);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS bill_no VARCHAR(80);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS attachment_url TEXT;
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS recorded_by VARCHAR(150);

CREATE INDEX IF NOT EXISTS expense_master_category_date_idx
    ON public.expense_master (expense_category, expense_date DESC);

ALTER TABLE public.expense_category_master ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'expense_category_master' AND policyname = 'Allow all access to expense_category_master'
    ) THEN
        CREATE POLICY "Allow all access to expense_category_master"
            ON public.expense_category_master FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.expense_category_master TO authenticated, anon;

-- Seed default School Expense Categories & Subcategories (idempotent)
INSERT INTO public.expense_category_master (category_name, subcategory_name, category_code, description, is_system, is_active, sort_order)
SELECT v.category_name, v.subcategory_name, v.category_code, v.description, TRUE, TRUE, v.sort_order
FROM (
    VALUES
        ('Sports & Games', 'Sports Equipment & Kits', 'EXP-SPT', 'Balls, bats, nets, mats, cones & PT gear', 10),
        ('Sports & Games', 'Annual Sports Day Expenses', 'EXP-SPT', 'Track marking, tents, refreshments & events', 11),
        ('Sports & Games', 'Playground & Field Maintenance', 'EXP-SPT', 'Ground levelling, grass cutting & court upkeep', 12),
        ('Sports & Games', 'Coach & Referee Honorarium', 'EXP-SPT', 'External coaches, umpires & referees', 13),
        ('Sports & Games', 'Inter-School Competition Fees', 'EXP-SPT', 'Tournament entry, team travel & registration', 14),
        ('Sports & Games', 'Trophies, Medals & Certificates', 'EXP-SPT', 'Sports awards and winner shields', 15),
        ('Sports & Games', 'First Aid & Sports Medical Kit', 'EXP-SPT', 'Ice packs, bandages & injury care', 16),

        ('Annual Programme & Cultural Events', 'Stage, Lighting & Sound Rental', 'EXP-ANN', 'Audio, PA system, LED lights & stage setup', 20),
        ('Annual Programme & Cultural Events', 'Pandal, Tent & Venue Decoration', 'EXP-ANN', 'Seating chairs, floral decor & backdrop', 21),
        ('Annual Programme & Cultural Events', 'Costumes, Props & Makeup', 'EXP-ANN', 'Dance costumes, drama props & accessories', 22),
        ('Annual Programme & Cultural Events', 'Choreography & Music Training', 'EXP-ANN', 'External dance, music & drama instructors', 23),
        ('Annual Programme & Cultural Events', 'Chief Guest Hospitality & Mementos', 'EXP-ANN', 'Bouquets, shawls & guest mementos', 24),
        ('Annual Programme & Cultural Events', 'Prizes, Shields & Merit Certificates', 'EXP-ANN', 'Annual prize distribution awards', 25),
        ('Annual Programme & Cultural Events', 'Photography & Videography', 'EXP-ANN', 'Event photo & video coverage', 26),
        ('Annual Programme & Cultural Events', 'Printed Invitations, Passes & Banners', 'EXP-ANN', 'Brochures, flex banners & programme cards', 27),
        ('Annual Programme & Cultural Events', 'Refreshments & Snacks', 'EXP-ANN', 'Student, guest & staff event refreshments', 28),

        ('Office & Administration', 'Office Stationery & Registers', 'EXP-OFF', 'Pens, files, attendance registers & envelopes', 30),
        ('Office & Administration', 'A4 Paper, Toner & Ink Cartridges', 'EXP-OFF', 'Printer consumables & photocopier paper', 31),
        ('Office & Administration', 'Photocopying & Printing', 'EXP-OFF', 'External xerox, binding & circular printing', 32),
        ('Office & Administration', 'Postage & Courier Charges', 'EXP-OFF', 'Speed post, registered mail & courier', 33),
        ('Office & Administration', 'Telephone & Broadband Internet', 'EXP-OFF', 'Office broadband fiber & landline bills', 34),
        ('Office & Administration', 'Legal, Audit & CA Fees', 'EXP-OFF', 'Annual audit, accounting & legal compliance', 35),
        ('Office & Administration', 'Bank Charges & Cheque Fees', 'EXP-OFF', 'Bank transfer charges & cheque book fees', 36),
        ('Office & Administration', 'Local Conveyance & Errands', 'EXP-OFF', 'Office bank visits & official local travel', 37),
        ('Office & Administration', 'Office Hospitality & Tea', 'EXP-OFF', 'Parent visitor tea, coffee & water', 38),
        ('Office & Administration', 'Admission Publicity & Prospectus', 'EXP-OFF', 'Admission banners, pamphlets & brochures', 39),

        ('Academics & Classroom', 'Teaching Aids, Charts & Models', 'EXP-ACD', 'Flashcards, globes, maps & classroom charts', 40),
        ('Academics & Classroom', 'Chalk, Markers & Dusters', 'EXP-ACD', 'Daily classroom board consumables', 41),
        ('Academics & Classroom', 'Exam Question Papers & Answer Sheets', 'EXP-ACD', 'Term examination printing & booklets', 42),
        ('Academics & Classroom', 'Report Cards & Student Diaries', 'EXP-ACD', 'Annual progress reports & almanacs', 43),
        ('Academics & Classroom', 'Art, Craft & Montessori Materials', 'EXP-ACD', 'KG activity kits, clay, chart paper & colours', 44),
        ('Academics & Classroom', 'Educational Trips & Excursions', 'EXP-ACD', 'Student field trips & museum visits', 45),

        ('Utilities & Campus Bills', 'Electricity Bill', 'EXP-UTL', 'Monthly power & meter charges', 50),
        ('Utilities & Campus Bills', 'Drinking Water & Purifier Refill', 'EXP-UTL', 'RO servicing, jars & water supply', 51),
        ('Utilities & Campus Bills', 'Generator Diesel & Servicing', 'EXP-UTL', 'DG fuel and backup power upkeep', 52),
        ('Utilities & Campus Bills', 'Inverter & Battery Maintenance', 'EXP-UTL', 'UPS batteries & distilled water', 53),

        ('Building Repairs & Maintenance', 'Furniture, Benches & Desks Repair', 'EXP-MNT', 'Student desk welding & bench carpentry', 60),
        ('Building Repairs & Maintenance', 'Plumbing & Washroom Repair', 'EXP-MNT', 'Taps, pipes, tanks & sanitary fittings', 61),
        ('Building Repairs & Maintenance', 'Electrical Wiring, Fans & Lights', 'EXP-MNT', 'LED tubes, ceiling fans & switchboards', 62),
        ('Building Repairs & Maintenance', 'Painting & Whitewashing', 'EXP-MNT', 'Classroom & corridor painting', 63),
        ('Building Repairs & Maintenance', 'AC & Water Cooler Servicing', 'EXP-MNT', 'Annual servicing & gas refill', 64),
        ('Building Repairs & Maintenance', 'Masonry & Civil Renovation', 'EXP-MNT', 'Flooring, plaster, roof waterproofing', 65),

        ('Housekeeping, Sanitation & Security', 'Cleaning Chemicals & Consumables', 'EXP-HSK', 'Phenyl, disinfectant, mops & brooms', 70),
        ('Housekeeping, Sanitation & Security', 'Pest Control & Fogging', 'EXP-HSK', 'Termite treatment & mosquito fogging', 71),
        ('Housekeeping, Sanitation & Security', 'Security Guard & Gate Services', 'EXP-HSK', 'Campus guard agency & watchman expense', 72),
        ('Housekeeping, Sanitation & Security', 'CCTV & Intercom Maintenance', 'EXP-HSK', 'Camera wiring, DVR & biometric upkeep', 73),
        ('Housekeeping, Sanitation & Security', 'Fire Safety & Extinguisher Refill', 'EXP-HSK', 'Annual fire safety inspection & refill', 74),

        ('Library & Laboratories', 'Newspapers, Periodicals & Library Supplies', 'EXP-LAB', 'Dailies, magazines & book binding', 80),
        ('Library & Laboratories', 'Science Lab Chemicals & Glassware', 'EXP-LAB', 'Physics, Chemistry & Biology consumables', 81),
        ('Library & Laboratories', 'Computer Lab Peripherals & Cables', 'EXP-LAB', 'Mice, keyboards, LAN cables & headsets', 82),

        ('IT, Software & ERP', 'School ERP, Domain & Website Renewal', 'EXP-IT', 'Annual software, hosting & cloud renewal', 90),
        ('IT, Software & ERP', 'Bulk SMS & WhatsApp Gateway Credits', 'EXP-IT', 'Parent alert & fee reminder credits', 91),
        ('IT, Software & ERP', 'Projector, Mic & AV Servicing', 'EXP-IT', 'Smart board & audio visual maintenance', 92),

        ('Festivals & School Celebrations', 'Saraswati Puja Expenses', 'EXP-FST', 'Idol, puja samagri, decor & bhog prasad', 100),
        ('Festivals & School Celebrations', 'Independence Day & Republic Day', 'EXP-FST', 'Flags, sweets & patriotic programme', 101),
        ('Festivals & School Celebrations', 'Teachers Day & Childrens Day', 'EXP-FST', 'Celebration gifts, cake & treats', 102),
        ('Festivals & School Celebrations', 'Other Cultural Festivals & Farewell', 'EXP-FST', 'Rabindra Jayanti, Rakhi & Class Farewell', 103),

        ('Transport & Conveyance', 'Bus / Van Diesel & Fuel', 'EXP-TRN', 'School vehicle daily fuel', 110),
        ('Transport & Conveyance', 'Vehicle Servicing, Tyres & Repairs', 'EXP-TRN', 'Workshop repair & spare parts', 111),
        ('Transport & Conveyance', 'Road Tax, Insurance & Fitness', 'EXP-TRN', 'RTO permits & pollution certificates', 112),

        ('Staff Welfare & Training', 'Teacher Training & Workshops', 'EXP-STF', 'CBSE/ICSE seminars & skill training', 120),
        ('Staff Welfare & Training', 'Staff Uniforms & Aprons', 'EXP-STF', 'Support staff uniforms & ID lanyards', 121),
        ('Staff Welfare & Training', 'Staff Medical & Meeting Refreshments', 'EXP-STF', 'First aid & PTM/staff meeting tea', 122),

        ('Statutory, Affiliation & Bank Charges', 'Board / Affiliation & Inspection Fees', 'EXP-STG', 'Education board fees & renewals', 130),
        ('Statutory, Affiliation & Bank Charges', 'Municipal Tax, Trade License & Fire NOC', 'EXP-STG', 'Campus municipal & safety renewals', 131),

        ('Miscellaneous & Contingency', 'Student ID & Escort Card Printing', 'EXP-MSC', 'PVC cards, holders & ribbons', 140),
        ('Miscellaneous & Contingency', 'Petty Cash & Sundry Expense', 'EXP-MSC', 'Day-to-day petty cash voucher items', 141),
        ('Miscellaneous & Contingency', 'Other Uncategorized Expense', 'EXP-MSC', 'General miscellaneous school outlay', 142)
) AS v(category_name, subcategory_name, category_code, description, sort_order)
WHERE NOT EXISTS (
    SELECT 1 FROM public.expense_category_master existing
    WHERE LOWER(TRIM(existing.category_name)) = LOWER(TRIM(v.category_name))
      AND LOWER(TRIM(existing.subcategory_name)) = LOWER(TRIM(v.subcategory_name))
);
