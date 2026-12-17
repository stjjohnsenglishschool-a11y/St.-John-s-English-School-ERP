import { createClient } from '@supabase/supabase-js'
import { isInactiveOrExitedEmployee, isInactiveOrExitedStudent } from './statusRules'

const FALLBACK_SUPABASE_URL = 'https://dbliogptcikqyzkbqnus.supabase.co'
const FALLBACK_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRibGlvZ3B0Y2lrcXl6a2JxbnVzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIyNzg2NjMsImV4cCI6MjA5Nzg1NDY2M30.c-lU8C9ZScHMIIWJ-NCxqKNF1WVJqLsm3dQVQlclKdI'

function resolveSupabaseUrl(): string {
  const envVal =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_URL
      : undefined
  if (typeof envVal !== 'string') return FALLBACK_SUPABASE_URL
  const cleaned = envVal.replace(/^["'\s]+|["'\s]+$/g, '').replace(/\/+$/, '')
  if (!cleaned || /MY_SUPABASE|PLACEHOLDER|YOUR_|UNDEFINED|NULL/i.test(cleaned)) {
    return FALLBACK_SUPABASE_URL
  }
  try {
    const parsed = new URL(cleaned)
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname &&
      parsed.hostname.includes('.') &&
      (!parsed.pathname || parsed.pathname === '/')
    ) {
      return parsed.origin
    }
  } catch {
    // Fall back to default URL when env value has an invalid URL or path
  }
  return FALLBACK_SUPABASE_URL
}

function resolveSupabaseKey(): string {
  const envVal =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_ANON_KEY
      : undefined
  if (typeof envVal !== 'string') return FALLBACK_SUPABASE_ANON_KEY
  const cleaned = envVal.replace(/^["'\s]+|["'\s]+$/g, '')
  if (
    !cleaned ||
    /MY_SUPABASE|PLACEHOLDER|YOUR_|UNDEFINED|NULL/i.test(cleaned) ||
    cleaned.split('.').length < 3
  ) {
    return FALLBACK_SUPABASE_ANON_KEY
  }
  return cleaned
}

export const SUPABASE_URL = resolveSupabaseUrl()
export const SUPABASE_ANON_KEY = resolveSupabaseKey()

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export function isUUID(str: any): boolean {
  if (typeof str !== 'string') return false
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}

export function normalizeUserModules(row: any): string[] {
  if (!row) return []
  // Check active_module or allowed_modules
  const raw = row.active_module !== undefined ? row.active_module : row.allowed_modules
  if (Array.isArray(raw)) {
    return raw.map(String).map((s) => s.trim()).filter(Boolean)
  }
  if (typeof raw === 'string') {
    const s = raw.trim()
    if (!s || s === '{}' || s === '[]') return []
    try {
      const p = JSON.parse(s)
      if (Array.isArray(p)) return p.map(String).map((item) => item.trim()).filter(Boolean)
    } catch {}
    return s
      .replace(/^[{[]|[}\]]$/g, '')
      .split(',')
      .map((item) => item.replace(/["'\\]/g, '').trim())
      .filter(Boolean)
  }
  const alt = row.allowed_modules
  if (Array.isArray(alt)) {
    return alt.map(String).map((s) => s.trim()).filter(Boolean)
  }
  if (typeof alt === 'string') {
    const s = alt.trim()
    if (!s || s === '{}' || s === '[]') return []
    try {
      const p = JSON.parse(s)
      if (Array.isArray(p)) return p.map(String).map((item) => item.trim()).filter(Boolean)
    } catch {}
    return s
      .replace(/^[{[]|[}\]]$/g, '')
      .split(',')
      .map((item) => item.replace(/["'\\]/g, '').trim())
      .filter(Boolean)
  }
  return []
}

/**
 * Exact schema columns present in Supabase PostgreSQL tables
 */
export const TABLE_KNOWN_COLUMNS: Record<string, string[]> = {
  student_master: [
    'student_id', 'admission_no', 'admission_date', 'gr_number', 'roll_no', 'academic_year',
    'class_name', 'section', 'house_name', 'student_status', 'full_name', 'first_name',
    'middle_name', 'last_name', 'date_of_birth', 'gender', 'blood_group', 'nationality',
    'religion', 'category', 'mother_tongue', 'student_photo_url', 'mobile_primary',
    'student_email', 'father_name', 'father_mobile', 'father_whatsapp', 'father_email',
    'father_occupation', 'mother_name', 'mother_mobile', 'mother_whatsapp', 'mother_email',
    'mother_occupation', 'guardian_name', 'guardian_relation', 'guardian_mobile',
    'emergency_contact_name', 'emergency_contact_phone', 'address', 'permanent_address',
    'previous_school', 'previous_class', 'medical_conditions', 'allergies', 'doctor_name',
    'doctor_phone', 'birth_certificate_no', 'document_url', 'is_active', 'created_at', 'updated_at'
  ],
  employee_master: [
    'emp_id', 'emp_code', 'employee_category', 'first_name', 'middle_name', 'last_name',
    'date_of_birth', 'gender', 'blood_group', 'marital_status', 'mobile_primary',
    'whatsapp_number', 'personal_email', 'official_email', 'emergency_contact_name',
    'emergency_contact_phone', 'current_address', 'permanent_address', 'department',
    'designation', 'employment_type', 'employment_status', 'academic_year', 'reporting_to',
    'reporting_designation', 'date_of_joining', 'confirmation_date', 'date_of_leaving',
    'shift_name', 'qualification', 'professional_qualification', 'total_experience_years',
    'subject_specialisation', 'classes_assigned', 'class_teacher_of', 'section_assigned',
    'employee_photo_url', 'document_url', 'basic_salary', 'bank_name', 'bank_account_no',
    'ifsc_code', 'pan_number', 'is_active', 'created_at', 'updated_at'
  ],
  department_master: [
    'department_id', 'department_code', 'department_name', 'description', 'is_active', 'created_at', 'updated_at'
  ],
  class_master: [
    'class_id', 'class_name', 'academic_year', 'capacity', 'is_active', 'created_at', 'updated_at'
  ],
  subject_master: [
    'subject_id', 'class_name', 'subject_name', 'subject_type', 'is_active', 'created_at'
  ],
  vendor_master: [
    'vendor_id', 'vendor_code', 'vendor_name', 'vendor_type', 'contact_person', 'phone_primary',
    'phone_secondary', 'email', 'whatsapp_number', 'address', 'payment_terms', 'credit_limit',
    'outstanding_amount', 'rating', 'is_active', 'created_at', 'updated_at'
  ],
  user_master: [
    'user_id', 'user_full_name', 'user_name', 'password', 'department', 'active_module',
    'status', 'role', 'last_login_at', 'is_active', 'created_at', 'updated_at'
  ],
  teacher_idcard: [
    'card_id', 'emp_id', 'employee_name', 'designation', 'department', 'mobile', 'photo_url',
    'issue_date', 'valid_until', 'is_active', 'created_at'
  ],
  student_idcard: [
    'card_id', 'student_id', 'student_name', 'class_name', 'roll_no', 'mobile', 'photo_url',
    'issue_date', 'valid_until', 'is_active', 'created_at'
  ],
  escort_card: [
    'card_id', 'student_name', 'class_name', 'escort_name', 'relation', 'mobile', 'photo_url',
    'issue_date', 'valid_until', 'is_active', 'created_at'
  ],
  notice_automation: [
    'notice_id', 'title', 'message', 'send_via', 'scheduled_at', 'status', 'created_by', 'created_at'
  ],
  fees_structure: [
    'fee_struct_id', 'class_id', 'class_name', 'fee_type', 'amount', 'frequency',
    'due_day', 'academic_year', 'remarks', 'description', 'is_active', 'created_at', 'updated_at'
  ],
  fees_collection: [
    'fee_id', 'student_id', 'admission_no', 'student_name', 'class_name', 'academic_year',
    'fee_type', 'amount_due', 'amount_paid', 'payment_date', 'payment_mode', 'receipt_number',
    'status', 'remarks', 'created_at', 'updated_at'
  ],
  income_head_master: [
    'head_id', 'head_category', 'head_name', 'head_code', 'default_amount', 'frequency',
    'description', 'is_active', 'created_at', 'updated_at'
  ],
  income_master: [
    'income_id', 'income_date', 'income_category', 'income_type', 'description', 'amount',
    'payment_mode', 'received_from', 'receipt_number', 'status', 'remarks', 'created_at', 'updated_at'
  ],
  leave_application: [
    'leave_app_id', 'emp_id', 'employee_name', 'leave_type', 'from_date', 'to_date',
    'total_days', 'reason', 'status', 'approved_by', 'remarks', 'created_at', 'updated_at'
  ],
  leave_balance: [
    'balance_id', 'user_id', 'emp_id', 'employee_name', 'current_pl_balance', 'balance_remaining',
    'last_updated_date', 'academic_year', 'leave_type', 'total_entitled', 'total_taken',
    'total_pending', 'created_at', 'updated_at'
  ],
  leave_ledger: [
    'ledger_id', 'user_id', 'emp_id', 'employee_name', 'transaction_date', 'entry_date',
    'type', 'transaction_type', 'amount', 'credit', 'debit', 'balance_after', 'balance',
    'reference_id', 'reference_no', 'remarks', 'academic_year', 'created_at', 'updated_at'
  ],
  salary_increment: [
    'increment_id', 'emp_id', 'emp_code', 'employee_name', 'department', 'designation',
    'academic_year', 'previous_basic_salary', 'increment_type', 'increment_value',
    'increment_amount', 'increment_percentage', 'new_basic_salary', 'effective_date',
    'appraisal_cycle', 'new_designation', 'status', 'approved_by', 'remarks',
    'applied_to_master', 'applied_at', 'created_at', 'updated_at'
  ],
  schools: [
    'id', 'name', 'code', 'email', 'phone', 'address', 'city', 'state', 'pincode', 'created_at'
  ],
  expense_master: [
    'expense_id', 'expense_date', 'expense_category', 'description', 'amount', 'payment_mode',
    'vendor_id', 'vendor_name', 'approved_by', 'status', 'remarks', 'created_at', 'updated_at'
  ],
  salary_slip: [
    'slip_id', 'emp_id', 'employee_name', 'month', 'year', 'basic_salary', 'hra', 'da',
    'other_allowances', 'gross_salary', 'pf_deduction', 'esi_deduction', 'tds',
    'other_deductions', 'total_deductions', 'net_salary', 'payment_date', 'payment_mode',
    'status', 'created_at'
  ],
  asset_master: [
    'asset_id', 'asset_code', 'asset_name', 'asset_category', 'asset_type', 'brand', 'model',
    'serial_number', 'purchase_date', 'purchase_price', 'current_value', 'condition', 'status',
    'assigned_to', 'warranty_expiry', 'vendor_name', 'remarks', 'is_active', 'created_at', 'updated_at'
  ],
  inventory_master: [
    'item_id', 'item_code', 'item_name', 'item_category', 'item_sub_category', 'description',
    'unit', 'current_stock', 'minimum_stock', 'maximum_stock', 'unit_cost', 'vendor_id',
    'last_purchase_date', 'expiry_date', 'is_consumable', 'is_active', 'created_at', 'updated_at'
  ],
  warning_letter: [
    'letter_id', 'emp_id', 'employee_name', 'issue_date', 'warning_type', 'subject',
    'description', 'issued_by', 'acknowledged', 'status', 'created_at', 'updated_at'
  ],
  assignments_master: [
    'assignment_id', 'class_name', 'subject', 'title', 'description', 'assigned_by',
    'assigned_date', 'due_date', 'attachment_url', 'status', 'created_at', 'updated_at'
  ],
  student_attendance: [
    'attendance_id', 'student_id', 'student_name', 'class_name', 'attendance_date',
    'status', 'remarks', 'marked_by', 'created_at'
  ],
  employee_attendance: [
    'attendance_id', 'employee_name', 'attendance_date', 'check_in_time', 'check_out_time',
    'status', 'remarks', 'created_at'
  ],
  employee_document: [
    'doc_id', 'emp_id', 'employee_name', 'employee_designation', 'employee_department',
    'doc_type', 'file_url', 'is_verified', 'remarks', 'created_at'
  ],
  userlog_master: [
    'log_id', 'user_id', 'username', 'action', 'module', 'status', 'error_message',
    'device_info', 'browser', 'created_at'
  ],
  offer_letter: [
    'offer_id', 'offer_type', 'candidate_name', 'phone', 'address', 'designation',
    'joining_date', 'offer_date', 'offer_month', 'offer_year', 'basic_salary',
    'yearly_amount', 'reporting_to', 'valid_until', 'issued_by', 'pdf_url',
    'whatsapp_status', 'whatsapp_sent_at', 'status', 'created_at', 'updated_at'
  ]
}

const DATE_COLUMNS = new Set([
  'date_of_birth', 'admission_date', 'date_of_joining', 'confirmation_date',
  'resignation_date', 'last_working_date', 'date_of_leaving', 'payment_date',
  'issue_date', 'valid_until', 'from_date', 'to_date', 'offer_date',
  'joining_date', 'effective_date', 'attendance_date', 'purchase_date',
  'warranty_expiry', 'last_purchase_date', 'expiry_date', 'assigned_date',
  'due_date', 'transaction_date', 'entry_date', 'expense_date', 'income_date'
])

/**
 * Strips synthetic frontend fields (_docId, _id) and non-existent columns for Supabase PostgreSQL
 */
export function sanitizePayload(record: Record<string, any>, tableName?: string): Record<string, any> {
  if (!record || typeof record !== 'object') return record
  const clean: Record<string, any> = {}
  const knownCols = tableName && TABLE_KNOWN_COLUMNS[tableName] ? new Set(TABLE_KNOWN_COLUMNS[tableName]) : null

  // Special preservation for student_master parent photos, extra contact/health fields, TC & promotion metadata into document_url
  if (
    tableName === 'student_master' &&
    (record.father_photo_url ||
      record.mother_photo_url ||
      record.whatsapp_no ||
      record.city ||
      record.state ||
      record.pincode ||
      record.aadhaar_no ||
      record.transport_mode ||
      record.bus_route ||
      record.doc_link ||
      record.tc_number ||
      record.tc_issue_date ||
      record.promotion_history ||
      (typeof record.document_url === 'string' && record.document_url.trim().startsWith('{')))
  ) {
    let docParsed: Record<string, any> = {}
    const existingDoc = record.document_url
    if (existingDoc && typeof existingDoc === 'string' && existingDoc.trim().startsWith('{')) {
      try {
        docParsed = JSON.parse(existingDoc)
      } catch {}
    } else if (existingDoc && typeof existingDoc === 'string' && existingDoc.trim()) {
      docParsed.file_url = existingDoc.trim()
      docParsed.doc_link = existingDoc.trim()
    }
    if (record.father_photo_url !== undefined) docParsed.father_photo_url = record.father_photo_url || ''
    if (record.mother_photo_url !== undefined) docParsed.mother_photo_url = record.mother_photo_url || ''
    if (record.father_name !== undefined) docParsed.father_name = record.father_name || ''
    if (record.father_mobile !== undefined) docParsed.father_mobile = record.father_mobile || ''
    if (record.mother_name !== undefined) docParsed.mother_name = record.mother_name || ''
    if (record.mother_mobile !== undefined) docParsed.mother_mobile = record.mother_mobile || ''
    if (record.whatsapp_no !== undefined) docParsed.whatsapp_no = record.whatsapp_no || ''
    if (record.city !== undefined) docParsed.city = record.city || ''
    if (record.state !== undefined) docParsed.state = record.state || ''
    if (record.pincode !== undefined) docParsed.pincode = record.pincode || ''
    if (record.aadhaar_no !== undefined) docParsed.aadhaar_no = record.aadhaar_no || ''
    if (record.transport_mode !== undefined) docParsed.transport_mode = record.transport_mode || ''
    if (record.bus_route !== undefined) docParsed.bus_route = record.bus_route || ''
    if (record.doc_link !== undefined) docParsed.doc_link = record.doc_link || ''
    if (record.tc_number !== undefined) docParsed.tc_number = record.tc_number
    if (record.tc_issue_date !== undefined) docParsed.tc_issue_date = record.tc_issue_date
    if (record.tc_leaving_reason !== undefined) docParsed.tc_leaving_reason = record.tc_leaving_reason
    if (record.tc_conduct !== undefined) docParsed.tc_conduct = record.tc_conduct
    if (record.tc_fee_receipt_no !== undefined) docParsed.tc_fee_receipt_no = record.tc_fee_receipt_no
    if (record.tc_fee_amount !== undefined) docParsed.tc_fee_amount = record.tc_fee_amount
    if (record.tc_remarks !== undefined) docParsed.tc_remarks = record.tc_remarks
    if (record.promotion_history !== undefined) docParsed.promotion_history = record.promotion_history
    clean.document_url = JSON.stringify(docParsed)
  }

  // Special preservation for employee_master exit & notice period metadata into document_url
  if (
    tableName === 'employee_master' &&
    (record.resignation_date !== undefined ||
      record.last_working_date !== undefined ||
      record.notice_period_days !== undefined ||
      record.notice_status !== undefined ||
      record.exit_reason !== undefined ||
      record.exit_remarks !== undefined ||
      record.relieving_letter_no !== undefined ||
      record.relieving_issued_date !== undefined ||
      record.clearance !== undefined)
  ) {
    let empDoc: Record<string, any> = {}
    const existingEmpDoc = record.document_url
    if (existingEmpDoc && typeof existingEmpDoc === 'string' && existingEmpDoc.trim().startsWith('{')) {
      try {
        empDoc = JSON.parse(existingEmpDoc)
      } catch {}
    } else if (existingEmpDoc && typeof existingEmpDoc === 'string' && existingEmpDoc.trim()) {
      empDoc.doc_link = existingEmpDoc.trim()
    }
    const prevMeta = empDoc.exit_meta && typeof empDoc.exit_meta === 'object' ? empDoc.exit_meta : {}
    const nextMeta: Record<string, any> = { ...prevMeta }
    if (record.resignation_date !== undefined) nextMeta.resignation_date = record.resignation_date
    if (record.last_working_date !== undefined) nextMeta.last_working_date = record.last_working_date
    if (record.notice_period_days !== undefined) nextMeta.notice_period_days = record.notice_period_days
    if (record.notice_status !== undefined) nextMeta.notice_status = record.notice_status
    if (record.exit_reason !== undefined) nextMeta.exit_reason = record.exit_reason
    if (record.exit_remarks !== undefined) nextMeta.exit_remarks = record.exit_remarks
    if (record.relieving_letter_no !== undefined) nextMeta.relieving_letter_no = record.relieving_letter_no
    if (record.relieving_issued_date !== undefined) nextMeta.relieving_issued_date = record.relieving_issued_date
    if (record.clearance !== undefined) nextMeta.clearance = record.clearance
    empDoc.exit_meta = nextMeta
    clean.document_url = JSON.stringify(empDoc)
  }

  // Special preservation for fees_collection metadata (due_month, fine, previous_due, extra_items, carry_forward, income_category, etc.) packed into remarks
  if (tableName === 'fees_collection') {
    let feeMeta: Record<string, any> = {}
    const existingRemarks = record.remarks
    if (existingRemarks && typeof existingRemarks === 'string' && existingRemarks.trim().startsWith('{')) {
      try {
        feeMeta = JSON.parse(existingRemarks)
      } catch {}
    } else if (existingRemarks && typeof existingRemarks === 'string') {
      feeMeta.notes = existingRemarks
    }
    if (record.notes !== undefined) feeMeta.notes = record.notes
    if (record.receipt_scope !== undefined) feeMeta.receipt_scope = record.receipt_scope
    if (record.income_category !== undefined) feeMeta.income_category = record.income_category
    if (record.received_from !== undefined) feeMeta.received_from = record.received_from
    if (record.due_month !== undefined) feeMeta.due_month = record.due_month
    if (record.fees_amount !== undefined) feeMeta.fees_amount = record.fees_amount
    if (record.fine_amount !== undefined) feeMeta.fine_amount = record.fine_amount
    if (record.fine_waived !== undefined) feeMeta.fine_waived = record.fine_waived
    if (record.principal_approval !== undefined) feeMeta.principal_approval = record.principal_approval
    if (record.waive_approved_by_principal !== undefined) feeMeta.waive_approved_by_principal = record.waive_approved_by_principal
    if (record.fine_waive_reason !== undefined) feeMeta.fine_waive_reason = record.fine_waive_reason
    if (record.approved_by !== undefined) feeMeta.approved_by = record.approved_by
    if (record.section !== undefined) feeMeta.section = record.section
    if (record.roll_no !== undefined) feeMeta.roll_no = record.roll_no
    if (record.previous_due_amount !== undefined) feeMeta.previous_due_amount = record.previous_due_amount
    if (record.previous_due_reason !== undefined) feeMeta.previous_due_reason = record.previous_due_reason
    if (record.settled_receipt_ids !== undefined) feeMeta.settled_receipt_ids = record.settled_receipt_ids
    if (record.extra_items !== undefined) feeMeta.extra_items = record.extra_items
    if (record.extra_charges_total !== undefined) feeMeta.extra_charges_total = record.extra_charges_total
    if (record.carry_forward_amount !== undefined) feeMeta.carry_forward_amount = record.carry_forward_amount
    if (record.total_payable !== undefined) feeMeta.total_payable = record.total_payable
    if (Object.keys(feeMeta).length > 0) {
      clean.remarks = JSON.stringify(feeMeta)
    }
  }

  // Special preservation for expense_master extended metadata (subcategory, academic_year, voucher_no, paid_to, bill_no, attachment_url, recorded_by, notes) packed cleanly into remarks
  if (tableName === 'expense_master') {
    let expMeta: Record<string, any> = {}
    const existingRemarks = record.remarks
    if (existingRemarks && typeof existingRemarks === 'string' && existingRemarks.trim().startsWith('{')) {
      try {
        expMeta = JSON.parse(existingRemarks)
      } catch {}
    } else if (existingRemarks && typeof existingRemarks === 'string' && existingRemarks.trim()) {
      expMeta.notes = existingRemarks.trim()
    }
    if (record.notes !== undefined) expMeta.notes = record.notes || ''
    if (record.expense_subcategory !== undefined) expMeta.expense_subcategory = record.expense_subcategory || ''
    if (record.academic_year !== undefined) expMeta.academic_year = record.academic_year || ''
    if (record.voucher_no !== undefined) expMeta.voucher_no = record.voucher_no || ''
    if (record.paid_to !== undefined) expMeta.paid_to = record.paid_to || ''
    if (record.bill_no !== undefined) expMeta.bill_no = record.bill_no || ''
    if (record.attachment_url !== undefined) expMeta.attachment_url = record.attachment_url || ''
    if (record.recorded_by !== undefined) expMeta.recorded_by = record.recorded_by || ''
    if (Object.keys(expMeta).length > 0) {
      clean.remarks = JSON.stringify(expMeta)
    }
  }

  // Special preservation and normalization for user_master module permissions
  if (tableName === 'user_master') {
    const rawMod = record.allowed_modules !== undefined ? record.allowed_modules : record.active_module
    clean.active_module = normalizeUserModules({ active_module: rawMod })
  }

  // Normalization for leave_balance: user_id, current_pl_balance, last_updated_date
  if (tableName === 'leave_balance') {
    if (record.user_id && !record.emp_id) record.emp_id = record.user_id
    if (record.emp_id && !record.user_id) record.user_id = record.emp_id
    if (record.current_pl_balance !== undefined && record.balance_remaining === undefined) {
      record.balance_remaining = record.current_pl_balance
    }
    if (record.balance_remaining !== undefined && record.current_pl_balance === undefined) {
      record.current_pl_balance = record.balance_remaining
    }
    if (!record.last_updated_date) {
      record.last_updated_date = record.updated_at || new Date().toISOString()
    }
  }

  // Normalization for leave_ledger: user_id, transaction_date, type, amount, balance_after, reference_id
  if (tableName === 'leave_ledger') {
    if (record.user_id && !record.emp_id) record.emp_id = record.user_id
    if (record.emp_id && !record.user_id) record.user_id = record.emp_id
    if (record.transaction_date && !record.entry_date) record.entry_date = record.transaction_date
    if (record.entry_date && !record.transaction_date) record.transaction_date = record.entry_date
    if (!record.type) {
      record.type = Number(record.credit || 0) > 0 ? 'Credit' : 'Debit'
    }
    if (record.amount !== undefined) {
      if (record.type === 'Credit' && record.credit === undefined) record.credit = record.amount
      if (record.type === 'Debit' && record.debit === undefined) record.debit = record.amount
    } else {
      record.amount = Number(record.credit || record.debit || 0)
    }
    if (record.balance_after !== undefined && record.balance === undefined) {
      record.balance = record.balance_after
    }
    if (record.balance !== undefined && record.balance_after === undefined) {
      record.balance_after = record.balance
    }
    if (record.reference_id && !record.reference_no) record.reference_no = record.reference_id
    if (record.reference_no && !record.reference_id) record.reference_id = record.reference_no
  }

  for (const key of Object.keys(record)) {
    if (key === '_docId' || key === '_id') {
      continue
    }
    // Prevent overwriting formatted user_master module permissions
    if (tableName === 'user_master' && (key === 'active_module' || key === 'allowed_modules')) {
      continue
    }
    // If the table has known columns, filter out any column that doesn't exist in PostgreSQL
    if (knownCols && !knownCols.has(key)) {
      continue
    }
    // If key ends with _id or is id: coerce empty strings to null, and strip invalid non-UUID strings so PostgreSQL UUID columns never throw 22P02
    if (key.endsWith('_id') || key === 'id') {
      if (record[key] === '' || record[key] === null || record[key] === undefined) {
        if (key === 'vendor_id' || key === 'student_id' || key === 'emp_id' || key === 'class_id' || key === 'head_id' || key === 'user_id') {
          clean[key] = null
        }
        continue
      }
      if (typeof record[key] === 'string' && !isUUID(record[key])) {
        continue
      }
    }
    // Enforce varchar limits cleanly for expense_master so inserts/updates never fail
    if (tableName === 'expense_master' && typeof record[key] === 'string') {
      const trimmed = record[key].trim()
      if (key === 'expense_category') {
        clean[key] = trimmed ? trimmed.slice(0, 80) : null
        continue
      }
      if (key === 'payment_mode' || key === 'status') {
        clean[key] = trimmed ? trimmed.slice(0, 30) : null
        continue
      }
      if (key === 'vendor_name' || key === 'approved_by') {
        clean[key] = trimmed ? trimmed.slice(0, 200) : null
        continue
      }
    }
    // Do not overwrite document_url if already packed with parent photos
    if (key === 'document_url' && clean.document_url) {
      continue
    }
    // Do not overwrite remarks if already packed with metadata JSON
    if (key === 'remarks' && clean.remarks) {
      continue
    }
    // Convert empty strings on PostgreSQL date columns to null
    if (DATE_COLUMNS.has(key) && typeof record[key] === 'string' && record[key].trim() === '') {
      clean[key] = null
      continue
    }
    // Enforce blood_group varchar(5) constraint safely (e.g. 'Unknown' -> null)
    if (key === 'blood_group') {
      const bg = typeof record[key] === 'string' ? record[key].trim() : ''
      if (!bg || bg.toLowerCase() === 'unknown' || bg.toLowerCase() === 'not specified' || bg.length > 5) {
        clean[key] = null
      } else {
        clean[key] = bg
      }
      continue
    }
    // Enforce student_master varchar limits cleanly so inserts/updates never fail on length
    if (tableName === 'student_master' && typeof record[key] === 'string') {
      const trimmed = record[key].trim()
      if (key === 'academic_year') {
        clean[key] = trimmed ? trimmed.slice(0, 10) : null
        continue
      }
      if (key === 'roll_no') {
        clean[key] = trimmed ? trimmed.slice(0, 20) : null
        continue
      }
      if (key === 'gender') {
        clean[key] = trimmed ? trimmed.slice(0, 10) : null
        continue
      }
      if (
        key === 'mobile_primary' ||
        key === 'father_mobile' ||
        key === 'mother_mobile' ||
        key === 'father_whatsapp' ||
        key === 'mother_whatsapp' ||
        key === 'guardian_mobile' ||
        key === 'emergency_contact_phone' ||
        key === 'doctor_phone'
      ) {
        clean[key] = trimmed ? trimmed.slice(0, 15) : null
        continue
      }
      if (key === 'full_name' || key === 'first_name' || key === 'middle_name' || key === 'last_name') {
        clean[key] = trimmed.slice(0, 80)
        continue
      }
    }
    clean[key] = record[key]
  }
  return clean
}

/**
 * Resilient update that automatically recovers if PostgreSQL reports an unmapped or non-existent column
 */
export async function resilientUpdate(
  tableName: string,
  record: Record<string, any>,
  matchField: string,
  matchValue: any
): Promise<{ data: any; error: any; strippedColumns?: string[] }> {
  let currentRecord = sanitizePayload(record, tableName)
  const strippedColumns: string[] = []

  for (let attempt = 0; attempt < 25; attempt++) {
    const { data, error } = await supabase
      .from(tableName)
      .update(currentRecord)
      .eq(matchField, matchValue)
      .select()

    if (!error) {
      // If 0 rows updated by exact eq, try case-insensitive ilike if matchField is a string column
      if ((!data || data.length === 0) && typeof matchValue === 'string') {
        const { data: ilikeData, error: ilikeErr } = await supabase
          .from(tableName)
          .update(currentRecord)
          .ilike(matchField, matchValue.trim())
          .select()

        if (!ilikeErr && ilikeData && ilikeData.length > 0) {
          return { data: ilikeData, error: null, strippedColumns }
        }
      }
      return { data, error: null, strippedColumns }
    }

    // Match "Could not find the 'xyz' column of 'table' in the schema cache"
    const missingColMatch = error.message.match(/Could not find the '([^']+)' column/i)
    if (missingColMatch && missingColMatch[1]) {
      const badCol = missingColMatch[1]
      if (!strippedColumns.includes(badCol)) strippedColumns.push(badCol)
      console.warn(`[Supabase Resilient Update] Stripping missing column '${badCol}' from ${tableName} and retrying...`)
      const copy = { ...currentRecord }
      delete copy[badCol]
      currentRecord = copy
      continue
    }

    // Match "column table.xyz does not exist" or column "xyz" of relation "..." does not exist
    const colNotExistMatch =
      error.message.match(/column ([^\s.]+\.)?([^\s.]+) does not exist/i) ||
      error.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i)
    if (colNotExistMatch && (colNotExistMatch[2] || colNotExistMatch[1])) {
      const badCol = colNotExistMatch[2] || colNotExistMatch[1]
      if (!strippedColumns.includes(badCol)) strippedColumns.push(badCol)
      console.warn(`[Supabase Resilient Update] Stripping non-existent column '${badCol}' from ${tableName} and retrying...`)
      const copy = { ...currentRecord }
      delete copy[badCol]
      currentRecord = copy
      continue
    }

    // Match array type mismatch (e.g. column is text[] but expression is text)
    if (error.message.includes('type text[]') || error.message.includes('character varying[]')) {
      if (typeof currentRecord.active_module === 'string') {
        try {
          currentRecord.active_module = JSON.parse(currentRecord.active_module)
        } catch {}
      }
      if (typeof currentRecord.allowed_modules === 'string') {
        try {
          currentRecord.allowed_modules = JSON.parse(currentRecord.allowed_modules)
        } catch {}
      }
      continue
    }

    return { data: null, error }
  }

  return { data: null, error: new Error(`Failed to update records in ${tableName} after schema reconciliation.`) }
}

/**
 * Resilient upsert that automatically recovers if PostgreSQL reports an unmapped column in the schema cache
 */
export async function resilientUpsert(
  tableName: string,
  records: Record<string, any>[],
  options?: { onConflict?: string }
): Promise<{ data: any; error: any; strippedColumns?: string[] }> {
  if (!records || records.length === 0) {
    return { data: [], error: null, strippedColumns: [] }
  }

  let currentRecords = records.map((r) => sanitizePayload(r, tableName))
  const strippedColumns: string[] = []
  const effectiveOnConflict =
    options?.onConflict ||
    (tableName === 'student_master' && currentRecords.every((r) => Boolean(r.admission_no) && !r.student_id)
      ? 'admission_no'
      : undefined)

  for (let attempt = 0; attempt < 25; attempt++) {
    const query = effectiveOnConflict
      ? supabase.from(tableName).upsert(currentRecords, { onConflict: effectiveOnConflict }).select()
      : supabase.from(tableName).upsert(currentRecords).select()
    const { data, error } = await query
    if (!error) {
      return { data, error: null, strippedColumns }
    }

    // Match "Could not find the 'xyz' column of 'table' in the schema cache"
    const missingColMatch = error.message.match(/Could not find the '([^']+)' column/i)
    if (missingColMatch && missingColMatch[1]) {
      const badCol = missingColMatch[1]
      if (!strippedColumns.includes(badCol)) strippedColumns.push(badCol)
      console.warn(`[Supabase Resilient] Stripping missing column '${badCol}' from ${tableName} and retrying...`)
      currentRecords = currentRecords.map((r) => {
        const copy = { ...r }
        delete copy[badCol]
        return copy
      })
      continue
    }

    // Match "column table.xyz does not exist"
    const colNotExistMatch = error.message.match(/column ([^\s.]+\.)?([^\s.]+) does not exist/i)
    if (colNotExistMatch && colNotExistMatch[2]) {
      const badCol = colNotExistMatch[2]
      if (!strippedColumns.includes(badCol)) strippedColumns.push(badCol)
      console.warn(`[Supabase Resilient] Stripping non-existent column '${badCol}' from ${tableName} and retrying...`)
      currentRecords = currentRecords.map((r) => {
        const copy = { ...r }
        delete copy[badCol]
        return copy
      })
      continue
    }

    return { data: null, error }
  }

  return { data: null, error: new Error(`Failed to upsert records into ${tableName} after schema reconciliation.`) }
}

/**
 * Fetch all records directly from Supabase (Live Source of Truth)
 */
export async function fetchSupabaseTable<T = any>(tableName: string): Promise<T[]> {
  const cleanTable = String(tableName || '').trim()
  // Purge any stale employee local storage caches to prevent stale data display
  if (typeof window !== 'undefined' && window.localStorage && (cleanTable === 'employee_master' || cleanTable === 'employees')) {
    try {
      localStorage.removeItem('sjes_table_employee_master')
      localStorage.removeItem('sjes_table_employees')
      localStorage.removeItem('sjes_table_staff')
    } catch {}
  }

  try {
    const { data, error } = await supabase.from(cleanTable).select('*')
    if (error) {
      console.error(`Supabase query error for table ${cleanTable}:`, error.message)
      throw new Error(error.message)
    }
    return (data || []) as T[]
  } catch (err: any) {
    console.error(`Fetch failure for table ${cleanTable}:`, err)
    throw err
  }
}

/**
 * Save or update a record directly in Supabase table
 */
export async function saveSupabaseRecord(
  tableName: string,
  rawRecord: Record<string, any>
): Promise<{ success: boolean; data?: any; error?: string; strippedColumns?: string[] }> {
  try {
    // Purge local storage employee cache so stale status is never served
    if (typeof window !== 'undefined' && window.localStorage && (tableName === 'employee_master' || tableName === 'employees')) {
      try {
        localStorage.removeItem('sjes_table_employee_master')
        localStorage.removeItem('sjes_table_employees')
        localStorage.removeItem('sjes_table_staff')
      } catch {}
    }

    // Ensure payload has no synthetic _docId / _id columns that don't exist in Supabase Postgres schema
    const record = sanitizePayload(rawRecord, tableName)

    // Sync employment_status and is_active strictly for employee_master (includes Terminated)
    if (tableName === 'employee_master') {
      const statusStr = String(record.employment_status || 'Active').trim()
      const isInactive = isInactiveOrExitedEmployee({ employment_status: statusStr })
      record.employment_status = statusStr
      record.is_active = !isInactive
    }
    // Sync student_status and is_active strictly for student_master
    if (tableName === 'student_master' && record.student_status !== undefined) {
      const statusStr = String(record.student_status || 'Active').trim()
      const isInactive = isInactiveOrExitedStudent({ student_status: statusStr })
      record.student_status = statusStr
      record.is_active = !isInactive
    }
    const knownCols = TABLE_KNOWN_COLUMNS[tableName]
    if (!knownCols || knownCols.includes('updated_at')) {
      record.updated_at = new Date().toISOString()
    } else {
      delete record.updated_at
    }

    let resError: string | null = null
    let resData: any = null

    // Perform exact update query matching primary keys
    if (tableName === 'user_master') {
      let isSaved = false
      const targetUserId = record.user_id && isUUID(record.user_id) ? record.user_id : null
      const targetUsername = String(record.user_name || '').trim()
      const targetFullName = String(record.user_full_name || '').trim()

      const payloadToUpdate: Record<string, any> = {
        ...record,
      }
      if (targetUserId) {
        payloadToUpdate.user_id = targetUserId
      }

      // Step A: If targetUserId (UUID) is present, update directly by user_id
      if (targetUserId) {
        const { data: upData, error: upError } = await supabase
          .from('user_master')
          .update(payloadToUpdate)
          .eq('user_id', targetUserId)
          .select()

        if (!upError && upData && upData.length > 0) {
          resData = upData[0]
          isSaved = true
        } else if (upError) {
          console.error('Direct user update error by user_id:', upError)
          const updateRes = await resilientUpdate(tableName, payloadToUpdate, 'user_id', targetUserId)
          if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
            resData = updateRes.data[0]
            isSaved = true
          } else if (updateRes.error) {
            resError = updateRes.error.message || upError.message
          }
        }
      }

      // Step B: If not saved yet, look up existing database user to resolve primary key (UUID user_id)
      if (!isSaved) {
        let dbTargetUser: any = null
        try {
          const { data: dbUserRows } = await supabase
            .from('user_master')
            .select('*')
          
          if (dbUserRows && dbUserRows.length > 0) {
            dbTargetUser = dbUserRows.find((u: any) => {
              if (targetUserId && u.user_id === targetUserId) return true
              if (targetUsername && String(u.user_name || '').toLowerCase() === targetUsername.toLowerCase()) return true
              if (targetFullName && String(u.user_full_name || '').toLowerCase() === targetFullName.toLowerCase()) return true
              return false
            })
          }
        } catch (e) {
          console.warn('User lookup before update warning:', e)
        }

        if (dbTargetUser) {
          payloadToUpdate.user_id = dbTargetUser.user_id
          const userKey = dbTargetUser.user_id && isUUID(dbTargetUser.user_id) ? 'user_id' : 'user_name'
          const userVal = userKey === 'user_id' ? dbTargetUser.user_id : dbTargetUser.user_name

          const { data: upData, error: upError } = await supabase
            .from('user_master')
            .update(payloadToUpdate)
            .eq(userKey, userVal)
            .select()

          if (!upError && upData && upData.length > 0) {
            resData = upData[0]
            isSaved = true
          } else {
            const updateRes = await resilientUpdate(tableName, payloadToUpdate, userKey, userVal)
            if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
              resData = updateRes.data[0]
              isSaved = true
            } else if (updateRes.error) {
              resError = updateRes.error.message
            }
          }
        }
      }

      // Step C: If still not saved and targetUsername is present, try ilike match on user_name
      if (!isSaved && targetUsername) {
        const { data: upData, error: upError } = await supabase
          .from('user_master')
          .update(payloadToUpdate)
          .ilike('user_name', targetUsername)
          .select()
        if (!upError && upData && upData.length > 0) {
          resData = upData[0]
          isSaved = true
        } else {
          const updateRes = await resilientUpdate(tableName, payloadToUpdate, 'user_name', targetUsername)
          if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
            resData = updateRes.data[0]
            isSaved = true
          } else if (updateRes.error) {
            resError = updateRes.error.message
          }
        }
      }

      // Step D: If user truly does not exist in the database table yet, perform insert
      if (!isSaved && !resError) {
        const insertPayload = { ...record }
        if (!insertPayload.user_id || !isUUID(insertPayload.user_id)) {
          delete insertPayload.user_id
        }
        const { data: insData, error: insError } = await supabase
          .from(tableName)
          .insert([insertPayload])
          .select()

        if (!insError && insData && insData.length > 0) {
          resData = insData[0]
          isSaved = true
        } else {
          const upsertRes = await resilientUpsert(tableName, [insertPayload])
          if (!upsertRes.error && upsertRes.data && upsertRes.data.length > 0) {
            resData = upsertRes.data[0]
            isSaved = true
          } else if (upsertRes.error) {
            resError = upsertRes.error.message || insError?.message
          }
        }
      }
    } else if (tableName === 'employee_master' && record.emp_code) {
      const updateRes = await resilientUpdate(tableName, record, 'emp_code', record.emp_code)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else resData = upsertRes.data?.[0]
      }
    } else if (tableName === 'employee_master' && record.emp_id && isUUID(record.emp_id)) {
      const updateRes = await resilientUpdate(tableName, record, 'emp_id', record.emp_id)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else resData = upsertRes.data?.[0]
      }
    } else if (tableName === 'salary_increment' && record.increment_id && isUUID(record.increment_id)) {
      const updateRes = await resilientUpdate(tableName, record, 'increment_id', record.increment_id)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else resData = upsertRes.data?.[0]
      }
    } else if (tableName === 'offer_letter' && record.offer_id && isUUID(record.offer_id)) {
      const updateRes = await resilientUpdate(tableName, record, 'offer_id', record.offer_id)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
        if (updateRes.strippedColumns?.length) {
          return { success: true, data: resData, strippedColumns: updateRes.strippedColumns }
        }
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else {
          resData = upsertRes.data?.[0]
          if (upsertRes.strippedColumns?.length) {
            return { success: true, data: resData, strippedColumns: upsertRes.strippedColumns }
          }
        }
      }
    } else if (tableName === 'student_master' && (record.admission_no || (record.student_id && isUUID(record.student_id)))) {
      let updatedRow: any = null
      let updateErr: any = null

      if (record.student_id && isUUID(record.student_id)) {
        const updateById = await resilientUpdate(tableName, record, 'student_id', record.student_id)
        if (updateById.error) {
          updateErr = updateById.error
        } else if (updateById.data && updateById.data.length > 0) {
          updatedRow = updateById.data[0]
        }
      }

      if (!updatedRow && !updateErr && record.admission_no) {
        const updateByAdm = await resilientUpdate(tableName, record, 'admission_no', record.admission_no)
        if (updateByAdm.error) {
          updateErr = updateByAdm.error
        } else if (updateByAdm.data && updateByAdm.data.length > 0) {
          updatedRow = updateByAdm.data[0]
        }
      }

      if (updatedRow) {
        resData = updatedRow
      } else if (updateErr) {
        resError = updateErr.message || String(updateErr)
      } else {
        const upsertRes = await resilientUpsert(tableName, [record], { onConflict: 'admission_no' })
        if (upsertRes.error) {
          resError = upsertRes.error.message
        } else if (upsertRes.data && upsertRes.data.length > 0) {
          resData = upsertRes.data[0]
        } else {
          resError = 'Database did not return the saved student record (check RLS/permissions).'
        }
      }
    } else if (tableName === 'fees_collection' && record.fee_id && isUUID(record.fee_id)) {
      const updateRes = await resilientUpdate(tableName, record, 'fee_id', record.fee_id)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else resData = upsertRes.data?.[0]
      }
    } else if (record.id && isUUID(record.id)) {
      const updateRes = await resilientUpdate(tableName, record, 'id', record.id)
      if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
        resData = updateRes.data[0]
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else resData = upsertRes.data?.[0]
      }
    } else {
      const pkByTable: Record<string, string> = {
        expense_master: 'expense_id',
        income_master: 'income_id',
        asset_master: 'asset_id',
        inventory_master: 'item_id',
        department_master: 'department_id',
        class_master: 'class_id',
        subject_master: 'subject_id',
        vendor_master: 'vendor_id',
        fees_structure: 'fee_struct_id',
        income_head_master: 'head_id',
        leave_application: 'leave_app_id',
        leave_balance: 'balance_id',
        leave_ledger: 'ledger_id',
        warning_letter: 'letter_id',
        salary_slip: 'slip_id',
        assignments_master: 'assignment_id',
        notice_automation: 'notice_id',
        employee_document: 'doc_id',
        teacher_idcard: 'card_id',
        student_idcard: 'card_id',
        escort_card: 'card_id',
      }
      const pkCol = pkByTable[tableName]
      if (pkCol && record[pkCol] && isUUID(record[pkCol])) {
        const updateRes = await resilientUpdate(tableName, record, pkCol, record[pkCol])
        if (!updateRes.error && updateRes.data && updateRes.data.length > 0) {
          resData = updateRes.data[0]
          if (updateRes.strippedColumns?.length) {
            return { success: true, data: resData, strippedColumns: updateRes.strippedColumns }
          }
        } else {
          const upsertRes = await resilientUpsert(tableName, [record])
          if (upsertRes.error) resError = upsertRes.error.message
          else {
            resData = upsertRes.data?.[0]
            if (upsertRes.strippedColumns?.length) {
              return { success: true, data: resData, strippedColumns: upsertRes.strippedColumns }
            }
          }
        }
      } else {
        const upsertRes = await resilientUpsert(tableName, [record])
        if (upsertRes.error) resError = upsertRes.error.message
        else {
          resData = upsertRes.data?.[0]
          if (upsertRes.strippedColumns?.length) {
            return { success: true, data: resData, strippedColumns: upsertRes.strippedColumns }
          }
        }
      }
    }

    if (resError) {
      console.error(`Supabase update error on table ${tableName}:`, resError)
      return { success: false, error: resError }
    }

    return { success: true, data: resData }
  } catch (err: any) {
    console.error(`Exception saving to Supabase table ${tableName}:`, err)
    return { success: false, error: err?.message || 'Database error occurred' }
  }
}

