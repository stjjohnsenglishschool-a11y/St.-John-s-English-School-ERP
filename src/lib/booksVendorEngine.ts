import {
  BillPaymentStatus,
  BookBillPayment,
  BookBillReturn,
  BookPurchaseBill,
  BookVendor,
  BookVendorCreditAdjustment,
  ComputedBillSummary,
  OverviewSummary,
  VendorLedgerRow,
  VendorSummaryRow,
} from './booksVendorTypes';

/**
 * Convert currency number/string safely to integer paise (1 INR = 100 paise)
 * to eliminate IEEE-754 floating-point drift on all financial calculations.
 */
export function toPaise(val: number | string | null | undefined): number {
  if (val === null || val === undefined || val === '') return 0;
  const n = typeof val === 'string' ? Number(val.replace(/[^0-9.-]/g, '')) : Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

/**
 * Convert integer paise back to exact 2-decimal INR number.
 */
export function fromPaise(paise: number): number {
  const clean = Math.round(paise || 0);
  return clean / 100;
}

/**
 * Exact 2-decimal rounding via integer paise.
 */
export function round2(val: number | string | null | undefined): number {
  return fromPaise(toPaise(val));
}

/**
 * Indian INR currency formatting (₹ 10,00,000.00 / ₹ 7,00,000).
 * Preserves negative sign cleanly as "-₹20,000.00" when vendor credit exists.
 */
export function formatINR(amount: number, showDecimals = false): string {
  const paise = toPaise(amount);
  const absVal = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absVal);
  return paise < 0 ? `-${formatted}` : formatted;
}

/**
 * Format YYYY-MM-DD as DD/MM/YYYY for Indian accounting register display.
 */
export function formatDateIN(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const clean = String(dateStr).split('T')[0].trim();
  if (!clean) return '—';
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return clean;
}

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * Pure paise-exact calculation for bill discount and net amount.
 * Discount Amount = Gross Bill Amount * Discount % / 100
 * Net Bill Amount = Gross Bill Amount - Discount Amount (unless authorized manual override)
 */
export function calculateBillLineValues(params: {
  grossAmount: number;
  discountPercentage: number;
  manualNetOverride?: boolean;
  manualNetAmount?: number | null;
}): {
  grossAmount: number;
  discountPercentage: number;
  discountAmount: number;
  calculatedNetAmount: number;
  netBillAmount: number;
} {
  const grossP = Math.max(0, toPaise(params.grossAmount));
  const discPct = Math.max(0, Math.min(100, round2(params.discountPercentage)));
  const discBps = Math.round(discPct * 100); // e.g., 25.50% -> 2550 bps
  const discountP = Math.round((grossP * discBps) / 10000);
  const calcNetP = grossP - discountP;
  const finalNetP =
    params.manualNetOverride &&
    params.manualNetAmount !== null &&
    params.manualNetAmount !== undefined
      ? toPaise(params.manualNetAmount)
      : calcNetP;

  return {
    grossAmount: fromPaise(grossP),
    discountPercentage: discPct,
    discountAmount: fromPaise(discountP),
    calculatedNetAmount: fromPaise(calcNetP),
    netBillAmount: fromPaise(finalNetP),
  };
}

/**
 * Computes Status using exact paise balance:
 * - Credit: due_amount < 0 (excess payment or approved return credit exceeds adjusted payable)
 * - Paid: due_amount == 0
 * - Partial: (completed_payment > 0 or credit_applied > 0) and due_amount > 0
 * - Unpaid: no payment/credit applied and due_amount > 0
 */
export function resolveBillStatusFromPaise(params: {
  duePaise: number;
  completedPaymentPaise: number;
  creditAppliedInPaise: number;
}): BillPaymentStatus {
  const { duePaise, completedPaymentPaise, creditAppliedInPaise } = params;
  if (duePaise < 0) return 'Credit';
  if (duePaise === 0) return 'Paid';
  if (completedPaymentPaise > 0 || creditAppliedInPaise > 0) return 'Partial';
  return 'Unpaid';
}

/**
 * Computes full financial & operational summary for a single Purchase Bill
 * directly from bills, independent payments, returns, and cross-bill credit adjustments.
 */
