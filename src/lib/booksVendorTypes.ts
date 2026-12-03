export type BookVendorType =
  | 'Publisher'
  | 'Distributor'
  | 'Wholesaler'
  | 'Retailer'
  | 'Authorized Dealer'
  | 'Other Supplier';

export interface BookPublisher {
  publisher_id: string;
  publisher_code: string;
  publisher_name: string;
  contact_person: string;
  phone: string;
  email: string;
  gstin?: string;
  address?: string;
  is_active: boolean;
  created_at?: string;
}

export interface BookMasterItem {
  book_id: string;
  book_code: string;
  isbn: string;
  title: string;
  publisher_id: string;
  publisher_name: string;
  author: string;
  edition: string;
  class_name: string;
  subject_name: string;
  category:
    | 'Textbook'
    | 'Workbook'
    | 'Notebook'
    | 'Reference Book'
    | 'Grammar Book'
    | 'Drawing Book'
    | 'Teacher Edition';
  mrp: number;
  default_purchase_rate: number;
  hsn_code: string;
  tax_rate: number;
  current_stock: number;
  damaged_stock: number;
  rejected_stock: number;
  returnable: boolean;
  is_active: boolean;
  created_at?: string;
}

export interface BookVendor {
  vendor_id: string;
  vendor_code: string;
  vendor_name: string;
  legal_name?: string;
  vendor_type: BookVendorType;
  contact_person: string;
  mobile: string;
  whatsapp?: string;
  email?: string;
  gstin?: string;
  pan?: string;
  bank_name?: string;
  account_number?: string;
  ifsc_code?: string;
  upi_id?: string;
  default_discount_pct: number;
  credit_period_days: number;
  address?: string;
  status: 'Active' | 'Inactive' | 'On Hold';
  is_active: boolean;
  created_at?: string;
}

export interface AgreementDiscountRule {
  rule_id: string;
  rule_type: 'Book' | 'Publisher' | 'Category' | 'Class' | 'Slab' | 'Default';
  target_id?: string; // book_id, publisher_id, category, or class_name
  target_label: string;
  min_qty?: number;
  min_value?: number;
  discount_pct: number;
  fixed_rate?: number;
  priority: number;
  stackable: boolean;
}

export interface AgreementPaymentTerm {
  term_id: string;
  installment_no: number;
  installment_name: string;
  calculation_type: 'Percentage' | 'Fixed';
  percentage: number;
  fixed_amount: number;
  due_basis:
    | 'Invoice Date'
    | 'Delivery Date'
    | 'Agreement Date'
    | 'Fixed Date'
    | 'Return Period End';
  credit_days: number;
  fixed_due_date?: string;
}

export type ReturnAdjustmentMethod =
  | 'Adjust Next Unpaid Installment'
  | 'Adjust Final Unpaid Installment'
  | 'Adjust Proportionally Across Installments'
  | 'Adjust Oldest Outstanding Bill'
  | 'Carry Forward to Future Purchase'
  | 'Direct Vendor Refund';

export interface VendorAgreement {
  agreement_id: string;
  agreement_no: string;
  version: number;
  vendor_id: string;
  vendor_name: string;
  academic_year: string;
  title: string;
  effective_from: string;
  effective_to: string;
  default_discount_pct: number;
  discount_rules: AgreementDiscountRule[];
  payment_terms: AgreementPaymentTerm[];
  return_allowed: boolean;
  max_return_pct: number;
  return_deadline: string;
  return_deduction_pct: number;
  return_adjustment_method: ReturnAdjustmentMethod;
  status: 'Draft' | 'Active' | 'Superseded' | 'Expired';
  remarks?: string;
  created_at?: string;
}

export interface BookRequirementItem {
  requirement_id: string;
  academic_year: string;
  class_name: string;
  subject_name: string;
  book_id: string;
  book_title: string;
  student_count: number;
  qty_per_student: number;
  teacher_copies: number;
  buffer_qty: number;
  total_requirement: number;
  available_stock: number;
  net_purchase_qty: number;
  estimated_mrp: number;
  estimated_cost: number;
  status: 'Planned' | 'Approved' | 'Ordered';
}