/**
 * Delete a record from Supabase and purge from all local caches
 */
export async function deleteSupabaseRecord(
  tableName: string,
  matchField: string,
  matchValue: any
): Promise<{ success: boolean; deleted?: boolean; error?: string }> {
  try {
    const valStr = String(matchValue || '').trim()
    if (!valStr) return { success: true, deleted: false }

    // Order candidate columns smartly: avoid UUID cast failures when value isn't a UUID
    const allCandidateFields = [
      matchField,
      'balance_id',
      'ledger_id',
      'leave_app_id',
      'slip_id',
      'fee_id',
      'fee_struct_id',
      'head_id',
      'income_id',
      'expense_id',
      'asset_id',
      'item_id',
      'letter_id',
      'offer_id',
      'card_id',
      'attendance_id',
      'doc_id',
      'increment_id',
      'notice_id',
      'assignment_id',
      'log_id',
      'user_id',
      'admission_no',
      'student_id',
      'emp_code',
      'emp_id',
      'department_code',
      'department_id',
      'class_id',
      'subject_id',
      'vendor_code',
      'vendor_id',
      'head_code',
      'id',
      'code'
    ].filter(
      (v, i, a) => v && v !== '_docId' && a.indexOf(v) === i
    )

    const isValUuid = isUUID(valStr)
    const deleteFields = isValUuid
      ? allCandidateFields
      : [
          ...allCandidateFields.filter((f) => f === matchField || (!f.endsWith('_id') && f !== 'id')),
          ...allCandidateFields.filter((f) => f !== matchField && (f.endsWith('_id') || f === 'id')),
        ]

    let deletedAny = false
    let constraintOrRlsError: string | undefined
    let tableMissing = false

    for (const field of deleteFields) {
      try {
        const { data, error } = await supabase
          .from(tableName)
          .delete()
          .eq(field, matchValue)
          .select()

        if (!error && data && data.length > 0) {
          deletedAny = true
          break
        }
        if (error) {
          if (/Could not find the table|relation .* does not exist|schema cache/i.test(error.message) || error.code === 'PGRST205' || error.code === '42P01') {
            tableMissing = true
            break
          }
          if (
            !/column .* does not exist|Could not find the .* column|invalid input syntax for type uuid/i.test(
              error.message
            )
          ) {
            constraintOrRlsError = error.message
            // Stop immediately on FK or RLS errors instead of masking them with later column tries
            if (/foreign key|violates|row-level security|permission denied/i.test(error.message)) {
              break
            }
          }
        }
      } catch {
        // try next
      }
    }

    if (!deletedAny && constraintOrRlsError) {
      return { success: false, deleted: false, error: constraintOrRlsError }
    }

    if (!deletedAny && !tableMissing) {
      // Check across candidate fields if the row is still present in Supabase (e.g. RLS silently blocked DELETE)
      const allCheckFields = [
        matchField !== '_docId' ? matchField : '',
        'emp_id',
        'emp_code',
        'student_id',
        'admission_no',
        'vendor_id',
        'vendor_code',
        'department_id',
        'department_code',
        'class_id',
        'subject_id',
        'head_id',
        'head_code',
        'increment_id',
        'fee_id',
        'fee_struct_id',
        'expense_id',
        'income_id',
        'leave_app_id',
        'balance_id',
        'ledger_id',
        'slip_id',
        'letter_id',
        'offer_id',
        'card_id',
        'attendance_id',
        'doc_id',
        'asset_id',
        'item_id',
        'notice_id',
        'assignment_id',
        'log_id',
        'user_id',
        'id',
        'code',
      ].filter((v, i, a) => v && a.indexOf(v) === i)

      const checkFields = isValUuid
        ? allCheckFields
        : allCheckFields.filter((f) => f === matchField || (!f.endsWith('_id') && f !== 'id'))

      for (const cf of checkFields) {
        try {
          const { data: stillThere, error: selErr } = await supabase
            .from(tableName)
            .select('*')
            .eq(cf, matchValue)
            .limit(1)
          if (!selErr && stillThere && stillThere.length > 0) {
            return {
              success: false,
              deleted: false,
              error: `Delete blocked by Supabase RLS policy on "${tableName}". Run the DELETE policy in Supabase SQL Editor.`,
            }
          }
        } catch {
          // try next check column
        }
      }
    }

    // Purge from all local caches ONLY after Supabase confirmed deletion or confirmed row isn't blocked
    const cacheKeys = [
      `sjes_table_${tableName}`,
      tableName === 'student_master' ? 'sjes_table_students' : null,
      tableName === 'employee_master' ? 'sjes_table_employees' : null,
      tableName === 'employee_master' ? 'sjes_table_staff' : null,
      tableName === 'department_master' ? 'sjes_department_master' : null,
    ].filter(Boolean) as string[]

    if (typeof window !== 'undefined' && window.localStorage) {
      for (const cacheKey of cacheKeys) {
        try {
          const cachedStr = localStorage.getItem(cacheKey)
          if (cachedStr) {
            const list: any[] = JSON.parse(cachedStr)
            const filtered = list.filter((item) => {
              const itemVals = [
                item._docId,
                item.id,
                item.student_id,
                item.admission_no,
                item.emp_id,
                item.emp_code,
                item.user_id,
                item.balance_id,
                item.ledger_id,
                item.leave_app_id,
                item.department_id,
                item.department_code,
                item.vendor_id,
                item.vendor_code,
                item.class_id,
                item.subject_id,
                item.asset_id,
                item.item_id,
                item.fee_id,
                item.fee_struct_id,
                item.head_id,
                item.head_code,
                item.notice_id,
                item.assignment_id,
                item.expense_id,
                item.income_id,
                item.slip_id,
                item.letter_id,
                item.offer_id,
                item.card_id,
                item.attendance_id,
                item.doc_id,
                item.increment_id,
                item.log_id,
                item.code,
                item[matchField],
              ].map((v) => String(v || '').trim())

              return !itemVals.includes(valStr)
            })
            localStorage.setItem(cacheKey, JSON.stringify(filtered))
          }
        } catch {
          // ignore
        }
      }
    }

    return { success: true, deleted: deletedAny }
  } catch (err: any) {
    return { success: false, deleted: false, error: err?.message || 'Delete failed' }
  }
}

