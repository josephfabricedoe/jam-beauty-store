import React, { useState, useEffect } from 'react';
import Modal from '../shared/Modal';
import { doc, runTransaction, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useApp } from '../../contexts/AppContext';
import { ArrowRight, AlertCircle, Lock, ShieldCheck } from 'lucide-react';

const AUTHORIZERS = ['Malydia Jasay', 'Joseph F. Doe'];

export default function TransferModal({ isOpen, onClose, product }) {
  const { storeSettings } = useApp();
  const [qty, setQty] = useState(1);
  const [authorizer, setAuthorizer] = useState(AUTHORIZERS[0]);
  const [adminPin, setAdminPin] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isSaturday = new Date().getDay() === 6;
  const requiresOverride = !isSaturday;
  const expectedPin = String(storeSettings?.restockAdminPin || '2525').trim();

  useEffect(() => {
    if (isOpen) {
      setQty(1);
      setAdminPin('');
      setOverrideReason('');
      setError('');
    }
  }, [isOpen, product]);

  if (!product) return null;

  const maxQty = product.storeroomQty || 0;

  const handleTransfer = async () => {
    if (qty < 1 || qty > maxQty) {
      setError(`Transfer qty must be 1–${maxQty}`);
      return;
    }

    if (requiresOverride) {
      if (adminPin.trim() !== expectedPin) {
        setError('Invalid Admin Authorization PIN.');
        return;
      }
      if (!overrideReason.trim()) {
        setError('Please enter an override reason for weekday restocking.');
        return;
      }
    }

    setLoading(true);
    setError('');
    try {
      const ref = doc(db, 'products', product.id);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error('Product not found');
        const data = snap.data();
        const newStoreroom = (data.storeroomQty || 0) - qty;
        const newShowroom = (data.showroomQty || 0) + qty;
        if (newStoreroom < 0) throw new Error('Insufficient storeroom stock');
        tx.update(ref, { storeroomQty: newStoreroom, showroomQty: newShowroom });
      });

      // Log weekday override authorization
      if (requiresOverride) {
        await addDoc(collection(db, 'restockOverrides'), {
          productId: product.id,
          productName: product.name,
          barcode: product.barcode || '',
          quantity: qty,
          authorizedBy: authorizer,
          reason: overrideReason.trim(),
          timestamp: serverTimestamp(),
        });
      }

      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Warehouse → Retail Shelf"
      footer={
        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 rounded-xl text-sm font-bold transition-colors">
            Cancel
          </button>
          <button
            onClick={handleTransfer}
            disabled={loading || maxQty === 0}
            className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-colors flex items-center justify-center gap-1"
          >
            {loading ? 'Moving...' : <><ArrowRight className="w-4 h-4" /> Move Stock</>}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
          <p className="font-bold text-stone-900">{product.name}</p>
          <p className="text-xs text-stone-500 font-mono">{product.barcode}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-center">
            <p className="text-xs text-stone-500 font-semibold">Warehouse</p>
            <p className="text-2xl font-extrabold text-stone-900">{product.storeroomQty || 0}</p>
          </div>
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 text-center">
            <p className="text-xs text-stone-500 font-semibold">Retail Shelf</p>
            <p className="text-2xl font-extrabold text-[#9a4536]">{product.showroomQty || 0}</p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-stone-700 mb-1.5">Quantity to Move</label>
          <input
            type="number"
            min={1}
            max={maxQty}
            value={qty}
            onChange={e => setQty(Number(e.target.value))}
            className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 text-stone-900 font-bold focus:outline-none focus:border-[#9a4536]"
          />
          {maxQty === 0 && <p className="text-xs text-amber-700 font-semibold mt-1">No stock available in warehouse.</p>}
        </div>

        {/* Saturday-Only Restock Policy Check */}
        {isSaturday ? (
          <div className="flex items-center gap-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>Saturday Restock Window Active</span>
          </div>
        ) : (
          <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
              <Lock className="w-4 h-4 text-amber-700 flex-shrink-0" />
              <span>Weekday Lock — Admin Authorization Required</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-amber-900 mb-1">Authorized By</label>
                <select
                  value={authorizer}
                  onChange={e => setAuthorizer(e.target.value)}
                  className="w-full bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-900"
                >
                  {AUTHORIZERS.map(name => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-amber-900 mb-1">Admin PIN *</label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={adminPin}
                  onChange={e => setAdminPin(e.target.value)}
                  placeholder="Enter PIN"
                  className="w-full bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-amber-900 mb-1">Override Reason *</label>
              <input
                type="text"
                value={overrideReason}
                onChange={e => setOverrideReason(e.target.value)}
                placeholder="Reason for weekday restock"
                className="w-full bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs text-stone-900"
              />
            </div>
          </div>
        )}

        {error && (
          <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </p>
        )}
      </div>
    </Modal>
  );
}
