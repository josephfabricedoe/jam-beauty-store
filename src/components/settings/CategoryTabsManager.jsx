import React, { useState, useEffect, useMemo } from 'react';
import { collection, onSnapshot, doc, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import { 
  Sparkles, 
  FolderPlus, 
  Tag, 
  Check, 
  Save, 
  Search, 
  Plus, 
  Trash2, 
  Layers, 
  ArrowRight, 
  Filter, 
  AlertCircle,
  RefreshCw,
  ShoppingBag
} from 'lucide-react';

export const PRIMARY_CATEGORIES = [
  'Perfume',
  'Skincare',
  'Body Lotion',
  'Body Care',
  'Hair',
  'Wholesale Sets',
  'Other Products',
];

export default function CategoryTabsManager() {
  const { storeSettings } = useApp();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // Selected primary category to manage
  const [selectedCategory, setSelectedCategory] = useState('Perfume');

  // New sub-tab input
  const [newSubTabName, setNewSubTabName] = useState('');

  // Product table search & filter
  const [productSearch, setProductSearch] = useState('');
  const [subTabFilter, setSubTabFilter] = useState('All');
  const [selectedProductIds, setSelectedProductIds] = useState(new Set());
  const [batchTargetSubTab, setBatchTargetSubTab] = useState('');
  const [batchTargetCategory, setBatchTargetCategory] = useState('');

  // Load products live
  useEffect(() => {
    setLoading(true);
    const unsub = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        setProducts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.warn('Products fetch notice:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // Category Configuration from storeSettings
  const categoryConfig = useApp().storeSettings?.categoryConfig || {};
  const customSubTabs = categoryConfig.customSubTabs || {};
  const productOverrides = categoryConfig.productOverrides || {};
  const rawTypeMappings = categoryConfig.rawTypeMappings || {};

  // Current active sub-tabs for selected category
  const activeSubTabs = useMemo(() => {
    const list = new Set(customSubTabs[selectedCategory] || []);
    
    // Add default sub-tabs based on products present
    if (selectedCategory === 'Perfume') {
      list.add('Amazon');
      list.add('Genie Lasgidi');
      list.add('Story Of Love');
      list.add('Roll-on');
      list.add('Body Spray');
    } else if (selectedCategory === 'Skincare') {
      list.add('Serum');
      list.add('Face Wash');
      list.add('Face Cream');
      list.add('Toner');
      list.add('Treatment');
    } else if (selectedCategory === 'Body Care') {
      list.add('Soap');
      list.add('Body Oil');
      list.add('Body Wash');
      list.add('Scrub');
    } else if (selectedCategory === 'Wholesale Sets') {
      list.add('Package Set 50');
      list.add('Package Set 12');
      list.add('Package Set 24');
    }

    // Also include any subCategory assigned to products in this category
    products.forEach(p => {
      const pId = p.id || p.barcode;
      const assignedCat = productOverrides[pId]?.category || p.primaryCategory || p.category;
      if (assignedCat === selectedCategory) {
        const sub = productOverrides[pId]?.subTab || p.subCategory;
        if (sub && sub !== 'All') list.add(sub);
      }
    });

    return Array.from(list);
  }, [selectedCategory, customSubTabs, productOverrides, products]);

  // Resolve a product's assigned category & subTab
  const getProductAssignment = (p) => {
    const pId = p.id || p.barcode;
    if (productOverrides[pId]) {
      return {
        category: productOverrides[pId].category || 'Perfume',
        subTab: productOverrides[pId].subTab || 'General',
      };
    }
    if (p.primaryCategory && p.subCategory) {
      return { category: p.primaryCategory, subTab: p.subCategory };
    }

    const rawCat = (p.category || p.type || '').trim().toLowerCase();
    if (rawTypeMappings[rawCat]) {
      return rawTypeMappings[rawCat];
    }

    // Built-in intelligent defaults:
    if (
      rawCat.includes('amazon') ||
      rawCat.includes('genie') ||
      rawCat.includes('lasgidi') ||
      rawCat.includes('story of love') ||
      rawCat.includes('perfume') ||
      rawCat.includes('fragrance') ||
      rawCat.includes('cologne') ||
      rawCat.includes('roll-on') ||
      rawCat.includes('mist')
    ) {
      let sub = 'Classic Perfume';
      if (rawCat.includes('amazon') || (p.name || '').toLowerCase().includes('amazon')) sub = 'Amazon';
      else if (rawCat.includes('genie') || rawCat.includes('lasgidi') || (p.name || '').toLowerCase().includes('genie lasgidi')) sub = 'Genie Lasgidi';
      else if (rawCat.includes('story of love') || (p.name || '').toLowerCase().includes('story of love')) sub = 'Story Of Love';
      else if (rawCat.includes('roll-on')) sub = 'Roll-on';
      return { category: 'Perfume', subTab: sub };
    }

    if (rawCat.includes('serum') || rawCat.includes('face') || rawCat.includes('sunscreen') || rawCat.includes('toner') || rawCat.includes('treatment')) {
      let sub = 'Skincare';
      if (rawCat.includes('serum')) sub = 'Serum';
      else if (rawCat.includes('face wash')) sub = 'Face Wash';
      else if (rawCat.includes('face cream')) sub = 'Face Cream';
      else if (rawCat.includes('toner')) sub = 'Toner';
      return { category: 'Skincare', subTab: sub };
    }

    if (rawCat.includes('body lotion') || (rawCat.includes('lotion') && !rawCat.includes('oil'))) {
      return { category: 'Body Lotion', subTab: 'Body Lotion' };
    }

    if (rawCat.includes('body oil') || rawCat.includes('oil') || rawCat.includes('body wash') || rawCat.includes('soap') || rawCat.includes('scrub')) {
      let sub = 'Body Care';
      if (rawCat.includes('soap')) sub = 'Soap';
      else if (rawCat.includes('oil')) sub = 'Body Oil';
      else if (rawCat.includes('wash')) sub = 'Body Wash';
      return { category: 'Body Care', subTab: sub };
    }

    if (rawCat.includes('hair')) return { category: 'Hair', subTab: 'Hair Care' };
    if (rawCat.includes('package set') || rawCat.includes('maria bel') || rawCat.includes('set') || rawCat.includes('wholesale')) {
      return { category: 'Wholesale Sets', subTab: 'Package Sets' };
    }

    return { category: 'Other Products', subTab: p.category || 'General' };
  };

  // Products belonging to currently selected category
  const categoryProducts = useMemo(() => {
    return products.filter(p => {
      const { category } = getProductAssignment(p);
      return category === selectedCategory;
    });
  }, [products, selectedCategory, productOverrides, rawTypeMappings]);

  // Filtered products in table
  const filteredProducts = useMemo(() => {
    return categoryProducts.filter(p => {
      const { subTab } = getProductAssignment(p);
      if (subTabFilter !== 'All' && subTab !== subTabFilter) return false;
      if (productSearch.trim()) {
        const q = productSearch.toLowerCase();
        return (
          (p.name || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          subTab.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [categoryProducts, subTabFilter, productSearch, productOverrides, rawTypeMappings]);

  // Add new sub-tab to current category
  const handleAddSubTab = async (e) => {
    e.preventDefault();
    const trimmed = newSubTabName.trim();
    if (!trimmed) return;

    const currentList = customSubTabs[selectedCategory] || activeSubTabs;
    if (currentList.some(s => s.toLowerCase() === trimmed.toLowerCase())) {
      setStatusMsg(`Sub-tab "${trimmed}" already exists.`);
      return;
    }

    const updated = [...currentList, trimmed];
    const newCustomSubTabs = { ...customSubTabs, [selectedCategory]: updated };

    try {
      setSaving(true);
      await setDoc(doc(db, 'storeSettings', 'config'), {
        categoryConfig: {
          ...categoryConfig,
          customSubTabs: newCustomSubTabs,
        }
      }, { merge: true });
      setNewSubTabName('');
      setStatusMsg(`Added "${trimmed}" to ${selectedCategory} sub-tabs!`);
    } catch (err) {
      setStatusMsg('Error adding sub-tab: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // Assign individual product
  const handleAssignProduct = async (product, newCategory, newSubTab) => {
    const pId = product.id || product.barcode;
    const newOverrides = {
      ...productOverrides,
      [pId]: { category: newCategory, subTab: newSubTab }
    };

    try {
      // 1. Update in storeSettings categoryConfig
      await setDoc(doc(db, 'storeSettings', 'config'), {
        categoryConfig: {
          ...categoryConfig,
          productOverrides: newOverrides,
        }
      }, { merge: true });

      // 2. Also update product doc directly in Firestore
      if (product.id) {
        await updateDoc(doc(db, 'products', product.id), {
          primaryCategory: newCategory,
          subCategory: newSubTab,
        });
      }

      setStatusMsg(`Updated "${product.name}" to ${newCategory} · ${newSubTab}`);
    } catch (err) {
      setStatusMsg('Update error: ' + err.message);
    }
  };

  // Batch assign selected products
  const handleBatchAssign = async () => {
    if (selectedProductIds.size === 0) return;
    const targetCat = batchTargetCategory || selectedCategory;
    const targetSub = batchTargetSubTab || 'General';

    try {
      setSaving(true);
      const newOverrides = { ...productOverrides };

      for (const pId of selectedProductIds) {
        newOverrides[pId] = { category: targetCat, subTab: targetSub };
        const prod = products.find(p => (p.id || p.barcode) === pId);
        if (prod?.id) {
          try {
            await updateDoc(doc(db, 'products', prod.id), {
              primaryCategory: targetCat,
              subCategory: targetSub,
            });
          } catch (e) {}
        }
      }

      await setDoc(doc(db, 'storeSettings', 'config'), {
        categoryConfig: {
          ...categoryConfig,
          productOverrides: newOverrides,
        }
      }, { merge: true });

      setStatusMsg(`Successfully reassigned ${selectedProductIds.size} products to ${targetCat} · ${targetSub}!`);
      setSelectedProductIds(new Set());
      setBatchTargetSubTab('');
    } catch (err) {
      setStatusMsg('Batch error: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  // Toggle selection
  const toggleSelectAll = () => {
    if (selectedProductIds.size === filteredProducts.length) {
      setSelectedProductIds(new Set());
    } else {
      setSelectedProductIds(new Set(filteredProducts.map(p => p.id || p.barcode)));
    }
  };

  const toggleSelectProduct = (pId) => {
    const next = new Set(selectedProductIds);
    if (next.has(pId)) next.delete(pId);
    else next.add(pId);
    setSelectedProductIds(next);
  };

  return (
    <div className="space-y-6">
      
      {/* Header & Status Alert */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#efaa9b]" />
            <span>Category & Sub-Tabs Manager</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Create custom sub-tabs in each category (e.g. Amazon, Genie Lasgidi in Perfume) and assign products.
          </p>
        </div>

        {statusMsg && (
          <div className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 animate-fade-in flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {/* 1. Category Switcher Pills */}
      <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-700/60">
        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
          Select Main Category to Manage:
        </label>
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scrollbar-none pb-1">
          {PRIMARY_CATEGORIES.map(cat => {
            const count = products.filter(p => getProductAssignment(p).category === cat).length;
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setSubTabFilter('All');
                  setSelectedProductIds(new Set());
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex-shrink-0 transition-all flex items-center gap-2 ${
                  isSelected
                    ? 'bg-[#efaa9b] text-[#45150b] shadow-md shadow-[#efaa9b]/20 scale-102'
                    : 'bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 border border-slate-700'
                }`}
              >
                <span>{cat}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  isSelected ? 'bg-[#45150b]/20 text-[#45150b]' : 'bg-slate-900 text-slate-400'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Sub-Tabs Creator for Selected Category */}
      <div className="bg-slate-900/70 p-4 rounded-2xl border border-slate-700/70 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#efaa9b]" />
              <span>Sub-Tabs for {selectedCategory}</span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              These sub-tabs appear directly in the online catalog under <strong>{selectedCategory}</strong>.
            </p>
          </div>

          {/* Add New Sub-tab Form */}
          <form onSubmit={handleAddSubTab} className="flex items-center gap-2">
            <input
              type="text"
              value={newSubTabName}
              onChange={e => setNewSubTabName(e.target.value)}
              placeholder="e.g. Amazon, Genie Lasgidi..."
              className="bg-slate-800 border border-slate-600 focus:border-[#efaa9b] rounded-xl px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={saving || !newSubTabName.trim()}
              className="px-3.5 py-1.5 bg-[#efaa9b] hover:bg-[#df9487] text-[#45150b] rounded-xl text-xs font-bold flex items-center gap-1 transition-all disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Sub-Tab</span>
            </button>
          </form>
        </div>

        {/* Active Sub-Tab Badges with counts */}
        <div className="flex items-center gap-2 flex-wrap pt-1">
          <button
            type="button"
            onClick={() => setSubTabFilter('All')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
              subTabFilter === 'All'
                ? 'bg-[#efaa9b] text-[#45150b] shadow-sm'
                : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
            }`}
          >
            All {selectedCategory} ({categoryProducts.length})
          </button>

          {activeSubTabs.map(sub => {
            const count = categoryProducts.filter(p => getProductAssignment(p).subTab === sub).length;
            const isFilter = subTabFilter === sub;
            return (
              <button
                key={sub}
                type="button"
                onClick={() => setSubTabFilter(sub)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                  isFilter
                    ? 'bg-[#efaa9b] text-[#45150b] font-bold shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:text-white border border-slate-700'
                }`}
              >
                <span>{sub}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  isFilter ? 'bg-[#45150b]/20 text-[#45150b]' : 'bg-slate-900 text-slate-400'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Product Assignment & Reorganization Panel */}
      <div className="bg-slate-900/60 p-4 rounded-2xl border border-slate-700/60 space-y-4">
        
        {/* Controls: Search & Batch Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={productSearch}
              onChange={e => setProductSearch(e.target.value)}
              placeholder={`Search ${selectedCategory} products...`}
              className="w-full bg-slate-800 border border-slate-700 focus:border-[#efaa9b] rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>

          {/* Batch Reassign Bar (When products are selected) */}
          {selectedProductIds.size > 0 && (
            <div className="flex items-center gap-2 bg-slate-800 p-2 rounded-xl border border-[#efaa9b]/40 animate-fade-in flex-wrap">
              <span className="text-xs font-bold text-[#efaa9b]">
                {selectedProductIds.size} Selected &rarr;
              </span>

              {/* Target Category */}
              <select
                value={batchTargetCategory || selectedCategory}
                onChange={e => setBatchTargetCategory(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-2 py-1 focus:outline-none"
              >
                {PRIMARY_CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              {/* Target SubTab */}
              <select
                value={batchTargetSubTab}
                onChange={e => setBatchTargetSubTab(e.target.value)}
                className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-2 py-1 focus:outline-none"
              >
                <option value="">Select Sub-Tab...</option>
                {activeSubTabs.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleBatchAssign}
                disabled={saving || !batchTargetSubTab}
                className="px-3 py-1 bg-[#efaa9b] hover:bg-[#df9487] text-[#45150b] rounded-lg text-xs font-bold disabled:opacity-50 transition-all flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Move Selected</span>
              </button>
            </div>
          )}
        </div>

        {/* Product Table */}
        <div className="border border-slate-700/80 rounded-xl overflow-hidden">
          <div className="overflow-x-auto max-h-[460px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800 text-slate-300 border-b border-slate-700 sticky top-0 z-10">
                <tr>
                  <th className="p-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={filteredProducts.length > 0 && selectedProductIds.size === filteredProducts.length}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-600 text-[#efaa9b] focus:ring-[#efaa9b]"
                    />
                  </th>
                  <th className="p-3">Product Name</th>
                  <th className="p-3">Raw Upload Category</th>
                  <th className="p-3">Assigned Sub-Tab</th>
                  <th className="p-3 text-right">Quick Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      No products found in {selectedCategory} {subTabFilter !== 'All' ? `· ${subTabFilter}` : ''}.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map(p => {
                    const pId = p.id || p.barcode;
                    const isSelected = selectedProductIds.has(pId);
                    const { category, subTab } = getProductAssignment(p);

                    return (
                      <tr key={pId} className={`hover:bg-slate-800/50 transition-colors ${isSelected ? 'bg-slate-800/40' : ''}`}>
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectProduct(pId)}
                            className="rounded border-slate-600 text-[#efaa9b] focus:ring-[#efaa9b]"
                          />
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-white">{p.name}</div>
                          {p.barcode && <div className="text-[10px] text-slate-500 font-mono">Code: {p.barcode}</div>}
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-400 border border-slate-700 font-mono">
                            {p.category || 'None'}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#efaa9b]/20 text-[#efaa9b] border border-[#efaa9b]/30">
                            {subTab}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <select
                            value={subTab}
                            onChange={e => handleAssignProduct(p, category, e.target.value)}
                            className="bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs rounded-lg px-2.5 py-1 focus:outline-none"
                          >
                            {activeSubTabs.map(s => (
                              <option key={s} value={s}>{s}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer info */}
        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
          <span>Showing <strong>{filteredProducts.length}</strong> of {categoryProducts.length} {selectedCategory} products</span>
          <span className="text-[#efaa9b]">💡 Changes save automatically to database and online catalog</span>
        </div>
      </div>
    </div>
  );
}
