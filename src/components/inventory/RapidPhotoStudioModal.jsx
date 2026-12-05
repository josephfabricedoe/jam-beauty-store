import React, { useState, useEffect, useRef, useCallback } from 'react';
import { collection, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { enhanceProductPhoto, rotateProductImage } from '../../utils/productImageEnhancer';
import {
  getRearCameras,
  getSavedPreferredCameraId,
  openSharpRearCamera,
  applySharpBarcodeFocus,
  triggerAutofocusPulse,
  renderEnhancedBarcodeStrip,
} from '../../utils/cameraUtils';
import { 
  Camera, 
  Upload, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  RotateCw, 
  Zap, 
  ZapOff, 
  Sparkles, 
  Search, 
  Barcode, 
  ArrowRight, 
  Check, 
  Image as ImageIcon,
  Layers,
  ChevronRight,
  RefreshCw,
  FolderOpen,
  Filter
} from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1950, ctx.currentTime);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch (e) {}
}

function playSuccessChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  } catch (e) {}
}

export default function RapidPhotoStudioModal({ isOpen, onClose }) {
  const [activeTab, setActiveTab] = useState('camera'); // 'camera' | 'batch'
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Camera Studio State
  const [cameraMode, setCameraMode] = useState('scan'); // 'scan' (reading barcode) | 'snap' (capturing photo)
  const [activeProduct, setActiveProduct] = useState(null);
  const [queueSearch, setQueueSearch] = useState('');
  const [queueFilter, setQueueFilter] = useState('missing'); // 'missing' | 'all'
  const [previewCapturedImage, setPreviewCapturedImage] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [cameraError, setCameraError] = useState(null);

  // Hardware controls
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [facingMode, setFacingMode] = useState('environment'); // 'environment' | 'user'

  // Refs for video & barcode scanner
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const activeTrackRef = useRef(null);
  const html5ScannerRef = useRef(null);
  const isStoppingRef = useRef(false);
  const animFrameRef = useRef(null);

  // Batch Multi-Photo Matcher State
  const [batchFiles, setBatchFiles] = useState([]);
  const [batchMatches, setBatchMatches] = useState([]);
  const [batchUploading, setBatchUploading] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const batchFileInputRef = useRef(null);
  const singleGalleryInputRef = useRef(null);

  // Load live products
  useEffect(() => {
    if (!isOpen) return;
    setLoadingProducts(true);
    const unsub = onSnapshot(collection(db, 'products'), (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setProducts(list);
      setLoadingProducts(false);
    });
    return () => unsub();
  }, [isOpen]);

  // Overall stats
  const totalCount = products.length;
  const withPhotoCount = products.filter(p => !!p.imageUrl).length;
  const missingPhotoCount = totalCount - withPhotoCount;
  const photoPercent = totalCount > 0 ? Math.round((withPhotoCount / totalCount) * 100) : 0;

  // Queue of products
  const queueProducts = React.useMemo(() => {
    let list = queueFilter === 'missing' ? products.filter(p => !p.imageUrl) : products;
    if (queueSearch.trim()) {
      const q = queueSearch.toLowerCase();
      list = list.filter(p => 
        (p.name || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [products, queueFilter, queueSearch]);

  // Toast notification helper
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  // Clean shutdown of hardware camera stream
  const stopCamera = useCallback(async () => {
    isStoppingRef.current = true;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (activeTrackRef.current) {
      try {
        await activeTrackRef.current.applyConstraints({ advanced: [{ torch: false }] });
      } catch (e) {}
      try {
        activeTrackRef.current.stop();
      } catch (e) {}
      activeTrackRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach(t => t.stop());
      } catch (e) {}
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (html5ScannerRef.current) {
      try {
        const sc = html5ScannerRef.current;
        html5ScannerRef.current = null;
        if (sc.isScanning) await sc.stop().catch(() => {});
        await sc.clear().catch(() => {});
      } catch (e) {}
    }
    isStoppingRef.current = false;
  }, []);

  // Start hardware camera stream (Full HD + primary autofocus rear lens)
  const startCameraStream = useCallback(async () => {
    await stopCamera();
    setCameraError(null);

    try {
      let targetDeviceId = '';
      if (facingMode === 'environment') {
        targetDeviceId = getSavedPreferredCameraId();
        const cameras = await getRearCameras();
        if (cameras.length > 0 && (!targetDeviceId || !cameras.some(c => c.deviceId === targetDeviceId))) {
          targetDeviceId = cameras[0].deviceId;
        }
      }

      const stream = await openSharpRearCamera({ deviceId: targetDeviceId, facingMode });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      activeTrackRef.current = track;

      const caps = await applySharpBarcodeFocus(track, { autoZoom: cameraMode === 'scan' });
      setHasTorch(caps.hasTorch);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setTimeout(() => triggerAutofocusPulse(track, { x: 0.5, y: 0.5 }), 250);
      }
    } catch (err) {
      console.warn('Camera stream notice:', err);
      setCameraError('Camera access unavailable. Please grant Camera permission in device settings.');
    }
  }, [facingMode, cameraMode, stopCamera]);

  // Toggle torch / flash
  const toggleTorch = async () => {
    if (!activeTrackRef.current || !hasTorch) return;
    const next = !torchOn;
    try {
      await activeTrackRef.current.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch (e) {}
  };

  // Switch front/back camera
  const flipCamera = () => {
    setFacingMode(prev => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Launch camera when modal opens or tab/cameraMode changes
  useEffect(() => {
    if (!isOpen || activeTab !== 'camera') {
      stopCamera();
      return;
    }

    startCameraStream();

    return () => {
      stopCamera();
    };
  }, [isOpen, activeTab, facingMode, startCameraStream, stopCamera]);

  // Continuous barcode detection loop while in 'scan' mode
  useEffect(() => {
    if (!isOpen || activeTab !== 'camera' || cameraMode !== 'scan' || !videoRef.current) return;

    let isScanning = true;
    let detector = null;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });
      } catch (e) {}
    }

    let lastCheck = 0;
    let frameIdx = 0;
    const stripCanvas = document.createElement('canvas');

    const refocusTimer = setInterval(() => {
      if (isScanning && activeTrackRef.current) {
        triggerAutofocusPulse(activeTrackRef.current, { x: 0.5, y: 0.5 });
      }
    }, 2600);

    const checkBarcode = async (now) => {
      if (!isScanning) return;
      if (videoRef.current && videoRef.current.readyState >= 2 && now - lastCheck >= 40) {
        lastCheck = now;
        frameIdx++;
        try {
          if (detector) {
            const codes = await detector.detect(videoRef.current);
            if (codes && codes.length > 0) {
              const val = codes[0].rawValue?.trim();
              if (val) {
                onBarcodeScanned(val);
                return;
              }
            }

            if (frameIdx % 3 === 0 && renderEnhancedBarcodeStrip(videoRef.current, stripCanvas)) {
              const enhanced = await detector.detect(stripCanvas);
              if (enhanced && enhanced.length > 0) {
                const val = enhanced[0].rawValue?.trim();
                if (val) {
                  onBarcodeScanned(val);
                  return;
                }
              }
            }
          }
        } catch (e) {}
      }
      if (isScanning) {
        animFrameRef.current = requestAnimationFrame(checkBarcode);
      }
    };

    animFrameRef.current = requestAnimationFrame(checkBarcode);

    return () => {
      isScanning = false;
      clearInterval(refocusTimer);
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [isOpen, activeTab, cameraMode, products]);

  // When a barcode is detected
  const onBarcodeScanned = (scannedCode) => {
    const clean = scannedCode.trim();
    if (!clean) return;

    playBeep();
    if (navigator.vibrate) {
      try { navigator.vibrate([60, 40, 60]); } catch (e) {}
    }

    // Match in loaded products
    const matched = products.find(p => 
      String(p.barcode || '').trim().toLowerCase() === clean.toLowerCase() ||
      String(p.id || '').trim().toLowerCase() === clean.toLowerCase()
    );

    if (matched) {
      setActiveProduct(matched);
      setCameraMode('snap');
      setPreviewCapturedImage(null);
      showToast(`🎯 Matched: ${matched.name}`);
    } else {
      showToast(`Barcode ${clean} scanned (Not found in catalog)`);
    }
  };

  // Capture exact 1:1 center square frame from live Full HD video (matches the square viewfinder!)
  const captureFrameFromVideo = () => {
    if (!videoRef.current) return null;
    const video = videoRef.current;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const side = Math.min(vw, vh);
    const sx = Math.floor((vw - side) / 2);
    const sy = Math.floor((vh - side) / 2);
    const outSize = Math.min(1080, side);

    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(video, sx, sy, side, side, 0, 0, outSize, outSize);
    return canvas.toDataURL('image/jpeg', 0.94);
  };

  // Snap photo for currently active product
  const handleSnapPhoto = async () => {
    if (!activeProduct || isProcessing) return;
    const rawDataUrl = captureFrameFromVideo();
    if (!rawDataUrl) {
      showToast('Could not grab camera frame');
      return;
    }

    setPreviewCapturedImage(rawDataUrl);
    await savePhotoForProduct(activeProduct, rawDataUrl);
  };

  // Handle single photo picked from gallery/file for active product
  const handleSingleGalleryFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !activeProduct) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const rawDataUrl = evt.target?.result;
      if (rawDataUrl) {
        setPreviewCapturedImage(rawDataUrl);
        await savePhotoForProduct(activeProduct, rawDataUrl);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Enhance and save photo to product in Firestore
  const savePhotoForProduct = async (prod, rawDataUrl) => {
    setIsProcessing(true);
    try {
      // Non-destructive enhancement (auto-clarity, unsharp mask, crisp 1:1 square)
      const enhancedUrl = await enhanceProductPhoto(rawDataUrl, { targetSize: 960, quality: 0.92 });

      // Save to product doc in Firestore
      await updateDoc(doc(db, 'products', prod.id), {
        imageUrl: enhancedUrl,
        originalImageUrl: rawDataUrl,
        updatedAt: serverTimestamp(),
      });

      playSuccessChime();
      if (navigator.vibrate) {
        try { navigator.vibrate([100, 50, 100]); } catch (e) {}
      }
      showToast(`✨ Photo saved for ${prod.name}!`);

      // Determine next product in missing queue
      const remainingMissing = queueProducts.filter(p => p.id !== prod.id && !p.imageUrl);
      if (remainingMissing.length > 0) {
        // Auto-advance to next missing item after 500ms
        setTimeout(() => {
          setActiveProduct(remainingMissing[0]);
          setPreviewCapturedImage(null);
          setIsProcessing(false);
        }, 550);
      } else {
        setTimeout(() => {
          setActiveProduct(null);
          setCameraMode('scan');
          setPreviewCapturedImage(null);
          setIsProcessing(false);
          showToast('🎉 All products in queue have photos!');
        }, 600);
      }
    } catch (err) {
      console.error('Error saving product photo:', err);
      showToast('Failed to save photo: ' + err.message);
      setIsProcessing(false);
    }
  };

  // Rotate preview 90 degrees
  const handleRotatePreview = async () => {
    if (!previewCapturedImage || isProcessing || !activeProduct) return;
    setIsProcessing(true);
    try {
      const rotated = await rotateProductImage(previewCapturedImage, 90);
      setPreviewCapturedImage(rotated);
      await updateDoc(doc(db, 'products', activeProduct.id), {
        imageUrl: rotated,
        updatedAt: serverTimestamp(),
      });
      showToast('↻ Photo rotated 90°');
    } catch (e) {
      console.warn('Rotate error:', e);
    } finally {
      setIsProcessing(false);
    }
  };

  // ==========================================
  // BATCH MULTI-PHOTO MATCHER LOGIC
  // ==========================================

  // Process dropped or selected batch files
  const handleBatchFilesSelected = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const matches = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const filename = file.name;
      // Strip extension
      const baseName = filename.replace(/\.[^/.]+$/, '').trim();
      const baseNameLower = baseName.toLowerCase();

      // Read thumbnail preview
      const previewUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
      });

      // 1. Exact match by barcode
      let matchedProd = products.find(p => 
        String(p.barcode || '').trim().toLowerCase() === baseNameLower ||
        String(p.id || '').trim().toLowerCase() === baseNameLower
      );
      let matchType = matchedProd ? 'barcode' : null;

      // 2. Exact match by name
      if (!matchedProd) {
        matchedProd = products.find(p => (p.name || '').trim().toLowerCase() === baseNameLower);
        if (matchedProd) matchType = 'name-exact';
      }

      // 3. Substring match by name
      if (!matchedProd) {
        matchedProd = products.find(p => {
          const pName = (p.name || '').trim().toLowerCase();
          return pName && (pName.includes(baseNameLower) || baseNameLower.includes(pName));
        });
        if (matchedProd) matchType = 'name-partial';
      }

      matches.push({
        id: `file-${i}-${Date.now()}`,
        file,
        filename,
        baseName,
        previewUrl,
        matchedProduct: matchedProd || null,
        matchType, // 'barcode' | 'name-exact' | 'name-partial' | null
      });
    }

    setBatchMatches(prev => [...prev, ...matches]);
    e.target.value = '';
  };

  // Change matched product for a batch item manually
  const handleAssignBatchProduct = (batchId, productId) => {
    const selectedProd = products.find(p => p.id === productId) || null;
    setBatchMatches(prev => prev.map(item => {
      if (item.id === batchId) {
        return {
          ...item,
          matchedProduct: selectedProd,
          matchType: selectedProd ? 'manual' : null,
        };
      }
      return item;
    }));
  };

  // Remove single item from batch list
  const handleRemoveBatchItem = (batchId) => {
    setBatchMatches(prev => prev.filter(item => item.id !== batchId));
  };

  // Save all matched photos in bulk to Firestore
  const handleSaveAllBatchPhotos = async () => {
    const readyItems = batchMatches.filter(item => item.matchedProduct != null);
    if (readyItems.length === 0) {
      showToast('No photos matched to products yet.');
      return;
    }

    setBatchUploading(true);
    setBatchProgress({ current: 0, total: readyItems.length });
    let successCount = 0;

    for (let i = 0; i < readyItems.length; i++) {
      const item = readyItems[i];
      try {
        const enhanced = await enhanceProductPhoto(item.previewUrl, { targetSize: 960, quality: 0.92 });
        await updateDoc(doc(db, 'products', item.matchedProduct.id), {
          imageUrl: enhanced,
          originalImageUrl: item.previewUrl,
          updatedAt: serverTimestamp(),
        });
        successCount++;
      } catch (err) {
        console.warn(`Error uploading photo for ${item.matchedProduct.name}:`, err);
      }
      setBatchProgress({ current: i + 1, total: readyItems.length });
    }

    playSuccessChime();
    showToast(`🎉 Successfully saved ${successCount} product photos!`);
    // Remove successfully uploaded items from review list
    setBatchMatches(prev => prev.filter(item => item.matchedProduct == null));
    setBatchUploading(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-5xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col max-h-[96vh] overflow-hidden text-white">
        
        {/* Toast Alert */}
        {toastMessage && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 bg-[#efaa9b] text-[#45150b] px-4 py-2 rounded-xl text-xs font-bold shadow-xl animate-fade-in flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#45150b]" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-4 border-b border-slate-800 bg-slate-900/95 flex-shrink-0 space-y-2.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-[#df9487] to-[#efaa9b] flex items-center justify-center text-[#45150b] shadow-md shadow-[#efaa9b]/20 flex-shrink-0">
                <Camera className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">Photo Studio</h3>
                  <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    ⚡ High Speed
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                  {withPhotoCount}/{totalCount} with photos ({photoPercent}%) · <span className="text-amber-400 font-semibold">{missingPhotoCount} missing</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors flex-shrink-0"
              aria-label="Close Photo Studio"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Tab switch */}
            <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab('camera')}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'camera'
                    ? 'bg-[#efaa9b] text-[#45150b] shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('batch')}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  activeTab === 'batch'
                    ? 'bg-[#efaa9b] text-[#45150b] shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Batch Upload</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="hidden sm:flex p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'camera' ? (
            /* ============================================================== */
            /* TAB 1: ⚡ RAPID CAMERA STUDIO (CAMERA SCAN & SNAP)             */
            /* ============================================================== */
            <div className="grid grid-cols-1 lg:grid-cols-12 h-full min-h-[520px]">
              
              {/* Left Column (5 cols): Missing Products Queue & Search */}
              <div className="lg:col-span-5 border-r border-slate-800 bg-slate-950/40 p-4 flex flex-col h-full space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-[#efaa9b]" />
                    <span>Product Queue</span>
                  </span>
                  <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-lg text-[11px]">
                    <button
                      type="button"
                      onClick={() => setQueueFilter('missing')}
                      className={`px-2 py-0.5 rounded font-semibold transition-all ${
                        queueFilter === 'missing' ? 'bg-[#45150b] text-[#efaa9b]' : 'text-slate-400'
                      }`}
                    >
                      Missing ({missingPhotoCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueFilter('all')}
                      className={`px-2 py-0.5 rounded font-semibold transition-all ${
                        queueFilter === 'all' ? 'bg-[#45150b] text-[#efaa9b]' : 'text-slate-400'
                      }`}
                    >
                      All ({totalCount})
                    </button>
                  </div>
                </div>

                {/* Queue search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={queueSearch}
                    onChange={e => setQueueSearch(e.target.value)}
                    placeholder="Search name, barcode or category..."
                    className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#efaa9b]"
                  />
                  {queueSearch && (
                    <button
                      type="button"
                      onClick={() => setQueueSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Queue List */}
                <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[200px] lg:max-h-[420px] scrollbar-thin">
                  {queueProducts.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 text-xs">
                      No products found matching filters.
                    </div>
                  ) : (
                    queueProducts.map(p => {
                      const isSelected = activeProduct?.id === p.id;
                      const hasImg = !!p.imageUrl;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setActiveProduct(p);
                            setCameraMode('snap');
                            setPreviewCapturedImage(p.imageUrl || null);
                          }}
                          className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'bg-[#efaa9b]/15 border-[#efaa9b] text-white shadow-sm ring-1 ring-[#efaa9b]/30'
                              : 'bg-slate-800/50 hover:bg-slate-800 border-slate-700/60 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {hasImg ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-9 h-9 rounded-lg object-contain bg-slate-900 border border-slate-700 flex-shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-slate-900 border border-dashed border-slate-700 flex items-center justify-center text-slate-500 flex-shrink-0">
                                <ImageIcon className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">{p.name}</p>
                              <p className="text-[10px] text-slate-400 truncate">
                                {p.category || 'Perfume'} · <span className="font-mono text-slate-300">{p.barcode || 'No SKU'}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {hasImg ? (
                              <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center" title="Has Photo">
                                <Check className="w-3 h-3 stroke-[2.5]" />
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-400 font-bold px-1.5 py-0.5 rounded bg-amber-400/10 border border-amber-400/20">
                                Add
                              </span>
                            )}
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column (7 cols): Camera Viewfinder & Snap Controls */}
              <div className="lg:col-span-7 p-4 sm:p-6 flex flex-col justify-between space-y-4">
                
                {/* Mode Selector & Active Product Banner */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraMode('scan');
                        setActiveProduct(null);
                        setPreviewCapturedImage(null);
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        cameraMode === 'scan'
                          ? 'bg-[#45150b] text-[#efaa9b] border border-[#efaa9b]/40 shadow-sm'
                          : 'bg-slate-800 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Barcode className="w-4 h-4" />
                      <span>Barcode Scan Mode</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCameraMode('snap')}
                      disabled={!activeProduct}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        cameraMode === 'snap'
                          ? 'bg-[#45150b] text-[#efaa9b] border border-[#efaa9b]/40 shadow-sm'
                          : 'bg-slate-800 text-slate-500 opacity-60'
                      }`}
                    >
                      <Camera className="w-4 h-4" />
                      <span>Studio Photo Mode</span>
                    </button>
                  </div>

                  {/* Hardware buttons */}
                  <div className="flex items-center gap-1.5">
                    {hasTorch && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        className={`p-2 rounded-xl text-xs font-bold transition-all ${
                          torchOn ? 'bg-amber-400 text-black shadow-md' : 'bg-slate-800 text-slate-400 hover:text-white'
                        }`}
                        title="Toggle Flash/Torch"
                      >
                        {torchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={flipCamera}
                      className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl text-xs transition-colors"
                      title="Flip Camera (Front/Back)"
                    >
                      <RotateCw className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Active Product Banner */}
                {activeProduct ? (
                  <div className="p-3 bg-[#efaa9b]/15 border border-[#efaa9b]/40 rounded-xl flex items-center justify-between gap-3 animate-fade-in">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#efaa9b] block">
                        Now Photographing
                      </span>
                      <p className="text-sm font-bold text-white truncate">{activeProduct.name}</p>
                      <p className="text-xs text-slate-400 font-mono">
                        Barcode: {activeProduct.barcode || 'N/A'} · Category: {activeProduct.category || 'Perfume'} · Price: ${activeProduct.retailPrice || 0}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveProduct(null);
                        setCameraMode('scan');
                        setPreviewCapturedImage(null);
                      }}
                      className="text-xs text-slate-400 hover:text-white underline font-semibold flex-shrink-0"
                    >
                      Change
                    </button>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-800/80 border border-slate-700 rounded-xl flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <Barcode className="w-4 h-4 text-[#efaa9b]" />
                      <span>Point camera at any barcode, or pick an item from the queue on the left.</span>
                    </div>
                  </div>
                )}

                {/* Live Camera Viewfinder Box */}
                <div className="keep-dark relative w-full aspect-square max-w-sm mx-auto bg-black rounded-2xl overflow-hidden border-2 border-stone-300 shadow-lg flex items-center justify-center">
                  
                  {cameraError ? (
                    <div className="p-6 text-center space-y-2">
                      <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
                      <p className="text-xs text-rose-300">{cameraError}</p>
                      <button
                        type="button"
                        onClick={startCameraStream}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs font-semibold"
                      >
                        Retry Camera
                      </button>
                    </div>
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />

                      {/* Barcode Laser Guide when in 'scan' mode */}
                      {cameraMode === 'scan' && (
                        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                          <div className="w-3/4 h-32 border-2 border-dashed border-[#efaa9b] rounded-2xl relative shadow-lg">
                            {/* Scanning laser line */}
                            <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-rose-500 to-transparent animate-pulse top-1/2 -translate-y-1/2 shadow-lg shadow-rose-500/80" />
                          </div>
                          <span className="text-[11px] font-bold text-white bg-black/60 px-3 py-1 rounded-full mt-3 backdrop-blur-sm">
                            Align Barcode Within Box
                          </span>
                        </div>
                      )}

                      {/* 1:1 Studio Photo Frame when in 'snap' mode */}
                      {cameraMode === 'snap' && (
                        <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-6">
                          <div className="w-full h-full border-2 border-[#efaa9b]/80 rounded-2xl relative shadow-2xl">
                            {/* Corner brackets */}
                            <div className="absolute -top-1 -left-1 w-5 h-5 border-t-4 border-l-4 border-white rounded-tl" />
                            <div className="absolute -top-1 -right-1 w-5 h-5 border-t-4 border-r-4 border-white rounded-tr" />
                            <div className="absolute -bottom-1 -left-1 w-5 h-5 border-b-4 border-l-4 border-white rounded-bl" />
                            <div className="absolute -bottom-1 -right-1 w-5 h-5 border-b-4 border-r-4 border-white rounded-br" />
                          </div>
                          <span className="text-[11px] font-bold text-white bg-black/60 px-3 py-1 rounded-full mt-2 backdrop-blur-sm absolute bottom-4">
                            Center Perfume / Product Bottle
                          </span>
                        </div>
                      )}

                      {/* Preview Overlay after snapping */}
                      {previewCapturedImage && (
                        <div className="absolute inset-0 bg-black flex items-center justify-center">
                          <img
                            src={previewCapturedImage}
                            alt="Captured"
                            className="w-full h-full object-contain"
                          />
                          <div className="absolute top-3 right-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleRotatePreview}
                              className="p-2 bg-slate-900/90 text-white hover:bg-black rounded-full shadow-lg"
                              title="Rotate 90 degrees"
                            >
                              <RotateCw className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Primary Action Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  {cameraMode === 'snap' ? (
                    <>
                      <button
                        type="button"
                        onClick={handleSnapPhoto}
                        disabled={isProcessing}
                        className="w-full sm:w-auto px-8 py-3.5 bg-gradient-to-r from-[#df9487] to-[#efaa9b] hover:from-[#d58476] hover:to-[#e89887] text-[#45150b] rounded-2xl font-extrabold text-sm transition-all shadow-xl shadow-[#efaa9b]/25 active:scale-95 flex items-center justify-center gap-2"
                      >
                        {isProcessing ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>Enhancing & Saving...</span>
                          </>
                        ) : (
                          <>
                            <Camera className="w-5 h-5" />
                            <span>📸 Snap & Save Photo</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => singleGalleryInputRef.current?.click()}
                        className="w-full sm:w-auto px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-2xl font-bold text-xs transition-colors flex items-center justify-center gap-1.5 border border-slate-700"
                      >
                        <FolderOpen className="w-4 h-4" />
                        <span>Pick From Gallery</span>
                      </button>

                      <input
                        ref={singleGalleryInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleSingleGalleryFile}
                      />
                    </>
                  ) : (
                    <p className="text-xs text-slate-400 text-center">
                      Scan a product's barcode with the camera to begin instant photo capture.
                    </p>
                  )}
                </div>

              </div>
            </div>
          ) : (
            /* ============================================================== */
            /* TAB 2: 📂 BATCH MULTI-PHOTO MATCHER (50-100 PHOTOS AT ONCE)   */
            /* ============================================================== */
            <div className="p-4 sm:p-6 space-y-5">
              
              {/* Drop / Selection Zone */}
              <div
                onClick={() => batchFileInputRef.current?.click()}
                className="border-2 border-dashed border-slate-700 hover:border-[#efaa9b] bg-slate-800/40 hover:bg-slate-800/60 rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition-all space-y-2 group"
              >
                <div className="w-14 h-14 rounded-2xl bg-[#efaa9b]/15 text-[#efaa9b] group-hover:bg-[#efaa9b] group-hover:text-[#45150b] mx-auto flex items-center justify-center transition-all shadow-md">
                  <Upload className="w-7 h-7" />
                </div>
                <h4 className="text-base font-bold text-white">
                  Drop Product Photos Here or Click to Select Multiple
                </h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Select 10, 50, or 100+ photos from your phone gallery or computer. The matcher automatically pairs each photo to its product using the file name or barcode!
                </p>
                <span className="inline-block mt-2 px-3 py-1 bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold">
                  Supports JPG, PNG, WEBP · Auto-Rotated & Enhanced
                </span>
                <input
                  ref={batchFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleBatchFilesSelected}
                />
              </div>

              {/* Matched Review Table */}
              {batchMatches.length > 0 && (
                <div className="bg-slate-800/50 border border-slate-700/80 rounded-2xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/80 pb-3">
                    <div>
                      <h4 className="text-sm font-bold text-white">Review & Match Photos</h4>
                      <p className="text-xs text-slate-400">
                        {batchMatches.filter(b => b.matchedProduct != null).length} of {batchMatches.length} photos paired with products
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setBatchMatches([])}
                        className="px-3 py-1.5 text-xs text-slate-400 hover:text-rose-400 transition-colors"
                      >
                        Clear All
                      </button>

                      <button
                        type="button"
                        disabled={batchUploading || batchMatches.filter(b => b.matchedProduct != null).length === 0}
                        onClick={handleSaveAllBatchPhotos}
                        className="px-5 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white rounded-xl text-xs font-extrabold shadow-md shadow-emerald-500/20 active:scale-95 transition-all flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {batchUploading ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>Uploading ({batchProgress.current}/{batchProgress.total})...</span>
                          </>
                        ) : (
                          <>
                            <Check className="w-4 h-4 stroke-[2.5]" />
                            <span>Save All Matched Photos ({batchMatches.filter(b => b.matchedProduct != null).length})</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar if uploading */}
                  {batchUploading && (
                    <div className="space-y-1.5 animate-fade-in">
                      <div className="w-full bg-slate-700 rounded-full h-2 overflow-hidden">
                        <div 
                          className="bg-emerald-500 h-2 transition-all duration-300"
                          style={{ width: `${(batchProgress.current / Math.max(1, batchProgress.total)) * 100}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-emerald-400 font-semibold text-right">
                        Processing & enhancing {batchProgress.current} of {batchProgress.total} products...
                      </p>
                    </div>
                  )}

                  {/* Matches Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[380px] overflow-y-auto pr-1 scrollbar-thin">
                    {batchMatches.map(item => {
                      const isMatched = !!item.matchedProduct;
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border flex items-start gap-3 transition-all ${
                            isMatched
                              ? 'bg-slate-900/60 border-slate-700/80'
                              : 'bg-amber-950/20 border-amber-500/40'
                          }`}
                        >
                          <img
                            src={item.previewUrl}
                            alt="thumb"
                            className="w-14 h-14 rounded-lg object-contain bg-slate-950 border border-slate-700 flex-shrink-0"
                          />

                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-slate-400 font-mono truncate" title={item.filename}>
                                {item.filename}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveBatchItem(item.id)}
                                className="text-slate-500 hover:text-rose-400 p-0.5"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Match status badge */}
                            <div>
                              {isMatched ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                  <span>{item.matchType === 'barcode' ? 'Matched by Barcode' : 'Matched by Name'}</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                                  <AlertCircle className="w-3 h-3" />
                                  <span>Select product manually:</span>
                                </span>
                              )}
                            </div>

                            {/* Product Selector Dropdown */}
                            <select
                              value={item.matchedProduct?.id || ''}
                              onChange={e => handleAssignBatchProduct(item.id, e.target.value)}
                              className={`w-full text-xs rounded-lg px-2 py-1.5 border focus:outline-none focus:border-[#efaa9b] ${
                                isMatched
                                  ? 'bg-slate-800 border-slate-700 text-white font-semibold'
                                  : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                              }`}
                            >
                              <option value="">-- Choose Product --</option>
                              {products.map(p => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.barcode || 'No SKU'})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>
          )}
        </div>

      </div>
    </div>
  );
}