export interface POItem {
  po_item_id: string;
  book_id: string;
  isbn: string;
  book_title: string;
  publisher_name: string;
  edition: string;
  class_name: string;
  ordered_qty: number;
  free_qty: number;
  received_qty: number;
  damaged_qty: number;
  mrp: number;
  discount_pct: number;
  purchase_rate: number;
  tax_rate: number;
  tax_amount: number;
  line_net_amount: number;
}

export interface BookPurchaseOrder {
  po_id: string;
  po_no: string;
  po_date: string;
  academic_year: string;
  vendor_id: string;
  vendor_name: string;
  agreement_id?: string;
  agreement_no?: string;
  expected_delivery_date: string;
  items: POItem[];
  gross_amount: number;
  discount_amount: number;
  tax_amount: number;
  net_amount: number;
  status: 'Draft' | 'Approved' | 'Issued' | 'Closed';
  receipt_status: 'Pending' | 'Partial' | 'Received';
  billing_status: 'Unbilled' | 'Partial' | 'Billed';
  remarks?: string;
  created_at?: string;
}

export interface GRNItem {
  grn_item_id: string;
  po_item_id: string;
  book_id: string;
  book_title: string;
  ordered_qty: number;
  supplied_qty: number;
  accepted_qty: number;
  damaged_qty: number;
  wrong_edition_qty: number;
  short_qty: number;
  unit_rate: number;
}

export interface BookGoodsReceipt {
  grn_id: string;
  grn_no: string;
  grn_date: string;
  vendor_id: string;
  vendor_name: string;
  po_id: string;
  po_no: string;
  challan_no: string;
  warehouse: 'Main Book Store' | 'Distribution Store' | 'Damaged Book Store' | 'Rejected Book Store';
  items: GRNItem[];
  total_ordered: number;
  total_accepted: number;
  total_damaged: number;
  total_wrong_edition: number;
  total_short: number;
  inspected_by: string;
  status: 'Posted' | 'Pending Inspection';
  created_at?: string;
}

export interface BookStockMovement {
  movement_id: string;
  movement_date: string;
  book_id: string;
  book_title: string;
  isbn: string;
  edition: string;
  warehouse: string;
  movement_type:
    | 'Opening Stock'
    | 'Purchase Receipt'
    | 'Purchase Return'
    | 'Damaged Transfer'
    | 'Distribution'
    | 'Stock Adjustment';
  reference_no: string;
  qty_in: number;
  qty_out: number;
  unit_cost: number;
  value_amount: number;
  created_by: string;
  remarks?: string;
}

export interface BillItem {
  bill_item_id: string;
  book_id: string;
  isbn: string;
  book_title: string;
  publisher_name: string;
  edition: string;
  billed_qty: number;
  returned_qty: number;
  mrp: number;
  discount_pct: number;
  purchase_rate: number;
  tax_rate: number;
  tax_amount: number;
  net_line_amount: number;
}

export interface BookPurchaseBill {
  bill_id: string;
  internal_bill_no: string;
  vendor_bill_no: string;
  bill_date: string;
  due_date: string;
  academic_year: string;
  vendor_id: string;
  vendor_name: string;
  agreement_id?: string;
  po_id?: string;
  po_no?: string;
  grn_id?: string;
  grn_no?: string;
  items: BillItem[];
  gross_amount: number;
  discount_amount: number;
  tax_amount: number;
  net_bill_amount: number; // Original posted bill amount — NEVER overwritten on return
  paid_amount: number;
  credit_adjusted_amount: number;
  outstanding_amount: number;
  verification_status: 'Matched' | 'Discrepancy' | 'Pending';
  payment_status: 'Unpaid' | 'Partially Paid' | 'Paid' | 'On Hold';
  status: 'Posted' | 'Draft';
  remarks?: string;
  created_at?: string;
}

export interface PaymentInstallment {
  installment_id: string;
  schedule_no: string;
  bill_id: string;
  vendor_bill_no: string;
  vendor_id: string;
  vendor_name: string;
  installment_no: number;
  installment_name: string;
  percentage: number;
  original_amount: number;
  credit_adjustment_amount: number;
  revised_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  due_date: string;
  status: 'Upcoming' | 'Due Today' | 'Partially Paid' | 'Paid' | 'Overdue';
}