/**
 * Record an activity log entry in userlog_master table in Supabase
 */
export async function logActivity(params: {
  username?: string
  action: string
  module: string
  status?: 'success' | 'failed' | 'warning' | 'info'
  errorMessage?: string
}) {
  try {
    const username = params.username || 'Administrator'
    const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7)
    const logData = {
      log_id: logId,
      username,
      action: params.action,
      module: params.module,
      status: params.status || 'success',
      error_message: params.errorMessage || null,
      timestamp: new Date().toISOString(),
      date: new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })
    }

    await saveDocument('userlog_master', 'log_id', logData)
  } catch (err) {
    console.warn('Failed to record activity log:', err)
  }
}

/**
 * Compresses and uploads image or document to Supabase or Data URL fallback
 */
export async function uploadToSupabaseStorage(
  file: File,
  filename: string,
  bucketFolder: string = 'app_uploads'
): Promise<string> {
  const readFileAsDataUrl = (): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (file.type.startsWith('image/')) {
        const reader = new FileReader()
        reader.onload = (e) => {
          const img = new Image()
          img.onload = () => {
            const maxWidth = 900
            const maxHeight = 900
            let { width, height } = img
            if (width > maxWidth || height > maxHeight) {
              if (width > height) {
                height = Math.round((height * maxWidth) / width)
                width = maxWidth
              } else {
                width = Math.round((width * maxHeight) / height)
                height = maxHeight
              }
            }
            const canvas = document.createElement('canvas')
            canvas.width = width
            canvas.height = height
            const ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height)
              resolve(canvas.toDataURL('image/jpeg', 0.85))
              return
            }
            resolve(e.target?.result as string)
          }
          img.onerror = () => resolve(e.target?.result as string)
          img.src = e.target?.result as string
        }
        reader.onerror = reject
        reader.readAsDataURL(file)
      } else {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = reject
        reader.readAsDataURL(file)
      }
    })
  }

  try {
    const cleanPath = `${bucketFolder}/${Date.now()}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`
    const { data, error } = await supabase.storage.from('uploads').upload(cleanPath, file, {
      cacheControl: '3600',
      upsert: true
    })

    if (!error && data?.path) {
      const { data: publicUrlData } = supabase.storage.from('uploads').getPublicUrl(data.path)
      if (publicUrlData?.publicUrl) {
        return publicUrlData.publicUrl
      }
    }
  } catch (err) {
    console.warn('Storage upload notice, returning optimized local Data URL:', err)
  }

  return await readFileAsDataUrl()
}

