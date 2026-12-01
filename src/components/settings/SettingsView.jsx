import React, { useState, useEffect } from 'react';
import { useApp } from '../../contexts/AppContext';
import StoreInfoForm from './StoreInfoForm';
import WebsiteCmsForm from './WebsiteCmsForm';
import CategoryTabsManager from './CategoryTabsManager';
import FactoryResetModal from './FactoryResetModal';
import FontSizeSlider from '../shared/FontSizeSlider';
import { Settings, Globe, Store, ShieldAlert, Trash2, Layers, DollarSign, Check } from 'lucide-react';

export default function SettingsView() {
  const { storeSettings, exchangeRate, updateExchangeRate } = useApp();
  const [activeTab, setActiveTab] = useState('categories'); // 'categories' | 'website' | 'store' | 'system'
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [rateInput, setRateInput] = useState(String(exchangeRate || 197));
  const [savingRate, setSavingRate] = useState(false);
  const [rateSaved, setRateSaved] = useState(false);

  useEffect(() => {
    if (exchangeRate) setRateInput(String(exchangeRate));
  }, [exchangeRate]);

  const handleQuickRateSave = async (e) => {
    e.preventDefault();
    const num = parseFloat(rateInput);
    if (isNaN(num) || num <= 0) return;
    setSavingRate(true);
    try {
      await updateExchangeRate(num);
      setRateSaved(true);
      setTimeout(() => setRateSaved(false), 2500);
    } catch (err) {
      alert('Failed to update rate: ' + err.message);
    } finally {
      setSavingRate(false);
    }
  };

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#efaa9b]/25 border border-[#df9487]/40 flex items-center justify-center flex-shrink-0">
            <Settings className="w-5 h-5 text-[#9a4536]" />
          </div>
          <h2 className="text-lg font-bold text-stone-900">Settings</h2>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 sm:flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-stone-200 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'categories'
                ? 'bg-[#efaa9b] text-[#45150b] shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Categories</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('website')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'website'
                ? 'bg-[#efaa9b] text-[#45150b] shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Website</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('store')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'store'
                ? 'bg-[#efaa9b] text-[#45150b] shadow-xs'
                : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span>POS & Receipts</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('system')}
            className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'system'
                ? 'bg-red-600 text-white shadow-xs'
                : 'text-red-600 hover:bg-red-50'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Quick Controls: Live USD → LRD Exchange Rate & Text Size */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <form onSubmit={handleQuickRateSave} className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-amber-700" />
              <span>USD → LRD Exchange Rate</span>
            </span>
            {rateSaved && (
              <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                <Check className="w-3 h-3" /> Saved
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-stone-600 whitespace-nowrap">1 USD =</span>
            <input
              type="number"
              step="0.5"
              min="1"
              value={rateInput}
              onChange={e => setRateInput(e.target.value)}
              className="flex-1 min-w-0 bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-sm font-extrabold text-stone-900"
            />
            <span className="text-xs font-bold text-stone-600">LRD</span>
            <button
              type="submit"
              disabled={savingRate}
              className="px-3 py-1.5 bg-[#efaa9b] hover:bg-[#df9487] text-[#45150b] rounded-lg text-xs font-bold whitespace-nowrap transition-colors"
            >
              {savingRate ? '...' : 'Update'}
            </button>
          </div>
        </form>

        <FontSizeSlider />
      </div>

      {activeTab === 'categories' && (
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-5 shadow-xl">
          <CategoryTabsManager />
        </div>
      )}

      {activeTab === 'website' && (
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-5 shadow-xl">
          <WebsiteCmsForm settings={storeSettings} />
        </div>
      )}

      {activeTab === 'store' && (
        <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 shadow-xs">
          <StoreInfoForm settings={storeSettings} />
        </div>
      )}

      {activeTab === 'system' && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-red-700 font-bold text-base">
              <ShieldAlert className="w-5 h-5" />
              <h3>Factory Reset App Data</h3>
            </div>

            <button
              type="button"
              onClick={() => setResetModalOpen(true)}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white text-xs font-bold rounded-xl transition-all shadow-sm flex-shrink-0"
            >
              <Trash2 className="w-4 h-4" />
              <span>Reset to Factory</span>
            </button>
          </div>
        </div>
      )}

      {/* Factory Reset Modal */}
      <FactoryResetModal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
      />
    </div>
  );
}
