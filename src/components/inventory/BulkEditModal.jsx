import React, { useState, useEffect, useMemo } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../firebase/config';
import {
  X,
  Search,
  Save,
  RotateCcw,
  CheckCircle2,
  Sliders,
  CheckSquare,
  Square,
  Layers,
  AlertCircle,
} from 'lucide-react';

const DEFAULT_CATEGORIES = [
  'Perfume',
  'Cosmetics',
  'Skincare',
  'Body Lotion',
  'Body Care',
  'Haircare',
  'Accessories',
  'Packaging',
  'Other',
];

const SUBSIDIARIES = ['JAM Beauty Store', 'JAM Packaging Pro'];

const NUMERIC_FIELDS = [
  { key: 'showroomQty', label: 'Shelf Qty', isInt: true },
  { key: 'storeroomQty', label: 'Storeroom Qty', isInt: true },
  { key: 'retailPrice', label: 'Retail ($)', isInt: false },
  { key: 'halfDozenPrice', label: '6x ($)', isInt: false },
  { key: 'dozenPrice', label: '12x ($)', isInt: false },
  { key: 'costPrice', label: 'Cost ($)', isInt: false },
  { key: 'reorderTrigger', label: 'Min Alert', isInt: true },
];

export default function BulkEditModal({ isOpen, onClose }) {
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [edits, setEdits] = useState({}); // { [productId]: { field: newValue } }
  const [selectedIds, setSelectedIds] = useState(new Set());

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [subsidiaryFilter, setSubsidiaryFilter] = useState('All');
  const [stockFilter, setStockFilter] = useState('all'); // 'all' | 'low' | 'out' | 'edited'
  const [visibleLimit, setVisibleLimit] = useState(50);

  // Bulk Apply Bar
  const [bulkField, setBulkField] = useState('retailPrice');
  const [bulkOp, setBulkOp] = useState('set'); // 'set' | 'add' | 'sub' | 'inc_pct' | 'dec_pct'
  const [bulkValue, setBulkValue] = useState('');

  // Save state
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setProducts(list);
        setLoading(false);
      },
      (err) => {
        setErrorMessage('Failed to load products: ' + err.message);
        setLoading(false);
      }
    );
    const unsubSuppliers = onSnapshot(
      collection(db, 'suppliers'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((s) => s.active !== false)
          .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setSuppliers(list);
      },
      () => {}
    );

    return () => {
      unsub();
      unsubSuppliers();
    };
  }, [isOpen]);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleLimit(50);
  }, [searchTerm, categoryFilter, subsidiaryFilter, stockFilter]);

  const allCategories = useMemo(() => {
    const set = new Set(DEFAULT_CATEGORIES);
    products.forEach((p) => {
      if (p.category && String(p.category).trim()) {
        set.add(String(p.category).trim());
      }
    });
    return Array.from(set).sort();
  }, [products]);

  const getVal = (product, field) => {
    if (edits[product.id] && field in edits[product.id]) {
      return edits[product.id][field];
    }
    if (field === 'subsidiary') return product.subsidiary || 'JAM Beauty Store';
    if (field === 'category') return product.category || 'Other';
    if (field === 'name') return product.name || '';
    if (field === 'reorderTrigger') return product.reorderTrigger ?? 10;
    return product[field] ?? 0;
  };

  const isRowDirty = (productId) => {
    return Boolean(edits[productId] && Object.keys(edits[productId]).length > 0);
  };

  const setField = (product, field, rawValue) => {
    setSaveMessage('');
    setErrorMessage('');

    const original =
      field === 'subsidiary'
        ? product.subsidiary || 'JAM Beauty Store'
        : field === 'category'
          ? product.category || 'Other'
          : field === 'name'
            ? product.name || ''
            : field === 'reorderTrigger'
              ? product.reorderTrigger ?? 10
              : product[field] ?? 0;

    setEdits((prev) => {
      const nextRow = { ...(prev[product.id] || {}) };
      if (String(rawValue) === String(original)) {
        delete nextRow[field];
      } else {
        nextRow[field] = rawValue;
      }

      const next = { ...prev };
      if (Object.keys(nextRow).length === 0) {
        delete next[product.id];
      } else {
        next[product.id] = nextRow;
      }
      return next;
    });
  };

  const revertRow = (productId) => {
    setEdits((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const dirtyIds = Object.keys(edits);
  const dirtyCount = dirtyIds.length;

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      const sub = getVal(p, 'subsidiary');
      if (subsidiaryFilter !== 'All' && sub !== subsidiaryFilter) return false;

      const cat = getVal(p, 'category');
      if (categoryFilter !== 'All' && cat !== categoryFilter) return false;

      const shelf = Number(getVal(p, 'showroomQty')) || 0;
      const store = Number(getVal(p, 'storeroomQty')) || 0;
      if (stockFilter === 'low' && shelf >= 5) return false;
      if (stockFilter === 'out' && shelf + store > 0) return false;
      if (stockFilter === 'edited' && !isRowDirty(p.id)) return false;

      if (q) {
        const name = String(getVal(p, 'name')).toLowerCase();
        const barcode = String(p.barcode || p.id || '').toLowerCase();
        const catLow = String(cat).toLowerCase();
        if (!name.includes(q) && !barcode.includes(q) && !catLow.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [products, edits, searchTerm, categoryFilter, subsidiaryFilter, stockFilter]);

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleLimit),
    [filteredProducts, visibleLimit]
  );

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedIds.has(p.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredProducts.map((p) => p.id)));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkApply = () => {
    if (selectedIds.size === 0) return;

    const isTextSelect =
      bulkField === 'category' || bulkField === 'subsidiary' || bulkField === 'supplierId';
    if (!isTextSelect && bulkValue.trim() === '') return;

    const numVal = parseFloat(bulkValue);
    if (!isTextSelect && isNaN(numVal)) return;

    const fieldDef = NUMERIC_FIELDS.find((f) => f.key === bulkField);

    setEdits((prev) => {
      const next = { ...prev };
      products.forEach((p) => {
        if (!selectedIds.has(p.id)) return;

        const currentRow = { ...(next[p.id] || {}) };
        if (bulkField === 'supplierId') {
          const chosenId = bulkValue === '__none__' ? null : (bulkValue || suppliers[0]?.id || null);
          const chosenSupplier = suppliers.find((s) => s.id === chosenId);
          currentRow.supplierId = chosenSupplier ? chosenSupplier.id : null;
          currentRow.supplierName = chosenSupplier ? chosenSupplier.name : null;
        } else if (isTextSelect) {
          const targetVal =
            bulkValue || (bulkField === 'subsidiary' ? SUBSIDIARIES[0] : allCategories[0]);
          currentRow[bulkField] = targetVal;
        } else {
          const curNum =
            Number(
              bulkField in currentRow
                ? currentRow[bulkField]
                : p[bulkField] ?? (bulkField === 'reorderTrigger' ? 10 : 0)
            ) || 0;

          let computed = curNum;
          if (bulkOp === 'set') computed = numVal;
          else if (bulkOp === 'add') computed = curNum + numVal;
          else if (bulkOp === 'sub') computed = Math.max(0, curNum - numVal);
          else if (bulkOp === 'inc_pct') computed = curNum * (1 + numVal / 100);
          else if (bulkOp === 'dec_pct') computed = Math.max(0, curNum * (1 - numVal / 100));

          if (fieldDef?.isInt) {
            computed = Math.max(0, Math.round(computed));
          } else {
            computed = Math.max(0, Number(computed.toFixed(2)));
          }
          currentRow[bulkField] = computed;
        }
        next[p.id] = currentRow;
      });
      return next;
    });

    setSaveMessage(`Applied change to ${selectedIds.size} selected item(s). Review and click Save All.`);
  };

  const handleSaveAll = async () => {
    if (dirtyCount === 0 || saving) return;
    setSaving(true);
    setErrorMessage('');
    setSaveMessage('');

    try {
      const CHUNK_SIZE = 400;
      for (let i = 0; i < dirtyIds.length; i += CHUNK_SIZE) {
        const chunk = dirtyIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        chunk.forEach((id) => {
          const rowEdits = edits[id];
          if (!rowEdits) return;

          const updatePayload = { updatedAt: serverTimestamp() };
          Object.entries(rowEdits).forEach(([key, val]) => {
            if (key === 'supplierId' || key === 'supplierName') {
              updatePayload[key] = val || null;
            } else if (key === 'name' || key === 'category' || key === 'subsidiary') {
              const cleaned = String(val || '').trim();
              if (cleaned) updatePayload[key] = cleaned;
            } else if (key === 'showroomQty' || key === 'storeroomQty' || key === 'reorderTrigger') {
              updatePayload[key] = Math.max(0, parseInt(val, 10) || 0);
            } else if (
              key === 'retailPrice' ||
              key === 'halfDozenPrice' ||
              key === 'dozenPrice' ||
              key === 'costPrice'
            ) {
              updatePayload[key] = Math.max(0, parseFloat(val) || 0);
            }
          });

          batch.update(doc(db, 'products', id), updatePayload);
        });

        await batch.commit();
      }

      const savedCount = dirtyCount;
      setEdits({});
      setSelectedIds(new Set());
      setSaveMessage(`Saved updates to ${savedCount} product${savedCount !== 1 ? 's' : ''}.`);
    } catch (err) {
      console.error('Bulk save error:', err);
      setErrorMessage('Save failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const isBulkSelectField =
    bulkField === 'category' || bulkField === 'subsidiary' || bulkField === 'supplierId';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4 bg-black/70 backdrop-blur-xs">
      <div className="relative w-full max-w-6xl bg-white border border-stone-200 rounded-2xl shadow-2xl flex flex-col h-[94dvh] overflow-hidden text-stone-900">
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 border-b border-stone-200 bg-[#faf8f5] flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#efaa9b]/35 border border-[#df9487]/50 flex items-center justify-center text-[#45150b] flex-shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-[#45150b] truncate">
                Bulk Edit Inventory
              </h3>
              <p className="text-[11px] sm:text-xs text-stone-500 truncate">
                {filteredProducts.length} shown · {products.length} total
                {dirtyCount > 0 && (
                  <span className="ml-1.5 text-amber-700 font-bold">
                    · {dirtyCount} edited
                  </span>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition-colors flex-shrink-0"
            aria-label="Close Bulk Edit"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters & Search */}
        <div className="px-3.5 sm:px-5 py-2.5 border-b border-stone-200 bg-white space-y-2 flex-shrink-0">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name or barcode..."
                className="w-full bg-stone-50 border border-stone-300 rounded-xl pl-9 pr-8 py-2 text-xs font-medium text-stone-900 placeholder-stone-400 focus:outline-none focus:border-[#df9487]"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 sm:flex items-center gap-1.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-stone-50 border border-stone-300 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-800 focus:outline-none focus:border-[#df9487]"
              >
                <option value="All">All Categories</option>
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={subsidiaryFilter}
                onChange={(e) => setSubsidiaryFilter(e.target.value)}
                className="bg-stone-50 border border-stone-300 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-800 focus:outline-none focus:border-[#df9487]"
              >
                <option value="All">All Stores</option>
                {SUBSIDIARIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
                className="bg-stone-50 border border-stone-300 rounded-xl px-2.5 py-2 text-xs font-semibold text-stone-800 focus:outline-none focus:border-[#df9487]"
              >
                <option value="all">All Stock</option>
                <option value="low">Low Shelf (&lt;5)</option>
                <option value="out">Out of Stock</option>
                <option value="edited">Edited ({dirtyCount})</option>
              </select>
            </div>
          </div>

          {/* Mass Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-stone-100">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 border border-stone-300 text-xs font-bold text-stone-800"
            >
              {allFilteredSelected ? (
                <CheckSquare className="w-3.5 h-3.5 text-[#9a4536]" />
              ) : (
                <Square className="w-3.5 h-3.5 text-stone-500" />
              )}
              <span>
                {allFilteredSelected
                  ? `Selected (${selectedIds.size})`
                  : `Select All (${filteredProducts.length})`}
              </span>
            </button>

            {selectedIds.size > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 flex-1 bg-amber-50/80 border border-amber-200 rounded-xl p-1.5">
                <span className="text-[11px] font-bold text-amber-900 px-1 flex items-center gap-1">
                  <Sliders className="w-3 h-3" />
                  Bulk set ({selectedIds.size}):
                </span>

                <select
                  value={bulkField}
                  onChange={(e) => {
                    setBulkField(e.target.value);
                    setBulkValue('');
                  }}
                  className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900"
                >
                  <option value="retailPrice">Retail Price ($)</option>
                  <option value="halfDozenPrice">6x Price ($)</option>
                  <option value="dozenPrice">12x Price ($)</option>
                  <option value="costPrice">Cost Price ($)</option>
                  <option value="showroomQty">Shelf Qty</option>
                  <option value="storeroomQty">Storeroom Qty</option>
                  <option value="reorderTrigger">Min Alert</option>
                  <option value="category">Category</option>
                  <option value="subsidiary">Subsidiary</option>
                  <option value="supplierId">Supplier</option>
                </select>

                {!isBulkSelectField && (
                  <select
                    value={bulkOp}
                    onChange={(e) => setBulkOp(e.target.value)}
                    className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900"
                  >
                    <option value="set">Set to</option>
                    <option value="add">Add (+)</option>
                    <option value="sub">Subtract (-)</option>
                    <option value="inc_pct">Increase %</option>
                    <option value="dec_pct">Decrease %</option>
                  </select>
                )}

                {bulkField === 'category' ? (
                  <select
                    value={bulkValue || allCategories[0]}
                    onChange={(e) => setBulkValue(e.target.value)}
                    className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900"
                  >
                    {allCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : bulkField === 'subsidiary' ? (
                  <select
                    value={bulkValue || SUBSIDIARIES[0]}
                    onChange={(e) => setBulkValue(e.target.value)}
                    className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900"
                  >
                    {SUBSIDIARIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                ) : bulkField === 'supplierId' ? (
                  <select
                    value={bulkValue || suppliers[0]?.id || '__none__'}
                    onChange={(e) => setBulkValue(e.target.value)}
                    className="bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900 max-w-[180px]"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                    <option value="__none__">— Unassign Supplier —</option>
                  </select>
                ) : (
                  <input
                    type="number"
                    step="any"
                    value={bulkValue}
                    onChange={(e) => setBulkValue(e.target.value)}
                    placeholder={bulkOp.includes('pct') ? '%' : 'Value'}
                    className="w-20 bg-white border border-amber-300 rounded-lg px-2 py-1 text-xs font-bold text-stone-900"
                  />
                )}

                <button
                  type="button"
                  onClick={handleBulkApply}
                  className="px-3 py-1 bg-[#45150b] hover:bg-[#340f07] text-white keep-white-text rounded-lg text-xs font-bold transition-colors"
                >
                  Apply
                </button>
              </div>
            )}
          </div>

          {saveMessage && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              <span>{saveMessage}</span>
            </div>
          )}
          {errorMessage && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Scrollable Body: Mobile Cards + Desktop Spreadsheet */}
        <div className="flex-1 overflow-y-auto bg-[#f6f4f0]">
          {loading ? (
            <div className="py-16 text-center text-sm text-stone-500">
              Loading inventory...
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="py-16 text-center text-sm text-stone-500">
              No products match the current filters.
            </div>
          ) : (
            <>
              {/* Mobile Card Editor (< md) */}
              <div className="md:hidden p-2.5 space-y-2.5">
                {visibleProducts.map((p) => {
                  const dirty = isRowDirty(p.id);
                  const checked = selectedIds.has(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                        dirty
                          ? 'bg-amber-50/70 border-amber-400 shadow-xs'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <button
                          type="button"
                          onClick={() => toggleSelectOne(p.id)}
                          className="mt-0.5 text-stone-500 hover:text-[#9a4536] flex-shrink-0"
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-[#9a4536]" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0 space-y-1">
                          <input
                            type="text"
                            value={getVal(p, 'name')}
                            onChange={(e) => setField(p, 'name', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-bold text-stone-900 focus:outline-none focus:border-[#df9487]"
                          />
                          <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500">
                            <span className="font-mono truncate">{p.barcode || p.id}</span>
                            {dirty && (
                              <button
                                type="button"
                                onClick={() => revertRow(p.id)}
                                className="text-amber-800 hover:underline font-bold flex items-center gap-0.5 flex-shrink-0"
                              >
                                <RotateCcw className="w-3 h-3" /> Undo
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Category
                          </label>
                          <select
                            value={getVal(p, 'category')}
                            onChange={(e) => setField(p, 'category', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-900"
                          >
                            {allCategories.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Store
                          </label>
                          <select
                            value={getVal(p, 'subsidiary')}
                            onChange={(e) => setField(p, 'subsidiary', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-900"
                          >
                            {SUBSIDIARIES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Shelf Qty
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={getVal(p, 'showroomQty')}
                            onChange={(e) => setField(p, 'showroomQty', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Storeroom
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={getVal(p, 'storeroomQty')}
                            onChange={(e) => setField(p, 'storeroomQty', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-bold text-stone-900"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Retail ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={getVal(p, 'retailPrice')}
                            onChange={(e) => setField(p, 'retailPrice', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-bold text-[#9a4536]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            6x ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={getVal(p, 'halfDozenPrice')}
                            onChange={(e) => setField(p, 'halfDozenPrice', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-800"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            12x ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={getVal(p, 'dozenPrice')}
                            onChange={(e) => setField(p, 'dozenPrice', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-800"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase text-stone-500 mb-0.5">
                            Cost ($)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={getVal(p, 'costPrice')}
                            onChange={(e) => setField(p, 'costPrice', e.target.value)}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-800"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Spreadsheet Table (>= md) */}
              <div className="hidden md:block overflow-x-auto bg-white">
                <table className="w-full text-xs border-collapse">
                  <thead className="sticky top-0 z-10 bg-stone-100 border-b border-stone-300 text-stone-600">
                    <tr>
                      <th className="p-2 w-9 text-center">
                        <button type="button" onClick={toggleSelectAllFiltered}>
                          {allFilteredSelected ? (
                            <CheckSquare className="w-4 h-4 text-[#9a4536]" />
                          ) : (
                            <Square className="w-4 h-4 text-stone-500" />
                          )}
                        </button>
                      </th>
                      <th className="p-2 text-left min-w-[200px]">Product Name</th>
                      <th className="p-2 text-left w-32">Category</th>
                      <th className="p-2 text-left w-36">Store</th>
                      <th className="p-2 text-right w-20">Shelf</th>
                      <th className="p-2 text-right w-20">Storeroom</th>
                      <th className="p-2 text-right w-24">Retail ($)</th>
                      <th className="p-2 text-right w-20">6x ($)</th>
                      <th className="p-2 text-right w-20">12x ($)</th>
                      <th className="p-2 text-right w-20">Cost ($)</th>
                      <th className="p-2 w-12 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {visibleProducts.map((p) => {
                      const dirty = isRowDirty(p.id);
                      const checked = selectedIds.has(p.id);
                      return (
                        <tr
                          key={p.id}
                          className={dirty ? 'bg-amber-50/80' : 'hover:bg-stone-50'}
                        >
                          <td className="p-2 text-center">
                            <button type="button" onClick={() => toggleSelectOne(p.id)}>
                              {checked ? (
                                <CheckSquare className="w-4 h-4 text-[#9a4536]" />
                              ) : (
                                <Square className="w-4 h-4 text-stone-400" />
                              )}
                            </button>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={getVal(p, 'name')}
                              onChange={(e) => setField(p, 'name', e.target.value)}
                              className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-semibold text-stone-900 focus:outline-none focus:border-[#df9487]"
                            />
                            <div className="text-[10px] font-mono text-stone-400 px-1 mt-0.5">
                              {p.barcode || p.id}
                            </div>
                          </td>
                          <td className="p-1.5">
                            <select
                              value={getVal(p, 'category')}
                              onChange={(e) => setField(p, 'category', e.target.value)}
                              className="w-full bg-white border border-stone-300 rounded-lg px-1.5 py-1 text-xs text-stone-800"
                            >
                              {allCategories.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5">
                            <select
                              value={getVal(p, 'subsidiary')}
                              onChange={(e) => setField(p, 'subsidiary', e.target.value)}
                              className="w-full bg-white border border-stone-300 rounded-lg px-1.5 py-1 text-xs text-stone-800"
                            >
                              {SUBSIDIARIES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              value={getVal(p, 'showroomQty')}
                              onChange={(e) => setField(p, 'showroomQty', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-bold text-stone-900"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min="0"
                              value={getVal(p, 'storeroomQty')}
                              onChange={(e) => setField(p, 'storeroomQty', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-bold text-stone-900"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={getVal(p, 'retailPrice')}
                              onChange={(e) => setField(p, 'retailPrice', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-bold text-[#9a4536]"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={getVal(p, 'halfDozenPrice')}
                              onChange={(e) => setField(p, 'halfDozenPrice', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs text-stone-800"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={getVal(p, 'dozenPrice')}
                              onChange={(e) => setField(p, 'dozenPrice', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs text-stone-800"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={getVal(p, 'costPrice')}
                              onChange={(e) => setField(p, 'costPrice', e.target.value)}
                              className="w-full text-right bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs text-stone-800"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            {dirty && (
                              <button
                                type="button"
                                onClick={() => revertRow(p.id)}
                                title="Undo row changes"
                                className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-100"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {visibleLimit < filteredProducts.length && (
                <div className="p-4 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((v) => v + 50)}
                    className="px-5 py-2 bg-white hover:bg-stone-100 border border-stone-300 rounded-xl text-xs font-bold text-stone-700 shadow-2xs"
                  >
                    Load 50 More ({filteredProducts.length - visibleLimit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-3.5 sm:px-5 py-3 border-t border-stone-200 bg-[#faf8f5] flex flex-wrap items-center justify-between gap-2 flex-shrink-0">
          <div className="text-xs text-stone-600 font-medium">
            {dirtyCount > 0 ? (
              <span className="text-amber-800 font-bold">
                {dirtyCount} product{dirtyCount !== 1 ? 's' : ''} ready to save
              </span>
            ) : (
              <span>Edit any field inline or select rows to bulk-apply</span>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto">
            {dirtyCount > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setEdits({})}
                className="flex items-center gap-1 px-3 py-2 bg-white hover:bg-stone-100 border border-stone-300 text-stone-700 rounded-xl text-xs font-bold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="button"
              disabled={dirtyCount === 0 || saving}
              onClick={handleSaveAll}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#45150b] hover:bg-[#340f07] disabled:opacity-40 text-white keep-white-text rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95"
            >
              <Save className="w-4 h-4 text-[#efaa9b]" />
              <span>
                {saving
                  ? 'Saving...'
                  : dirtyCount > 0
                    ? `Save All Changes (${dirtyCount})`
                    : 'Save All Changes'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