export const uploadToFirebaseStorage = uploadToSupabaseStorage

/**
 * Fetch all documents from a Supabase collection/table with local caching fallback
 */
export async function fetchCollectionData<T = any>(collectionName: string): Promise<T[]> {
  const unpackRow = (row: any) => {
    if (!row) return row
    if (collectionName === 'student_master') {
      if (row.document_url && typeof row.document_url === 'string' && row.document_url.trim().startsWith('{')) {
        try {
          const doc = JSON.parse(row.document_url)
          if (!row.father_photo_url && (doc.father_photo_url || doc.fatherPhotoUrl)) {
            row.father_photo_url = doc.father_photo_url || doc.fatherPhotoUrl
          }
          if (!row.mother_photo_url && (doc.mother_photo_url || doc.motherPhotoUrl)) {
            row.mother_photo_url = doc.mother_photo_url || doc.motherPhotoUrl
          }
          if (doc.father_name !== undefined && !row.father_name) row.father_name = doc.father_name
          if (doc.father_mobile !== undefined && !row.father_mobile) row.father_mobile = doc.father_mobile
          if (doc.mother_name !== undefined && !row.mother_name) row.mother_name = doc.mother_name
          if (doc.mother_mobile !== undefined && !row.mother_mobile) row.mother_mobile = doc.mother_mobile
          if (doc.whatsapp_no !== undefined && !row.whatsapp_no) row.whatsapp_no = doc.whatsapp_no
          if (doc.city !== undefined && !row.city) row.city = doc.city
          if (doc.state !== undefined && !row.state) row.state = doc.state
          if (doc.pincode !== undefined && !row.pincode) row.pincode = doc.pincode
          if (doc.aadhaar_no !== undefined && !row.aadhaar_no) row.aadhaar_no = doc.aadhaar_no
          if (doc.transport_mode !== undefined && !row.transport_mode) row.transport_mode = doc.transport_mode
          if (doc.bus_route !== undefined && !row.bus_route) row.bus_route = doc.bus_route
          if (doc.doc_link !== undefined && !row.doc_link) row.doc_link = doc.doc_link
          if (doc.tc_number !== undefined && !row.tc_number) row.tc_number = doc.tc_number
          if (doc.tc_issue_date !== undefined && !row.tc_issue_date) row.tc_issue_date = doc.tc_issue_date
          if (doc.tc_leaving_reason !== undefined && !row.tc_leaving_reason) row.tc_leaving_reason = doc.tc_leaving_reason
          if (doc.tc_conduct !== undefined && !row.tc_conduct) row.tc_conduct = doc.tc_conduct
          if (doc.tc_fee_receipt_no !== undefined && !row.tc_fee_receipt_no) row.tc_fee_receipt_no = doc.tc_fee_receipt_no
          if (doc.tc_fee_amount !== undefined && row.tc_fee_amount === undefined) row.tc_fee_amount = doc.tc_fee_amount
          if (doc.tc_remarks !== undefined && !row.tc_remarks) row.tc_remarks = doc.tc_remarks
          if (doc.promotion_history !== undefined && !row.promotion_history) row.promotion_history = doc.promotion_history
        } catch {}
      }
    }
    if (collectionName === 'employee_master') {
      if (row.document_url && typeof row.document_url === 'string' && row.document_url.trim().startsWith('{')) {
        try {
          const doc = JSON.parse(row.document_url)
          const meta = doc.exit_meta && typeof doc.exit_meta === 'object' ? doc.exit_meta : doc
          if (meta.resignation_date !== undefined && !row.resignation_date) row.resignation_date = meta.resignation_date
          if (meta.last_working_date !== undefined && !row.last_working_date) row.last_working_date = meta.last_working_date
          if (meta.notice_period_days !== undefined && row.notice_period_days === undefined) row.notice_period_days = meta.notice_period_days
          if (meta.notice_status !== undefined && !row.notice_status) row.notice_status = meta.notice_status
          if (meta.exit_reason !== undefined && !row.exit_reason) row.exit_reason = meta.exit_reason
          if (meta.exit_remarks !== undefined && !row.exit_remarks) row.exit_remarks = meta.exit_remarks
          if (meta.relieving_letter_no !== undefined && !row.relieving_letter_no) row.relieving_letter_no = meta.relieving_letter_no
          if (meta.relieving_issued_date !== undefined && !row.relieving_issued_date) row.relieving_issued_date = meta.relieving_issued_date
          if (meta.clearance !== undefined && !row.clearance) row.clearance = meta.clearance
          if (doc.doc_link !== undefined && !row.doc_link) row.doc_link = doc.doc_link
        } catch {}
      }
    }
    if (collectionName === 'fees_collection') {
      if (row.remarks && typeof row.remarks === 'string' && row.remarks.trim().startsWith('{')) {
        try {
          const meta = JSON.parse(row.remarks)
          if (meta.receipt_scope !== undefined && !row.receipt_scope) row.receipt_scope = meta.receipt_scope
          if (meta.income_category !== undefined && !row.income_category) row.income_category = meta.income_category
          if (meta.received_from !== undefined && !row.received_from) row.received_from = meta.received_from
          if (meta.due_month !== undefined && !row.due_month) row.due_month = meta.due_month
          if (meta.fees_amount !== undefined && row.fees_amount === undefined) row.fees_amount = meta.fees_amount
          if (meta.fine_amount !== undefined && row.fine_amount === undefined) row.fine_amount = meta.fine_amount
          if (meta.fine_waived !== undefined && row.fine_waived === undefined) row.fine_waived = meta.fine_waived
          if (meta.principal_approval !== undefined && !row.principal_approval) row.principal_approval = meta.principal_approval
          if (meta.waive_approved_by_principal !== undefined && row.waive_approved_by_principal === undefined) row.waive_approved_by_principal = meta.waive_approved_by_principal
          if (meta.fine_waive_reason !== undefined && !row.fine_waive_reason) row.fine_waive_reason = meta.fine_waive_reason
          if (meta.approved_by !== undefined && !row.approved_by) row.approved_by = meta.approved_by
          if (meta.section !== undefined && !row.section) row.section = meta.section
          if (meta.roll_no !== undefined && !row.roll_no) row.roll_no = meta.roll_no
          if (meta.previous_due_amount !== undefined && row.previous_due_amount === undefined) row.previous_due_amount = meta.previous_due_amount
          if (meta.previous_due_reason !== undefined && !row.previous_due_reason) row.previous_due_reason = meta.previous_due_reason
          if (meta.settled_receipt_ids !== undefined && !row.settled_receipt_ids) row.settled_receipt_ids = meta.settled_receipt_ids
          if (meta.extra_items !== undefined && !row.extra_items) row.extra_items = meta.extra_items
          if (meta.extra_charges_total !== undefined && row.extra_charges_total === undefined) row.extra_charges_total = meta.extra_charges_total
          if (meta.carry_forward_amount !== undefined && row.carry_forward_amount === undefined) row.carry_forward_amount = meta.carry_forward_amount
          if (meta.total_payable !== undefined && row.total_payable === undefined) row.total_payable = meta.total_payable
          if (meta.notes !== undefined && row.notes === undefined) row.notes = meta.notes
        } catch {}
      }
      if (!row.income_category) {
        row.income_category = 'Fee Income'
      }
    }
    if (collectionName === 'expense_master') {
      if (row.remarks && typeof row.remarks === 'string' && row.remarks.trim().startsWith('{')) {
        try {
          const meta = JSON.parse(row.remarks)
          if (meta.expense_subcategory !== undefined && !row.expense_subcategory) row.expense_subcategory = meta.expense_subcategory
          if (meta.academic_year !== undefined && !row.academic_year) row.academic_year = meta.academic_year
          if (meta.voucher_no !== undefined && !row.voucher_no) row.voucher_no = meta.voucher_no
          if (meta.paid_to !== undefined && !row.paid_to) row.paid_to = meta.paid_to
          if (meta.bill_no !== undefined && !row.bill_no) row.bill_no = meta.bill_no
          if (meta.attachment_url !== undefined && !row.attachment_url) row.attachment_url = meta.attachment_url
          if (meta.recorded_by !== undefined && !row.recorded_by) row.recorded_by = meta.recorded_by
          if (meta.notes !== undefined && row.notes === undefined) row.notes = meta.notes
        } catch {}
      }
      if (!row.expense_category) {
        row.expense_category = 'Miscellaneous & Contingency'
      }
    }
    if (collectionName === 'user_master') {
      const parsedMods = normalizeUserModules(row)
      row.allowed_modules = parsedMods
      row.active_module = parsedMods
    }
    if (collectionName === 'leave_balance') {
      if (!row.user_id && row.emp_id) row.user_id = row.emp_id
      if (row.current_pl_balance === undefined && row.balance_remaining !== undefined) row.current_pl_balance = row.balance_remaining
      if (!row.last_updated_date) row.last_updated_date = row.updated_at || row.created_at || new Date().toISOString()
      if (row.balance_remaining === undefined && row.current_pl_balance !== undefined) row.balance_remaining = row.current_pl_balance
      if (!row.emp_id && row.user_id) row.emp_id = row.user_id
    }
    if (collectionName === 'leave_ledger') {
      if (!row.user_id && row.emp_id) row.user_id = row.emp_id
      if (!row.emp_id && row.user_id) row.emp_id = row.user_id
      if (!row.transaction_date && row.entry_date) row.transaction_date = row.entry_date
      if (!row.entry_date && row.transaction_date) row.entry_date = row.transaction_date
      if (!row.type) {
        if (row.credit && Number(row.credit) > 0) row.type = 'Credit'
        else if (row.debit && Number(row.debit) > 0) row.type = 'Debit'
        else row.type = 'Credit'
      }
      if (row.amount === undefined) {
        row.amount = Number(row.credit || row.debit || 0)
      }
      if (row.balance_after === undefined && row.balance !== undefined) {
        row.balance_after = row.balance
      }
      if (row.balance === undefined && row.balance_after !== undefined) {
        row.balance = row.balance_after
      }
      if (!row.reference_id && row.reference_no) {
        row.reference_id = row.reference_no
      }
      if (!row.reference_no && row.reference_id) {
        row.reference_no = row.reference_id
      }
    }
    if (collectionName === 'offer_letter') {
      const refDateStr = String(row.offer_date || row.joining_date || '')
      const dt = refDateStr && /^\d{4}-\d{2}-\d{2}/.test(refDateStr)
        ? new Date(`${refDateStr.slice(0, 10)}T00:00:00`)
        : new Date()
      const validDt = isNaN(dt.getTime()) ? new Date() : dt
      if (!row.offer_type) row.offer_type = 'Offer'
      if (!row.offer_month) row.offer_month = validDt.toLocaleString('en-US', { month: 'long' })
      if (!row.offer_year) row.offer_year = validDt.getFullYear()
      if ((row.yearly_amount === undefined || row.yearly_amount === null) && Number(row.basic_salary || 0) > 0) {
        row.yearly_amount = Math.round(Number(row.basic_salary) * 12)
      }
      if (!row.reporting_to) row.reporting_to = 'MANDABI GANGULY (PRINCIPAL)'
      if (!row.issued_by || /cordinator|coordinator|\btic\b/i.test(String(row.issued_by))) {
        row.issued_by = 'Principal'
      }
      if (!row.whatsapp_status) row.whatsapp_status = 'Pending'
    }
    return row
  }

  try {
    const supaData = await fetchSupabaseTable<T>(collectionName)
    if (supaData && Array.isArray(supaData)) {
      const unpacked = supaData.map(unpackRow) as T[]
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          localStorage.setItem(`sjes_table_${collectionName}`, JSON.stringify(unpacked))
        } catch {}
      }
      return unpacked
    }
  } catch (err) {
    console.warn(`Supabase fetch error for ${collectionName}:`, err)
  }

  let cachedResults: T[] = []
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const keysToCheck = [
        `sjes_table_${collectionName}`,
        collectionName === 'employee_master' ? 'sjes_table_employees' : null,
        collectionName === 'employee_master' ? 'sjes_table_staff' : null,
        collectionName === 'student_master' ? 'sjes_table_students' : null,
        collectionName === 'department_master' ? 'sjes_department_master' : null,
      ].filter(Boolean) as string[]

      for (const k of keysToCheck) {
        const cached = localStorage.getItem(k)
        if (cached) {
          const parsed = JSON.parse(cached)
          if (Array.isArray(parsed)) {
            cachedResults = parsed.map(unpackRow) as T[]
            break
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return cachedResults
}

/**
 * Checks if a table exists and is accessible in the live Supabase database
 */
export async function checkSupabaseTableStatus(tableName: string): Promise<{ exists: boolean; message?: string }> {
  try {
    const { error } = await supabase.from(tableName).select('*').limit(1)
    if (error) {
      if (error.code === 'PGRST205' || error.message?.includes('does not exist') || error.code === '42P01') {
        return { exists: false, message: `Table "${tableName}" does not exist in Supabase database.` }
      }
      return { exists: false, message: error.message }
    }
    return { exists: true }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Error checking table'
    return { exists: false, message: msg }
  }
}

export const SUPABASE_FEES_STRUCTURE_SQL = `-- Run this in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new

CREATE TABLE IF NOT EXISTS public.fees_structure (
    fee_struct_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id UUID REFERENCES public.class_master(class_id) ON DELETE SET NULL,
    class_name VARCHAR(50) NOT NULL,
    fee_type VARCHAR(100) NOT NULL DEFAULT 'Monthly Tuition Fee',
    amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    frequency VARCHAR(50) DEFAULT 'Monthly',
    due_day INT DEFAULT 10,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    description TEXT,
    remarks TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.fees_structure ENABLE ROW LEVEL SECURITY;

DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'fees_structure' AND policyname = 'Allow all access to fees_structure'
    ) THEN
        CREATE POLICY "Allow all access to fees_structure" ON public.fees_structure
            FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $$;

ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES public.class_master(class_id) ON DELETE SET NULL;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS due_month VARCHAR(50);
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS fees_amount NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS fine_amount NUMERIC(12, 2) DEFAULT 0.00;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS fine_waived BOOLEAN DEFAULT FALSE;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS waive_approved_by_principal BOOLEAN DEFAULT FALSE;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS fine_waive_reason TEXT;
ALTER TABLE public.fees_collection ADD COLUMN IF NOT EXISTS approved_by VARCHAR(100);

-- Insert authoritative initial school fee structure
INSERT INTO public.fees_structure (class_name, fee_type, amount, frequency, due_day, academic_year, remarks)
SELECT c.class_name, 'Monthly Tuition Fee', c.amount, 'Monthly', 10, '2026-27', c.class_name || ' Monthly Tuition Fee'
FROM (
    VALUES 
        ('PG', 800.00),
        ('NURSERY', 900.00),
        ('LKG', 1000.00),
        ('UKG', 1000.00),
        ('CLASS I', 1200.00),
        ('CLASS II', 1200.00),
        ('CLASS III', 1300.00),
        ('CLASS IV', 1300.00),
        ('CLASS V', 1400.00),
        ('CLASS VI', 1500.00),
        ('CLASS VII', 1500.00),
        ('CLASS VIII', 1600.00),
        ('CLASS IX', 1800.00),
        ('CLASS X', 2000.00)
) AS c(class_name, amount)
WHERE NOT EXISTS (SELECT 1 FROM public.fees_structure);
`;

export const SUPABASE_LEAVE_MIGRATION_SQL = `-- Run this in Supabase Dashboard -> SQL Editor:
-- https://supabase.com/dashboard/project/dbliogptcikqyzkbqnus/sql/new

-- ============================================================================
-- 1. TABLE: leave_balance
-- Columns: user_id, current_pl_balance, last_updated_date (+ primary keys & meta)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leave_balance (
    balance_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    emp_id UUID,
    employee_name VARCHAR(150),
    current_pl_balance NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    balance_remaining NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    last_updated_date TIMESTAMPTZ DEFAULT NOW(),
    total_entitled NUMERIC(5, 2) DEFAULT 0.00,
    total_taken NUMERIC(5, 2) DEFAULT 0.00,
    total_pending NUMERIC(5, 2) DEFAULT 0.00,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    leave_type VARCHAR(50) DEFAULT 'PL',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure user_id, current_pl_balance, and last_updated_date exist
ALTER TABLE public.leave_balance ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.leave_balance ADD COLUMN IF NOT EXISTS current_pl_balance NUMERIC(5, 2) DEFAULT 0.00;
ALTER TABLE public.leave_balance ADD COLUMN IF NOT EXISTS last_updated_date TIMESTAMPTZ DEFAULT NOW();

-- Synchronize existing leave_balance values into user_id and current_pl_balance
UPDATE public.leave_balance
SET 
    user_id = COALESCE(user_id, emp_id),
    current_pl_balance = COALESCE(current_pl_balance, balance_remaining, 0.00),
    last_updated_date = COALESCE(last_updated_date, updated_at, NOW())
WHERE user_id IS NULL OR current_pl_balance = 0.00;

ALTER TABLE public.leave_balance ENABLE ROW LEVEL SECURITY;

DO $ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'leave_balance' AND policyname = 'Allow all access to leave_balance'
    ) THEN
        CREATE POLICY "Allow all access to leave_balance" ON public.leave_balance
            FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $;

-- ============================================================================
-- 2. TABLE: leave_ledger
-- Columns: user_id, transaction_date, type (Credit/Debit), amount, balance_after, reference_id
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.leave_ledger (
    ledger_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    emp_id UUID,
    employee_name VARCHAR(150),
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    entry_date DATE DEFAULT CURRENT_DATE,
    type VARCHAR(50) NOT NULL CHECK (type IN ('Credit', 'Debit', 'Credit/Debit', 'Monthly PL Credit', 'PL Leave Approved', 'Opening PL Balance', 'PL Adjustment')),
    transaction_type VARCHAR(100),
    amount NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    credit NUMERIC(5, 2) DEFAULT 0.00,
    debit NUMERIC(5, 2) DEFAULT 0.00,
    balance_after NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
    balance NUMERIC(5, 2) DEFAULT 0.00,
    reference_id VARCHAR(100),
    reference_no VARCHAR(100),
    remarks TEXT,
    academic_year VARCHAR(20) DEFAULT '2026-27',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS user_id UUID;
ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS transaction_date DATE DEFAULT CURRENT_DATE;
ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS type VARCHAR(50);
ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS amount NUMERIC(5, 2) DEFAULT 0.00;
ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS balance_after NUMERIC(5, 2) DEFAULT 0.00;
ALTER TABLE public.leave_ledger ADD COLUMN IF NOT EXISTS reference_id VARCHAR(100);

ALTER TABLE public.leave_ledger ENABLE ROW LEVEL SECURITY;

DO $ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE tablename = 'leave_ledger' AND policyname = 'Allow all access to leave_ledger'
    ) THEN
        CREATE POLICY "Allow all access to leave_ledger" ON public.leave_ledger
            FOR ALL USING (true) WITH CHECK (true);
    END IF;
END $;
`;

export const SUPABASE_LEAVE_LEDGER_SQL = SUPABASE_LEAVE_MIGRATION_SQL;

export const DEFAULT_FEE_STRUCTURES = [
  { fee_struct_id: 'fs_pg_tuition', class_name: 'PG', fee_type: 'Monthly Tuition Fee', amount: 800, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Playgroup monthly tuition' },
  { fee_struct_id: 'fs_nur_tuition', class_name: 'NURSERY', fee_type: 'Monthly Tuition Fee', amount: 900, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Nursery monthly tuition' },
  { fee_struct_id: 'fs_lkg_tuition', class_name: 'LKG', fee_type: 'Monthly Tuition Fee', amount: 1000, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'LKG monthly tuition' },
  { fee_struct_id: 'fs_ukg_tuition', class_name: 'UKG', fee_type: 'Monthly Tuition Fee', amount: 1000, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'UKG monthly tuition' },
  { fee_struct_id: 'fs_c1_tuition', class_name: 'CLASS I', fee_type: 'Monthly Tuition Fee', amount: 1200, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Primary Class I tuition' },
  { fee_struct_id: 'fs_c2_tuition', class_name: 'CLASS II', fee_type: 'Monthly Tuition Fee', amount: 1200, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Primary Class II tuition' },
  { fee_struct_id: 'fs_c3_tuition', class_name: 'CLASS III', fee_type: 'Monthly Tuition Fee', amount: 1300, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Class III tuition' },
  { fee_struct_id: 'fs_c4_tuition', class_name: 'CLASS IV', fee_type: 'Monthly Tuition Fee', amount: 1300, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Class IV tuition' },
  { fee_struct_id: 'fs_c5_tuition', class_name: 'CLASS V', fee_type: 'Monthly Tuition Fee', amount: 1400, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Class V tuition' },
  { fee_struct_id: 'fs_c6_tuition', class_name: 'CLASS VI', fee_type: 'Monthly Tuition Fee', amount: 1500, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Middle School Class VI tuition' },
  { fee_struct_id: 'fs_c7_tuition', class_name: 'CLASS VII', fee_type: 'Monthly Tuition Fee', amount: 1500, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Middle School Class VII tuition' },
  { fee_struct_id: 'fs_c8_tuition', class_name: 'CLASS VIII', fee_type: 'Monthly Tuition Fee', amount: 1600, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Middle School Class VIII tuition' },
  { fee_struct_id: 'fs_c9_tuition', class_name: 'CLASS IX', fee_type: 'Monthly Tuition Fee', amount: 1800, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Secondary Class IX tuition' },
  { fee_struct_id: 'fs_c10_tuition', class_name: 'CLASS X', fee_type: 'Monthly Tuition Fee', amount: 2000, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Board Exam Class X tuition' },
  { fee_struct_id: 'fs_all_adm', class_name: 'UKG', fee_type: 'Admission Fee', amount: 5000, frequency: 'One-Time', due_day: 10, academic_year: '2026-27', remarks: 'One-time admission charge' },
  { fee_struct_id: 'fs_all_ann', class_name: 'UKG', fee_type: 'Annual / Session Fee', amount: 2500, frequency: 'Annually', due_day: 10, academic_year: '2026-27', remarks: 'Annual development & session charge' },
  { fee_struct_id: 'fs_all_exam', class_name: 'UKG', fee_type: 'Examination Fee', amount: 600, frequency: 'Half-Yearly', due_day: 10, academic_year: '2026-27', remarks: 'Exam fee per term' },
  { fee_struct_id: 'fs_all_comp', class_name: 'UKG', fee_type: 'Computer / Smart Class Fee', amount: 300, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'Smart class & computer lab' },
  { fee_struct_id: 'fs_all_trans', class_name: 'UKG', fee_type: 'Transport Fee', amount: 800, frequency: 'Monthly', due_day: 10, academic_year: '2026-27', remarks: 'School bus transport charge' },
]

export const DEFAULT_INCOME_HEADS = [
  // 1. Fee Income
  { head_id: 'inc_head_exam', head_category: 'Fee Income', head_name: 'Examination Fee', head_code: 'INC-FEE-EXAM', default_amount: 500, frequency: 'As Needed', is_active: true, description: 'Term exam & assessment fees' },
  { head_id: 'inc_head_comp', head_category: 'Fee Income', head_name: 'Computer Fee', head_code: 'INC-FEE-COMP', default_amount: 300, frequency: 'Monthly', is_active: true, description: 'IT lab usage & software' },
  { head_id: 'inc_head_smart', head_category: 'Fee Income', head_name: 'Smart Class Fee', head_code: 'INC-FEE-SMART', default_amount: 250, frequency: 'Monthly', is_active: true, description: 'Interactive smart board fee' },
  { head_id: 'inc_head_act', head_category: 'Fee Income', head_name: 'Activity Fee', head_code: 'INC-FEE-ACT', default_amount: 200, frequency: 'Quarterly', is_active: true, description: 'Co-curricular and workshop charges' },
  { head_id: 'inc_head_sports', head_category: 'Fee Income', head_name: 'Sports Fee', head_code: 'INC-FEE-SPORT', default_amount: 350, frequency: 'Annual', is_active: true, description: 'Annual sports meet and physical education' },
  { head_id: 'inc_head_cult', head_category: 'Fee Income', head_name: 'Cultural Activity Fee', head_code: 'INC-FEE-CULT', default_amount: 250, frequency: 'Annual', is_active: true, description: 'Festivals, debates & cultural celebrations' },
  { head_id: 'inc_head_ann_func', head_category: 'Fee Income', head_name: 'Annual Function Fee', head_code: 'INC-FEE-ANN', default_amount: 600, frequency: 'Annual', is_active: true, description: 'Annual Day celebration & stage programs' },
  { head_id: 'inc_head_mag', head_category: 'Fee Income', head_name: 'Magazine Fee', head_code: 'INC-FEE-MAG', default_amount: 150, frequency: 'Annual', is_active: true, description: 'School yearbook & magazine publication' },
  { head_id: 'inc_head_id', head_category: 'Fee Income', head_name: 'Identity Card Fee', head_code: 'INC-FEE-ID', default_amount: 100, frequency: 'One-time', is_active: true, description: 'RFID / PVC ID card generation' },
  { head_id: 'inc_head_diary', head_category: 'Fee Income', head_name: 'School Diary Fee', head_code: 'INC-FEE-DIARY', default_amount: 120, frequency: 'Annual', is_active: true, description: 'Student calendar diary & handbook' },
  { head_id: 'inc_head_tc', head_category: 'Fee Income', head_name: 'Transfer Certificate Fee', head_code: 'INC-FEE-TC', default_amount: 250, frequency: 'One-time', is_active: true, description: 'Official TC issuance fee' },
  { head_id: 'inc_head_mig', head_category: 'Fee Income', head_name: 'Migration Certificate Fee', head_code: 'INC-FEE-MIG', default_amount: 300, frequency: 'One-time', is_active: true, description: 'State/board migration certificate' },
  { head_id: 'inc_head_readm', head_category: 'Fee Income', head_name: 'Re-admission Fee', head_code: 'INC-FEE-READM', default_amount: 1000, frequency: 'One-time', is_active: true, description: 'Student re-admission fee' },
  { head_id: 'inc_head_late', head_category: 'Fee Income', head_name: 'Late Fee', head_code: 'INC-FEE-LATE', default_amount: 50, frequency: 'As Needed', is_active: true, description: 'Fee payment after due date' },
  { head_id: 'inc_head_fine', head_category: 'Fee Income', head_name: 'Fine and Penalty', head_code: 'INC-FEE-FINE', default_amount: 100, frequency: 'As Needed', is_active: true, description: 'General penalty or overdue fine' },
  { head_id: 'inc_head_misc_std', head_category: 'Fee Income', head_name: 'Miscellaneous Student Charges', head_code: 'INC-FEE-MISC', default_amount: 150, frequency: 'As Needed', is_active: true, description: 'Ad-hoc student charges and certifications' },

  // 2. Uniform and Educational Materials
  { head_id: 'inc_head_unif_sch', head_category: 'Uniform and Educational Materials', head_name: 'School Uniform Sales', head_code: 'INC-MAT-UNIF', default_amount: 850, frequency: 'As Needed', is_active: true, description: 'Regular school uniform set' },
  { head_id: 'inc_head_unif_sport', head_category: 'Uniform and Educational Materials', head_name: 'Sports Uniform Sales', head_code: 'INC-MAT-SPUNIF', default_amount: 650, frequency: 'As Needed', is_active: true, description: 'House sports tracksuit / uniform' },
  { head_id: 'inc_head_socks', head_category: 'Uniform and Educational Materials', head_name: 'Socks Sales', head_code: 'INC-MAT-SOCKS', default_amount: 80, frequency: 'As Needed', is_active: true, description: 'School uniform socks pair' },
  { head_id: 'inc_head_books', head_category: 'Uniform and Educational Materials', head_name: 'Books Sales', head_code: 'INC-MAT-BOOKS', default_amount: 1800, frequency: 'Annual', is_active: true, description: 'Annual course syllabus textbooks set' },
  { head_id: 'inc_head_notebooks', head_category: 'Uniform and Educational Materials', head_name: 'Notebooks Sales', head_code: 'INC-MAT-NOTES', default_amount: 500, frequency: 'As Needed', is_active: true, description: 'Branded school exercise notebooks' },
  { head_id: 'inc_head_stat', head_category: 'Uniform and Educational Materials', head_name: 'Stationery Sales', head_code: 'INC-MAT-STAT', default_amount: 250, frequency: 'As Needed', is_active: true, description: 'Geometry box, pens, pencils, erasers' },
  { head_id: 'inc_head_bag', head_category: 'Uniform and Educational Materials', head_name: 'School Bag Sales', head_code: 'INC-MAT-BAG', default_amount: 450, frequency: 'As Needed', is_active: true, description: 'Official school crest backpack' },
  { head_id: 'inc_head_belt', head_category: 'Uniform and Educational Materials', head_name: 'Belt', head_code: 'INC-MAT-BELT', default_amount: 90, frequency: 'As Needed', is_active: true, description: 'School uniform buckle belt' },
  { head_id: 'inc_head_craft', head_category: 'Uniform and Educational Materials', head_name: 'Art and Craft Materials', head_code: 'INC-MAT-CRAFT', default_amount: 300, frequency: 'As Needed', is_active: true, description: 'Drawing book, colors, clay and craft kit' },

  // 3. Extra-Curricular Income
  { head_id: 'inc_head_coach', head_category: 'Extra-Curricular Income', head_name: 'Coaching Class Fee', head_code: 'INC-EXT-COACH', default_amount: 1200, frequency: 'Monthly', is_active: true, description: 'Remedial & board exam preparation coaching' },
  { head_id: 'inc_head_music', head_category: 'Extra-Curricular Income', head_name: 'Music Class Fee', head_code: 'INC-EXT-MUSIC', default_amount: 400, frequency: 'Monthly', is_active: true, description: 'Vocal and instrumental music training' },
  { head_id: 'inc_head_dance', head_category: 'Extra-Curricular Income', head_name: 'Dance Class Fee', head_code: 'INC-EXT-DANCE', default_amount: 400, frequency: 'Monthly', is_active: true, description: 'Classical and contemporary dance sessions' },
  { head_id: 'inc_head_draw', head_category: 'Extra-Curricular Income', head_name: 'Drawing Class Fee', head_code: 'INC-EXT-DRAW', default_amount: 350, frequency: 'Monthly', is_active: true, description: 'Fine arts and painting guidance' },
  { head_id: 'inc_head_comptrn', head_category: 'Extra-Curricular Income', head_name: 'Computer Training Fee', head_code: 'INC-EXT-COMPTRN', default_amount: 600, frequency: 'Monthly', is_active: true, description: 'Advanced coding & robotics training' },
  { head_id: 'inc_head_eng', head_category: 'Extra-Curricular Income', head_name: 'Spoken English Fee', head_code: 'INC-EXT-ENG', default_amount: 500, frequency: 'Monthly', is_active: true, description: 'Communication and personality development' },
  { head_id: 'inc_head_abacus', head_category: 'Extra-Curricular Income', head_name: 'Abacus Class Fee', head_code: 'INC-EXT-ABACUS', default_amount: 550, frequency: 'Monthly', is_active: true, description: 'Mental arithmetic and abacus course' },
  { head_id: 'inc_head_yoga', head_category: 'Extra-Curricular Income', head_name: 'Yoga Class Fee', head_code: 'INC-EXT-YOGA', default_amount: 300, frequency: 'Monthly', is_active: true, description: 'Wellness, breathing and yoga sessions' },
  { head_id: 'inc_head_martial', head_category: 'Extra-Curricular Income', head_name: 'Martial Arts Fee', head_code: 'INC-EXT-MARTIAL', default_amount: 450, frequency: 'Monthly', is_active: true, description: 'Karate & Taekwondo self-defense' },
  { head_id: 'inc_head_swim', head_category: 'Extra-Curricular Income', head_name: 'Swimming Fee', head_code: 'INC-EXT-SWIM', default_amount: 800, frequency: 'Monthly', is_active: true, description: 'Pool training & lifeguard supervision' },
  { head_id: 'inc_head_camp', head_category: 'Extra-Curricular Income', head_name: 'Summer Camp Fee', head_code: 'INC-EXT-CAMP', default_amount: 1500, frequency: 'One-time', is_active: true, description: 'Special vacation camp activities' },
  { head_id: 'inc_head_tour', head_category: 'Extra-Curricular Income', head_name: 'Educational Tour Fee', head_code: 'INC-EXT-TOUR', default_amount: 2000, frequency: 'One-time', is_active: true, description: 'Outstation educational trip' },
  { head_id: 'inc_head_excur', head_category: 'Extra-Curricular Income', head_name: 'Excursion Fee', head_code: 'INC-EXT-EXCUR', default_amount: 750, frequency: 'One-time', is_active: true, description: 'Day excursion and museum/park visit' },
  { head_id: 'inc_head_compete', head_category: 'Extra-Curricular Income', head_name: 'Competition Fee', head_code: 'INC-EXT-COMPETE', default_amount: 200, frequency: 'As Needed', is_active: true, description: 'Olympiad & inter-school registration' },
]

/**
 * Save or update a document in Supabase table
 */
export async function saveDocument(
  collectionName: string,
  primaryKeyName: string,
  data: Record<string, any>
): Promise<{ success: boolean; id: string; data?: Record<string, any>; error?: string; strippedColumns?: string[] }> {
  try {
    const isUuidCol = primaryKeyName.endsWith('_id') || primaryKeyName === 'id'
    let docId = data[primaryKeyName] || data._docId || data.id || data.emp_code || data.admission_no || data.code
    
    const objToSave: Record<string, any> = {
      ...data,
    }
    const knownColsSave = TABLE_KNOWN_COLUMNS[collectionName]
    if (!knownColsSave || knownColsSave.includes('updated_at')) {
      objToSave.updated_at = new Date().toISOString()
    }

    if (docId) {
      if (!isUuidCol || isUUID(docId)) {
        objToSave[primaryKeyName] = docId
      }
    }

    const payload = sanitizePayload(objToSave, collectionName)

    const res = await saveSupabaseRecord(collectionName, payload)
    if (!res.success) {
      // Fallback for tables not yet provisioned in Supabase schema (e.g. fees_structure before migration)
      if (
        typeof window !== 'undefined' &&
        window.localStorage &&
        (res.error?.includes('schema cache') ||
          res.error?.includes('does not exist') ||
          res.error?.includes('Could not find the table'))
      ) {
        const cacheKey = `sjes_table_${collectionName}`
        let list: any[] = []
        try {
          const raw = localStorage.getItem(cacheKey)
          if (raw) list = JSON.parse(raw)
        } catch {}
        const idVal = docId || `${collectionName}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
        const recordToCache = {
          ...data,
          [primaryKeyName]: idVal,
          _docId: idVal,
          created_at: data.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        const idx = list.findIndex((x) => x[primaryKeyName] === idVal || x._docId === idVal)
        if (idx >= 0) list[idx] = recordToCache
        else list.unshift(recordToCache)
        localStorage.setItem(cacheKey, JSON.stringify(list))
        return { success: true, id: String(idVal) }
      }
      return { success: false, id: '', error: res.error || 'Failed to save record' }
    }

    // Keep localStorage cache in sync for instant responsive updates
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const cacheKey = `sjes_table_${collectionName}`
        const raw = localStorage.getItem(cacheKey)
        const list: any[] = raw ? JSON.parse(raw) : []
        const savedRecord = { ...data, ...(res.data || {}) }
        if (collectionName === 'expense_master') {
          if (res.data?.remarks && typeof res.data.remarks === 'string' && res.data.remarks.trim().startsWith('{')) {
            try {
              const meta = JSON.parse(res.data.remarks)
              Object.assign(savedRecord, meta)
            } catch {}
          }
        }
        if (collectionName === 'user_master') {
          const uMods = normalizeUserModules(savedRecord)
          savedRecord.allowed_modules = uMods
          savedRecord.active_module = uMods
        }
        const idVal = savedRecord[primaryKeyName] || docId
        if (idVal || savedRecord.user_name) {
          const idx = list.findIndex(
            (x) =>
              (idVal && (x[primaryKeyName] === idVal || x._docId === idVal)) ||
              (collectionName === 'user_master' &&
                x.user_name &&
                savedRecord.user_name &&
                String(x.user_name).toLowerCase() === String(savedRecord.user_name).toLowerCase()) ||
              (collectionName === 'employee_master' &&
                x.emp_code &&
                savedRecord.emp_code &&
                x.emp_code === savedRecord.emp_code) ||
              (collectionName === 'student_master' &&
                x.admission_no &&
                savedRecord.admission_no &&
                x.admission_no === savedRecord.admission_no)
          )
          if (idx >= 0) list[idx] = savedRecord
          else list.unshift(savedRecord)
          localStorage.setItem(cacheKey, JSON.stringify(list))
        }
      } catch {}
    }

    return {
      success: true,
      id: String(res.data?.[primaryKeyName] || docId || ''),
      data: res.data,
      ...(res.strippedColumns?.length ? { strippedColumns: res.strippedColumns } : {}),
    }
  } catch (err: any) {
    console.error(`Error saving record to table ${collectionName}:`, err)
    return { success: false, id: '', error: err?.message || 'Failed to save record' }
  }
}

/**
 * Batch insert or update multiple documents in Supabase
 */
export async function saveBatchDocuments(
  collectionName: string,
  primaryKeyName: string,
  items: Array<Record<string, any>>
): Promise<{ success: boolean; count: number; data?: any[]; error?: string }> {
  if (!items || items.length === 0) return { success: true, count: 0, data: [] }

  try {
    const isUuidCol = primaryKeyName.endsWith('_id') || primaryKeyName === 'id'
    const sanitizedItems = items.map((item) => {
      let docId = item[primaryKeyName] || item._docId || item.id || item.emp_code || item.admission_no || item.code
      const obj: Record<string, any> = {
        ...item,
        updated_at: new Date().toISOString()
      }
      if (docId && (!isUuidCol || isUUID(docId))) {
        obj[primaryKeyName] = docId
      }
      return sanitizePayload(obj, collectionName)
    })

    const onConflict = collectionName === 'student_master' ? 'admission_no' : undefined
    const { data, error } = await resilientUpsert(collectionName, sanitizedItems, onConflict ? { onConflict } : undefined)
    if (error) {
      console.error(`Batch save error for table ${collectionName}:`, error.message)
      return { success: false, count: 0, error: error.message }
    }

    const cacheKey = `sjes_table_${collectionName}`
    if (typeof window !== 'undefined' && window.localStorage && Array.isArray(data)) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify(data))
      } catch {
        // ignore quota
      }
    }
    return { success: true, count: data?.length || sanitizedItems.length, data: data || sanitizedItems }
  } catch (err: any) {
    console.error(`Batch save error for table ${collectionName}:`, err)
    return { success: false, count: 0, error: err?.message || 'Failed to batch save' }
  }
}

/**
 * Delete a document from Supabase table
 */
export async function deleteDocument(
  collectionName: string,
  docId: string,
  additionalInfo?: Record<string, any>,
  primaryKeyField?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const attempts: Array<{ field: string; value: any }> = []
    const pushAttempt = (field: string, value: any) => {
      const s = String(value || '').trim()
      if (!field || field === '_docId' || !s) return
      if (!attempts.some((a) => a.field === field && String(a.value) === s)) {
        attempts.push({ field, value: s })
      }
    }

    if (primaryKeyField && primaryKeyField !== '_docId') {
      pushAttempt(primaryKeyField, docId)
      if (additionalInfo?.[primaryKeyField]) {
        pushAttempt(primaryKeyField, additionalInfo[primaryKeyField])
      }
    }

    if (additionalInfo) {
      const candidateKeys = [
        'vendor_id',
        'vendor_code',
        'student_id',
        'admission_no',
        'emp_id',
        'emp_code',
        'department_id',
        'department_code',
        'class_id',
        'subject_id',
        'fee_struct_id',
        'fee_id',
        'head_id',
        'head_code',
        'expense_id',
        'income_id',
        'slip_id',
        'increment_id',
        'leave_app_id',
        'balance_id',
        'ledger_id',
        'letter_id',
        'offer_id',
        'card_id',
        'attendance_id',
        'doc_id',
        'asset_id',
        'item_id',
        'assignment_id',
        'notice_id',
        'log_id',
        'user_id',
        'id',
        'code',
      ]
      for (const k of candidateKeys) {
        if (additionalInfo[k]) pushAttempt(k, additionalInfo[k])
      }
    }

    pushAttempt(primaryKeyField || 'id', docId)

    let lastError: string | undefined
    for (const att of attempts) {
      const res = await deleteSupabaseRecord(collectionName, att.field, att.value)
      if (!res.success) {
        lastError = res.error || lastError
        // Immediately surface FK/RLS blockers
        if (res.error && /foreign key|violates|row-level security|blocked by Supabase/i.test(res.error)) {
          return { success: false, error: res.error }
        }
        continue
      }
      if (res.deleted) {
        return { success: true }
      }
    }

    if (lastError) {
      return { success: false, error: lastError }
    }
    return { success: true }
  } catch (err: any) {
    console.error(`Error deleting from table ${collectionName}:`, err)
    return { success: false, error: err?.message || 'Failed to delete record' }
  }
}

/**
 * Listen to real-time changes on a Supabase table
 */
export function subscribeToCollection<T = any>(
  collectionName: string,
  onData: (data: T[]) => void
): () => void {
  fetchCollectionData<T>(collectionName).then((initialData) => {
    if (Array.isArray(initialData)) {
      onData(initialData)
    }
  })

  try {
    const channel = supabase
      .channel(`table-rt-${collectionName}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: collectionName },
        async () => {
          const freshData = await fetchCollectionData<T>(collectionName)
          if (Array.isArray(freshData)) {
            onData(freshData)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  } catch (err) {
    console.warn(`Realtime channel note for ${collectionName}:`, err)
    return () => {}
  }
}

export const isSupabaseConfigured = true
export type Session = any
export const db = null as any
export const auth = {
  currentUser: null,
  onAuthStateChanged: (cb: any) => { cb(null); return () => {} },
  signOut: async () => {},
  signInWithEmailAndPassword: async () => ({ user: null })
} as any
export const storage = null as any