export function computeBillSummary(params: {
  bill: BookPurchaseBill;
  vendor?: BookVendor | null;
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
}): ComputedBillSummary {
  const { bill, vendor, payments, returns, creditAdjustments } = params;

  const billPayments = payments
    .filter((p) => p.bill_id === bill.bill_id)
    .sort((a, b) => {
      const dateCmp = String(b.payment_date || '').localeCompare(String(a.payment_date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (b.installment_no || 0) - (a.installment_no || 0);
    });

  const completedPayments = billPayments.filter((p) => p.status === 'Completed');

  const billReturns = returns
    .filter((r) => r.bill_id === bill.bill_id)
    .sort((a, b) => String(b.return_date || '').localeCompare(String(a.return_date || '')));

  const approvedReturns = billReturns.filter((r) => r.approval_status === 'Approved');
  const pendingReturns = billReturns.filter((r) => r.approval_status === 'Pending');

  const lineVals = calculateBillLineValues({
    grossAmount: bill.gross_amount,
    discountPercentage: bill.discount_percentage,
    manualNetOverride: bill.manual_net_override,
    manualNetAmount:
      bill.manual_net_override && bill.manual_net_amount !== undefined && bill.manual_net_amount !== null
        ? bill.manual_net_amount
        : bill.manual_net_override
        ? bill.net_bill_amount
        : null,
  });

  // Preserve exact stored net_bill_amount if gross was 0 (legacy imported invoice without gross breakdown)
  const netBillP =
    toPaise(bill.gross_amount) === 0 && toPaise(bill.net_bill_amount) > 0
      ? toPaise(bill.net_bill_amount)
      : toPaise(lineVals.netBillAmount);

  const returnPcs = approvedReturns.reduce((s, r) => s + Math.max(0, Number(r.return_quantity) || 0), 0);
  const returnAmtP = approvedReturns.reduce((s, r) => s + Math.max(0, toPaise(r.return_credit_amount)), 0);
  const pendingRetP = pendingReturns.reduce((s, r) => s + Math.max(0, toPaise(r.return_credit_amount)), 0);

  const totalPaymentP = completedPayments.reduce((s, p) => s + Math.max(0, toPaise(p.payment_amount)), 0);

  const adjInP = creditAdjustments
    .filter((a) => a.status === 'Applied' && a.target_bill_id === bill.bill_id)
    .reduce((s, a) => s + Math.max(0, toPaise(a.adjusted_amount)), 0);

  const adjOutP = creditAdjustments
    .filter((a) => a.status === 'Applied' && a.source_bill_id === bill.bill_id)
    .reduce((s, a) => s + Math.max(0, toPaise(a.adjusted_amount)), 0);

  // Adjusted Bill Amount = Net Bill Amount - Approved Return Amount
  const adjustedBillP = netBillP - returnAmtP;

  // Due Amount = Adjusted Bill Amount - Total Payment - Credit Applied In + Credit Transferred Out
  const dueP = adjustedBillP - totalPaymentP - adjInP + adjOutP;

  const status = resolveBillStatusFromPaise({
    duePaise: dueP,
    completedPaymentPaise: totalPaymentP,
    creditAppliedInPaise: adjInP,
  });

  const lastPaymentDate = completedPayments[0]?.payment_date || '';
  const distinctModes = Array.from(
    new Set(completedPayments.map((p) => String(p.payment_mode || '').trim()).filter(Boolean))
  );
  const paymentMode =
    distinctModes.length > 1 ? 'Multiple' : distinctModes.length === 1 ? distinctModes[0] : '—';

  const latestBank =
    completedPayments.find((p) => String(p.bank_name || '').trim())?.bank_name?.trim() ||
    vendor?.bank_name?.trim() ||
    '—';

  return {
    bill,
    bill_id: bill.bill_id,
    vendor_id: bill.vendor_id,
    vendor_name: vendor?.vendor_name || bill.vendor_name || 'Unknown Vendor',
    bill_date: bill.bill_date,
    bill_number: bill.vendor_bill_no,
    academic_year: bill.academic_year || '2026-27',
    gross_amount: lineVals.grossAmount,
    discount_percentage: lineVals.discountPercentage,
    discount_amount: lineVals.discountAmount,
    calculated_net_amount: lineVals.calculatedNetAmount,
    net_bill_amount: fromPaise(netBillP),
    manual_net_override: Boolean(bill.manual_net_override),
    override_reason: bill.override_reason,
    return_pcs: returnPcs,
    return_amount: fromPaise(returnAmtP),
    pending_return_amount: fromPaise(pendingRetP),
    adjusted_bill_amount: fromPaise(adjustedBillP),
    total_payment: fromPaise(totalPaymentP),
    payment_count: completedPayments.length,
    last_payment_date: lastPaymentDate,
    payment_mode: paymentMode,
    bank_name: latestBank,
    credit_applied_in: fromPaise(adjInP),
    credit_transferred_out: fromPaise(adjOutP),
    due_amount: fromPaise(dueP),
    status,
    remarks: bill.remarks || '',
    payments: billPayments,
    returns: billReturns,
  };
}

/**
 * Computes all bill summaries for active bills.
 */
export function computeAllBillSummaries(params: {
  bills: BookPurchaseBill[];
  vendors: BookVendor[];
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
}): ComputedBillSummary[] {
  const vendorMap = new Map(params.vendors.map((v) => [v.vendor_id, v]));
  return params.bills
    .filter((b) => b.record_status !== 'Cancelled')
    .map((bill) =>
      computeBillSummary({
        bill,
        vendor: vendorMap.get(bill.vendor_id),
        payments: params.payments,
        returns: params.returns,
        creditAdjustments: params.creditAdjustments,
      })
    );
}

/**
 * Computes Overview KPIs dynamically from filtered bills and vendors.
 */
export function computeOverviewSummary(params: {
  billSummaries: ComputedBillSummary[];
  vendors: BookVendor[];
  selectedVendorId?: string;
}): OverviewSummary {
  const { billSummaries, vendors, selectedVendorId } = params;
  const activeVendors = selectedVendorId
    ? vendors.filter((v) => v.vendor_id === selectedVendorId && v.is_active).length
    : vendors.filter((v) => v.is_active).length;

  let grossP = 0;
  let discP = 0;
  let netP = 0;
  let retQty = 0;
  let retAmtP = 0;
  let payP = 0;
  let netOutP = 0;
  let posOutP = 0;
  let availCreditP = 0;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;
  let creditCount = 0;

  for (const s of billSummaries) {
    grossP += toPaise(s.gross_amount);
    discP += toPaise(s.discount_amount);
    netP += toPaise(s.net_bill_amount);
    retQty += s.return_pcs;
    retAmtP += toPaise(s.return_amount);
    payP += toPaise(s.total_payment);
    const dueP = toPaise(s.due_amount);
    netOutP += dueP;
    if (dueP > 0) posOutP += dueP;
    if (dueP < 0) availCreditP += Math.abs(dueP);

    if (s.status === 'Paid') paidCount++;
    else if (s.status === 'Partial') partialCount++;
    else if (s.status === 'Unpaid') unpaidCount++;
    else if (s.status === 'Credit') creditCount++;
  }

  return {
    activeVendors,
    totalBills: billSummaries.length,
    totalGrossPurchase: fromPaise(grossP),
    totalDiscount: fromPaise(discP),
    netPurchase: fromPaise(netP),
    totalReturnQty: retQty,
    totalReturnAmount: fromPaise(retAmtP),
    totalPaymentAmount: fromPaise(payP),
    totalOutstandingAmount: fromPaise(netOutP),
    positiveReceivableDue: fromPaise(posOutP),
    availableCreditBalance: fromPaise(availCreditP),
    paidBillsCount: paidCount,
    partialBillsCount: partialCount,
    unpaidBillsCount: unpaidCount,
    creditBillsCount: creditCount,
  };
}

/**
 * Computes vendor-wise aggregated financial rows.
 */
export function computeVendorSummaries(params: {
  vendors: BookVendor[];
  billSummaries: ComputedBillSummary[];
}): VendorSummaryRow[] {
  const byVendor = new Map<string, ComputedBillSummary[]>();
  for (const s of params.billSummaries) {
    const arr = byVendor.get(s.vendor_id) || [];
    arr.push(s);
    byVendor.set(s.vendor_id, arr);
  }

  return params.vendors.map((vendor) => {
    const rows = byVendor.get(vendor.vendor_id) || [];
    let grossP = 0;
    let discP = 0;
    let netP = 0;
    let retQty = 0;
    let retAmtP = 0;
    let payP = 0;
    let outP = 0;
    let creditP = 0;
    let paidBills = 0;
    let partialBills = 0;
    let unpaidBills = 0;
    let creditBills = 0;

    for (const r of rows) {
      grossP += toPaise(r.gross_amount);
      discP += toPaise(r.discount_amount);
      netP += toPaise(r.net_bill_amount);
      retQty += r.return_pcs;
      retAmtP += toPaise(r.return_amount);
      payP += toPaise(r.total_payment);
      const dueP = toPaise(r.due_amount);
      outP += dueP;
      if (dueP < 0) creditP += Math.abs(dueP);
      if (r.status === 'Paid') paidBills++;
      else if (r.status === 'Partial') partialBills++;
      else if (r.status === 'Unpaid') unpaidBills++;
      else if (r.status === 'Credit') creditBills++;
    }

    return {
      vendor,
      totalBills: rows.length,
      paidBills,
      partialBills,
      unpaidBills,
      creditBills,
      grossPurchase: fromPaise(grossP),
      totalDiscount: fromPaise(discP),
      netPurchase: fromPaise(netP),
      returnQty: retQty,
      returnAmount: fromPaise(retAmtP),
      totalPayments: fromPaise(payP),
      netOutstanding: fromPaise(outP),
      availableCredit: fromPaise(creditP),
    };
  });
}

/**
 * Builds chronological vendor ledger with running payable balance in integer paise.
 * Credit (+): Purchase Bill increases payable.
 * Debit (-): Completed Payment or Approved Book Return decreases payable.
 */
export function buildVendorLedger(params: {
  vendorId: string;
  academicYear?: string;
  billSummaries: ComputedBillSummary[];
  payments: BookBillPayment[];
  returns: BookBillReturn[];
  creditAdjustments: BookVendorCreditAdjustment[];
  returnLabel?: 'Book Return' | 'Goods Return';
}): VendorLedgerRow[] {
  const { vendorId, academicYear, billSummaries, payments, returns, creditAdjustments, returnLabel = 'Book Return' } = params;
  const billMap = new Map(billSummaries.map((s) => [s.bill_id, s]));

  const entries: Omit<VendorLedgerRow, 'running_balance'>[] = [];

  for (const s of billSummaries) {
    if (s.vendor_id !== vendorId) continue;
    if (academicYear && s.academic_year !== academicYear) continue;
    entries.push({
      entry_id: `bill_${s.bill_id}`,
      vendor_id: s.vendor_id,
      vendor_name: s.vendor_name,
      academic_year: s.academic_year,
      entry_date: s.bill_date,
      entry_type: 'Purchase Bill',
      bill_id: s.bill_id,
      reference_no: s.bill_number,
      payment_mode: '—',
      bank_name: '—',
      debit_amount: 0,
      credit_amount: s.net_bill_amount,
      narration:
        s.manual_net_override && s.override_reason
          ? `Bill ${s.bill_number} (Gross ${formatINR(s.gross_amount)}, Manual Override: ${s.override_reason})`
          : `Bill ${s.bill_number} (Gross ${formatINR(s.gross_amount)}, Disc ${s.discount_percentage}%)`,
      sort_ts: `${s.bill_date}_1_${s.bill.created_at || ''}`,
    });
  }

  for (const p of payments) {
    if (p.vendor_id !== vendorId) continue;
    if (academicYear && p.academic_year !== academicYear) continue;
    const bill = billMap.get(p.bill_id);
    if (!bill) continue;
    const isCompleted = p.status === 'Completed';
    entries.push({
      entry_id: `pay_${p.payment_id}`,
      vendor_id: p.vendor_id,
      vendor_name: bill.vendor_name,
      academic_year: p.academic_year,
      entry_date: p.payment_date,
      entry_type: isCompleted ? 'Payment' : 'Payment Reversed',
      bill_id: p.bill_id,
      reference_no: p.reference_no || `${bill.bill_number} #${p.installment_no}`,
      payment_mode: p.payment_mode,
      bank_name: p.bank_name || '—',
      debit_amount: isCompleted ? round2(p.payment_amount) : 0,
      credit_amount: 0,
      narration: `Bill ${bill.bill_number} · Inst #${p.installment_no}${
        !isCompleted ? ` [REVERSED: ${p.reverse_reason || 'Cancelled'}]` : ''
      }${p.remarks ? ` · ${p.remarks}` : ''}`,
      sort_ts: `${p.payment_date}_2_${p.created_at || ''}`,
    });
  }

  for (const r of returns) {
    if (r.vendor_id !== vendorId) continue;
    if (academicYear && r.academic_year !== academicYear) continue;
    const bill = billMap.get(r.bill_id);
    if (!bill) continue;
    const isApproved = r.approval_status === 'Approved';
    entries.push({
      entry_id: `ret_${r.return_id}`,
      vendor_id: r.vendor_id,
      vendor_name: bill.vendor_name,
      academic_year: r.academic_year,
      entry_date: r.return_date,
      entry_type: isApproved ? `${returnLabel} (Approved)` : `${returnLabel} (Pending)`,
      bill_id: r.bill_id,
      reference_no: r.credit_note_number || `RET-${bill.bill_number}`,
      payment_mode: '—',
      bank_name: '—',
      debit_amount: isApproved ? round2(r.return_credit_amount) : 0,
      credit_amount: 0,
      narration: `Returned ${r.return_quantity} pcs against Bill ${bill.bill_number} (${r.approval_status})${
        r.return_reason ? ` · ${r.return_reason}` : ''
      }`,
      sort_ts: `${r.return_date}_3_${r.created_at || ''}`,
    });
  }

  for (const a of creditAdjustments) {
    if (a.vendor_id !== vendorId || a.status !== 'Applied') continue;
    if (academicYear && a.academic_year !== academicYear) continue;
    const src = billMap.get(a.source_bill_id);
    const tgt = billMap.get(a.target_bill_id);
    if (!src && !tgt) continue;
    entries.push({
      entry_id: `adj_${a.adjustment_id}`,
      vendor_id: a.vendor_id,
      vendor_name: src?.vendor_name || tgt?.vendor_name || '',
      academic_year: a.academic_year,
      entry_date: a.adjustment_date,
      entry_type: 'Credit Adjustment',
      bill_id: a.target_bill_id,
      reference_no: `${src?.bill_number || '?'} -> ${tgt?.bill_number || '?'}`,
      payment_mode: 'Credit Transfer',
      bank_name: '—',
      debit_amount: 0,
      credit_amount: 0, // Internal cross-bill allocation — net vendor balance unchanged
      narration: `Transferred ${formatINR(a.adjusted_amount, true)} credit from Bill ${src?.bill_number || ''} to Bill ${tgt?.bill_number || ''}${
        a.remarks ? ` · ${a.remarks}` : ''
      }`,
      sort_ts: `${a.adjustment_date}_4_${a.created_at || ''}`,
    });
  }

  entries.sort((a, b) => a.sort_ts.localeCompare(b.sort_ts));

  let runningP = 0;
  return entries.map((e) => {
    runningP += toPaise(e.credit_amount) - toPaise(e.debit_amount);
    return {
      ...e,
      running_balance: fromPaise(runningP),
    };
  });
}

export interface AcceptanceTestResult {
  id: number;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

/**
 * Comprehensive verification suite covering paise arithmetic, per-bill discounts,
 * manual overrides, unlimited installments, overpayment prevention logic,
 * book returns, credit after full payment, cross-bill adjustments, and reversals.
 */
export function runSimplifiedFinancialVerification(): AcceptanceTestResult[] {
  const results: AcceptanceTestResult[] = [];
  const baseVendor: BookVendor = {
    vendor_id: 'v1',
    vendor_code: 'BV-001',
    vendor_name: 'Demo Booksellers',
    vendor_type: 'Distributor',
    contact_person: 'A. Roy',
    mobile: '9800000000',
    default_discount_pct: 25,
    status: 'Active',
    is_active: true,
  };

  // 1. Paise precision on fractional discount (no IEEE-754 drift)
  const calc1 = calculateBillLineValues({ grossAmount: 19999.99, discountPercentage: 27.5 });
  // 1999999 paise * 2750 bps / 10000 = 549999.725 -> 550000 paise = 5500.00; net = 14499.99
  results.push({
    id: 1,
    name: 'Exact Paise Discount & Net Calculation (₹19,999.99 @ 27.5%)',
    passed: calc1.discountAmount === 5500 && calc1.netBillAmount === 14499.99,
    expected: 'Disc ₹5,500.00 · Net ₹14,499.99',
    actual: `Disc ${formatINR(calc1.discountAmount, true)} · Net ${formatINR(calc1.netBillAmount, true)}`,
  });

  // 2. Manual Net Override
  const bill2: BookPurchaseBill = {
    bill_id: 'b2',
    internal_bill_no: 'SB-2',
    vendor_bill_no: 'INV-102',
    bill_date: '2026-04-05',
    academic_year: '2026-27',
    vendor_id: 'v1',
    vendor_name: 'Demo Booksellers',
    gross_amount: 10000,
    discount_percentage: 20,
    discount_amount: 2000,
    net_bill_amount: 7950,
    manual_net_override: true,
    manual_net_amount: 7950,
    override_reason: 'Invoice rounded down by vendor',
    record_status: 'Active',
  };
  const sum2 = computeBillSummary({ bill: bill2, vendor: baseVendor, payments: [], returns: [], creditAdjustments: [] });
  results.push({
    id: 2,
    name: 'Authorized Manual Net Override',
    passed: sum2.net_bill_amount === 7950 && sum2.due_amount === 7950 && sum2.status === 'Unpaid',
    expected: 'Net ₹7,950.00 · Due ₹7,950.00 · Unpaid',
    actual: `Net ${formatINR(sum2.net_bill_amount, true)} · Due ${formatINR(sum2.due_amount, true)} · ${sum2.status}`,
  });

  // 3. Multiple Installments + Multiple Payment Modes
  const pays3: BookBillPayment[] = [
    {
      payment_id: 'p1', bill_id: 'b2', vendor_id: 'v1', academic_year: '2026-27',
      installment_no: 1, payment_date: '2026-04-10', payment_amount: 3000,
      payment_mode: 'UPI', bank_name: 'SBI', status: 'Completed',
    },
    {
      payment_id: 'p2', bill_id: 'b2', vendor_id: 'v1', academic_year: '2026-27',
      installment_no: 2, payment_date: '2026-04-20', payment_amount: 2950,
      payment_mode: 'NEFT', bank_name: 'HDFC', status: 'Completed',
    },
  ];
  const sum3 = computeBillSummary({ bill: bill2, vendor: baseVendor, payments: pays3, returns: [], creditAdjustments: [] });
  results.push({
    id: 3,
    name: 'Installment-wise Payments & Multiple Mode Detection',
    passed: sum3.total_payment === 5950 && sum3.due_amount === 2000 && sum3.payment_mode === 'Multiple' && sum3.status === 'Partial',
    expected: 'Paid ₹5,950 · Due ₹2,000 · Mode Multiple · Partial',
    actual: `Paid ${formatINR(sum3.total_payment)} · Due ${formatINR(sum3.due_amount)} · Mode ${sum3.payment_mode} · ${sum3.status}`,
  });

  // 4. Book Return Pending vs Approved
  const retPending: BookBillReturn = {
    return_id: 'r1', bill_id: 'b2', vendor_id: 'v1', academic_year: '2026-27',
    return_date: '2026-04-25', return_quantity: 10, return_credit_amount: 2000,
    approval_status: 'Pending',
  };
  const sum4a = computeBillSummary({ bill: bill2, vendor: baseVendor, payments: pays3, returns: [retPending], creditAdjustments: [] });
  const retApproved: BookBillReturn = { ...retPending, approval_status: 'Approved' };
  const sum4b = computeBillSummary({ bill: bill2, vendor: baseVendor, payments: pays3, returns: [retApproved], creditAdjustments: [] });
  results.push({
    id: 4,
    name: 'Pending vs Approved Return Credit',
    passed: sum4a.due_amount === 2000 && sum4b.due_amount === 0 && sum4b.status === 'Paid',
    expected: 'Pending Due ₹2,000 · Approved Due ₹0 (Paid)',
    actual: `Pending Due ${formatINR(sum4a.due_amount)} · Approved Due ${formatINR(sum4b.due_amount)} (${sum4b.status})`,
  });

  // 5. Return After Full Payment -> Negative Due (Credit Status) & Cross-Bill Adjustment
  const billPaid: BookPurchaseBill = { ...bill2, bill_id: 'b_paid', vendor_bill_no: 'INV-103', gross_amount: 10000, discount_percentage: 0, discount_amount: 0, net_bill_amount: 10000, manual_net_override: false };
  const payFull: BookBillPayment = { payment_id: 'pf', bill_id: 'b_paid', vendor_id: 'v1', academic_year: '2026-27', installment_no: 1, payment_date: '2026-04-12', payment_amount: 10000, payment_mode: 'Cash', status: 'Completed' };
  const retAfterPaid: BookBillReturn = { return_id: 'r2', bill_id: 'b_paid', vendor_id: 'v1', academic_year: '2026-27', return_date: '2026-04-28', return_quantity: 5, return_credit_amount: 1500, approval_status: 'Approved' };
  const sum5Credit = computeBillSummary({ bill: billPaid, vendor: baseVendor, payments: [payFull], returns: [retAfterPaid], creditAdjustments: [] });

  const billNext: BookPurchaseBill = { ...billPaid, bill_id: 'b_next', vendor_bill_no: 'INV-104', net_bill_amount: 5000, gross_amount: 5000 };
  const adj5: BookVendorCreditAdjustment = {
    adjustment_id: 'adj5', vendor_id: 'v1', source_bill_id: 'b_paid', target_bill_id: 'b_next',
    academic_year: '2026-27', adjustment_date: '2026-05-01', adjusted_amount: 1500, status: 'Applied',
  };
  const sum5SrcAfter = computeBillSummary({ bill: billPaid, vendor: baseVendor, payments: [payFull], returns: [retAfterPaid], creditAdjustments: [adj5] });
  const sum5TgtAfter = computeBillSummary({ bill: billNext, vendor: baseVendor, payments: [], returns: [], creditAdjustments: [adj5] });

  results.push({
    id: 5,
    name: 'Return After Full Payment (Credit) + Cross-Bill Adjustment',
    passed:
      sum5Credit.due_amount === -1500 &&
      sum5Credit.status === 'Credit' &&
      sum5SrcAfter.due_amount === 0 &&
      sum5SrcAfter.status === 'Paid' &&
      sum5TgtAfter.due_amount === 3500 &&
      sum5TgtAfter.status === 'Partial',
    expected: 'Before: -₹1,500 (Credit) · After: Src ₹0 (Paid), Tgt ₹3,500 (Partial)',
    actual: `Before: ${formatINR(sum5Credit.due_amount)} (${sum5Credit.status}) · After: Src ${formatINR(sum5SrcAfter.due_amount)}, Tgt ${formatINR(sum5TgtAfter.due_amount)}`,
  });

  // 6. Payment Reversal Restores Due Amount
  const paysReversed: BookBillPayment[] = [
    pays3[0],
    { ...pays3[1], status: 'Reversed', reverse_reason: 'Cheque bounced' },
  ];
  const sum6 = computeBillSummary({ bill: bill2, vendor: baseVendor, payments: paysReversed, returns: [], creditAdjustments: [] });
  results.push({
    id: 6,
    name: 'Payment Reversal Restores Bill Balance',
    passed: sum6.total_payment === 3000 && sum6.due_amount === 4950 && sum6.status === 'Partial',
    expected: 'Paid ₹3,000 · Due ₹4,950 (Partial)',
    actual: `Paid ${formatINR(sum6.total_payment)} · Due ${formatINR(sum6.due_amount)} (${sum6.status})`,
  });

  return results;
}
