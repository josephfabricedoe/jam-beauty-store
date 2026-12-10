import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../shared/Modal';
import {
  doc,
  setDoc,
  addDoc,
  collection,
  serverTimestamp,
  deleteDoc,
  onSnapshot,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  Save,
  Trash2,
  AlertCircle,
  Building2,
  Phone,
  Mail,
  Clock,
  CreditCard,
  MapPin,
  Search,
  CheckSquare,
  Square,
  Package,
  X,
} from 'lucide-react';

const PAYMENT_TERMS_OPTIONS = [
  'Cash on Delivery (COD)',
  'Net 7 Days',
  'Net 15 Days',
  'Net 30 Days',
  'Net 60 Days',
  'Advance Payment / Pre-paid',
  'Consignment',
];

export default function SupplierModal({ isOpen, onClose, editSupplier = null }) {
  const isEdit = !!editSupplier;

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [terms, setTerms] = useState('Cash on Delivery (COD)');
  const [leadTimeDays, setLeadTimeDays] = useState('5');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  // Product assignment with selection checkmarks
  const [allProducts, setAllProducts] = useState([]);
  const [selectedProductIds, setSelectedProductIds] = useState(new Set());
  const [initialLinkedIds, setInitialLinkedIds] = useState(new Set());
  const [productSearch, setProductSearch] = useState('');
  const [productFilter, setProductFilter] = useState('all'); // 'all' | 'selected' | 'unassigned'

  useEffect(() => {
    if (!isOpen) return;
    const unsub = onSnapshot(collection(db, 'products'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setAllProducts(list);
    });
    return unsub;
  }, [isOpen]);

  // Pre-check products already linked to this supplier when editing
  useEffect(() => {
    if (!isOpen) return;
    if (editSupplier?.id) {
      const linked = new Set(
        allProducts.filter((p) => p.supplierId === editSupplier.id).map((p) => p.id)
      );
      setInitialLinkedIds(linked);
      setSelectedProductIds(new Set(linked));
    } else {
      setInitialLinkedIds(new Set());
      setSelectedProductIds(new Set());
    }
  }, [isOpen, editSupplier?.id, allProducts.length]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (productFilter === 'selected' && !selectedProductIds.has(p.id)) return false;
      if (productFilter === 'unassigned' && p.supplierId && p.supplierId !== editSupplier?.id) return false;
      if (q) {
        const nameMatch = (p.name || '').toLowerCase().includes(q);
        const barcodeMatch = String(p.barcode || p.id || '').toLowerCase().includes(q);
        const catMatch = (p.category || '').toLowerCase().includes(q);
        if (!nameMatch && !barcodeMatch && !catMatch) return false;
      }
      return true;
    });
  }, [allProducts, productSearch, productFilter, selectedProductIds, editSupplier?.id]);

  const toggleProduct = (productId) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const allFilteredChecked =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedProductIds.has(p.id));

  const toggleSelectAllFiltered = () => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (allFilteredChecked) {
        filteredProducts.forEach((p) => next.delete(p.id));
      } else {
        filteredProducts.forEach((p) => next.add(p.id));
      }
      return next;
    });
  };

  useEffect(() => {
    if (isOpen) {
      if (editSupplier) {
        setName(editSupplier.name || '');
        setCode(editSupplier.code || '');
        setContactPerson(editSupplier.contactPerson || '');
        setPhone(editSupplier.phone || '');
        setEmail(editSupplier.email || '');
        setTerms(editSupplier.terms || 'Cash on Delivery (COD)');
        setLeadTimeDays(editSupplier.leadTimeDays != null ? String(editSupplier.leadTimeDays) : '5');
        setAddress(editSupplier.address || '');
        setNotes(editSupplier.notes || '');
        setActive(editSupplier.active !== false);
      } else {
        setName('');
        setCode(`SUP-${Math.floor(1000 + Math.random() * 9000)}`);
        setContactPerson('');
        setPhone('');
        setEmail('');
        setTerms('Cash on Delivery (COD)');
        setLeadTimeDays('5');
        setAddress('');
        setNotes('');
        setActive(true);
      }
      setError('');
      setConfirmDelete(false);
      setProductSearch('');
      setProductFilter('all');
    }
  }, [isOpen, editSupplier]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Supplier name is required.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const cleanName = name.trim();
      const data = {
        name: cleanName,
        code: code.trim(),
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        terms: terms.trim(),
        leadTimeDays: parseInt(leadTimeDays, 10) || 0,
        address: address.trim(),
        notes: notes.trim(),
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      };

      let savedSupplierId = editSupplier?.id || null;
      if (isEdit && savedSupplierId) {
        await setDoc(doc(db, 'suppliers', savedSupplierId), data, { merge: true });
      } else {
        data.createdAt = serverTimestamp();
        const docRef = await addDoc(collection(db, 'suppliers'), data);
        savedSupplierId = docRef.id;
      }

      // Batch-update assigned/unassigned products
      const toAssign = [];
      const toUnassign = [];
      const renamed = isEdit && editSupplier?.name !== cleanName;

      selectedProductIds.forEach((pid) => {
        if (!initialLinkedIds.has(pid) || renamed) {
          toAssign.push(pid);
        }
      });

      initialLinkedIds.forEach((pid) => {
        if (!selectedProductIds.has(pid)) {
          toUnassign.push(pid);
        }
      });

      const ops = [
        ...toAssign.map((pid) => ({
          pid,
          payload: { supplierId: savedSupplierId, supplierName: cleanName, updatedAt: serverTimestamp() },
        })),
        ...toUnassign.map((pid) => ({
          pid,
          payload: { supplierId: null, supplierName: null, updatedAt: serverTimestamp() },
        })),
      ];

      const CHUNK = 400;
      for (let i = 0; i < ops.length; i += CHUNK) {
        const batch = writeBatch(db);
        ops.slice(i, i + CHUNK).forEach(({ pid, payload }) => {
          batch.update(doc(db, 'products', pid), payload);
        });
        await batch.commit();
      }

      onClose();
    } catch (err) {
      console.error('Error saving supplier:', err);
      setError(err.message || 'Failed to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEdit || !editSupplier?.id) return;
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'suppliers', editSupplier.id));
      onClose();
    } catch (err) {
      console.error('Error deleting supplier:', err);
      setError(err.message || 'Failed to delete supplier.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit Supplier: ${editSupplier.name}` : 'New Supplier'}
      size="2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 bg-red-500/20 border border-red-500/40 rounded-xl text-red-300 text-sm">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Supplier Name */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Supplier / Company Name <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Glam Beauty Wholesale & Imports"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Supplier Code */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Supplier Code
            </label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. SUP-1001"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500 font-mono"
            />
          </div>

          {/* Contact Person */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Contact Person / Rep
            </label>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="e.g. Sarah Jenkins (Account Rep)"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          {/* Phone */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Phone / WhatsApp
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 0770000000 or 231..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="orders@supplier.com"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Payment Terms */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Payment Terms
            </label>
            <div className="relative">
              <CreditCard className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <select
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500 appearance-none"
              >
                {PAYMENT_TERMS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Lead Time (Days) */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Avg. Lead Time (Days)
            </label>
            <div className="relative">
              <Clock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="number"
                min="0"
                value={leadTimeDays}
                onChange={(e) => setLeadTimeDays(e.target.value)}
                placeholder="5"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Physical Address / Location */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Warehouse / Order Location
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Randall Street, Monrovia or Dubai Logistics Hub"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Notes & Order Policies
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Minimum order $300 for free delivery. Offers 5% discount on prompt settlement."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          {/* Active status */}
          <div className="sm:col-span-2 flex items-center justify-between p-3 bg-slate-900 border border-slate-800 rounded-xl">
            <div>
              <p className="text-sm font-medium text-white">Active Supplier Status</p>
              <p className="text-xs text-slate-400">Deactivated suppliers can be restored at any time</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500"></div>
            </label>
          </div>

          {/* Assign Products with Selection Checkmarks */}
          <div className="sm:col-span-2 border border-stone-200 rounded-xl bg-stone-50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#9a4536]" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-stone-800">
                  Assign Products ({selectedProductIds.size} selected)
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleSelectAllFiltered}
                  className="px-2.5 py-1 bg-white hover:bg-stone-100 border border-stone-300 rounded-lg text-[11px] font-bold text-stone-700 flex items-center gap-1"
                >
                  {allFilteredChecked ? (
                    <CheckSquare className="w-3.5 h-3.5 text-[#9a4536]" />
                  ) : (
                    <Square className="w-3.5 h-3.5 text-stone-500" />
                  )}
                  <span>{allFilteredChecked ? 'Uncheck Filtered' : `Check All (${filteredProducts.length})`}</span>
                </button>
                {selectedProductIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedProductIds(new Set())}
                    className="px-2 py-1 text-[11px] font-bold text-stone-500 hover:text-stone-900"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search products by name, category, or barcode..."
                  className="w-full bg-white border border-stone-300 rounded-xl pl-8 pr-8 py-1.5 text-xs text-stone-900 placeholder-stone-400 focus:outline-none focus:border-[#df9487]"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 bg-white border border-stone-200 rounded-xl p-0.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'unassigned', label: 'Unassigned' },
                  { id: 'selected', label: `Selected (${selectedProductIds.size})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProductFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap ${
                      productFilter === tab.id
                        ? 'bg-[#efaa9b] text-[#45150b]'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto divide-y divide-stone-200 bg-white border border-stone-200 rounded-xl">
              {filteredProducts.length === 0 ? (
                <div className="py-6 text-center text-xs text-stone-500">
                  No products found.
                </div>
              ) : (
                filteredProducts.slice(0, 150).map((p) => {
                  const isChecked = selectedProductIds.has(p.id);
                  const otherSupplier =
                    p.supplierId && p.supplierId !== editSupplier?.id ? p.supplierName : null;

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProduct(p.id)}
                      className={`w-full text-left px-3 py-2 flex items-center gap-2.5 transition-colors ${
                        isChecked ? 'bg-[#efaa9b]/15' : 'hover:bg-stone-50'
                      }`}
                    >
                      {isChecked ? (
                        <CheckSquare className="w-4 h-4 text-[#9a4536] flex-shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-stone-400 flex-shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-stone-900 truncate">{p.name}</p>
                        <p className="text-[10px] text-stone-500 truncate">
                          {p.category || 'Other'} · <span className="font-mono">{p.barcode || p.id}</span>
                        </p>
                      </div>
                      {otherSupplier && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 flex-shrink-0 max-w-[110px] truncate">
                          {otherSupplier}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
              {filteredProducts.length > 150 && (
                <div className="p-2 text-center text-[11px] text-stone-500 bg-stone-50">
                  Showing first 150 matches — use search to narrow down.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800">
          {isEdit ? (
            confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex items-center gap-1.5 text-xs text-red-400 hover:text-red-300 px-2 py-1.5 rounded-lg hover:bg-red-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Supplier
              </button>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-sm font-medium transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-2 px-5 py-2 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors shadow-sm"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : isEdit ? 'Update Supplier' : 'Create Supplier'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
