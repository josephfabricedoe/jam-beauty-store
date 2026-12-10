import React, { useState } from 'react';
import ShowroomTable from './ShowroomTable';
import StoreroomTable from './StoreroomTable';
import TransferModal from './TransferModal';
import CSVImport from './CSVImport';
import RestockOrderModal from '../suppliers/RestockOrderModal';
import StockAuditModal from './StockAuditModal';
import RapidPhotoStudioModal from './RapidPhotoStudioModal';
import BulkEditModal from './BulkEditModal';
import PackagingPreOrders from './PackagingPreOrders';
import { useAuth } from '../../hooks/useAuth';
import { isOwner, isManager } from '../../utils/rbac';
import { Store, Warehouse, Upload, ClipboardCheck, Camera, PackageCheck, Layers } from 'lucide-react';

const TABS = [
  { id: 'showroom',  label: 'Showroom',   icon: Store },
  { id: 'storeroom', label: 'Storeroom',  icon: Warehouse },
  { id: 'preorders', label: 'Pre-Orders', icon: PackageCheck },
];

export default function InventoryView() {
  const [tab, setTab] = useState('showroom');
  const [subsidiaryFilter, setSubsidiaryFilter] = useState('All');
  const [transferProduct, setTransferProduct] = useState(null);
  const [restockProduct, setRestockProduct] = useState(null);
  const [showImport, setShowImport] = useState(false);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [photoStudioOpen, setPhotoStudioOpen] = useState(false);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const { userProfile } = useAuth();
  const isOwnerUser = isOwner(userProfile?.role);
  const canImport = isOwnerUser || isManager(userProfile?.role);

  return (
    <div className="p-3 sm:p-4 space-y-3 sm:space-y-4">
      {/* Tabs + CSV import + Stock Audit buttons */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex gap-1 bg-slate-800 p-1 rounded-xl w-full sm:w-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id} onClick={() => setTab(id)}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                tab === id ? 'bg-rose-500 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        {canImport && (
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setBulkEditOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#45150b] hover:bg-[#340f07] text-white keep-white-text rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-all active:scale-95"
              title="Bulk edit stock quantities, prices, categories, and stores"
            >
              <Layers className="w-4 h-4 text-[#efaa9b]" />
              <span>Bulk Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setPhotoStudioOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-[#df9487] to-[#efaa9b] hover:from-[#d58476] hover:to-[#e89887] text-[#45150b] rounded-xl text-xs sm:text-sm font-bold shadow-sm shadow-[#efaa9b]/20 transition-all active:scale-95"
              title="Open Rapid Product Photo Studio (Scan & Snap or Batch Upload)"
            >
              <Camera className="w-4 h-4" />
              <span>Photo Studio</span>
            </button>
            <button
              type="button"
              onClick={() => setAuditModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:border-emerald-400 text-slate-300 hover:text-emerald-300 rounded-xl text-xs sm:text-sm font-semibold transition-colors"
              title="Conduct physical shelf or warehouse cycle count audit"
            >
              <ClipboardCheck className="w-4 h-4 text-emerald-400" />
              <span>Stock Audit</span>
            </button>
            <a href="/inventory-template.csv" download
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:border-amber-400 text-slate-400 hover:text-amber-300 rounded-xl text-xs sm:text-sm transition-colors">
              ↓ Template
            </a>
            <button onClick={() => setShowImport(v => !v)} className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 border border-slate-700 hover:border-rose-400 text-slate-300 hover:text-white rounded-xl text-xs sm:text-sm transition-colors">
              <Upload className="w-4 h-4" /> CSV Import
            </button>
          </div>
        )}
      </div>

      {showImport && canImport && (
        <div className="bg-slate-800/50 border border-slate-700 rounded-2xl p-4">
          <h3 className="font-medium text-white mb-3">Bulk Import Products</h3>
          <CSVImport />
        </div>
      )}

      {/* Subsidiary Filter Bar (Showroom & Storeroom) */}
      {tab !== 'preorders' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {['All', 'JAM Beauty Store', 'JAM Packaging Pro'].map(sub => (
            <button
              key={sub}
              type="button"
              onClick={() => setSubsidiaryFilter(sub)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all border ${
                subsidiaryFilter === sub
                  ? 'bg-[#45150b] text-white border-[#45150b] shadow-2xs'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      )}

      <div className="bg-slate-800/50 border border-slate-700 rounded-2xl overflow-hidden">
        {tab === 'showroom' && (
          <ShowroomTable
            onRestockClick={isOwnerUser ? setRestockProduct : null}
            subsidiaryFilter={subsidiaryFilter}
          />
        )}
        {tab === 'storeroom' && (
          <StoreroomTable
            onTransferClick={setTransferProduct}
            onRestockClick={isOwnerUser ? setRestockProduct : null}
            subsidiaryFilter={subsidiaryFilter}
          />
        )}
        {tab === 'preorders' && <PackagingPreOrders />}
      </div>

      <TransferModal
        isOpen={!!transferProduct}
        onClose={() => setTransferProduct(null)}
        product={transferProduct}
      />

      {isOwnerUser && (
        <RestockOrderModal
          isOpen={!!restockProduct}
          onClose={() => setRestockProduct(null)}
          targetProduct={restockProduct}
        />
      )}

      {/* Physical Stock Audit & Cycle Count Modal */}
      <StockAuditModal
        isOpen={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
      />

      {/* Rapid Product Photo Studio (Scan & Snap + Batch Matcher) */}
      <RapidPhotoStudioModal
        isOpen={photoStudioOpen}
        onClose={() => setPhotoStudioOpen(false)}
      />

      {/* Bulk Edit Modal for Stock, Prices, Categories & Stores */}
      <BulkEditModal
        isOpen={bulkEditOpen}
        onClose={() => setBulkEditOpen(false)}
      />
    </div>
  );
}
