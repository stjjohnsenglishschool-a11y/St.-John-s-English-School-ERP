import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  appendAuditLog,
  deleteVendorRecord,
  generateUuid,
  saveVendorRecord,
  syncSchoolVendorMaster,
} from '../../lib/booksVendorDb';
import { formatINR } from '../../lib/booksVendorEngine';
import { BookVendor, BookVendorType, ComputedBillSummary } from '../../lib/booksVendorTypes';

interface VendorMasterTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  billSummaries: ComputedBillSummary[];
  canEditFinance: boolean;
  canViewBankDetails: boolean;
  currentUserName: string;
  currentUserRole: string;
  onOpenVendorLedger: (vendorId: string) => void;
  setToast: (msg: string) => void;
}

function maskAccountNumber(acc?: string): string {
  const s = String(acc || '').trim();
  if (!s) return '—';
  if (s.length <= 4) return '••••';
  return `••••${s.slice(-4)}`;
}

export default function VendorMasterTab({
  state,
  setState,
  billSummaries,
  canEditFinance,
  canViewBankDetails,
  currentUserName,
  currentUserRole,
  onOpenVendorLedger,
  setToast,
}: VendorMasterTabProps) {
  const isOther = state.moduleKey === 'other_vendor';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [syncingMaster, setSyncingMaster] = useState(false);

  const [editModal, setEditModal] = useState<BookVendor | null>(null);
  const [viewVendor, setViewVendor] = useState<BookVendor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookVendor | null>(null);
  const [deletingVendor, setDeletingVendor] = useState(false);

  const vendorTypeOptions = isOther
    ? [
        'Exercise Books',
        'Stationery',
        'Uniforms',
        'Printing',
        'Furniture',
        'IT & Lab',
        'Maintenance',
        'Distributor',
        'Wholesaler',
        'Retailer',
        'Authorized Dealer',
        'Other Supplier',
      ]
    : ['Publisher', 'Distributor', 'Wholesaler', 'Retailer', 'Authorized Dealer', 'Other Supplier'];

  const vendorStatsMap = useMemo(() => {
    const map = new Map<string, { bills: number; netPurchase: number; due: number }>();
    for (const b of billSummaries) {
      const cur = map.get(b.vendor_id) || { bills: 0, netPurchase: 0, due: 0 };
      cur.bills += 1;
      cur.netPurchase += b.net_bill_amount;
      cur.due += b.due_amount;
      map.set(b.vendor_id, cur);
    }
    return map;
  }, [billSummaries]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.vendors.filter((v) => {
      if (statusFilter === 'Active' && !v.is_active) return false;
      if (statusFilter === 'Inactive' && v.is_active) return false;
      if (!q) return true;
      return [
        v.vendor_code,
        v.vendor_name,
        v.contact_person,
        v.mobile,
        v.email,
        v.gstin,
        v.bank_name,
        v.upi_id,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [state.vendors, search, statusFilter]);

  const handleSyncFromSchoolMaster = async () => {
    setSyncingMaster(true);
    try {
      const { list, addedCount } = await syncSchoolVendorMaster(state.vendors, state.moduleKey);
      setState((prev) => ({ ...prev, vendors: list }));
      setToast(
        addedCount > 0
          ? `Synced ${addedCount} vendor(s) from School Vendor Master without duplicates.`
          : 'All existing School Vendor Master records are already present.'
      );
    } catch {
      setToast('Could not sync School Vendor Master.');
    } finally {
      setSyncingMaster(false);
    }
  };

  const handleOpenAdd = () => {
    setEditModal({
      vendor_id: '',
      vendor_code: `${isOther ? 'OV' : 'BV'}-${String(state.vendors.length + 1).padStart(4, '0')}`,
      vendor_name: '',
      vendor_type: isOther ? 'Exercise Books' : 'Distributor',
      contact_person: '',
      mobile: '',
      email: '',
      address: '',
      gstin: '',
      default_discount_pct: 0,
      bank_name: '',
      account_number: '',
      ifsc_code: '',
      upi_id: '',
      remarks: '',
      status: 'Active',
      is_active: true,
    });
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;
    const cleanName = editModal.vendor_name.trim();
    if (!cleanName) {
      setToast('Vendor Name is required.');
      return;
    }

    const dupName = state.vendors.find(
      (v) =>
        v.vendor_id !== editModal.vendor_id &&
        v.vendor_name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (dupName) {
      setToast(`Vendor "${cleanName}" already exists (${dupName.vendor_code}). Duplicate vendors are not allowed.`);
      return;
    }

    const isCreate = !editModal.vendor_id;
    const payload: BookVendor = {
      ...editModal,
      vendor_id: editModal.vendor_id || generateUuid(),
      vendor_name: cleanName,
      default_discount_pct: Math.max(0, Math.min(100, Number(editModal.default_discount_pct) || 0)),
      status: editModal.is_active ? 'Active' : 'Inactive',
    };

    const res = await saveVendorRecord(payload, state.vendors, state.moduleKey);
    const logs = await appendAuditLog(
      {
        entity_type: 'vendor',
        entity_id: payload.vendor_id,
        action: isCreate ? 'CREATE_VENDOR' : 'UPDATE_VENDOR',
        performed_by: currentUserName,
        performed_role: currentUserRole,
        new_values: payload as any,
      },
      state.auditLogs,
      state.moduleKey
    );

    setState((prev) => ({ ...prev, vendors: res.list, auditLogs: logs }));
    setEditModal(null);
    setToast(
      res.syncedToSupabase
        ? `Saved Vendor: ${payload.vendor_name}`
        : `Saved Vendor locally (${res.error || 'run DB migration to sync'}).`
    );
  };

  const handleToggleActive = async (v: BookVendor) => {
    const nextActive = !v.is_active;
    const updated: BookVendor = {
      ...v,
      is_active: nextActive,
      status: nextActive ? 'Active' : 'Inactive',
    };
    const res = await saveVendorRecord(updated, state.vendors, state.moduleKey);
    const logs = await appendAuditLog(
      {
        entity_type: 'vendor',
        entity_id: v.vendor_id,
        action: nextActive ? 'ACTIVATE_VENDOR' : 'DEACTIVATE_VENDOR',
        performed_by: currentUserName,
        performed_role: currentUserRole,
        old_values: { is_active: v.is_active },
        new_values: { is_active: nextActive },
      },
      state.auditLogs,
      state.moduleKey
    );
    setState((prev) => ({ ...prev, vendors: res.list, auditLogs: logs }));
    setToast(`${updated.vendor_name} marked as ${updated.status}.`);
  };

  const handleConfirmDeleteVendor = async () => {
    if (!deleteTarget) return;
    setDeletingVendor(true);
    try {
      const res = await deleteVendorRecord(deleteTarget, state);
      if (!res.ok || !res.list) {
        setToast(res.error || `Could not delete vendor "${deleteTarget.vendor_name}".`);
        return;
      }

      const logs = await appendAuditLog(
        {
          entity_type: 'vendor',
          entity_id: deleteTarget.vendor_id,
          action: 'DELETE_VENDOR',
          performed_by: currentUserName,
          performed_role: currentUserRole,
          old_values: deleteTarget as any,
        },
        state.auditLogs,
        state.moduleKey
      );
      setState((prev) => ({ ...prev, vendors: res.list!, auditLogs: logs }));
      setToast(`Deleted vendor ${deleteTarget.vendor_name} from Supabase and local register.`);
      setDeleteTarget(null);
    } finally {
      setDeletingVendor(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vendor name, mobile, GST, bank..."
              className="h-9 w-64 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-800"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Status ({state.vendors.length})</option>
            <option value="Active">Active ({state.vendors.filter((v) => v.is_active).length})</option>
            <option value="Inactive">Inactive ({state.vendors.filter((v) => !v.is_active).length})</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEditFinance && (
            <>
              {!isOther && (
                <button
                  type="button"
                  onClick={() => void handleSyncFromSchoolMaster()}
                  disabled={syncingMaster}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingMaster ? 'animate-spin' : ''}`} />
                  Sync Existing School Vendors
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#143763]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Vendor
              </button>
            </>
          )}
        </div>
      </div>

      {/* Vendors Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">SL</th>
                <th className="px-3 py-2.5">Vendor Name</th>
                <th className="px-3 py-2.5">Contact &amp; Mobile</th>
                <th className="px-3 py-2.5">Email / GST</th>
                <th className="px-3 py-2.5">Bank / UPI</th>
                <th className="px-3 py-2.5 text-right">Default Disc %</th>
                <th className="px-3 py-2.5 text-right">Total Bills</th>
                <th className="px-3 py-2.5 text-right">Net Balance</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredVendors.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    {isOther
                      ? 'No suppliers match your filter. Click "Add Vendor" to register an Exercise Book or Stationery supplier.'
                      : 'No vendors match your filter. Click "Add Vendor" or "Sync Existing School Vendors".'}
                  </td>
                </tr>
              ) : (
                filteredVendors.map((v, idx) => {
                  const st = vendorStatsMap.get(v.vendor_id) || { bills: 0, netPurchase: 0, due: 0 };
                  return (
                    <tr key={v.vendor_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2 font-mono text-slate-500">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <div className="font-bold text-slate-900">{v.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {v.vendor_code} · {v.address ? v.address.slice(0, 40) : 'No address'}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800">{v.contact_person || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-500">{v.mobile || '—'}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-slate-700">{v.email || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-500">{v.gstin || 'No GST'}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-slate-800">
                          {v.bank_name
                            ? `${v.bank_name} (${
                                canViewBankDetails ? v.account_number || 'No A/C' : maskAccountNumber(v.account_number)
                              })`
                            : 'Bank not set'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {v.ifsc_code ? `IFSC: ${v.ifsc_code}` : ''} {v.upi_id ? `· UPI: ${v.upi_id}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums">
                        {v.default_discount_pct}%
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{st.bills}</td>
                      <td
                        className={`px-3 py-2 text-right font-bold tabular-nums ${
                          st.due < 0 ? 'text-blue-700' : st.due === 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatINR(st.due)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            v.is_active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {v.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenVendorLedger(v.vendor_id)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                            title="View Ledger"
                          >
                            Ledger
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewVendor(v)}
                            className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                            title="View Vendor Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canEditFinance && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditModal({ ...v })}
                                className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                                title="Edit Vendor"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(v)}
                                className={`rounded-md border border-slate-200 p-1 ${
                                  v.is_active
                                    ? 'text-amber-600 hover:bg-amber-50'
                                    : 'text-emerald-600 hover:bg-emerald-50'
                                }`}
                                title={v.is_active ? 'Deactivate Vendor' : 'Activate Vendor'}
                              >
                                <Power className="h-3.5 w-3.5" />
                              </button>
                              {st.bills === 0 && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(v)}
                                  className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50"
                                  title="Delete Vendor (only allowed if no transactions)"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Vendor Modal */}
      {editModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setEditModal(null)}
        >
          <form
            onSubmit={handleSaveVendor}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editModal.vendor_id
                    ? 'Edit Vendor Master'
                    : isOther
                    ? 'Add New Other Vendor (Exercise / Supplier)'
                    : 'Add New Book Vendor'}
                </h3>
                {editModal.vendor_id && (
                  <p className="font-mono text-[10px] text-slate-500">Vendor ID: {editModal.vendor_id}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Name *</span>
                <input
                  required
                  value={editModal.vendor_name}
                  onChange={(e) => setEditModal({ ...editModal, vendor_name: e.target.value })}
                  placeholder={isOther ? 'e.g., Bengal Exercise House' : 'e.g., Oxford Book House'}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Type</span>
                <select
                  value={editModal.vendor_type}
                  onChange={(e) =>
                    setEditModal({ ...editModal, vendor_type: e.target.value as BookVendorType })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {vendorTypeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Contact Person</span>
                <input
                  value={editModal.contact_person}
                  onChange={(e) => setEditModal({ ...editModal, contact_person: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Mobile Number *</span>
                <input
                  required
                  value={editModal.mobile}
                  onChange={(e) => setEditModal({ ...editModal, mobile: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Email Address</span>
                <input
                  type="email"
                  value={editModal.email || ''}
                  onChange={(e) => setEditModal({ ...editModal, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">GST Number (Optional)</span>
                <input
                  value={editModal.gstin || ''}
                  onChange={(e) => setEditModal({ ...editModal, gstin: e.target.value.toUpperCase() })}
                  placeholder="19AABCU9603R1ZM"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Default Discount Percentage (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={editModal.default_discount_pct}
                  onChange={(e) =>
                    setEditModal({ ...editModal, default_discount_pct: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Active / Inactive Status</span>
                <select
                  value={editModal.is_active ? 'Active' : 'Inactive'}
                  onChange={(e) =>
                    setEditModal({
                      ...editModal,
                      is_active: e.target.value === 'Active',
                      status: e.target.value === 'Active' ? 'Active' : 'Inactive',
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Bank Name</span>
                <input
                  value={editModal.bank_name || ''}
                  onChange={(e) => setEditModal({ ...editModal, bank_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">Account Number</span>
                <input
                  value={editModal.account_number || ''}
                  onChange={(e) => setEditModal({ ...editModal, account_number: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">IFSC Code</span>
                <input
                  value={editModal.ifsc_code || ''}
                  onChange={(e) => setEditModal({ ...editModal, ifsc_code: e.target.value.toUpperCase() })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                />
              </label>

              <label className="block">
                <span className="font-semibold text-slate-700">UPI ID</span>
                <input
                  value={editModal.upi_id || ''}
                  onChange={(e) => setEditModal({ ...editModal, upi_id: e.target.value })}
                  placeholder="vendor@okaxis"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Address</span>
                <textarea
                  rows={2}
                  value={editModal.address || ''}
                  onChange={(e) => setEditModal({ ...editModal, address: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Remarks</span>
                <input
                  value={editModal.remarks || ''}
                  onChange={(e) => setEditModal({ ...editModal, remarks: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b213d] px-4 py-2 text-xs font-bold text-white hover:bg-[#143763]"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Save Vendor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* View Vendor Modal */}
      {viewVendor && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4"
          onClick={() => setViewVendor(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{viewVendor.vendor_name}</h3>
                <p className="font-mono text-[11px] text-slate-500">
                  ID: {viewVendor.vendor_id} · Code: {viewVendor.vendor_code}
                </p>
              </div>
              <button type="button" onClick={() => setViewVendor(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 p-5 text-xs">
              <div>
                <span className="text-slate-500">Contact Person:</span>
                <div className="font-semibold text-slate-900">{viewVendor.contact_person || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Mobile:</span>
                <div className="font-mono font-semibold text-slate-900">{viewVendor.mobile || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Email:</span>
                <div className="font-semibold text-slate-900">{viewVendor.email || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">GST Number:</span>
                <div className="font-mono font-semibold text-slate-900">{viewVendor.gstin || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Default Discount:</span>
                <div className="font-semibold text-slate-900">{viewVendor.default_discount_pct}%</div>
              </div>
              <div>
                <span className="text-slate-500">Status:</span>
                <div className="font-bold text-slate-900">{viewVendor.is_active ? 'Active' : 'Inactive'}</div>
              </div>
              <div>
                <span className="text-slate-500">Bank Name:</span>
                <div className="font-semibold text-slate-900">{viewVendor.bank_name || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Account No / IFSC:</span>
                <div className="font-mono font-semibold text-slate-900">
                  {canViewBankDetails
                    ? `${viewVendor.account_number || '—'} / ${viewVendor.ifsc_code || '—'}`
                    : `${maskAccountNumber(viewVendor.account_number)} / ${viewVendor.ifsc_code || '—'}`}
                </div>
              </div>
              <div>
                <span className="text-slate-500">UPI ID:</span>
                <div className="font-mono font-semibold text-slate-900">{viewVendor.upi_id || '—'}</div>
              </div>
              <div>
                <span className="text-slate-500">Remarks:</span>
                <div className="text-slate-800">{viewVendor.remarks || '—'}</div>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500">Address:</span>
                <div className="text-slate-800">{viewVendor.address || '—'}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button
                type="button"
                onClick={() => setViewVendor(null)}
                className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Delete Vendor Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => !deletingVendor && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
          >
            <h3 className="text-sm font-bold text-rose-700">Delete Vendor Permanently?</h3>
            <p className="mt-1.5 text-slate-600">
              This will permanently remove <strong>{deleteTarget.vendor_name}</strong> ({deleteTarget.vendor_code}) from Supabase and this register.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingVendor}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingVendor}
                onClick={() => void handleConfirmDeleteVendor()}
                className="rounded-lg bg-rose-600 px-4 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingVendor ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
