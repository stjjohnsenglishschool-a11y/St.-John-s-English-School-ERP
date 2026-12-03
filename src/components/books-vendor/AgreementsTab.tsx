import React, { useState } from 'react';
import { FileCheck2, Plus, Trash2, X } from 'lucide-react';
import { BooksVendorState, upsertBvRecord } from '../../lib/booksVendorDb';
import { formatDateIN, round2, todayISO } from '../../lib/booksVendorEngine';
import {
  AgreementDiscountRule,
  AgreementPaymentTerm,
  ReturnAdjustmentMethod,
  VendorAgreement,
} from '../../lib/booksVendorTypes';

interface AgreementsTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  academicYear: string;
  classes: string[];
  setToast: (msg: string) => void;
}

const ADJUSTMENT_METHODS: ReturnAdjustmentMethod[] = [
  'Adjust Final Unpaid Installment',
  'Adjust Next Unpaid Installment',
  'Adjust Proportionally Across Installments',
  'Adjust Oldest Outstanding Bill',
  'Carry Forward to Future Purchase',
  'Direct Vendor Refund',
];

export default function AgreementsTab({
  state,
  setState,
  academicYear,
  classes,
  setToast,
}: AgreementsTabProps) {
  const [modal, setModal] = useState<VendorAgreement | null>(null);
  const [vendorFilter, setVendorFilter] = useState('');

  const agreements = state.agreements.filter(
    (a) =>
      (!academicYear || a.academic_year === academicYear) &&
      (!vendorFilter || a.vendor_id === vendorFilter)
  );

  const openNewAgreement = () => {
    const firstVendor = state.vendors[0];
    setModal({
      agreement_id: '',
      agreement_no: `AG-${academicYear.slice(0, 4)}-${String(state.agreements.length + 1).padStart(3, '0')}`,
      version: 1,
      vendor_id: firstVendor?.vendor_id || '',
      vendor_name: firstVendor?.vendor_name || '',
      academic_year: academicYear,
      title: 'Annual Textbook & Workbook Supply Agreement',
      effective_from: todayISO(),
      effective_to: '2027-03-31',
      default_discount_pct: firstVendor?.default_discount_pct ?? 30,
      discount_rules: [],
      payment_terms: [
        {
          term_id: `t_${Date.now()}_1`,
          installment_no: 1,
          installment_name: '1st Installment (On Delivery)',
          calculation_type: 'Percentage',
          percentage: 30,
          fixed_amount: 0,
          due_basis: 'Invoice Date',
          credit_days: 0,
        },
        {
          term_id: `t_${Date.now()}_2`,
          installment_no: 2,
          installment_name: '2nd Installment (30 Days)',
          calculation_type: 'Percentage',
          percentage: 30,
          fixed_amount: 0,
          due_basis: 'Invoice Date',
          credit_days: 30,
        },
        {
          term_id: `t_${Date.now()}_3`,
          installment_no: 3,
          installment_name: 'Final Installment (60 Days)',
          calculation_type: 'Percentage',
          percentage: 40,
          fixed_amount: 0,
          due_basis: 'Invoice Date',
          credit_days: 60,
        },
      ],
      return_allowed: true,
      max_return_pct: 25,
      return_deadline: '2026-12-31',
      return_deduction_pct: 0,
      return_adjustment_method: 'Adjust Final Unpaid Installment',
      status: 'Active',
    });
  };

  const openAmendedVersion = (orig: VendorAgreement) => {
    setModal({
      ...orig,
      agreement_id: '',
      version: (orig.version || 1) + 1,
      status: 'Active',
      discount_rules: orig.discount_rules.map((r) => ({ ...r })),
      payment_terms: orig.payment_terms.map((t) => ({ ...t })),
    });
  };

  const handleSaveAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal || !modal.vendor_id) {
      setToast('Please select a vendor.');
      return;
    }

    const pctTerms = modal.payment_terms.filter((t) => t.calculation_type === 'Percentage');
    if (pctTerms.length === modal.payment_terms.length) {
      const totalPct = round2(pctTerms.reduce((s, t) => s + (Number(t.percentage) || 0), 0));
      if (Math.abs(totalPct - 100) > 0.01) {
        setToast(`Percentage-based payment terms must total exactly 100% (currently ${totalPct}%).`);
        return;
      }
    }

    const vendor = state.vendors.find((v) => v.vendor_id === modal.vendor_id);
    const payload: VendorAgreement = {
      ...modal,
      agreement_id: modal.agreement_id || `ag_${Date.now()}`,
      vendor_name: vendor?.vendor_name || modal.vendor_name,
      created_at: modal.created_at || new Date().toISOString(),
    };

    // If creating a new version of an existing agreement_no, mark older Active versions as Superseded
    let list = [...state.agreements];
    if (!modal.agreement_id) {
      const olderActive = list.filter(
        (a) => a.agreement_no === payload.agreement_no && a.status === 'Active'
      );
      for (const old of olderActive) {
        const resOld = await upsertBvRecord(
          'book_vendor_agreements',
          'agreement_id',
          { ...old, status: 'Superseded' as const },
          list
        );
        list = resOld.list;
      }
    }

    const res = await upsertBvRecord('book_vendor_agreements', 'agreement_id', payload, list);
    setState((prev) => ({ ...prev, agreements: res.list }));
    setModal(null);
    setToast(`Saved Agreement ${payload.agreement_no} v${payload.version}`);
  };

  const addDiscountRule = () => {
    if (!modal) return;
    const rule: AgreementDiscountRule = {
      rule_id: `dr_${Date.now()}_${modal.discount_rules.length}`,
      rule_type: 'Publisher',
      target_id: state.publishers[0]?.publisher_id || '',
      target_label: state.publishers[0]?.publisher_name || '',
      discount_pct: modal.default_discount_pct,
      priority: modal.discount_rules.length + 1,
      stackable: false,
    };
    setModal({ ...modal, discount_rules: [...modal.discount_rules, rule] });
  };

  const addPaymentTerm = () => {
    if (!modal) return;
    const nextNo = modal.payment_terms.length + 1;
    const term: AgreementPaymentTerm = {
      term_id: `pt_${Date.now()}_${nextNo}`,
      installment_no: nextNo,
      installment_name: `Installment ${nextNo}`,
      calculation_type: 'Percentage',
      percentage: 0,
      fixed_amount: 0,
      due_basis: 'Invoice Date',
      credit_days: nextNo * 30,
    };
    setModal({ ...modal, payment_terms: [...modal.payment_terms, term] });
  };

  const totalTermPct = modal
    ? round2(
        modal.payment_terms
          .filter((t) => t.calculation_type === 'Percentage')
          .reduce((s, t) => s + (Number(t.percentage) || 0), 0)
      )
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-3">
          <select
            value={vendorFilter}
            onChange={(e) => setVendorFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800"
          >
            <option value="">All Vendors</option>
            {state.vendors.map((v) => (
              <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>
            ))}
          </select>
          <span className="text-xs text-slate-500">
            Approved active agreements remain version-locked; amendments create new versions.
          </span>
        </div>

        <button
          type="button"
          onClick={openNewAgreement}
          disabled={state.vendors.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" /> New Vendor Agreement
        </button>
      </div>

      {/* Agreements List */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {agreements.length === 0 ? (
          <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            No vendor agreements found for {academicYear}. Register a vendor first, then create an agreement defining publisher/book discounts, installment terms, and return policies.
          </div>
        ) : (
          agreements.map((ag) => (
            <div key={ag.agreement_id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-800">{ag.agreement_no}</span>
                    <span>·</span>
                    <span>v{ag.version}</span>
                    <span>·</span>
                    <span
                      className={`font-semibold ${
                        ag.status === 'Active' ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      {ag.status}
                    </span>
                  </div>
                  <h4 className="mt-1 text-sm font-bold text-slate-900">{ag.title}</h4>
                  <div className="text-xs text-slate-600">
                    Vendor: <strong>{ag.vendor_name}</strong> · Valid {formatDateIN(ag.effective_from)} to {formatDateIN(ag.effective_to)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openAmendedVersion(ag)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileCheck2 className="h-3.5 w-3.5" /> Amend (v{ag.version + 1})
                </button>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Default Discount</div>
                  <div className="font-bold text-emerald-700 tabular-nums">{ag.default_discount_pct}%</div>
                  <div className="text-[11px] text-slate-500">{ag.discount_rules.length} specific rules</div>
                </div>
                <div>
                  <div className="text-slate-500">Installment Plan</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {ag.payment_terms.map((t) => `${t.percentage}%`).join(' / ')}
                  </div>
                  <div className="text-[11px] text-slate-500">{ag.payment_terms.length} installments</div>
                </div>
                <div>
                  <div className="text-slate-500">Return Limit &amp; Policy</div>
                  <div className="font-bold text-slate-900 tabular-nums">
                    {ag.return_allowed ? `Up to ${ag.max_return_pct}%` : 'No Returns'}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">{ag.return_adjustment_method}</div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Agreement Builder Modal */}
      {modal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setModal(null)}>
          <form
            onSubmit={handleSaveAgreement}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Vendor Commercial Agreement · {modal.agreement_no} (v{modal.version})
                </h3>
                <p className="text-xs text-slate-500">
                  Configure publisher/book discount rules, unlimited installment schedules, and return adjustment policies
                </p>
              </div>
              <button type="button" onClick={() => setModal(null)}><X className="h-5 w-5 text-slate-500" /></button>
            </div>

            <div className="space-y-6 p-6 text-xs">
              {/* Header Fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="font-semibold text-slate-700">Vendor *</span>
                  <select
                    required
                    value={modal.vendor_id}
                    onChange={(e) => {
                      const v = state.vendors.find((x) => x.vendor_id === e.target.value);
                      setModal({
                        ...modal,
                        vendor_id: e.target.value,
                        vendor_name: v?.vendor_name || '',
                        default_discount_pct: v?.default_discount_pct ?? modal.default_discount_pct,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="">Select Vendor</option>
                    {state.vendors.map((v) => (
                      <option key={v.vendor_id} value={v.vendor_id}>{v.vendor_name}</option>
                    ))}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="font-semibold text-slate-700">Agreement Title *</span>
                  <input
                    required
                    value={modal.title}
                    onChange={(e) => setModal({ ...modal, title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Effective From</span>
                  <input
                    type="date"
                    value={modal.effective_from}
                    onChange={(e) => setModal({ ...modal, effective_from: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Effective To</span>
                  <input
                    type="date"
                    value={modal.effective_to}
                    onChange={(e) => setModal({ ...modal, effective_to: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-semibold text-slate-700">Default Discount (%)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={modal.default_discount_pct}
                    onChange={(e) => setModal({ ...modal, default_discount_pct: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>

              {/* Section 1: Discount Rules */}
              <div className="border-t border-slate-200 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Publisher &amp; Book-wise Discount Rules</h4>
                    <p className="text-[11px] text-slate-500">
                      Specific book or fixed-rate rules automatically take precedence over general publisher/vendor discounts.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addDiscountRule}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Discount Rule
                  </button>
                </div>
                {modal.discount_rules.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50">
                        <tr>
                          <th className="px-2.5 py-2">Rule Type</th>
                          <th className="px-2.5 py-2">Target (Book / Publisher / Class)</th>
                          <th className="px-2.5 py-2">Discount %</th>
                          <th className="px-2.5 py-2">Fixed Rate (₹)</th>
                          <th className="px-2.5 py-2">Priority</th>
                          <th className="px-2.5 py-2">Stack</th>
                          <th className="px-2.5 py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {modal.discount_rules.map((r, idx) => (
                          <tr key={r.rule_id} className="border-b border-slate-100">
                            <td className="px-2 py-1.5">
                              <select
                                value={r.rule_type}
                                onChange={(e) => {
                                  const next = [...modal.discount_rules];
                                  next[idx] = { ...r, rule_type: e.target.value as AgreementDiscountRule['rule_type'], target_id: '', target_label: '' };
                                  setModal({ ...modal, discount_rules: next });
                                }}
                                className="rounded border border-slate-300 px-2 py-1"
                              >
                                {['Book', 'Publisher', 'Class', 'Category', 'Slab'].map((t) => (
                                  <option key={t} value={t}>{t}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-2 py-1.5">
                              {r.rule_type === 'Book' ? (
                                <select
                                  value={r.target_id || ''}
                                  onChange={(e) => {
                                    const b = state.books.find((x) => x.book_id === e.target.value);
                                    const next = [...modal.discount_rules];
                                    next[idx] = { ...r, target_id: e.target.value, target_label: b?.title || '' };
                                    setModal({ ...modal, discount_rules: next });
                                  }}
                                  className="w-full rounded border border-slate-300 px-2 py-1"
                                >
                                  <option value="">Select Book</option>
                                  {state.books.map((b) => <option key={b.book_id} value={b.book_id}>{b.title} ({b.edition})</option>)}
                                </select>
                              ) : r.rule_type === 'Publisher' ? (
                                <select
                                  value={r.target_id || ''}
                                  onChange={(e) => {
                                    const p = state.publishers.find((x) => x.publisher_id === e.target.value);
                                    const next = [...modal.discount_rules];
                                    next[idx] = { ...r, target_id: e.target.value, target_label: p?.publisher_name || '' };
                                    setModal({ ...modal, discount_rules: next });
                                  }}
                                  className="w-full rounded border border-slate-300 px-2 py-1"
                                >
                                  <option value="">Select Publisher</option>
                                  {state.publishers.map((p) => <option key={p.publisher_id} value={p.publisher_id}>{p.publisher_name}</option>)}
                                </select>
                              ) : r.rule_type === 'Class' ? (
                                <select
                                  value={r.target_label}
                                  onChange={(e) => {
                                    const next = [...modal.discount_rules];
                                    next[idx] = { ...r, target_label: e.target.value };
                                    setModal({ ...modal, discount_rules: next });
                                  }}
                                  className="w-full rounded border border-slate-300 px-2 py-1"
                                >
                                  <option value="">Select Class</option>
                                  {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                              ) : (
                                <input
                                  value={r.target_label}
                                  placeholder={r.rule_type === 'Slab' ? 'Min Qty / Order Slab' : 'Category name'}
                                  onChange={(e) => {
                                    const next = [...modal.discount_rules];
                                    next[idx] = { ...r, target_label: e.target.value };
                                    setModal({ ...modal, discount_rules: next });
                                  }}
                                  className="w-full rounded border border-slate-300 px-2 py-1"
                                />
                              )}
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={r.discount_pct}
                                onChange={(e) => {
                                  const next = [...modal.discount_rules];
                                  next[idx] = { ...r, discount_pct: Number(e.target.value) };
                                  setModal({ ...modal, discount_rules: next });
                                }}
                                className="w-20 rounded border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="number"
                                step="0.01"
                                value={r.fixed_rate || ''}
                                placeholder="Optional"
                                onChange={(e) => {
                                  const next = [...modal.discount_rules];
                                  next[idx] = { ...r, fixed_rate: e.target.value ? Number(e.target.value) : undefined };
                                  setModal({ ...modal, discount_rules: next });
                                }}
                                className="w-24 rounded border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="number"
                                value={r.priority}
                                onChange={(e) => {
                                  const next = [...modal.discount_rules];
                                  next[idx] = { ...r, priority: Number(e.target.value) };
                                  setModal({ ...modal, discount_rules: next });
                                }}
                                className="w-16 rounded border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <input
                                type="checkbox"
                                checked={r.stackable}
                                onChange={(e) => {
                                  const next = [...modal.discount_rules];
                                  next[idx] = { ...r, stackable: e.target.checked };
                                  setModal({ ...modal, discount_rules: next });
                                }}
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setModal({
                                    ...modal,
                                    discount_rules: modal.discount_rules.filter((_, i) => i !== idx),
                                  })
                                }
                                className="text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Section 2: Unlimited Dynamic Payment Terms */}
              <div className="border-t border-slate-200 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Payment Installment Terms (Total: <span className={Math.abs(totalTermPct - 100) <= 0.01 ? 'text-emerald-700' : 'text-rose-600'}>{totalTermPct}%</span>)
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Add unlimited installments (e.g., 30% / 30% / 40% or 25% quarterly). Percentage schedules must sum to 100%.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addPaymentTerm}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Installment
                  </button>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-2.5 py-2">#</th>
                        <th className="px-2.5 py-2">Installment Label</th>
                        <th className="px-2.5 py-2">Type</th>
                        <th className="px-2.5 py-2">Pct (%)</th>
                        <th className="px-2.5 py-2">Due Basis</th>
                        <th className="px-2.5 py-2">Credit Days</th>
                        <th className="px-2.5 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {modal.payment_terms.map((t, idx) => (
                        <tr key={t.term_id} className="border-b border-slate-100">
                          <td className="px-2.5 py-1.5 font-mono">{t.installment_no}</td>
                          <td className="px-2 py-1.5">
                            <input
                              value={t.installment_name}
                              onChange={(e) => {
                                const next = [...modal.payment_terms];
                                next[idx] = { ...t, installment_name: e.target.value };
                                setModal({ ...modal, payment_terms: next });
                              }}
                              className="w-full rounded border border-slate-300 px-2 py-1"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={t.calculation_type}
                              onChange={(e) => {
                                const next = [...modal.payment_terms];
                                next[idx] = { ...t, calculation_type: e.target.value as 'Percentage' | 'Fixed' };
                                setModal({ ...modal, payment_terms: next });
                              }}
                              className="rounded border border-slate-300 px-2 py-1"
                            >
                              <option value="Percentage">Percentage</option>
                              <option value="Fixed">Fixed</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              step="0.01"
                              value={t.calculation_type === 'Percentage' ? t.percentage : t.fixed_amount}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                const next = [...modal.payment_terms];
                                next[idx] =
                                  t.calculation_type === 'Percentage'
                                    ? { ...t, percentage: val }
                                    : { ...t, fixed_amount: val };
                                setModal({ ...modal, payment_terms: next });
                              }}
                              className="w-20 rounded border border-slate-300 px-2 py-1"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={t.due_basis}
                              onChange={(e) => {
                                const next = [...modal.payment_terms];
                                next[idx] = { ...t, due_basis: e.target.value as AgreementPaymentTerm['due_basis'] };
                                setModal({ ...modal, payment_terms: next });
                              }}
                              className="rounded border border-slate-300 px-2 py-1"
                            >
                              {['Invoice Date', 'Delivery Date', 'Agreement Date', 'Fixed Date', 'Return Period End'].map((b) => (
                                <option key={b} value={b}>{b}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              value={t.credit_days}
                              onChange={(e) => {
                                const next = [...modal.payment_terms];
                                next[idx] = { ...t, credit_days: Number(e.target.value) };
                                setModal({ ...modal, payment_terms: next });
                              }}
                              className="w-20 rounded border border-slate-300 px-2 py-1"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            {modal.payment_terms.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const filtered = modal.payment_terms
                                    .filter((_, i) => i !== idx)
                                    .map((x, i) => ({ ...x, installment_no: i + 1 }));
                                  setModal({ ...modal, payment_terms: filtered });
                                }}
                                className="text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Section 3: Return Policy */}
              <div className="border-t border-slate-200 pt-4">
                <h4 className="mb-3 text-sm font-bold text-slate-900">Return &amp; Bill Adjustment Policy</h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <label className="block">
                    <span className="font-semibold text-slate-700">Max Return Limit (%)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={modal.max_return_pct}
                      onChange={(e) => setModal({ ...modal, max_return_pct: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Return Deadline</span>
                    <input
                      type="date"
                      value={modal.return_deadline}
                      onChange={(e) => setModal({ ...modal, return_deadline: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Deduction Fee (%)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={modal.return_deduction_pct}
                      onChange={(e) => setModal({ ...modal, return_deduction_pct: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </label>
                  <label className="block">
                    <span className="font-semibold text-slate-700">Default Credit Adjustment</span>
                    <select
                      value={modal.return_adjustment_method}
                      onChange={(e) => setModal({ ...modal, return_adjustment_method: e.target.value as ReturnAdjustmentMethod })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    >
                      {ADJUSTMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-3.5">
              <button type="button" onClick={() => setModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                Save Agreement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
