export type VendorModuleKey = 'books_vendor' | 'other_vendor';

export type BookVendorType =
  | 'Publisher'
  | 'Distributor'
  | 'Wholesaler'
  | 'Retailer'
  | 'Authorized Dealer'
  | 'Exercise Books'
  | 'Stationery'
  | 'Uniforms'
  | 'Printing'
  | 'Furniture'
  | 'IT & Lab'
  | 'Maintenance'
  | 'Other Supplier';

export type PaymentModeOption =
  | 'Cash'
  | 'UPI'
  | 'NEFT'
  | 'RTGS'
  | 'IMPS'
  | 'Cheque'
  | 'Bank Transfer'
  | 'Other';

export const PAYMENT_MODE_OPTIONS: PaymentModeOption[] = [
  'Cash',
  'UPI',
  'NEFT',
  'RTGS',
  'IMPS',
  'Cheque',
  'Bank Transfer',
  'Other',
];

export type BillPaymentStatus = 'Unpaid' | 'Partial' | 'Paid' | 'Credit';

export interface BookVendor {
  vendor_id: string;
  vendor_code: string;
  vendor_name: string;
  vendor_type: BookVendorType;
  contact_person: string;
  mobile: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  gstin?: string;
  default_discount_pct: number;
  bank_name?: string;
  account_number?: string;
  ifsc_code?: string;
  upi_id?: string;
  remarks?: string;
  status: 'Active' | 'Inactive';
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BookPurchaseBill {
  bill_id: string;
  internal_bill_no: string;
  vendor_bill_no: string;
  bill_date: string; // YYYY-MM-DD
  academic_year: string;
  vendor_id: string;
  vendor_name: string;
  gross_amount: number;
  discount_percentage: number;
  discount_amount: number;
  net_bill_amount: number;
  manual_net_override: boolean;
  manual_net_amount?: number | null;
  override_reason?: string;
  override_by?: string;
  override_at?: string;
  bill_attachment_url?: string;
  remarks?: string;
  record_status: 'Active' | 'Cancelled';
  paid_amount?: number;
  credit_adjusted_amount?: number;
  outstanding_amount?: number;
  payment_status?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface BookBillPayment {
  payment_id: string;
  bill_id: string;
  vendor_id: string;
  academic_year: string;
  installment_no: number;
  payment_date: string; // YYYY-MM-DD
  payment_amount: number;
  payment_mode: PaymentModeOption;
  bank_name?: string;
  reference_no?: string; // Transaction / UTR / Cheque No
  receipt_url?: string;
  remarks?: string;
  status: 'Completed' | 'Reversed';
  is_imported?: boolean;
  reversed_at?: string;
  reversed_by?: string;
  reverse_reason?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export type ReturnApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface BookBillReturn {
  return_id: string;
  bill_id: string;
  vendor_id: string;
  academic_year: string;
  return_date: string; // YYYY-MM-DD
  return_quantity: number;
  gross_return_amount?: number;
  return_discount_percentage?: number;
  return_credit_amount: number;
  credit_note_number?: string;
  return_reason?: string;
  approval_status: ReturnApprovalStatus;
  approved_by?: string;
  approved_at?: string;
  document_url?: string;
  remarks?: string;
  is_imported?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface BookVendorCreditAdjustment {
  adjustment_id: string;
  vendor_id: string;
  source_bill_id: string;
  target_bill_id: string;
  academic_year: string;
  adjustment_date: string;
  adjusted_amount: number;
  remarks?: string;
  status: 'Applied' | 'Reversed';
  created_by?: string;
  created_at?: string;
}

export interface BookVendorAuditLog {
  audit_id: string;
  entity_type: 'vendor' | 'purchase_bill' | 'payment' | 'return' | 'credit_adjustment' | 'import';
  entity_id: string;
  action: string;
  performed_by?: string;
  performed_role?: string;
  reason?: string;
  old_values?: Record<string, unknown> | null;
  new_values?: Record<string, unknown> | null;
  created_at?: string;
}

export interface ComputedBillSummary {
  bill: BookPurchaseBill;
  bill_id: string;
  vendor_id: string;
  vendor_name: string;
  bill_date: string;
  bill_number: string;
  academic_year: string;
  gross_amount: number;
  discount_percentage: number;
  discount_amount: number;
  calculated_net_amount: number;
  net_bill_amount: number;
  manual_net_override: boolean;
  override_reason?: string;
  return_pcs: number;
  return_amount: number;
  pending_return_amount: number;
  adjusted_bill_amount: number;
  total_payment: number;
  payment_count: number;
  last_payment_date: string;
  payment_mode: string; // single mode or 'Multiple' or '—'
  bank_name: string;
  credit_applied_in: number;
  credit_transferred_out: number;
  due_amount: number; // negative means Credit balance owed to school
  status: BillPaymentStatus;
  remarks: string;
  payments: BookBillPayment[];
  returns: BookBillReturn[];
}

export interface OverviewSummary {
  activeVendors: number;
  totalBills: number;
  totalGrossPurchase: number;
  totalDiscount: number;
  netPurchase: number;
  totalReturnQty: number;
  totalReturnAmount: number;
  totalPaymentAmount: number;
  totalOutstandingAmount: number; // net balance across bills (or sum of due_amount)
  positiveReceivableDue: number;
  availableCreditBalance: number;
  paidBillsCount: number;
  partialBillsCount: number;
  unpaidBillsCount: number;
  creditBillsCount: number;
}

export interface VendorSummaryRow {
  vendor: BookVendor;
  totalBills: number;
  paidBills: number;
  partialBills: number;
  unpaidBills: number;
  creditBills: number;
  grossPurchase: number;
  totalDiscount: number;
  netPurchase: number;
  returnQty: number;
  returnAmount: number;
  totalPayments: number;
  netOutstanding: number; // positive = payable to vendor, negative = credit with vendor
  availableCredit: number;
}

export interface VendorLedgerRow {
  entry_id: string;
  vendor_id: string;
  vendor_name: string;
  academic_year: string;
  entry_date: string;
  entry_type:
    | 'Purchase Bill'
    | 'Payment'
    | 'Payment Reversed'
    | 'Book Return (Approved)'
    | 'Book Return (Pending)'
    | 'Goods Return (Approved)'
    | 'Goods Return (Pending)'
    | 'Credit Adjustment';
  bill_id: string;
  reference_no: string;
  payment_mode: string;
  bank_name: string;
  debit_amount: number; // Reduces payable (Payments, Approved Returns)
  credit_amount: number; // Increases payable (Purchase Bills)
  running_balance: number; // Positive = Payable to vendor, Negative = Vendor Credit
  narration: string;
  sort_ts: string;
}

export interface LegacyBillRecord {
  bill_id: string;
  vendor_id?: string;
  vendor_bill_no?: string;
  bill_date?: string;
  academic_year?: string;
  gross_amount?: number;
  discount_amount?: number;
  net_bill_amount?: number;
  paid_amount?: number;
  credit_adjusted_amount?: number;
  outstanding_amount?: number;
}
