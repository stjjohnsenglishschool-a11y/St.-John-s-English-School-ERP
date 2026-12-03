import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BooksVendorState,
  deleteBvRecord,
  exportToCsv,
  fetchSchoolClassesAndSubjects,
  upsertBvRecord,
} from '../../lib/booksVendorDb';
import { formatINR } from '../../lib/booksVendorEngine';
import {
  BookMasterItem,
  BookPublisher,
  BookVendor,
  BookVendorType,
} from '../../lib/booksVendorTypes';

interface VendorsAndCatalogTabProps {
  state: BooksVendorState;
  setState: React.Dispatch<React.SetStateAction<BooksVendorState>>;
  classes: string[];
  subjects: string[];
  onSelectVendorWorkspace: (vendorId: string) => void;
  setToast: (msg: string) => void;
}

export default function VendorsAndCatalogTab({
  state,
  setState,
  classes,
  subjects,
  onSelectVendorWorkspace,
  setToast,
}: VendorsAndCatalogTabProps) {
  const [subView, setSubView] = useState<'vendors' | 'publishers' | 'books'>('vendors');
  const [search, setSearch] = useState('');

  // Vendor Modal State
  const [vendorModal, setVendorModal] = useState<BookVendor | null>(null);
  // Publisher Modal State
  const [pubModal, setPubModal] = useState<BookPublisher | null>(null);
  // Book Modal State
  const [bookModal, setBookModal] = useState<BookMasterItem | null>(null);

  const filteredVendors = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return state.vendors;
    return state.vendors.filter((v) =>
      [v.vendor_code, v.vendor_name, v.vendor_type, v.contact_person, v.mobile, v.gstin]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [state.vendors, search]);

  const filteredPublishers = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return state.publishers;
    return state.publishers.filter((p) =>
      [p.publisher_code, p.publisher_name, p.contact_person, p.phone, p.gstin]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [state.publishers, search]);

  const filteredBooks = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return state.books;
    return state.books.filter((b) =>
      [b.book_code, b.isbn, b.title, b.publisher_name, b.class_name, b.subject_name, b.edition]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [state.books, search]);

  const handleImportExistingVendors = async () => {
    const { existingVendors } = await fetchSchoolClassesAndSubjects();
    if (!existingVendors.length) {
      setToast('No vendors found in existing Vendor Master table.');
      return;
    }
    let added = 0;
    let currentList = [...state.vendors];
    for (const ev of existingVendors) {
      const exists = currentList.some(
        (bv) =>
          bv.vendor_name.toLowerCase() === String(ev.vendor_name || '').toLowerCase() ||
          (ev.vendor_code && bv.vendor_code === ev.vendor_code)
      );
      if (!exists && ev.vendor_name) {
        const newV: BookVendor = {
          vendor_id: ev.vendor_id || `bv_${Date.now()}_${added}`,
          vendor_code: ev.vendor_code || `BV-${String(currentList.length + 1).padStart(4, '0')}`,
          vendor_name: String(ev.vendor_name),
          vendor_type: (ev.vendor_type as BookVendorType) || 'Distributor',
          contact_person: String(ev.contact_person || ''),
          mobile: String(ev.phone_primary || ''),
          whatsapp: String(ev.whatsapp_number || ''),
          email: String(ev.email || ''),
          default_discount_pct: 25,
          credit_period_days: 45,
          address: String(ev.address || ''),
          status: 'Active',
          is_active: ev.is_active !== false,
          created_at: new Date().toISOString(),
        };
        const res = await upsertBvRecord('book_vendors', 'vendor_id', newV, currentList);
        currentList = res.list;
        added++;
      }
    }
    setState((prev) => ({ ...prev, vendors: currentList }));
    setToast(added > 0 ? `Imported ${added} vendor(s) from School Vendor Master.` : 'All School Vendors are already synced.');
  };

  const saveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorModal) return;
    if (!vendorModal.vendor_name.trim()) {
      setToast('Vendor name is required.');
      return;
    }
    const payload: BookVendor = {
      ...vendorModal,
      vendor_id: vendorModal.vendor_id || `bv_${Date.now()}`,
      vendor_code:
        vendorModal.vendor_code ||
        `BV-${String(state.vendors.length + 1).padStart(4, '0')}`,
      created_at: vendorModal.created_at || new Date().toISOString(),
    };
    const res = await upsertBvRecord('book_vendors', 'vendor_id', payload, state.vendors);
    setState((prev) => ({ ...prev, vendors: res.list }));
    setVendorModal(null);
    setToast(`Saved Book Vendor: ${payload.vendor_name}`);
  };

  const savePublisher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubModal || !pubModal.publisher_name.trim()) {
      setToast('Publisher name is required.');
      return;
    }
    const payload: BookPublisher = {
      ...pubModal,
      publisher_id: pubModal.publisher_id || `pub_${Date.now()}`,
      publisher_code:
        pubModal.publisher_code ||
        `PUB-${String(state.publishers.length + 1).padStart(3, '0')}`,
      created_at: pubModal.created_at || new Date().toISOString(),
    };
    const res = await upsertBvRecord('book_publishers', 'publisher_id', payload, state.publishers);
    setState((prev) => ({ ...prev, publishers: res.list }));
    setPubModal(null);
    setToast(`Saved Publisher: ${payload.publisher_name}`);
  };

  const saveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookModal || !bookModal.title.trim()) {
      setToast('Book title is required.');
      return;
    }
    const pub = state.publishers.find((p) => p.publisher_id === bookModal.publisher_id);
    const payload: BookMasterItem = {
      ...bookModal,
      book_id: bookModal.book_id || `bk_${Date.now()}`,
      book_code:
        bookModal.book_code || `BK-${String(state.books.length + 1).padStart(4, '0')}`,
      publisher_name: pub?.publisher_name || bookModal.publisher_name || '',
      created_at: bookModal.created_at || new Date().toISOString(),
    };
    const res = await upsertBvRecord('book_master', 'book_id', payload, state.books);
    setState((prev) => ({ ...prev, books: res.list }));
    setBookModal(null);
    setToast(`Saved Book: ${payload.title}`);
  };

  const handleDeactivateVendor = async (v: BookVendor) => {
    const hasBills = state.bills.some((b) => b.vendor_id === v.vendor_id);
    if (hasBills) {
      // Deactivate instead of deleting posted vendor references
      const updated = { ...v, status: 'Inactive' as const, is_active: false };
      const res = await upsertBvRecord('book_vendors', 'vendor_id', updated, state.vendors);
      setState((prev) => ({ ...prev, vendors: res.list }));
      setToast(`Deactivated ${v.vendor_name} (historical financial records preserved).`);
      return;
    }
    const res = await deleteBvRecord('book_vendors', 'vendor_id', v.vendor_id, state.vendors);
    setState((prev) => ({ ...prev, vendors: res.list }));
    setToast(`Removed vendor ${v.vendor_name}.`);
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('vendors')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subView === 'vendors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Book Vendors ({state.vendors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('publishers')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subView === 'publishers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Publishers ({state.publishers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('books')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              subView === 'books' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Book Catalogue ({state.books.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${subView}...`}
              className="h-8.5 w-56 rounded-lg border border-slate-300 bg-white pl-8 pr-3 text-xs text-slate-800"
            />
          </div>

          {subView === 'vendors' && (
            <>
              <button
                type="button"
                onClick={handleImportExistingVendors}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Sync from Vendor Master
              </button>
              <button
                type="button"
                onClick={() =>
                  setVendorModal({
                    vendor_id: '',
                    vendor_code: '',
                    vendor_name: '',
                    vendor_type: 'Distributor',
                    contact_person: '',
                    mobile: '',
                    default_discount_pct: 25,
                    credit_period_days: 45,
                    status: 'Active',
                    is_active: true,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Book Vendor
              </button>
            </>
          )}

          {subView === 'publishers' && (
            <button
              type="button"
              onClick={() =>
                setPubModal({
                  publisher_id: '',
                  publisher_code: '',
                  publisher_name: '',
                  contact_person: '',
                  phone: '',
                  email: '',
                  is_active: true,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Publisher
            </button>
          )}

          {subView === 'books' && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'Book_Master_Catalogue.csv',
                    ['Code', 'ISBN', 'Title', 'Publisher', 'Edition', 'Class', 'Subject', 'Category', 'MRP', 'Default Rate', 'Stock', 'Damaged'],
                    filteredBooks.map((b) => [
                      b.book_code,
                      b.isbn,
                      b.title,
                      b.publisher_name,
                      b.edition,
                      b.class_name,
                      b.subject_name,
                      b.category,
                      b.mrp,
                      b.default_purchase_rate,
                      b.current_stock,
                      b.damaged_stock,
                    ])
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export
              </button>
              <button
                type="button"
                onClick={() =>
                  setBookModal({
                    book_id: '',
                    book_code: '',
                    isbn: '',
                    title: '',
                    publisher_id: state.publishers[0]?.publisher_id || '',
                    publisher_name: state.publishers[0]?.publisher_name || '',
                    author: '',
                    edition: '2026-27',
                    class_name: classes[0] || 'CLASS I',
                    subject_name: subjects[0] || 'English',
                    category: 'Textbook',
                    mrp: 0,
                    default_purchase_rate: 0,
                    hsn_code: '4901',
                    tax_rate: 0,
                    current_stock: 0,
                    damaged_stock: 0,
                    rejected_stock: 0,
                    returnable: true,
                    is_active: true,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Book
              </button>
            </>
          )}
        </div>
      </div>

      {/* Vendors Table */}
      {subView === 'vendors' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Vendor Name</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Contact &amp; Phone</th>
                  <th className="px-3 py-2.5">GSTIN / Bank</th>
                  <th className="px-3 py-2.5 text-right">Default Disc</th>
                  <th className="px-3 py-2.5 text-right">Credit Days</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVendors.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                      No book vendors registered. Click &ldquo;Add Book Vendor&rdquo; or sync from School Vendor Master.
                    </td>
                  </tr>
                ) : (
                  filteredVendors.map((v) => (
                    <tr key={v.vendor_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-700">{v.vendor_code}</td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{v.vendor_name}</div>
                        <div className="text-[11px] text-slate-500">{v.email || v.address || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{v.vendor_type}</td>
                      <td className="px-3 py-2.5">
                        <div>{v.contact_person || '—'}</div>
                        <div className="font-mono text-[11px] text-slate-500">{v.mobile}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono text-[11px] text-slate-700">{v.gstin || 'No GSTIN'}</div>
                        <div className="text-[11px] text-slate-500">
                          {v.bank_name ? `${v.bank_name} · ****${String(v.account_number || '').slice(-4)}` : 'Bank not set'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{v.default_discount_pct}%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{v.credit_period_days}d</td>
                      <td className="px-3 py-2.5">
                        <span className={`font-semibold ${v.is_active ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {v.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectVendorWorkspace(v.vendor_id)}
                            className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            360°
                          </button>
                          <button
                            type="button"
                            onClick={() => setVendorModal(v)}
                            className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                            title="Edit Vendor"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeactivateVendor(v)}
                            className="rounded-md border border-slate-200 p-1 text-rose-600 hover:bg-rose-50"
                            title="Deactivate / Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Publishers Table */}
      {subView === 'publishers' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Publisher Name</th>
                  <th className="px-3 py-2.5">Contact Person</th>
                  <th className="px-3 py-2.5">Phone / Email</th>
                  <th className="px-3 py-2.5">GSTIN</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPublishers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No publishers added yet. Click &ldquo;Add Publisher&rdquo; (e.g., Oxford, NCERT, S. Chand).
                    </td>
                  </tr>
                ) : (
                  filteredPublishers.map((p) => (
                    <tr key={p.publisher_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-semibold">{p.publisher_code}</td>
                      <td className="px-3 py-2.5 font-bold text-slate-900">{p.publisher_name}</td>
                      <td className="px-3 py-2.5">{p.contact_person || '—'}</td>
                      <td className="px-3 py-2.5">
                        {p.phone} · {p.email}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{p.gstin || '—'}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setPubModal(p)}
                          className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Books Table */}
      {subView === 'books' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Code / ISBN</th>
                  <th className="px-3 py-2.5">Book Title &amp; Edition</th>
                  <th className="px-3 py-2.5">Publisher</th>
                  <th className="px-3 py-2.5">Class / Subject</th>
                  <th className="px-3 py-2.5 text-right">MRP</th>
                  <th className="px-3 py-2.5 text-right">Usable Stock</th>
                  <th className="px-3 py-2.5 text-right">Damaged</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredBooks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No books in catalogue yet. Click &ldquo;Add Book&rdquo; to register textbooks, workbooks, or notebooks.
                    </td>
                  </tr>
                ) : (
                  filteredBooks.map((b) => (
                    <tr key={b.book_id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono">
                        <div className="font-semibold text-slate-800">{b.book_code}</div>
                        <div className="text-[11px] text-slate-500">{b.isbn || 'No ISBN'}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{b.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {b.edition} · {b.category} · {b.returnable ? 'Returnable' : 'Non-Returnable'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">{b.publisher_name || '—'}</td>
                      <td className="px-3 py-2.5">
                        <div>{b.class_name}</div>
                        <div className="text-[11px] text-slate-500">{b.subject_name}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{formatINR(b.mrp, true)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700 tabular-nums">{b.current_stock}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700 tabular-nums">{b.damaged_stock}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => setBookModal(b)}
                          className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Vendor Modal */}
      {vendorModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setVendorModal(null)}>
          <form
            onSubmit={saveVendor}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {vendorModal.vendor_id ? 'Edit Book Vendor' : 'Register New Book Vendor'}
              </h3>
              <button type="button" onClick={() => setVendorModal(null)} className="text-slate-500 hover:text-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Name *</span>
                <input
                  required
                  value={vendorModal.vendor_name}
                  onChange={(e) => setVendorModal({ ...vendorModal, vendor_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Vendor Type</span>
                <select
                  value={vendorModal.vendor_type}
                  onChange={(e) => setVendorModal({ ...vendorModal, vendor_type: e.target.value as BookVendorType })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {['Publisher', 'Distributor', 'Wholesaler', 'Retailer', 'Authorized Dealer', 'Other Supplier'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Contact Person</span>
                <input
                  value={vendorModal.contact_person}
                  onChange={(e) => setVendorModal({ ...vendorModal, contact_person: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Mobile Number *</span>
                <input
                  required
                  value={vendorModal.mobile}
                  onChange={(e) => setVendorModal({ ...vendorModal, mobile: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Email</span>
                <input
                  type="email"
                  value={vendorModal.email || ''}
                  onChange={(e) => setVendorModal({ ...vendorModal, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">GSTIN / PAN</span>
                <input
                  value={vendorModal.gstin || ''}
                  onChange={(e) => setVendorModal({ ...vendorModal, gstin: e.target.value })}
                  placeholder="19AABCU9603R1ZM"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Default Discount (%)</span>
                <input
                  type="number"
                  step="0.01"
                  value={vendorModal.default_discount_pct}
                  onChange={(e) => setVendorModal({ ...vendorModal, default_discount_pct: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Credit Period (Days)</span>
                <input
                  type="number"
                  value={vendorModal.credit_period_days}
                  onChange={(e) => setVendorModal({ ...vendorModal, credit_period_days: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Bank Name</span>
                <input
                  value={vendorModal.bank_name || ''}
                  onChange={(e) => setVendorModal({ ...vendorModal, bank_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Account Number &amp; IFSC</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    placeholder="Account No"
                    value={vendorModal.account_number || ''}
                    onChange={(e) => setVendorModal({ ...vendorModal, account_number: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                  <input
                    placeholder="IFSC"
                    value={vendorModal.ifsc_code || ''}
                    onChange={(e) => setVendorModal({ ...vendorModal, ifsc_code: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </label>
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Address</span>
                <textarea
                  rows={2}
                  value={vendorModal.address || ''}
                  onChange={(e) => setVendorModal({ ...vendorModal, address: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setVendorModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                Save Vendor
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Publisher Modal */}
      {pubModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setPubModal(null)}>
          <form
            onSubmit={savePublisher}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Publisher Details</h3>
              <button type="button" onClick={() => setPubModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Publisher Name *</span>
                <input
                  required
                  value={pubModal.publisher_name}
                  onChange={(e) => setPubModal({ ...pubModal, publisher_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Contact Person</span>
                <input
                  value={pubModal.contact_person}
                  onChange={(e) => setPubModal({ ...pubModal, contact_person: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Phone</span>
                <input
                  value={pubModal.phone}
                  onChange={(e) => setPubModal({ ...pubModal, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Email</span>
                <input
                  value={pubModal.email}
                  onChange={(e) => setPubModal({ ...pubModal, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">GSTIN</span>
                <input
                  value={pubModal.gstin || ''}
                  onChange={(e) => setPubModal({ ...pubModal, gstin: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setPubModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">Save Publisher</button>
            </div>
          </form>
        </div>
      )}

      {/* Book Modal */}
      {bookModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" onClick={() => setBookModal(null)}>
          <form
            onSubmit={saveBook}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">Book Master Record</h3>
              <button type="button" onClick={() => setBookModal(null)}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 p-5 text-xs sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="font-semibold text-slate-700">Book Title *</span>
                <input
                  required
                  value={bookModal.title}
                  onChange={(e) => setBookModal({ ...bookModal, title: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">ISBN-13 / Barcode</span>
                <input
                  value={bookModal.isbn}
                  onChange={(e) => setBookModal({ ...bookModal, isbn: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Publisher</span>
                <select
                  value={bookModal.publisher_id}
                  onChange={(e) => setBookModal({ ...bookModal, publisher_id: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  <option value="">Select Publisher</option>
                  {state.publishers.map((p) => (
                    <option key={p.publisher_id} value={p.publisher_id}>{p.publisher_name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Edition</span>
                <input
                  value={bookModal.edition}
                  onChange={(e) => setBookModal({ ...bookModal, edition: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Category</span>
                <select
                  value={bookModal.category}
                  onChange={(e) => setBookModal({ ...bookModal, category: e.target.value as BookMasterItem['category'] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {['Textbook', 'Workbook', 'Notebook', 'Reference Book', 'Grammar Book', 'Drawing Book', 'Teacher Edition'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Class</span>
                <select
                  value={bookModal.class_name}
                  onChange={(e) => setBookModal({ ...bookModal, class_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {classes.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">Subject</span>
                <select
                  value={bookModal.subject_name}
                  onChange={(e) => setBookModal({ ...bookModal, subject_name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                >
                  {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">MRP (₹) *</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={bookModal.mrp}
                  onChange={(e) => setBookModal({ ...bookModal, mrp: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-slate-700">HSN / Tax Rate (%)</span>
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <input
                    value={bookModal.hsn_code}
                    onChange={(e) => setBookModal({ ...bookModal, hsn_code: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={bookModal.tax_rate}
                    onChange={(e) => setBookModal({ ...bookModal, tax_rate: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </label>
              <label className="flex items-center gap-2 pt-2 sm:col-span-2">
                <input
                  type="checkbox"
                  checked={bookModal.returnable}
                  onChange={(e) => setBookModal({ ...bookModal, returnable: e.target.checked })}
                />
                <span className="font-semibold text-slate-700">Book is Returnable under Vendor Agreements</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
              <button type="button" onClick={() => setBookModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700">Cancel</button>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">Save Book</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