export interface PaymentAllocation {
  bill_id: string;
  vendor_bill_no: string;
  installment_id?: string;
  installment_name?: string;
  allocated_amount: number;
}

export interface VendorPayment {
  payment_id: string;
  voucher_no: string;
  payment_date: string;
  academic_year: string;
  vendor_id: string;
  vendor_name: string;
  payment_type: 'Bill Payment' | 'Advance Payment';
  payment_mode: 'NEFT' | 'RTGS' | 'UPI' | 'Cheque' | 'Cash' | 'Bank Transfer';
  reference_no: string;
  paid_amount: number;
  unallocated_amount: number;
  allocations: PaymentAllocation[];
  status: 'Posted' | 'Reversed';
  reversed_at?: string;
  reverse_reason?: string;
  remarks?: string;
  created_at?: string;
}

export interface ReturnItem {
  return_item_id: string;
  book_id: string;
  isbn: string;
  book_title: string;
  edition: string;
  original_bill_id: string;
  original_bill_no: string;
  purchased_qty: number;
  return_qty: number;
  original_mrp: number;
  original_discount_pct: number;
  original_net_rate: number;
  gross_return_value: number;
  discount_amount: number;
  net_return_value: number;
  condition: 'Unsold' | 'Excess' | 'Damaged' | 'Wrong Edition' | 'Defective Printing';
}

export interface BookPurchaseReturn {
  return_id: string;
  return_no: string;
  return_date: string;
  academic_year: string;
  vendor_id: string;
  vendor_name: string;
  return_category: 'Unsold Books' | 'Excess Books' | 'Damaged Books' | 'Wrong Edition' | 'Defective Printing';
  challan_no: string;
  items: ReturnItem[];
  total_return_qty: number;
  gross_return_amount: number;
  discount_amount: number;
  net_return_amount: number;
  deduction_amount: number;
  approved_credit_amount: number;
  vendor_acceptance_status: 'Pending' | 'Accepted' | 'Disputed';
  credit_adjustment_status: 'Pending' | 'Unadjusted' | 'Partially Adjusted' | 'Fully Adjusted' | 'Refunded';
  adjusted_amount: number;
  refunded_amount: number;
  unadjusted_credit: number;
  remarks?: string;
  created_at?: string;
}

export interface BillAdjustmentItem {
  bill_id: string;
  vendor_bill_no: string;
  installment_id?: string;
  original_bill_amount: number;
  outstanding_before: number;
  allocated_credit: number;
  outstanding_after: number;
}

export interface BookBillAdjustment {
  adjustment_id: string;
  adjustment_no: string;
  adjustment_date: string;
  vendor_id: string;
  vendor_name: string;
  return_id: string;
  return_no: string;
  adjustment_method: ReturnAdjustmentMethod;
  available_credit_before: number;
  total_adjusted_amount: number;
  remaining_credit_after: number;
  allocations: BillAdjustmentItem[];
  remarks?: string;
  created_at?: string;
}

export interface BookVendorRefund {
  refund_id: string;
  refund_no: string;
  refund_date: string;
  vendor_id: string;
  vendor_name: string;
  return_id: string;
  return_no: string;
  refund_amount: number;
  refund_mode: 'Bank Transfer' | 'NEFT' | 'UPI' | 'Cheque' | 'Cash';
  reference_no: string;
  remarks?: string;
}

export interface VendorLedgerEntry {
  ledger_id: string;
  entry_date: string;
  vendor_id: string;
  vendor_name: string;
  doc_type:
    | 'Purchase Bill'
    | 'Payment Voucher'
    | 'Advance Payment'
    | 'Return Credit Note'
    | 'Bill Adjustment'
    | 'Vendor Refund'
    | 'Payment Reversal';
  doc_no: string;
  reference_no?: string;
  debit_amount: number; // Reduces payable (Payments, Credits, Adjustments)
  credit_amount: number; // Increases payable (Purchase Bills, Reversals)
  running_balance: number;
  narration: string;
}
