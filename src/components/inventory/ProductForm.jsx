import React, { useState, useEffect, useRef } from 'react';
import Modal from '../shared/Modal';
import { doc, setDoc, deleteDoc, serverTimestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { Save, Trash2, AlertCircle, Barcode, Camera, Image as ImageIcon, X, Building2, Sparkles, CheckCircle2, RotateCw, Undo2 } from 'lucide-react';
import BarcodeScannerModal from '../shared/BarcodeScannerModal';
import { enhanceProductPhoto, rotateProductImage } from '../../utils/productImageEnhancer';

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
  const [subsidiary, setSubsidiary] = useState('JAM Beauty Store');
  const [includesMatchingCap, setIncludesMatchingCap] = useState(true);
  const [capQty, setCapQty] = useState(0);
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
        setSubsidiary(editProduct.subsidiary || 'JAM Beauty Store');
        setIncludesMatchingCap(editProduct.includesMatchingCap !== false);
        setCapQty(editProduct.capQty != null ? editProduct.capQty : ((editProduct.showroomQty || 0) + (editProduct.storeroomQty || 0)));
        setCategory(editProduct.category || 'Perfume');
        setSupplierId(editProduct.supplierId || '');
        setRetailPrice(editProduct.retailPrice != null ? String(editProduct.retailPrice) : '');
        setHalfDozenPrice(editProduct.halfDozenPrice != null ? String(editProduct.halfDozenPrice) : '');
        setDozenPrice(editProduct.dozenPrice != null ? String(editProduct.dozenPrice) : '');
        setCostPrice(editProduct.costPrice != null ? String(editProduct.costPrice) : '');
        setShowroomQty(editProduct.showroomQty != null ? editProduct.showroomQty : 0);
        setStoreroomQty(editProduct.storeroomQty != null ? editProduct.storeroomQty : 0);
        setReorderTrigger(editProduct.reorderTrigger != null ? editProduct.reorderTrigger : 10);
        setImageUrl(editProduct.imageUrl || editProduct.originalImageUrl || '');
        setOriginalImageUrl(editProduct.originalImageUrl || editProduct.imageUrl || '');
      } else {
        setBarcode('');
        setName('');
        setSubsidiary('JAM Beauty Store');
        setIncludesMatchingCap(true);
        setCapQty(0);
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

  // Professional photo enhancer: stores untouched raw upload in originalImageUrl, then enhances working image
  const handleImageFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessingImage(true);
    try {
      // 1. Read raw pristine upload and preserve permanently as originalImageUrl
      const rawDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      setOriginalImageUrl(rawDataUrl);

      // 2. Apply gentle non-destructive enhancement (auto-clarity, unsharp-mask, 1:1 framing)
      const enhancedDataUrl = await enhanceProductPhoto(rawDataUrl, { targetSize: 960, quality: 0.92 });
      setImageUrl(enhancedDataUrl);
    } catch (err) {
      console.warn('Image enhancement fallback:', err);
      const reader = new FileReader();
      reader.onload = (event) => {
        setImageUrl(event.target.result);
        setOriginalImageUrl(event.target.result);
      };
      reader.readAsDataURL(file);
    } finally {
      setProcessingImage(false);
    }
  };

  // Straighten rotated or sideways photo with 90° clockwise rotation
  const handleRotate90 = async () => {
    if (!imageUrl || processingImage) return;
    setProcessingImage(true);
    try {
      const rotated = await rotateProductImage(imageUrl, 90);
      setImageUrl(rotated);
    } catch (err) {
      console.warn('Rotation failed:', err);
    } finally {
      setProcessingImage(false);
    }
  };

  // Undo any edit/rotation and instantly revert to the original raw uploaded photo
  const handleUndoToOriginal = () => {
    if (originalImageUrl) {
      setImageUrl(originalImageUrl);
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
        subsidiary: subsidiary || 'JAM Beauty Store',
        includesMatchingCap: subsidiary === 'JAM Packaging Pro' ? Boolean(includesMatchingCap) : false,
        capQty: subsidiary === 'JAM Packaging Pro' && includesMatchingCap ? (parseInt(capQty, 10) || 0) : null,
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
              <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-emerald-400" /> Auto-Clarity & Straighten
              </span>
            </label>

            <div className="flex items-center gap-2">
              {imageUrl ? (
                <div className="relative w-14 h-14 rounded-xl overflow-hidden bg-slate-900 border border-slate-600 flex-shrink-0 p-0.5 shadow-md">
                  <img src={imageUrl} alt="preview" className="w-full h-full object-contain rounded-lg" />
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="absolute top-0 right-0 bg-red-600 text-white rounded-bl p-0.5 shadow"
                    title="Remove image"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <div className="w-14 h-14 rounded-xl bg-slate-750 border border-slate-700 flex items-center justify-center text-slate-500 flex-shrink-0">
                  <ImageIcon className="w-6 h-6 opacity-40" />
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
                className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 active:scale-95 disabled:opacity-50 text-slate-200 rounded-xl text-xs font-semibold transition-all shadow-sm"
              >
                {processingImage ? 'Enhancing...' : 'Upload'}
              </button>
              <button
                type="button"
                disabled={processingImage}
                onClick={() => cameraInputRef.current?.click()}
                className="px-3.5 py-2 bg-slate-700 hover:bg-slate-600 active:scale-95 disabled:opacity-50 text-slate-200 rounded-xl text-xs font-semibold transition-all shadow-sm"
              >
                Photo
              </button>
              {imageUrl && (
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={handleRotate90}
                  title="Rotate 90 degrees clockwise to straighten photo"
                  className="px-3 py-2 bg-slate-750 hover:bg-slate-700 active:scale-95 disabled:opacity-50 text-slate-200 border border-slate-600 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm"
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#efaa9b]" />
                  <span>Rotate</span>
                </button>
              )}
              {originalImageUrl && originalImageUrl !== imageUrl && (
                <button
                  type="button"
                  disabled={processingImage}
                  onClick={handleUndoToOriginal}
                  title="Undo all edits and revert back to the original photo as first uploaded"
                  className="px-3 py-2 bg-amber-950/70 hover:bg-amber-900 active:scale-95 text-amber-200 border border-amber-500/50 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm"
                >
                  <Undo2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Undo Edit (Revert)</span>
                </button>
              )}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Full photo preserved with auto-sharpening, clarity boost, and straightening.
            </span>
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
              placeholder="Product Name"
              className="w-full bg-slate-700 border border-slate-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-rose-400 focus:ring-1 focus:ring-rose-400"
            />
          </div>
        </div>

        {/* Subsidiary Selection & Packaging Pro Cap/Lid Set Enforcement */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-stone-700 uppercase tracking-wider">Subsidiary</label>
            <div className="flex gap-1.5">
              {['JAM Beauty Store', 'JAM Packaging Pro'].map(sub => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSubsidiary(sub)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    subsidiary === sub
                      ? 'bg-[#efaa9b] text-[#45150b] shadow-xs'
                      : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          {subsidiary === 'JAM Packaging Pro' && (
            <div className="pt-2 border-t border-stone-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includesMatchingCap}
                    onChange={e => setIncludesMatchingCap(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#9a4536]"
                  />
                  <span>Includes Matching Cap / Lid (Complete Set)</span>
                </label>

                {includesMatchingCap && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-stone-600 font-medium">Cap Qty:</span>
                    <input
                      type="number"
                      min="0"
                      value={capQty}
                      onChange={e => setCapQty(e.target.value)}
                      className="w-20 bg-white border border-stone-300 rounded-lg px-2 py-1 text-xs font-bold text-stone-900 text-center"
                    />
                  </div>
                )}
              </div>

              {includesMatchingCap && Number(capQty) !== ((parseInt(showroomQty, 10) || 0) + (parseInt(storeroomQty, 10) || 0)) && (
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                  <span>
                    Cap count ({capQty}) differs from total bottle/jar stock ({(parseInt(showroomQty, 10) || 0) + (parseInt(storeroomQty, 10) || 0)}).
                  </span>
                </div>
              )}
            </div>
          )}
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