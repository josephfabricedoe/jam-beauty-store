import React, { useState, useEffect, useRef } from 'react';
import Modal from '../shared/Modal';
import { doc, setDoc, deleteDoc, serverTimestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Save, Trash2, AlertCircle, Barcode, Camera, Image as ImageIcon, X, Building2, Sparkles, CheckCircle2, Wand2, Loader2, RotateCcw } from 'lucide-react';
import BarcodeScannerModal from '../shared/BarcodeScannerModal';
import { processImageStudio } from '../../utils/imageStudioBackground';

const CATEGORIES = ['Perfume', 'Cosmetics', 'Skincare', 'Haircare', 'Accessories', 'Body Care', 'Other'];

function playScanChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1760, ctx.currentTime);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  } catch (e) {}
}

export default function ProductForm({ isOpen, onClose, editProduct = null }) {
  const isEdit = !!editProduct;

  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Perfume');
  const [supplierId, setSupplierId] = useState('');
  const [suppliersList, setSuppliersList] = useState([]);
  const [retailPrice, setRetailPrice] = useState('');
  const [halfDozenPrice, setHalfDozenPrice] = useState('');
  const [dozenPrice, setDozenPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [showroomQty, setShowroomQty] = useState(0);
  const [storeroomQty, setStoreroomQty] = useState(0);
  const [reorderTrigger, setReorderTrigger] = useState(10);
  const [imageUrl, setImageUrl] = useState('');
  const [originalImageUrl, setOriginalImageUrl] = useState('');
  const [photoMode, setPhotoMode] = useState('original'); // 'original' | 'frame' | 'cutout'
  const [processingImage, setProcessingImage] = useState(false);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Re-sync form state whenever editProduct or isOpen changes
  useEffect(() => {
    if (isOpen) {
      getDocs(collection(db, 'suppliers')).then(snap => {
        setSuppliersList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }).catch(err => console.warn('Could not fetch suppliers:', err));

      if (editProduct) {
        setBarcode(editProduct.barcode || editProduct.id || '');
        setName(editProduct.name || '');
        setCategory(editProduct.category || 'Perfume');
        setSupplierId(editProduct.supplierId || '');
        setRetailPrice(editProduct.retailPrice != null ? String(editProduct.retailPrice) : '');
        setHalfDozenPrice(editProduct.halfDozenPrice != null ? String(editProduct.halfDozenPrice) : '');
        setDozenPrice(editProduct.dozenPrice != null ? String(editProduct.dozenPrice) : '');
        setCostPrice(editProduct.costPrice != null ? String(editProduct.costPrice) : '');
        setShowroomQty(editProduct.showroomQty != null ? editProduct.showroomQty : 0);
        setStoreroomQty(editProduct.storeroomQty != null ? editProduct.storeroomQty : 0);
        setReorderTrigger(editProduct.reorderTrigger != null ? editProduct.reorderTrigger : 10);
        setImageUrl(editProduct.imageUrl || '');
        setOriginalImageUrl(editProduct.originalImageUrl || editProduct.imageUrl || '');
        setPhotoMode(editProduct.photoMode || 'original');
      } else {
        setBarcode('');
        setName('');
        setCategory('Perfume');
        setSupplierId('');
        setRetailPrice('');
        setHalfDozenPrice('');
        setDozenPrice('');
        setCostPrice('');
        setShowroomQty(0);
        setStoreroomQty(0);
        setReorderTrigger(10);
        setImageUrl('');
        setOriginalImageUrl('');
        setPhotoMode('original');
      }
      setError('');
      setConfirmDelete(false);
      setDuplicateWarning(null);
    }
  }, [isOpen, editProduct]);

  // Physical USB / Bluetooth Barcode Scanner Gun Keystroke Interceptor
  useEffect(() => {
    if (!isOpen) return;

    let buffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e) => {
      const now = Date.now();
      const diff = now - lastKeyTime;
      lastKeyTime = now;

      if (e.key === 'Enter') {
        // Retail barcode scanners send digits under 50ms apart followed by Enter
        if (buffer.length >= 4 && diff < 85) {
          e.preventDefault();
          const clean = buffer.trim();
          setBarcode(clean);
          playScanChime();
          buffer = '';
        } else {
          buffer = '';
        }
        return;
      }

      // Check single printable character
      if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (diff > 90) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Check for duplicate barcodes when adding a new product
  useEffect(() => {
    if (!isOpen || isEdit || !barcode || barcode.trim().length < 3) {
      setDuplicateWarning(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const clean = barcode.trim();
        const safeDocId = clean.replace(/[\/\\]/g, '-');
        const snap = await getDocs(query(collection(db, 'products'), where('barcode', '==', clean)));
        
        let found = null;
        if (!snap.empty) {
          found = snap.docs[0].data();
        } else {
          // Check by doc id
          const idSnap = await getDocs(query(collection(db, 'products'), where('__name__', '==', safeDocId)));
          if (!idSnap.empty) {
            found = idSnap.docs[0].data();
          }
        }

        if (found) {
          setDuplicateWarning({
            name: found.name || 'Unnamed Product',
            price: found.retailPrice || 0,
            barcode: clean,
          });
        } else {
          setDuplicateWarning(null);
        }
      } catch (e) {
        console.warn('Duplicate barcode check skipped:', e);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [barcode, isEdit, isOpen]);

  // Auto-generate a clean unique store barcode/SKU (e.g. JAM-839201)
  const handleAutoGenerateSku = () => {
    const randomDigits = Math.floor(100000 + Math.random() * 900000);
    const newSku = `JAM-${randomDigits}`;
    setBarcode(newSku);
    playScanChime();
  };

  // Safe non-destructive image processor: NEVER destroys or bleaches original photos
  const handleImageFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessingImage(true);
    try {
      // 1. Load clean compressed photo (preserves 100% of original photo without eating pixels)
      const rawDataUrl = await processImageStudio(file, 'compress', { maxSize: 420 });
      setOriginalImageUrl(rawDataUrl);
      setImageUrl(rawDataUrl);
      setPhotoMode('original');
    } catch (err) {
      console.warn('Image processing fallback:', err);
    } finally {
      setProcessingImage(false);
    }
  };

  // Switch photo style non-destructively: 'original' | 'frame' (Studio White Safe) | 'cutout'
  const handleApplyPhotoMode = async (targetMode) => {
    const source = originalImageUrl || imageUrl;
    if (!source || processingImage) return;

    if (targetMode === 'original') {
      setImageUrl(source);
      setPhotoMode('original');
      return;
    }

    setProcessingImage(true);
    try {
      const processed = await processImageStudio(source, targetMode, { targetSize: 420, maxSize: 420 });
      setImageUrl(processed);
      setPhotoMode(targetMode);
    } catch (err) {
      console.warn('Failed to apply photo mode:', err);
      alert('Could not apply effect: ' + err.message);
    } finally {
      setProcessingImage(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const cleanBarcode = barcode.trim();
    const cleanName = name.trim();

    if (!cleanBarcode) {
      setError('Barcode / SKU is mandatory. Please scan, enter, or auto-generate a valid barcode.');
      return;
    }
    if (!cleanName) {
      setError('Product Name is required.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      const selectedSupplier = suppliersList.find(s => s.id === supplierId);
      // Sanitize document ID for safe Firestore storage (slashes are replaced with hyphens)
      const safeDocId = (isEdit && editProduct?.id) ? editProduct.id : cleanBarcode.replace(/[\/\\]/g, '-');

      const payload = {
        barcode: cleanBarcode,
        name: cleanName,
        category,
        supplierId: supplierId || null,
        supplierName: selectedSupplier?.name || null,
        retailPrice: parseFloat(retailPrice) || 0,
        halfDozenPrice: parseFloat(halfDozenPrice) || 0,
        dozenPrice: parseFloat(dozenPrice) || 0,
        costPrice: parseFloat(costPrice) || 0,
        showroomQty: parseInt(showroomQty, 10) || 0,
        storeroomQty: parseInt(storeroomQty, 10) || 0,
        reorderTrigger: parseInt(reorderTrigger, 10) || 10,
        imageUrl: imageUrl || '',
        originalImageUrl: originalImageUrl || imageUrl || '',
        photoMode: photoMode || 'original',
        isTester: editProduct?.isTester || false,
        isDamaged: editProduct?.isDamaged || false,
        updatedAt: serverTimestamp(),
      };

      // If editing and barcode doc ID changed, remove old document to prevent duplicate entries
      if (isEdit && editProduct.id && editProduct.id !== safeDocId) {
        await deleteDoc(doc(db, 'products', editProduct.id));
      }

      if (!isEdit) {
        payload.createdAt = serverTimestamp();
      }

      await setDoc(doc(db, 'products', safeDocId), payload, { merge: true });
      onClose();
    } catch (err) {
      console.error('Save product error:', err);
      setError('Save failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      const docId = editProduct.id || barcode.trim().replace(/[\/\\]/g, '-');
      await deleteDoc(doc(db, 'products', docId));
      onClose();
    } catch (err) {
      setError('Delete failed: ' + err.message);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Edit Product — ${editProduct?.name || barcode}` : 'Add New Product'}
      size="lg"
      footer={
        <div className="flex items-center gap-2">
          {isEdit && (
            <button
              type="button"
              onClick={handleDelete}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors ${
                confirmDelete
                  ? 'bg-red-500 text-white font-medium'
                  : 'bg-red-900/20 text-red-400 hover:bg-red-900/40'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              {confirmDelete ? 'Confirm Delete?' : 'Delete'}
            </button>
          )}
          <div className="flex gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded-lg text-sm transition-colors"
            >
              Cancel
            </button>
            <button
              form="product-form"
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors shadow-md"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Add Product'}
            </button>
          </div>
        </div>
      }
    >
      <form id="product-form" onSubmit={handleSave} className="space-y-4">
        {error && (
          <div className="text-sm text-red-400 flex items-center gap-2 bg-red-900/20 border border-red-700/40 rounded-xl px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Barcode className="w-3.5 h-3.5 text-[#efaa9b]" />
                Barcode / SKU <span className="text-[#efaa9b] font-bold">*</span>
              </span>
              <span className="text-[10px] text-slate-400 font-normal">Hardware Scanner ready</span>
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={barcode}
                onChange={e => setBarcode(e.target.value)}
                required
                placeholder="Scan or enter code..."
                className="flex-1 bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white font-mono text-sm focus:outline-none focus:border-[#efaa9b] focus:ring-1 focus:ring-[#efaa9b] transition-colors"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                title="Scan barcode with camera or AI photo"
                className="flex items-center gap-1 px-3 py-2 bg-[#efaa9b] hover:bg-[#e89887] active:scale-95 text-[#45150b] rounded-lg font-bold text-xs transition-all shadow-sm flex-shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Scan</span>
              </button>
              <button
                type="button"
                onClick={handleAutoGenerateSku}
                title="Generate store barcode / SKU"
                className="flex items-center gap-1 px-2.5 py-2 bg-slate-750 hover:bg-slate-700 active:scale-95 text-rose-300 border border-rose-500/30 rounded-lg font-semibold text-xs transition-all flex-shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-rose-400" />
                <span>Auto</span>
              </button>
            </div>

            {/* Visual confirmation badge */}
            {barcode && (
              <div className="mt-1 flex items-center justify-between text-[11px] text-emerald-400 font-mono bg-emerald-950/40 border border-emerald-800/50 px-2.5 py-1 rounded-md">
                <span className="flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                  Code: <strong className="text-white">{barcode}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setBarcode('')}
                  className="text-slate-400 hover:text-white text-[10px] ml-2"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Duplicate barcode alert */}
            {duplicateWarning && (
              <div className="mt-1.5 p-2 bg-amber-950/50 border border-amber-700/60 rounded-lg text-xs text-amber-200 flex items-start gap-1.5 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-300">Barcode Already Exists</p>
                  <p className="text-[11px] text-amber-200/90 mt-0.5">
                    Assigned to <strong>"{duplicateWarning.name}"</strong> (${duplicateWarning.price}). Saving will overwrite this item.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400"
            >
              {CATEGORIES.map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-rose-400" />
              Primary Supplier
            </label>
            <select
              value={supplierId}
              onChange={e => setSupplierId(e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400"
            >
              <option value="">(None / General Supplier)</option>
              {suppliersList.map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.code || 'SUP'})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1 flex items-center justify-between">
              <span>Product Image</span>
              {photoMode === 'frame' && (
                <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" /> Studio White Active
                </span>
              )}
              {photoMode === 'cutout' && (
                <span className="text-[10px] text-amber-400 font-semibold flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> Edge Cutout
                </span>
              )}
              {photoMode === 'original' && imageUrl && (
                <span className="text-[10px] text-slate-400">
                  Original Photo
                </span>
              )}
            </label>

            <div className="flex items-center gap-2">
              {imageUrl ? (
                <div className="relative w-12 h-12 rounded-xl overflow-hidden bg-white border border-slate-600 flex-shrink-0 p-0.5 shadow-sm">
                  <img src={imageUrl} alt="preview" className="w-full h-full object-contain" />
                  <button
                    type="button"
                    onClick={() => {
                      setImageUrl('');
                      setOriginalImageUrl('');
                      setPhotoMode('original');
                    }}
                    className="absolute top-0 right-0 bg-red-600 text-white rounded-bl p-0.5 shadow"
                    title="Remove image"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-750 border border-slate-700 flex items-center justify-center text-slate-500 flex-shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFile}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleImageFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingImage}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 active:scale-95 disabled:opacity-50 text-slate-200 rounded-lg text-xs font-medium transition-all"
              >
                {processingImage ? 'Loading...' : 'Upload'}
              </button>
              <button
                type="button"
                disabled={processingImage}
                onClick={() => cameraInputRef.current?.click()}
                className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 active:scale-95 disabled:opacity-50 text-slate-200 rounded-lg text-xs font-medium transition-all"
              >
                Photo
              </button>
            </div>

            {/* Non-destructive style options: protects original photo completely */}
            {imageUrl && (
              <div className="mt-2 p-2 bg-slate-800/80 border border-slate-700/70 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
                  <span>Photo Enhancement:</span>
                  <span className="text-[10px] text-emerald-400 font-normal">Zero image eating</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => handleApplyPhotoMode('original')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                      photoMode === 'original'
                        ? 'bg-rose-500 text-white shadow-sm'
                        : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
                    }`}
                  >
                    Original Photo
                  </button>
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => handleApplyPhotoMode('frame')}
                    title="Safely frames the product on pure white canvas with soft feathering — 100% safe, no bleaching"
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                      photoMode === 'frame'
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-slate-700 hover:bg-slate-600 text-emerald-300'
                    }`}
                  >
                    <Wand2 className="w-3 h-3 text-[#efaa9b]" />
                    <span>✨ Studio White (Safe)</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => handleApplyPhotoMode('cutout')}
                    title="Edge-guarded Sobel cutout"
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 ${
                      photoMode === 'cutout'
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'bg-slate-700 hover:bg-slate-600 text-amber-300'
                    }`}
                  >
                    <span>⚡ Edge Cutout</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Product Name <span className="text-rose-400 font-bold">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              required
              placeholder="e.g. Vanilla Lace Body Mist 250ml"
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400"
            />
          </div>
        </div>

        <div className="border-t border-slate-700 pt-3">
          <p className="text-xs font-semibold text-rose-300 uppercase tracking-wider mb-2.5">
            Pricing (USD)
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Retail Price ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={retailPrice}
                onChange={e => setRetailPrice(e.target.value)}
                placeholder="0.00"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">6x Half Dozen ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={halfDozenPrice}
                onChange={e => setHalfDozenPrice(e.target.value)}
                placeholder="0.00"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">12x Dozen ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={dozenPrice}
                onChange={e => setDozenPrice(e.target.value)}
                placeholder="0.00"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Cost Price ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={costPrice}
                onChange={e => setCostPrice(e.target.value)}
                placeholder="0.00"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-700 pt-3">
          <p className="text-xs font-semibold text-rose-300 uppercase tracking-wider mb-2.5">
            Stock Quantities
          </p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Showroom Qty</label>
              <input
                type="number"
                min="0"
                value={showroomQty}
                onChange={e => setShowroomQty(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Storeroom Qty</label>
              <input
                type="number"
                min="0"
                value={storeroomQty}
                onChange={e => setStoreroomQty(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Reorder Level</label>
              <input
                type="number"
                min="0"
                value={reorderTrigger}
                onChange={e => setReorderTrigger(e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400"
              />
            </div>
          </div>
        </div>
      </form>

      {/* Barcode scanner modal for inventory input */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={(scanned) => {
          if (scanned) {
            setBarcode(scanned);
          }
        }}
        title="Scan Product Barcode"
      />
    </Modal>
  );
}