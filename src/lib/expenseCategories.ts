import {
  deleteDocument,
  fetchCollectionData,
  isUUID,
  saveDocument,
  supabase,
} from './supabase';
import { getCurrentAcademicYear } from './academicYear';

export interface ExpenseCategoryItem {
  category_id: string;
  category_name: string;
  subcategory_name: string;
  category_code: string;
  description: string;
  is_system: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface SchoolExpenseRow {
  expense_id: string;
  expense_date: string;
  expense_category: string;
  expense_subcategory: string;
  academic_year: string;
  voucher_no: string;
  bill_no: string;
  description: string;
  amount: number;
  payment_mode: string;
  vendor_id: string;
  vendor_name: string;
  paid_to: string;
  approved_by: string;
  recorded_by: string;
  status: string;
  attachment_url: string;
  notes: string;
  remarks?: string;
  created_at?: string;
  updated_at?: string;
}

const CUSTOM_CAT_STORAGE_KEY = 'sjes_expense_categories_v1';

export const DEFAULT_SCHOOL_EXPENSE_CATEGORIES: ExpenseCategoryItem[] = [
  // 1. Sports & Games
  { category_id: 'exp_spt_equip', category_name: 'Sports & Games', subcategory_name: 'Sports Equipment & Kits', category_code: 'EXP-SPT', description: 'Balls, bats, nets, mats, cones & PT gear', is_system: true, is_active: true, sort_order: 10 },
  { category_id: 'exp_spt_day', category_name: 'Sports & Games', subcategory_name: 'Annual Sports Day Expenses', category_code: 'EXP-SPT', description: 'Track marking, tents, refreshments & events', is_system: true, is_active: true, sort_order: 11 },
  { category_id: 'exp_spt_ground', category_name: 'Sports & Games', subcategory_name: 'Playground & Field Maintenance', category_code: 'EXP-SPT', description: 'Ground levelling, grass cutting & court upkeep', is_system: true, is_active: true, sort_order: 12 },
  { category_id: 'exp_spt_coach', category_name: 'Sports & Games', subcategory_name: 'Coach & Referee Honorarium', category_code: 'EXP-SPT', description: 'External coaches, umpires & referees', is_system: true, is_active: true, sort_order: 13 },
  { category_id: 'exp_spt_comp', category_name: 'Sports & Games', subcategory_name: 'Inter-School Competition Fees', category_code: 'EXP-SPT', description: 'Tournament entry, team travel & registration', is_system: true, is_active: true, sort_order: 14 },
  { category_id: 'exp_spt_trophy', category_name: 'Sports & Games', subcategory_name: 'Trophies, Medals & Certificates', category_code: 'EXP-SPT', description: 'Sports awards and winner shields', is_system: true, is_active: true, sort_order: 15 },
  { category_id: 'exp_spt_med', category_name: 'Sports & Games', subcategory_name: 'First Aid & Sports Medical Kit', category_code: 'EXP-SPT', description: 'Ice packs, bandages & injury care', is_system: true, is_active: true, sort_order: 16 },

  // 2. Annual Programme & Cultural Events
  { category_id: 'exp_ann_stage', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Stage, Lighting & Sound Rental', category_code: 'EXP-ANN', description: 'Audio, PA system, LED lights & stage setup', is_system: true, is_active: true, sort_order: 20 },
  { category_id: 'exp_ann_pandal', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Pandal, Tent & Venue Decoration', category_code: 'EXP-ANN', description: 'Seating chairs, floral decor & backdrop', is_system: true, is_active: true, sort_order: 21 },
  { category_id: 'exp_ann_costume', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Costumes, Props & Makeup', category_code: 'EXP-ANN', description: 'Dance costumes, drama props & accessories', is_system: true, is_active: true, sort_order: 22 },
  { category_id: 'exp_ann_choreo', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Choreography & Music Training', category_code: 'EXP-ANN', description: 'External dance, music & drama instructors', is_system: true, is_active: true, sort_order: 23 },
  { category_id: 'exp_ann_guest', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Chief Guest Hospitality & Mementos', category_code: 'EXP-ANN', description: 'Bouquets, shawls & guest mementos', is_system: true, is_active: true, sort_order: 24 },
  { category_id: 'exp_ann_prizes', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Prizes, Shields & Merit Certificates', category_code: 'EXP-ANN', description: 'Annual prize distribution awards', is_system: true, is_active: true, sort_order: 25 },
  { category_id: 'exp_ann_photo', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Photography & Videography', category_code: 'EXP-ANN', description: 'Event photo & video coverage', is_system: true, is_active: true, sort_order: 26 },
  { category_id: 'exp_ann_print', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Printed Invitations, Passes & Banners', category_code: 'EXP-ANN', description: 'Brochures, flex banners & programme cards', is_system: true, is_active: true, sort_order: 27 },
  { category_id: 'exp_ann_snacks', category_name: 'Annual Programme & Cultural Events', subcategory_name: 'Refreshments & Snacks', category_code: 'EXP-ANN', description: 'Student, guest & staff event refreshments', is_system: true, is_active: true, sort_order: 28 },

  // 3. Office & Administration
  { category_id: 'exp_off_stat', category_name: 'Office & Administration', subcategory_name: 'Office Stationery & Registers', category_code: 'EXP-OFF', description: 'Pens, files, attendance registers & envelopes', is_system: true, is_active: true, sort_order: 30 },
  { category_id: 'exp_off_paper', category_name: 'Office & Administration', subcategory_name: 'A4 Paper, Toner & Ink Cartridges', category_code: 'EXP-OFF', description: 'Printer consumables & photocopier paper', is_system: true, is_active: true, sort_order: 31 },
  { category_id: 'exp_off_xerox', category_name: 'Office & Administration', subcategory_name: 'Photocopying & Printing', category_code: 'EXP-OFF', description: 'External xerox, binding & circular printing', is_system: true, is_active: true, sort_order: 32 },
  { category_id: 'exp_off_post', category_name: 'Office & Administration', subcategory_name: 'Postage & Courier Charges', category_code: 'EXP-OFF', description: 'Speed post, registered mail & courier', is_system: true, is_active: true, sort_order: 33 },
  { category_id: 'exp_off_net', category_name: 'Office & Administration', subcategory_name: 'Telephone & Broadband Internet', category_code: 'EXP-OFF', description: 'Office broadband fiber & landline bills', is_system: true, is_active: true, sort_order: 34 },
  { category_id: 'exp_off_audit', category_name: 'Office & Administration', subcategory_name: 'Legal, Audit & CA Fees', category_code: 'EXP-OFF', description: 'Annual audit, accounting & legal compliance', is_system: true, is_active: true, sort_order: 35 },
  { category_id: 'exp_off_bank', category_name: 'Office & Administration', subcategory_name: 'Bank Charges & Cheque Fees', category_code: 'EXP-OFF', description: 'Bank transfer charges & cheque book fees', is_system: true, is_active: true, sort_order: 36 },
  { category_id: 'exp_off_conv', category_name: 'Office & Administration', subcategory_name: 'Local Conveyance & Errands', category_code: 'EXP-OFF', description: 'Office bank visits & official local travel', is_system: true, is_active: true, sort_order: 37 },
  { category_id: 'exp_off_tea', category_name: 'Office & Administration', subcategory_name: 'Office Hospitality & Tea', category_code: 'EXP-OFF', description: 'Parent visitor tea, coffee & water', is_system: true, is_active: true, sort_order: 38 },
  { category_id: 'exp_off_adv', category_name: 'Office & Administration', subcategory_name: 'Admission Publicity & Prospectus', category_code: 'EXP-OFF', description: 'Admission banners, pamphlets & brochures', is_system: true, is_active: true, sort_order: 39 },

  // 4. Academics & Classroom
  { category_id: 'exp_acd_aids', category_name: 'Academics & Classroom', subcategory_name: 'Teaching Aids, Charts & Models', category_code: 'EXP-ACD', description: 'Flashcards, globes, maps & classroom charts', is_system: true, is_active: true, sort_order: 40 },
  { category_id: 'exp_acd_chalk', category_name: 'Academics & Classroom', subcategory_name: 'Chalk, Markers & Dusters', category_code: 'EXP-ACD', description: 'Daily classroom board consumables', is_system: true, is_active: true, sort_order: 41 },
  { category_id: 'exp_acd_exam', category_name: 'Academics & Classroom', subcategory_name: 'Exam Question Papers & Answer Sheets', category_code: 'EXP-ACD', description: 'Term examination printing & booklets', is_system: true, is_active: true, sort_order: 42 },
  { category_id: 'exp_acd_rep', category_name: 'Academics & Classroom', subcategory_name: 'Report Cards & Student Diaries', category_code: 'EXP-ACD', description: 'Annual progress reports & almanacs', is_system: true, is_active: true, sort_order: 43 },
  { category_id: 'exp_acd_art', category_name: 'Academics & Classroom', subcategory_name: 'Art, Craft & Montessori Materials', category_code: 'EXP-ACD', description: 'KG activity kits, clay, chart paper & colours', is_system: true, is_active: true, sort_order: 44 },
  { category_id: 'exp_acd_trip', category_name: 'Academics & Classroom', subcategory_name: 'Educational Trips & Excursions', category_code: 'EXP-ACD', description: 'Student field trips & museum visits', is_system: true, is_active: true, sort_order: 45 },

  // 5. Utilities & Campus Bills
  { category_id: 'exp_utl_elec', category_name: 'Utilities & Campus Bills', subcategory_name: 'Electricity Bill', category_code: 'EXP-UTL', description: 'Monthly power & meter charges', is_system: true, is_active: true, sort_order: 50 },
  { category_id: 'exp_utl_water', category_name: 'Utilities & Campus Bills', subcategory_name: 'Drinking Water & Purifier Refill', category_code: 'EXP-UTL', description: 'RO servicing, jars & water supply', is_system: true, is_active: true, sort_order: 51 },
  { category_id: 'exp_utl_dg', category_name: 'Utilities & Campus Bills', subcategory_name: 'Generator Diesel & Servicing', category_code: 'EXP-UTL', description: 'DG fuel and backup power upkeep', is_system: true, is_active: true, sort_order: 52 },
  { category_id: 'exp_utl_inv', category_name: 'Utilities & Campus Bills', subcategory_name: 'Inverter & Battery Maintenance', category_code: 'EXP-UTL', description: 'UPS batteries & distilled water', is_system: true, is_active: true, sort_order: 53 },

  // 6. Building Repairs & Maintenance
  { category_id: 'exp_mnt_furn', category_name: 'Building Repairs & Maintenance', subcategory_name: 'Furniture, Benches & Desks Repair', category_code: 'EXP-MNT', description: 'Student desk welding & bench carpentry', is_system: true, is_active: true, sort_order: 60 },
  { category_id: 'exp_mnt_plumb', category_name: 'Building Repairs & Maintenance', subcategory_name: 'Plumbing & Washroom Repair', category_code: 'EXP-MNT', description: 'Taps, pipes, tanks & sanitary fittings', is_system: true, is_active: true, sort_order: 61 },
  { category_id: 'exp_mnt_elec', category_name: 'Building Repairs & Maintenance', subcategory_name: 'Electrical Wiring, Fans & Lights', category_code: 'EXP-MNT', description: 'LED tubes, ceiling fans & switchboards', is_system: true, is_active: true, sort_order: 62 },
  { category_id: 'exp_mnt_paint', category_name: 'Building Repairs & Maintenance', subcategory_name: 'Painting & Whitewashing', category_code: 'EXP-MNT', description: 'Classroom & corridor painting', is_system: true, is_active: true, sort_order: 63 },
  { category_id: 'exp_mnt_ac', category_name: 'Building Repairs & Maintenance', subcategory_name: 'AC & Water Cooler Servicing', category_code: 'EXP-MNT', description: 'Annual servicing & gas refill', is_system: true, is_active: true, sort_order: 64 },
  { category_id: 'exp_mnt_civil', category_name: 'Building Repairs & Maintenance', subcategory_name: 'Masonry & Civil Renovation', category_code: 'EXP-MNT', description: 'Flooring, plaster, roof waterproofing', is_system: true, is_active: true, sort_order: 65 },

  // 7. Housekeeping, Sanitation & Security
  { category_id: 'exp_hsk_clean', category_name: 'Housekeeping, Sanitation & Security', subcategory_name: 'Cleaning Chemicals & Consumables', category_code: 'EXP-HSK', description: 'Phenyl, disinfectant, mops & brooms', is_system: true, is_active: true, sort_order: 70 },
  { category_id: 'exp_hsk_pest', category_name: 'Housekeeping, Sanitation & Security', subcategory_name: 'Pest Control & Fogging', category_code: 'EXP-HSK', description: 'Termite treatment & mosquito fogging', is_system: true, is_active: true, sort_order: 71 },
  { category_id: 'exp_hsk_sec', category_name: 'Housekeeping, Sanitation & Security', subcategory_name: 'Security Guard & Gate Services', category_code: 'EXP-HSK', description: 'Campus guard agency & watchman expense', is_system: true, is_active: true, sort_order: 72 },
  { category_id: 'exp_hsk_cctv', category_name: 'Housekeeping, Sanitation & Security', subcategory_name: 'CCTV & Intercom Maintenance', category_code: 'EXP-HSK', description: 'Camera wiring, DVR & biometric upkeep', is_system: true, is_active: true, sort_order: 73 },
  { category_id: 'exp_hsk_fire', category_name: 'Housekeeping, Sanitation & Security', subcategory_name: 'Fire Safety & Extinguisher Refill', category_code: 'EXP-HSK', description: 'Annual fire safety inspection & refill', is_system: true, is_active: true, sort_order: 74 },

  // 8. Library & Laboratories
  { category_id: 'exp_lab_lib', category_name: 'Library & Laboratories', subcategory_name: 'Newspapers, Periodicals & Library Supplies', category_code: 'EXP-LAB', description: 'Dailies, magazines & book binding', is_system: true, is_active: true, sort_order: 80 },
  { category_id: 'exp_lab_sci', category_name: 'Library & Laboratories', subcategory_name: 'Science Lab Chemicals & Glassware', category_code: 'EXP-LAB', description: 'Physics, Chemistry & Biology consumables', is_system: true, is_active: true, sort_order: 81 },
  { category_id: 'exp_lab_comp', category_name: 'Library & Laboratories', subcategory_name: 'Computer Lab Peripherals & Cables', category_code: 'EXP-LAB', description: 'Mice, keyboards, LAN cables & headsets', is_system: true, is_active: true, sort_order: 82 },

  // 9. IT, Software & ERP
  { category_id: 'exp_it_erp', category_name: 'IT, Software & ERP', subcategory_name: 'School ERP, Domain & Website Renewal', category_code: 'EXP-IT', description: 'Annual software, hosting & cloud renewal', is_system: true, is_active: true, sort_order: 90 },
  { category_id: 'exp_it_sms', category_name: 'IT, Software & ERP', subcategory_name: 'Bulk SMS & WhatsApp Gateway Credits', category_code: 'EXP-IT', description: 'Parent alert & fee reminder credits', is_system: true, is_active: true, sort_order: 91 },
  { category_id: 'exp_it_av', category_name: 'IT, Software & ERP', subcategory_name: 'Projector, Mic & AV Servicing', category_code: 'EXP-IT', description: 'Smart board & audio visual maintenance', is_system: true, is_active: true, sort_order: 92 },

  // 10. Festivals & School Celebrations
  { category_id: 'exp_fst_saraswati', category_name: 'Festivals & School Celebrations', subcategory_name: 'Saraswati Puja Expenses', category_code: 'EXP-FST', description: 'Idol, puja samagri, decor & bhog prasad', is_system: true, is_active: true, sort_order: 100 },
  { category_id: 'exp_fst_national', category_name: 'Festivals & School Celebrations', subcategory_name: 'Independence Day & Republic Day', category_code: 'EXP-FST', description: 'Flags, sweets & patriotic programme', is_system: true, is_active: true, sort_order: 101 },
  { category_id: 'exp_fst_teachers', category_name: 'Festivals & School Celebrations', subcategory_name: 'Teachers Day & Childrens Day', category_code: 'EXP-FST', description: 'Celebration gifts, cake & treats', is_system: true, is_active: true, sort_order: 102 },
  { category_id: 'exp_fst_other', category_name: 'Festivals & School Celebrations', subcategory_name: 'Other Cultural Festivals & Farewell', category_code: 'EXP-FST', description: 'Rabindra Jayanti, Rakhi & Class Farewell', is_system: true, is_active: true, sort_order: 103 },

  // 11. Transport & Conveyance
  { category_id: 'exp_trn_fuel', category_name: 'Transport & Conveyance', subcategory_name: 'Bus / Van Diesel & Fuel', category_code: 'EXP-TRN', description: 'School vehicle daily fuel', is_system: true, is_active: true, sort_order: 110 },
  { category_id: 'exp_trn_service', category_name: 'Transport & Conveyance', subcategory_name: 'Vehicle Servicing, Tyres & Repairs', category_code: 'EXP-TRN', description: 'Workshop repair & spare parts', is_system: true, is_active: true, sort_order: 111 },
  { category_id: 'exp_trn_tax', category_name: 'Transport & Conveyance', subcategory_name: 'Road Tax, Insurance & Fitness', category_code: 'EXP-TRN', description: 'RTO permits & pollution certificates', is_system: true, is_active: true, sort_order: 112 },

  // 12. Staff Welfare & Training
  { category_id: 'exp_stf_train', category_name: 'Staff Welfare & Training', subcategory_name: 'Teacher Training & Workshops', category_code: 'EXP-STF', description: 'CBSE/ICSE seminars & skill training', is_system: true, is_active: true, sort_order: 120 },
  { category_id: 'exp_stf_unif', category_name: 'Staff Welfare & Training', subcategory_name: 'Staff Uniforms & Aprons', category_code: 'EXP-STF', description: 'Support staff uniforms & ID lanyards', is_system: true, is_active: true, sort_order: 121 },
  { category_id: 'exp_stf_med', category_name: 'Staff Welfare & Training', subcategory_name: 'Staff Medical & Meeting Refreshments', category_code: 'EXP-STF', description: 'First aid & PTM/staff meeting tea', is_system: true, is_active: true, sort_order: 122 },

  // 13. Statutory, Affiliation & Bank Charges
  { category_id: 'exp_stg_board', category_name: 'Statutory, Affiliation & Bank Charges', subcategory_name: 'Board / Affiliation & Inspection Fees', category_code: 'EXP-STG', description: 'Education board fees & renewals', is_system: true, is_active: true, sort_order: 130 },
  { category_id: 'exp_stg_tax', category_name: 'Statutory, Affiliation & Bank Charges', subcategory_name: 'Municipal Tax, Trade License & Fire NOC', category_code: 'EXP-STG', description: 'Campus municipal & safety renewals', is_system: true, is_active: true, sort_order: 131 },

  // 14. Miscellaneous & Contingency
  { category_id: 'exp_msc_id', category_name: 'Miscellaneous & Contingency', subcategory_name: 'Student ID & Escort Card Printing', category_code: 'EXP-MSC', description: 'PVC cards, holders & ribbons', is_system: true, is_active: true, sort_order: 140 },
  { category_id: 'exp_msc_petty', category_name: 'Miscellaneous & Contingency', subcategory_name: 'Petty Cash & Sundry Expense', category_code: 'EXP-MSC', description: 'Day-to-day petty cash voucher items', is_system: true, is_active: true, sort_order: 141 },
  { category_id: 'exp_msc_other', category_name: 'Miscellaneous & Contingency', subcategory_name: 'Other Uncategorized Expense', category_code: 'EXP-MSC', description: 'General miscellaneous school outlay', is_system: true, is_active: true, sort_order: 142 },
];

export const SUPABASE_EXPENSE_CATEGORY_SQL = `-- Run in Supabase Dashboard -> SQL Editor:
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

ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS expense_subcategory VARCHAR(160);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS academic_year VARCHAR(20) DEFAULT '2026-27';
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS voucher_no VARCHAR(60);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS paid_to VARCHAR(200);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS bill_no VARCHAR(80);
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS attachment_url TEXT;
ALTER TABLE public.expense_master ADD COLUMN IF NOT EXISTS recorded_by VARCHAR(150);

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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.expense_category_master TO authenticated, anon;`;

function readLocalCategories(): ExpenseCategoryItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCategories(items: ExpenseCategoryItem[]) {
  try {
    localStorage.setItem(CUSTOM_CAT_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

function pairKey(cat: string, sub: string): string {
  return `${cat.trim().toLowerCase()}||${(sub || 'General').trim().toLowerCase()}`;
}

export function deriveAcademicYearFromDate(dateStr?: string): string {
  const clean = String(dateStr || '').trim();
  if (clean && /^\d{4}-\d{2}-\d{2}/.test(clean)) {
    const dt = new Date(`${clean.slice(0, 10)}T00:00:00`);
    if (!isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = dt.getMonth() + 1;
      const start = m >= 4 ? y : y - 1;
      return `${start}-${String(start + 1).slice(-2)}`;
    }
  }
  return getCurrentAcademicYear();
}

export function generateExpenseVoucherNo(existing: SchoolExpenseRow[] = []): string {
  const yr = new Date().getFullYear();
  const prefix = `EXP-${yr}-`;
  let maxSeq = 0;
  for (const r of existing) {
    const v = String(r.voucher_no || '');
    if (v.startsWith(prefix)) {
      const num = parseInt(v.slice(prefix.length), 10);
      if (!isNaN(num) && num > maxSeq) maxSeq = num;
    }
  }
  const nextSeq = String(Math.max(maxSeq + 1, existing.length + 1)).padStart(4, '0');
  return `${prefix}${nextSeq}`;
}

export function normalizeExpenseRow(raw: Record<string, any>): SchoolExpenseRow {
  let meta: Record<string, any> = {};
  let plainNotes = '';
  if (raw.remarks && typeof raw.remarks === 'string') {
    const trimmed = raw.remarks.trim();
    if (trimmed.startsWith('{')) {
      try {
        meta = JSON.parse(trimmed);
        plainNotes = String(meta.notes || '');
      } catch {
        plainNotes = trimmed;
      }
    } else {
      plainNotes = trimmed;
    }
  }
  const expDate = String(raw.expense_date || raw.created_at || new Date().toISOString().slice(0, 10)).slice(0, 10);
  return {
    expense_id: String(raw.expense_id || raw._docId || raw.id || ''),
    expense_date: expDate,
    expense_category: String(raw.expense_category || 'Miscellaneous & Contingency').trim(),
    expense_subcategory: String(raw.expense_subcategory || meta.expense_subcategory || 'General').trim(),
    academic_year: String(raw.academic_year || meta.academic_year || deriveAcademicYearFromDate(expDate)),
    voucher_no: String(raw.voucher_no || meta.voucher_no || ''),
    bill_no: String(raw.bill_no || meta.bill_no || ''),
    description: String(raw.description || ''),
    amount: Number(raw.amount || 0),
    payment_mode: String(raw.payment_mode || 'Cash'),
    vendor_id: String(raw.vendor_id || ''),
    vendor_name: String(raw.vendor_name || ''),
    paid_to: String(raw.paid_to || meta.paid_to || raw.vendor_name || ''),
    approved_by: String(raw.approved_by || ''),
    recorded_by: String(raw.recorded_by || meta.recorded_by || ''),
    status: String(raw.status || 'approved').toLowerCase(),
    attachment_url: String(raw.attachment_url || meta.attachment_url || ''),
    notes: String(raw.notes ?? plainNotes),
    remarks: typeof raw.remarks === 'string' ? raw.remarks : '',
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

export async function loadExpenseCategories(
  existingExpenses: SchoolExpenseRow[] = []
): Promise<{ items: ExpenseCategoryItem[]; tableExists: boolean }> {
  let dbRows: ExpenseCategoryItem[] = [];
  let tableExists = false;

  try {
    const { data, error } = await supabase
      .from('expense_category_master')
      .select('*')
      .order('sort_order', { ascending: true });
    if (!error && Array.isArray(data)) {
      tableExists = true;
      dbRows = data.map((r: any) => ({
        category_id: String(r.category_id),
        category_name: String(r.category_name || '').trim(),
        subcategory_name: String(r.subcategory_name || 'General').trim(),
        category_code: String(r.category_code || ''),
        description: String(r.description || ''),
        is_system: Boolean(r.is_system),
        is_active: r.is_active !== false,
        sort_order: Number(r.sort_order ?? 100),
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
    }
  } catch {
    // table may not exist yet — local + system defaults continue seamlessly
  }

  const localRows = readLocalCategories();
  const mergedMap = new Map<string, ExpenseCategoryItem>();

  for (const sys of DEFAULT_SCHOOL_EXPENSE_CATEGORIES) {
    mergedMap.set(pairKey(sys.category_name, sys.subcategory_name), sys);
  }
  for (const loc of localRows) {
    if (!loc.category_name) continue;
    mergedMap.set(pairKey(loc.category_name, loc.subcategory_name || 'General'), {
      ...loc,
      subcategory_name: loc.subcategory_name || 'General',
    });
  }
  for (const db of dbRows) {
    if (!db.category_name) continue;
    mergedMap.set(pairKey(db.category_name, db.subcategory_name || 'General'), db);
  }

  // Auto-discover any legacy category/subcategory strings from existing expense_master rows so historical rows remain selectable & ledger-tracked
  for (const exp of existingExpenses) {
    const cat = String(exp.expense_category || '').trim();
    const sub = String(exp.expense_subcategory || 'General').trim();
    if (!cat) continue;
    const k = pairKey(cat, sub);
    if (!mergedMap.has(k)) {
      mergedMap.set(k, {
        category_id: `legacy_${cat.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${sub.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
        category_name: cat,
        subcategory_name: sub,
        category_code: 'EXP-CUS',
        description: 'Recovered from existing school expense entry',
        is_system: false,
        is_active: true,
        sort_order: 200,
      });
    }
  }

  const items = Array.from(mergedMap.values()).sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      a.category_name.localeCompare(b.category_name) ||
      a.subcategory_name.localeCompare(b.subcategory_name)
  );
  return { items, tableExists };
}

export async function saveExpenseCategory(input: {
  category_id?: string;
  category_name: string;
  subcategory_name: string;
  category_code?: string;
  description?: string;
  is_active?: boolean;
}): Promise<{ item: ExpenseCategoryItem; syncedToCloud: boolean }> {
  const catName = input.category_name.trim().slice(0, 80);
  const subName = (input.subcategory_name || 'General').trim().slice(0, 140);
  const abbr = catName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3) || 'CUS';

  const id =
    input.category_id && !input.category_id.startsWith('legacy_')
      ? input.category_id
      : `expcat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const nextItem: ExpenseCategoryItem = {
    category_id: id,
    category_name: catName,
    subcategory_name: subName,
    category_code: (input.category_code || `EXP-${abbr}`).trim().toUpperCase(),
    description: (input.description || '').trim(),
    is_system: false,
    is_active: input.is_active !== false,
    sort_order: 150,
    updated_at: new Date().toISOString(),
  };

  let syncedToCloud = false;
  try {
    const { data, error } = await supabase
      .from('expense_category_master')
      .upsert([nextItem], { onConflict: 'category_id' })
      .select();
    if (!error && Array.isArray(data) && data.length > 0) {
      syncedToCloud = true;
      Object.assign(nextItem, data[0]);
    }
  } catch {
    // fall back to local storage cleanly
  }

  const existingLocal = readLocalCategories();
  const pk = pairKey(nextItem.category_name, nextItem.subcategory_name);
  const filtered = existingLocal.filter(
    (x) =>
      x.category_id !== nextItem.category_id &&
      pairKey(x.category_name, x.subcategory_name) !== pk
  );
  writeLocalCategories([...filtered, nextItem]);

  return { item: nextItem, syncedToCloud };
}

export async function toggleExpenseCategoryStatus(
  item: ExpenseCategoryItem,
  nextActive: boolean
): Promise<ExpenseCategoryItem> {
  const updated: ExpenseCategoryItem = {
    ...item,
    is_active: nextActive,
    updated_at: new Date().toISOString(),
  };
  try {
    await supabase
      .from('expense_category_master')
      .upsert([updated], { onConflict: 'category_id' });
  } catch {
    // ignore if cloud table not provisioned yet
  }
  const existingLocal = readLocalCategories();
  const pk = pairKey(updated.category_name, updated.subcategory_name);
  const filtered = existingLocal.filter(
    (x) =>
      x.category_id !== updated.category_id &&
      pairKey(x.category_name, x.subcategory_name) !== pk
  );
  writeLocalCategories([...filtered, updated]);
  return updated;
}

export async function deleteExpenseCategoryItem(item: ExpenseCategoryItem): Promise<void> {
  try {
    await supabase
      .from('expense_category_master')
      .delete()
      .eq('category_id', item.category_id);
  } catch {
    // ignore if table absent
  }
  const existingLocal = readLocalCategories();
  const pk = pairKey(item.category_name, item.subcategory_name);
  writeLocalCategories(
    existingLocal.filter(
      (x) =>
        x.category_id !== item.category_id &&
        pairKey(x.category_name, x.subcategory_name) !== pk
    )
  );
}

export async function loadSchoolExpenses(): Promise<SchoolExpenseRow[]> {
  const rows = await fetchCollectionData('expense_master');
  return (Array.isArray(rows) ? rows : [])
    .map(normalizeExpenseRow)
    .sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || ''));
}

export async function saveSchoolExpense(
  draft: Partial<SchoolExpenseRow> & {
    expense_date: string;
    expense_category: string;
    amount: number;
  }
): Promise<{ success: boolean; row?: SchoolExpenseRow; error?: string }> {
  const cleanId = draft.expense_id && isUUID(draft.expense_id) ? draft.expense_id : undefined;
  const payload: Record<string, any> = {
    ...(cleanId ? { expense_id: cleanId } : {}),
    expense_date: draft.expense_date,
    expense_category: String(draft.expense_category || 'Miscellaneous & Contingency').trim().slice(0, 80),
    expense_subcategory: String(draft.expense_subcategory || 'General').trim(),
    academic_year: draft.academic_year || deriveAcademicYearFromDate(draft.expense_date),
    voucher_no: String(draft.voucher_no || '').trim(),
    bill_no: String(draft.bill_no || '').trim(),
    description: String(draft.description || '').trim(),
    amount: Number(draft.amount || 0),
    payment_mode: String(draft.payment_mode || 'Cash'),
    vendor_id: draft.vendor_id && isUUID(draft.vendor_id) ? draft.vendor_id : null,
    vendor_name: String(draft.vendor_name || draft.paid_to || '').trim(),
    paid_to: String(draft.paid_to || draft.vendor_name || '').trim(),
    approved_by: String(draft.approved_by || '').trim(),
    recorded_by: String(draft.recorded_by || '').trim(),
    status: String(draft.status || 'approved').toLowerCase(),
    attachment_url: String(draft.attachment_url || '').trim(),
    notes: String(draft.notes || '').trim(),
  };

  const res = await saveDocument('expense_master', 'expense_id', payload);
  if (!res.success) {
    return { success: false, error: res.error || 'Failed to save expense record' };
  }
  const normalized = normalizeExpenseRow({ ...payload, ...(res.data || {}) });
  return { success: true, row: normalized };
}

export async function deleteSchoolExpense(row: SchoolExpenseRow): Promise<{ success: boolean; error?: string }> {
  return deleteDocument('expense_master', row.expense_id, row, 'expense_id');
}
