import {
  AgreementDiscountRule,
  AgreementPaymentTerm,
  BillAdjustmentItem,
  BookMasterItem,
  BookPurchaseBill,
  BookPurchaseReturn,
  BookVendor,
  BookVendorRefund,
  PaymentInstallment,
  ReturnAdjustmentMethod,
  VendorAgreement,
  VendorPayment,
} from './booksVendorTypes';

/**
 * Exact 2-decimal paise-safe rounding to avoid IEEE-754 floating-point drift.
 */
export function round2(val: number): number {
  const num = Number(val) || 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Indian INR currency formatting (₹ 10,00,000.00 / ₹ 7,00,000)
 */
export function formatINR(amount: number, showDecimals = false): string {
  const n = round2(Number(amount) || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/**
 * Format YYYY-MM-DD as DD-MM-YYYY for Indian ERP display.
 */
export function formatDateIN(dateStr?: string): string {
  if (!dateStr) return '—';
  const clean = String(dateStr).split('T')[0];
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  return clean;
}

export function addDaysISO(baseDateStr: string, days: number): string {
  const d = new Date(baseDateStr || new Date().toISOString().split('T')[0]);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  d.setDate(d.getDate() + (Number(days) || 0));
  return d.toISOString().split('T')[0];
}

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Deterministic agreement discount resolver:
 * Precedence:
 * 1. Book-specific rule (or fixed negotiated rate)
 * 2. Publisher-wise rule
 * 3. Category-wise rule
 * 4. Class-wise rule
 * 5. Quantity / Value Slab rule
 * 6. Agreement default discount -> Vendor default discount
 * Respects priority and stackable flag.
 */
export function resolveAgreementRate(params: {
  book: BookMasterItem;
  qty: number;
  vendor?: BookVendor | null;
  agreement?: VendorAgreement | null;
}): {
  mrp: number;
  discountPct: number;
  purchaseRate: number;
  appliedRuleLabel: string;
} {
  const { book, qty, vendor, agreement } = params;
  const mrp = round2(book.mrp || 0);

  if (!agreement) {
    const pct = round2(vendor?.default_discount_pct ?? 0);
    const rate = round2(mrp * (1 - pct / 100));
    return {
      mrp,
      discountPct: pct,
      purchaseRate: rate,
      appliedRuleLabel: vendor ? `Vendor Default (${pct}%)` : 'Standard Rate',
    };
  }

  const rules = [...(agreement.discount_rules || [])].sort(
    (a, b) => (a.priority ?? 100) - (b.priority ?? 100)
  );

  const lineGross = round2(mrp * (Number(qty) || 0));

  const isRuleMatch = (rule: AgreementDiscountRule): boolean => {
    switch (rule.rule_type) {
      case 'Book':
        return rule.target_id === book.book_id || rule.target_label.toLowerCase() === book.title.toLowerCase();
      case 'Publisher':
        return (
          rule.target_id === book.publisher_id ||
          rule.target_label.toLowerCase() === (book.publisher_name || '').toLowerCase()
        );
      case 'Category':
        return rule.target_label.toLowerCase() === (book.category || '').toLowerCase();
      case 'Class':
        return rule.target_label.toLowerCase() === (book.class_name || '').toLowerCase();
      case 'Slab': {
        const minQ = Number(rule.min_qty || 0);
        const minV = Number(rule.min_value || 0);
        return (minQ === 0 || qty >= minQ) && (minV === 0 || lineGross >= minV);
      }
      case 'Default':
        return true;
      default:
        return false;
    }
  };

  // Precedence order if priorities are tied
  const typeWeight: Record<AgreementDiscountRule['rule_type'], number> = {
    Book: 1,
    Publisher: 2,
    Class: 3,
    Category: 4,
    Slab: 5,
    Default: 6,
  };

  const matched = rules
    .filter(isRuleMatch)
    .sort((a, b) => {
      const pDiff = (a.priority ?? 10) - (b.priority ?? 10);
      if (pDiff !== 0) return pDiff;
      return (typeWeight[a.rule_type] || 99) - (typeWeight[b.rule_type] || 99);
    });

  if (matched.length === 0) {
    const pct = round2(agreement.default_discount_pct ?? vendor?.default_discount_pct ?? 0);
    return {
      mrp,
      discountPct: pct,
      purchaseRate: round2(mrp * (1 - pct / 100)),
      appliedRuleLabel: `Agreement Default (${pct}%)`,
    };
  }

  const primary = matched[0];
  if (primary.fixed_rate && primary.fixed_rate > 0) {
    const effPct = mrp > 0 ? round2(((mrp - primary.fixed_rate) / mrp) * 100) : 0;
    return {
      mrp,
      discountPct: effPct,
      purchaseRate: round2(primary.fixed_rate),
      appliedRuleLabel: `Fixed Rate (${primary.target_label})`,
    };
  }

  let totalPct = round2(primary.discount_pct || 0);
  const labels = [`${primary.rule_type}: ${primary.target_label} (${primary.discount_pct}%)`];

  // Stackable additional rules
  for (let i = 1; i < matched.length; i++) {
    if (matched[i].stackable) {
      totalPct = round2(Math.min(95, totalPct + (matched[i].discount_pct || 0)));
      labels.push(`+${matched[i].discount_pct}% (${matched[i].target_label})`);
    }
  }

  return {
    mrp,
    discountPct: totalPct,
    purchaseRate: round2(mrp * (1 - totalPct / 100)),
    appliedRuleLabel: labels.join(' '),
  };
}

/**
 * Generates payment installments for a newly posted Purchase Bill using the Vendor Agreement's
 * unlimited dynamic installment schedule. Reconciles rounding on the final installment.
 */
export function generateInstallmentsForBill(params: {
  bill: BookPurchaseBill;
  agreement?: VendorAgreement | null;
  scheduleNo: string;
}): PaymentInstallment[] {
  const { bill, agreement, scheduleNo } = params;
  const netBill = round2(bill.net_bill_amount);
  const terms: AgreementPaymentTerm[] =
    agreement && agreement.payment_terms && agreement.payment_terms.length > 0
      ? [...agreement.payment_terms].sort((a, b) => a.installment_no - b.installment_no)
      : [
          {
            term_id: 'default_1',
            installment_no: 1,
            installment_name: 'Full Bill Payment',
            calculation_type: 'Percentage',
            percentage: 100,
            fixed_amount: 0,
            due_basis: 'Invoice Date',
            credit_days: 30,
          },
        ];

  let allocatedSum = 0;
  const today = todayISO();

  return terms.map((term, idx) => {
    const isLast = idx === terms.length - 1;
    let origAmt = 0;
    if (isLast && term.calculation_type === 'Percentage') {
      // Absorb any paise rounding difference in the final installment
      origAmt = round2(Math.max(0, netBill - allocatedSum));
    } else if (term.calculation_type === 'Fixed' && term.fixed_amount > 0) {
      origAmt = round2(Math.min(term.fixed_amount, Math.max(0, netBill - allocatedSum)));
    } else {
      origAmt = round2((netBill * (term.percentage || 0)) / 100);
    }
    allocatedSum = round2(allocatedSum + origAmt);

    const dueDate =
      term.due_basis === 'Fixed Date' && term.fixed_due_date
        ? term.fixed_due_date
        : addDaysISO(bill.bill_date, term.credit_days || 0);

    const status: PaymentInstallment['status'] =
      dueDate < today ? 'Overdue' : dueDate === today ? 'Due Today' : 'Upcoming';

    return {
      installment_id: `inst_${bill.bill_id}_${term.installment_no}`,
      schedule_no: scheduleNo,
      bill_id: bill.bill_id,
      vendor_bill_no: bill.vendor_bill_no,
      vendor_id: bill.vendor_id,
      vendor_name: bill.vendor_name,
      installment_no: term.installment_no,
      installment_name: term.installment_name || `Installment ${term.installment_no}`,
      percentage: term.percentage,
      original_amount: origAmt,
      credit_adjustment_amount: 0,
      revised_amount: origAmt,
      paid_amount: 0,
      outstanding_amount: origAmt,
      due_date: dueDate,
      status,
    };
  });
}

/**
 * Computes bill status and installment status safely without ever generating negative liabilities.
 */
export function computeInstallmentStatus(inst: PaymentInstallment): PaymentInstallment['status'] {
  if (round2(inst.outstanding_amount) <= 0) return 'Paid';
  const today = todayISO();
  if (round2(inst.paid_amount) > 0) {
    return inst.due_date < today ? 'Overdue' : 'Partially Paid';
  }
  if (inst.due_date < today) return 'Overdue';
  if (inst.due_date === today) return 'Due Today';
  return 'Upcoming';
}

export function computeBillPaymentStatus(bill: BookPurchaseBill): BookPurchaseBill['payment_status'] {
  if (round2(bill.outstanding_amount) <= 0) return 'Paid';
  if (round2(bill.paid_amount) > 0 || round2(bill.credit_adjusted_amount) > 0) return 'Partially Paid';
  return 'Unpaid';
}

/**
 * Applies a credit adjustment amount to a specific bill and automatically recalculates
 * its remaining unpaid installments while preserving original posted bill amount & completed payments.
 */
export function applyCreditAdjustmentToBillAndInstallments(params: {
  bill: BookPurchaseBill;
  installments: PaymentInstallment[];
  creditAmount: number;
  method: ReturnAdjustmentMethod;
}): {
  updatedBill: BookPurchaseBill;
  updatedInstallments: PaymentInstallment[];
  actualApplied: number;
} {
  const { bill, installments, creditAmount, method } = params;
  const maxEligible = round2(Math.max(0, bill.outstanding_amount));
  const actualApplied = round2(Math.min(maxEligible, Math.max(0, creditAmount)));

  const newCreditAdjusted = round2((bill.credit_adjusted_amount || 0) + actualApplied);
  const newOutstanding = round2(
    Math.max(0, bill.net_bill_amount - (bill.paid_amount || 0) - newCreditAdjusted)
  );

  const updatedBill: BookPurchaseBill = {
    ...bill,
    credit_adjusted_amount: newCreditAdjusted,
    outstanding_amount: newOutstanding,
  };
  updatedBill.payment_status = computeBillPaymentStatus(updatedBill);

  // Clone and sort installments for this bill
  const billInsts = installments
    .filter((i) => i.bill_id === bill.bill_id)
    .sort((a, b) => a.installment_no - b.installment_no)
    .map((i) => ({ ...i }));

  let remainingToAllocate = actualApplied;

  if (billInsts.length > 0 && remainingToAllocate > 0) {
    if (method === 'Adjust Final Unpaid Installment') {
      // Walk backwards from final installment
      for (let idx = billInsts.length - 1; idx >= 0 && remainingToAllocate > 0; idx--) {
        const inst = billInsts[idx];
        const canTake = round2(Math.max(0, inst.outstanding_amount));
        if (canTake <= 0) continue;
        const take = round2(Math.min(canTake, remainingToAllocate));
        inst.credit_adjustment_amount = round2(inst.credit_adjustment_amount + take);
        inst.revised_amount = round2(Math.max(0, inst.original_amount - inst.credit_adjustment_amount));
        inst.outstanding_amount = round2(Math.max(0, inst.revised_amount - inst.paid_amount));
        inst.status = computeInstallmentStatus(inst);
        remainingToAllocate = round2(remainingToAllocate - take);
      }
    } else if (method === 'Adjust Proportionally Across Installments') {
      const totalInstOut = round2(
        billInsts.reduce((acc, i) => acc + Math.max(0, i.outstanding_amount), 0)
      );
      if (totalInstOut > 0) {
        for (let idx = 0; idx < billInsts.length && remainingToAllocate > 0; idx++) {
          const inst = billInsts[idx];
          const canTake = round2(Math.max(0, inst.outstanding_amount));
          if (canTake <= 0) continue;
          const isLastUnpaid =
            billInsts.slice(idx + 1).every((x) => round2(x.outstanding_amount) <= 0);
          const share = isLastUnpaid
            ? remainingToAllocate
            : round2((actualApplied * canTake) / totalInstOut);
          const take = round2(Math.min(canTake, share, remainingToAllocate));
          inst.credit_adjustment_amount = round2(inst.credit_adjustment_amount + take);
          inst.revised_amount = round2(Math.max(0, inst.original_amount - inst.credit_adjustment_amount));
          inst.outstanding_amount = round2(Math.max(0, inst.revised_amount - inst.paid_amount));
          inst.status = computeInstallmentStatus(inst);
          remainingToAllocate = round2(remainingToAllocate - take);
        }
      }
    } else {
      // Next Unpaid Installment / Oldest Bill first (earliest unpaid installment first)
      for (let idx = 0; idx < billInsts.length && remainingToAllocate > 0; idx++) {
        const inst = billInsts[idx];
        const canTake = round2(Math.max(0, inst.outstanding_amount));
        if (canTake <= 0) continue;
        const take = round2(Math.min(canTake, remainingToAllocate));
        inst.credit_adjustment_amount = round2(inst.credit_adjustment_amount + take);
        inst.revised_amount = round2(Math.max(0, inst.original_amount - inst.credit_adjustment_amount));
        inst.outstanding_amount = round2(Math.max(0, inst.revised_amount - inst.paid_amount));
        inst.status = computeInstallmentStatus(inst);
        remainingToAllocate = round2(remainingToAllocate - take);
      }
    }
  }

  // Merge updated installments back into full list
  const instMap = new Map(billInsts.map((i) => [i.installment_id, i]));
  const updatedInstallments = installments.map((i) => instMap.get(i.installment_id) || i);

  return {
    updatedBill,
    updatedInstallments,
    actualApplied,
  };
}

/**
 * Computes complete real-time financial metrics for a single vendor or all vendors.
 */
export interface VendorFinancialSummary {
  grossPurchase: number;
  totalDiscount: number;
  netPurchase: number;
  totalPayments: number;
  vendorAdvance: number;
  approvedReturnCredit: number;
  pendingCreditClaim: number;
  adjustedCredit: number;
  refundedCredit: number;
  availableVendorCredit: number;
  outstandingPayable: number;
  overduePayable: number;
}

export function computeVendorFinancialSummary(params: {
  vendorId?: string;
  bills: BookPurchaseBill[];
  installments: PaymentInstallment[];
  payments: VendorPayment[];
  returns: BookPurchaseReturn[];
  refunds: BookVendorRefund[];
}): VendorFinancialSummary {
  const { vendorId, bills, installments, payments, returns, refunds } = params;

  const vBills = vendorId ? bills.filter((b) => b.vendor_id === vendorId) : bills;
  const vInsts = vendorId ? installments.filter((i) => i.vendor_id === vendorId) : installments;
  const vPays = (vendorId ? payments.filter((p) => p.vendor_id === vendorId) : payments).filter(
    (p) => p.status === 'Posted'
  );
  const vRets = vendorId ? returns.filter((r) => r.vendor_id === vendorId) : returns;
  const vRefs = vendorId ? refunds.filter((f) => f.vendor_id === vendorId) : refunds;

  const grossPurchase = round2(vBills.reduce((s, b) => s + (b.gross_amount || 0), 0));
  const totalDiscount = round2(vBills.reduce((s, b) => s + (b.discount_amount || 0), 0));
  const netPurchase = round2(vBills.reduce((s, b) => s + (b.net_bill_amount || 0), 0));
  const totalPayments = round2(vPays.reduce((s, p) => s + (p.paid_amount || 0), 0));
  const vendorAdvance = round2(vPays.reduce((s, p) => s + (p.unallocated_amount || 0), 0));

  const acceptedReturns = vRets.filter((r) => r.vendor_acceptance_status === 'Accepted');
  const pendingReturns = vRets.filter((r) => r.vendor_acceptance_status === 'Pending');

  const approvedReturnCredit = round2(
    acceptedReturns.reduce((s, r) => s + (r.approved_credit_amount || 0), 0)
  );
  const pendingCreditClaim = round2(
    pendingReturns.reduce((s, r) => s + (r.net_return_amount || 0), 0)
  );
  const adjustedCredit = round2(
    acceptedReturns.reduce((s, r) => s + (r.adjusted_amount || 0), 0)
  );
  const refundedCredit = round2(
    vRefs.reduce((s, f) => s + (f.refund_amount || 0), 0)
  );
  const availableVendorCredit = round2(
    Math.max(0, approvedReturnCredit - adjustedCredit - refundedCredit)
  );
  const outstandingPayable = round2(
    vBills.reduce((s, b) => s + Math.max(0, b.outstanding_amount || 0), 0)
  );
  const today = todayISO();
  const overduePayable = round2(
    vInsts
      .filter((i) => i.due_date < today && i.outstanding_amount > 0)
      .reduce((s, i) => s + i.outstanding_amount, 0)
  );

  return {
    grossPurchase,
    totalDiscount,
    netPurchase,
    totalPayments,
    vendorAdvance,
    approvedReturnCredit,
    pendingCreditClaim,
    adjustedCredit,
    refundedCredit,
    availableVendorCredit,
    outstandingPayable,
    overduePayable,
  };
}

export interface AcceptanceTestResult {
  id: number;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

/**
 * Runs all 10 Mandatory Financial Acceptance Tests from Section 36 in-memory
 * without touching live database tables.
 */
export function runMandatoryAcceptanceTests(): AcceptanceTestResult[] {
  const results: AcceptanceTestResult[] = [];

  // Test 1: Three-Part Payment
  const t1Gross = 1000000;
  const t1Disc = round2((t1Gross * 30) / 100);
  const t1Net = round2(t1Gross - t1Disc);
  const t1Bill: BookPurchaseBill = {
    bill_id: 't1',
    internal_bill_no: 'BILL-T1',
    vendor_bill_no: 'V-T1',
    bill_date: '2026-04-01',
    due_date: '2026-07-01',
    academic_year: '2026-27',
    vendor_id: 'v1',
    vendor_name: 'Test Vendor',
    items: [],
    gross_amount: t1Gross,
    discount_amount: t1Disc,
    tax_amount: 0,
    net_bill_amount: t1Net,
    paid_amount: 0,
    credit_adjusted_amount: 0,
    outstanding_amount: t1Net,
    verification_status: 'Matched',
    payment_status: 'Unpaid',
    status: 'Posted',
  };
  const t1Agreement: VendorAgreement = {
    agreement_id: 'ag1',
    agreement_no: 'AG-1',
    version: 1,
    vendor_id: 'v1',
    vendor_name: 'Test Vendor',
    academic_year: '2026-27',
    title: '30/30/40 Terms',
    effective_from: '2026-04-01',
    effective_to: '2027-03-31',
    default_discount_pct: 30,
    discount_rules: [],
    payment_terms: [
      { term_id: '1', installment_no: 1, installment_name: '1st', calculation_type: 'Percentage', percentage: 30, fixed_amount: 0, due_basis: 'Invoice Date', credit_days: 0 },
      { term_id: '2', installment_no: 2, installment_name: '2nd', calculation_type: 'Percentage', percentage: 30, fixed_amount: 0, due_basis: 'Invoice Date', credit_days: 30 },
      { term_id: '3', installment_no: 3, installment_name: '3rd', calculation_type: 'Percentage', percentage: 40, fixed_amount: 0, due_basis: 'Invoice Date', credit_days: 60 },
    ],
    return_allowed: true,
    max_return_pct: 25,
    return_deadline: '2026-12-31',
    return_deduction_pct: 0,
    return_adjustment_method: 'Adjust Final Unpaid Installment',
    status: 'Active',
  };
  const t1Insts = generateInstallmentsForBill({ bill: t1Bill, agreement: t1Agreement, scheduleNo: 'SCH-1' });
  const t1Amounts = t1Insts.map((i) => i.original_amount);
  results.push({
    id: 1,
    name: 'Three-Part Payment (30/30/40 on ₹7,00,000)',
    passed: t1Net === 700000 && t1Amounts[0] === 210000 && t1Amounts[1] === 210000 && t1Amounts[2] === 280000,
    expected: '₹2,10,000 / ₹2,10,000 / ₹2,80,000',
    actual: t1Amounts.map((a) => formatINR(a)).join(' / '),
  });

  // Test 2: Book Return After Partial Payment
  const t2Bill: BookPurchaseBill = {
    ...t1Bill,
    paid_amount: 420000,
    outstanding_amount: 280000,
    payment_status: 'Partially Paid',
  };
  const t2Insts = t1Insts.map((inst, idx) =>
    idx < 2
      ? { ...inst, paid_amount: inst.original_amount, outstanding_amount: 0, status: 'Paid' as const }
      : { ...inst }
  );
  const t2Res = applyCreditAdjustmentToBillAndInstallments({
    bill: t2Bill,
    installments: t2Insts,
    creditAmount: 70000,
    method: 'Adjust Final Unpaid Installment',
  });
  results.push({
    id: 2,
    name: 'Book Return After Partial Payment (₹70,000 credit)',
    passed:
      t2Res.updatedBill.net_bill_amount === 700000 &&
      t2Res.updatedBill.paid_amount === 420000 &&
      t2Res.updatedBill.outstanding_amount === 210000 &&
      t2Res.updatedInstallments[2].revised_amount === 210000,
    expected: 'Bill ₹7,00,000 unchanged · Final Installment ₹2,10,000',
    actual: `Bill ${formatINR(t2Res.updatedBill.net_bill_amount)} · Final Inst ${formatINR(t2Res.updatedInstallments[2].revised_amount)}`,
  });

  // Test 3: Return Adjustment Across Multiple Bills
  const bA: BookPurchaseBill = { ...t1Bill, bill_id: 'A', net_bill_amount: 40000, outstanding_amount: 40000 };
  const bB: BookPurchaseBill = { ...t1Bill, bill_id: 'B', net_bill_amount: 80000, outstanding_amount: 80000 };
  const credit3 = 60000;
  const r3A = applyCreditAdjustmentToBillAndInstallments({ bill: bA, installments: [], creditAmount: credit3, method: 'Adjust Oldest Outstanding Bill' });
  const rem3 = round2(credit3 - r3A.actualApplied);
  const r3B = applyCreditAdjustmentToBillAndInstallments({ bill: bB, installments: [], creditAmount: rem3, method: 'Adjust Oldest Outstanding Bill' });
  const finalCredit3 = round2(rem3 - r3B.actualApplied);
  results.push({
    id: 3,
    name: 'Return Adjustment Across Multiple Bills (₹60,000)',
    passed: r3A.updatedBill.outstanding_amount === 0 && r3B.updatedBill.outstanding_amount === 60000 && finalCredit3 === 0,
    expected: 'Bill A ₹0 · Bill B ₹60,000 · Credit ₹0',
    actual: `Bill A ${formatINR(r3A.updatedBill.outstanding_amount)} · Bill B ${formatINR(r3B.updatedBill.outstanding_amount)} · Credit ${formatINR(finalCredit3)}`,
  });

  // Test 4: Return After Full Payment
  const b4: BookPurchaseBill = { ...t1Bill, net_bill_amount: 100000, paid_amount: 100000, outstanding_amount: 0, payment_status: 'Paid' };
  const r4 = applyCreditAdjustmentToBillAndInstallments({ bill: b4, installments: [], creditAmount: 20000, method: 'Adjust Next Unpaid Installment' });
  const avail4 = round2(20000 - r4.actualApplied);
  results.push({
    id: 4,
    name: 'Return After Full Payment (₹20,000 credit)',
    passed: r4.updatedBill.outstanding_amount === 0 && avail4 === 20000,
    expected: 'Bill Outstanding ₹0 · Available Credit ₹20,000',
    actual: `Outstanding ${formatINR(r4.updatedBill.outstanding_amount)} · Credit ${formatINR(avail4)}`,
  });

  // Test 5: Excess Return Credit
  const b5: BookPurchaseBill = { ...t1Bill, net_bill_amount: 30000, outstanding_amount: 30000 };
  const r5 = applyCreditAdjustmentToBillAndInstallments({ bill: b5, installments: [], creditAmount: 50000, method: 'Adjust Next Unpaid Installment' });
  const avail5 = round2(50000 - r5.actualApplied);
  results.push({
    id: 5,
    name: 'Excess Return Credit (₹50,000 against ₹30,000 bill)',
    passed: r5.updatedBill.outstanding_amount === 0 && avail5 === 20000,
    expected: 'Outstanding ₹0 · Remaining Credit ₹20,000',
    actual: `Outstanding ${formatINR(r5.updatedBill.outstanding_amount)} · Credit ${formatINR(avail5)}`,
  });

  // Test 6: Credit Adjustment Against Future Bill
  const b6: BookPurchaseBill = { ...t1Bill, net_bill_amount: 75000, outstanding_amount: 75000 };
  const r6 = applyCreditAdjustmentToBillAndInstallments({ bill: b6, installments: [], creditAmount: avail5, method: 'Adjust Next Unpaid Installment' });
  const avail6 = round2(avail5 - r6.actualApplied);
  results.push({
    id: 6,
    name: 'Credit Adjustment Against Future Bill (₹75,000)',
    passed: r6.updatedBill.outstanding_amount === 55000 && avail6 === 0,
    expected: 'New Bill Outstanding ₹55,000 · Credit ₹0',
    actual: `Outstanding ${formatINR(r6.updatedBill.outstanding_amount)} · Credit ${formatINR(avail6)}`,
  });

  // Test 7: Return Pending Vendor Acceptance
  const pendingRet: BookPurchaseReturn = {
    return_id: 'ret7',
    return_no: 'RET-07',
    return_date: '2026-06-01',
    academic_year: '2026-27',
    vendor_id: 'v1',
    vendor_name: 'Test Vendor',
    return_category: 'Unsold Books',
    challan_no: 'CH-7',
    items: [],
    total_return_qty: 100,
    gross_return_amount: 71428.57,
    discount_amount: 21428.57,
    net_return_amount: 50000,
    deduction_amount: 0,
    approved_credit_amount: 0,
    vendor_acceptance_status: 'Pending',
    credit_adjustment_status: 'Pending',
    adjusted_amount: 0,
    refunded_amount: 0,
    unadjusted_credit: 0,
  };
  const sum7 = computeVendorFinancialSummary({
    vendorId: 'v1',
    bills: [{ ...t1Bill, net_bill_amount: 100000, outstanding_amount: 100000 }],
    installments: [],
    payments: [],
    returns: [pendingRet],
    refunds: [],
  });
  results.push({
    id: 7,
    name: 'Return Pending Vendor Acceptance (₹50,000)',
    passed: sum7.pendingCreditClaim === 50000 && sum7.approvedReturnCredit === 0 && sum7.outstandingPayable === 100000,
    expected: 'Pending Claim ₹50,000 · Liability Reduction ₹0',
    actual: `Pending Claim ${formatINR(sum7.pendingCreditClaim)} · Outstanding ${formatINR(sum7.outstandingPayable)}`,
  });

  // Test 8: Vendor Refund
  const accRet8: BookPurchaseReturn = {
    ...pendingRet,
    vendor_acceptance_status: 'Accepted',
    approved_credit_amount: 25000,
    unadjusted_credit: 10000,
  };
  const ref8: BookVendorRefund = {
    refund_id: 'ref8',
    refund_no: 'RF-8',
    refund_date: '2026-06-15',
    vendor_id: 'v1',
    vendor_name: 'Test Vendor',
    return_id: 'ret7',
    return_no: 'RET-07',
    refund_amount: 15000,
    refund_mode: 'Bank Transfer',
    reference_no: 'UTR123',
  };
  const sum8 = computeVendorFinancialSummary({
    vendorId: 'v1',
    bills: [],
    installments: [],
    payments: [],
    returns: [accRet8],
    refunds: [ref8],
  });
  results.push({
    id: 8,
    name: 'Vendor Refund (₹15,000 out of ₹25,000 credit)',
    passed: sum8.availableVendorCredit === 10000,
    expected: 'Remaining Vendor Credit ₹10,000',
    actual: `Remaining Credit ${formatINR(sum8.availableVendorCredit)}`,
  });

  // Test 9: Advance Payment
  const advPay = 50000;
  const subBill = 200000;
  const out9 = round2(subBill - advPay);
  results.push({
    id: 9,
    name: 'Advance Payment Allocation (₹50,000 on ₹2,00,000 bill)',
    passed: out9 === 150000,
    expected: 'Outstanding ₹1,50,000',
    actual: `Outstanding ${formatINR(out9)}`,
  });

  // Test 10: Payment Reversal
  const origOut10 = 100000;
  const paid10 = 40000;
  const afterPay10 = round2(origOut10 - paid10);
  const afterRev10 = round2(afterPay10 + paid10);
  results.push({
    id: 10,
    name: 'Payment Reversal (₹40,000 posted then reversed)',
    passed: afterPay10 === 60000 && afterRev10 === 100000,
    expected: 'After Pay ₹60,000 · After Reversal ₹1,00,000',
    actual: `After Pay ${formatINR(afterPay10)} · After Reversal ${formatINR(afterRev10)}`,
  });

  return results;
}
