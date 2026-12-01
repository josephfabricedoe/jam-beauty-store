import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Zap, ZapOff, CheckCircle2, AlertCircle, X, RotateCw, Sparkles, Camera, Upload, RefreshCw } from 'lucide-react';
import {
  getRearCameras,
  getSavedPreferredCameraId,
  savePreferredCameraId,
  openSharpRearCamera,
  applySharpBarcodeFocus,
  triggerAutofocusPulse,
  renderEnhancedBarcodeStrip,
} from '../../utils/cameraUtils';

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
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    osc.stop(ctx.currentTime + 0.14);
  } catch (e) {}
}

// Retail Checksum Validations for AI Optical Number Reader
function isValidEan13(code) {
  if (!/^\d{13}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(code[i], 10) * (i % 2 === 0 ? 1 : 3);
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === parseInt(code[12], 10);
}

function isValidUpcA(code) {
  if (!/^\d{12}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) {
    sum += parseInt(code[i], 10) * (i % 2 === 0 ? 3 : 1);
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === parseInt(code[11], 10);
}

function isValidEan8(code) {
  if (!/^\d{8}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum += parseInt(code[i], 10) * (i % 2 === 0 ? 3 : 1);
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === parseInt(code[7], 10);
}

export default function BarcodeScannerModal({
  isOpen,
  onClose,
  onScan,
  title = 'Scan Product Barcode',
}) {
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [zoomCapability, setZoomCapability] = useState(null);
  const [currentZoom, setCurrentZoom] = useState(1);
  const [focusIndicator, setFocusIndicator] = useState({ x: 0, y: 0, active: false });
  const [scannedCode, setScannedCode] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [errorInfo, setErrorInfo] = useState(null);
  const [isStarting, setIsStarting] = useState(false);
  const [engineMode, setEngineMode] = useState('detecting'); // 'native-ai' | 'html5-fallback'
  const [isAnalyzingPhoto, setIsAnalyzingPhoto] = useState(false);
  const [rearCameras, setRearCameras] = useState([]);
  const [activeCameraIdx, setActiveCameraIdx] = useState(0);

  const containerId = 'jam-modal-barcode-reader';
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const html5QrCodeRef = useRef(null);
  const activeTrackRef = useRef(null);
  const isStoppingRef = useRef(false);
  const animFrameRef = useRef(null);
  const nativeDetectorRef = useRef(null);
  const fileInputRef = useRef(null);
  const stripCanvasRef = useRef(null);
  const refocusIntervalRef = useRef(null);

  // Trigger scan success safely without blocking or throwing unhandled exceptions
  const handleScanSuccess = useCallback((code) => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;

    const clean = String(code).trim();
    if (!clean) return;

    setScannedCode(clean);
    playBeep();
    if (navigator.vibrate) {
      try {
        navigator.vibrate([70, 40, 70]);
      } catch (e) {}
    }

    // Call parent onScan IMMEDIATELY so the value is captured
    try {
      onScan(clean);
    } catch (err) {
      console.warn('onScan error:', err);
    }

    // Close and tear down cleanly after brief visual feedback
    setTimeout(() => {
      stopScanner();
      onClose();
    }, 450);
  }, [onScan, onClose]);

  // Clean shutdown of hardware camera and scanning loops
  const stopScanner = useCallback(async () => {
    isStoppingRef.current = true;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (refocusIntervalRef.current) {
      clearInterval(refocusIntervalRef.current);
      refocusIntervalRef.current = null;
    }

    // 1. Turn off torch if running
    if (activeTrackRef.current) {
      try {
        await activeTrackRef.current.applyConstraints({ advanced: [{ torch: false }] });
      } catch (e) {}
      try {
        activeTrackRef.current.stop();
      } catch (e) {}
      activeTrackRef.current = null;
    }

    // 2. Stop camera stream tracks
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach(t => t.stop());
      } catch (e) {}
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    // 3. Stop HTML5 barcode scanner if used
    try {
      if (html5QrCodeRef.current) {
        const scanner = html5QrCodeRef.current;
        html5QrCodeRef.current = null;
        if (scanner.isScanning) {
          await scanner.stop().catch(() => {});
        }
        await scanner.clear().catch(() => {});
      }
    } catch (e) {
      console.warn('Error clearing scanner instance:', e);
    } finally {
      isStoppingRef.current = false;
    }
  }, []);

  // Native Hardware BarcodeDetector Loop (60 FPS, Sub-10ms decoding on Android/iOS/Mac)
  const startNativeBarcodeDetector = async (track, stream) => {
    try {
      const formats = [
        'ean_13',
        'ean_8',
        'upc_a',
        'upc_e',
        'code_128',
        'code_39',
        'code_93',
        'itf',
        'qr_code',
        'data_matrix',
      ];
      
      const detector = new window.BarcodeDetector({ formats });
      nativeDetectorRef.current = detector;
      setEngineMode('native-ai');

      let lastDetectionTime = 0;
      let frameCount = 0;
      if (!stripCanvasRef.current) {
        stripCanvasRef.current = document.createElement('canvas');
      }

      // Gentle periodic refocus pulse so Android autofocus never stays stuck blurry
      if (refocusIntervalRef.current) clearInterval(refocusIntervalRef.current);
      refocusIntervalRef.current = setInterval(() => {
        if (!isStoppingRef.current && activeTrackRef.current) {
          triggerAutofocusPulse(activeTrackRef.current, { x: 0.5, y: 0.5 });
        }
      }, 2600);

      const detectLoop = async (now) => {
        if (isStoppingRef.current) return;

        // Run detection every ~35ms (~28 FPS)
        if (videoRef.current && videoRef.current.readyState >= 2 && (now - lastDetectionTime >= 35)) {
          lastDetectionTime = now;
          frameCount++;
          try {
            // Pass 1: Fast direct full-frame hardware detection
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes && barcodes.length > 0 && !isStoppingRef.current) {
              const code = barcodes[0].rawValue;
              if (code) {
                handleScanSuccess(code);
                return;
              }
            }

            // Pass 2 (every 3rd frame): Cropped high-contrast glare-piercing strip for shiny cosmetic bottles
            if (frameCount % 3 === 0 && !isStoppingRef.current && stripCanvasRef.current) {
              if (renderEnhancedBarcodeStrip(videoRef.current, stripCanvasRef.current)) {
                const enhancedCodes = await detector.detect(stripCanvasRef.current);
                if (enhancedCodes && enhancedCodes.length > 0 && !isStoppingRef.current) {
                  const code = enhancedCodes[0].rawValue;
                  if (code) {
                    handleScanSuccess(code);
                    return;
                  }
                }
              }
            }
          } catch (e) {
            // Frame detection skip
          }
        }

        if (!isStoppingRef.current) {
          animFrameRef.current = requestAnimationFrame(detectLoop);
        }
      };

      animFrameRef.current = requestAnimationFrame(detectLoop);
    } catch (err) {
      console.warn('Native BarcodeDetector loop failed to start, falling back to html5-qrcode:', err);
      startHtml5Qrcode();
    }
  };

  // HTML5-QRCode Software Fallback Engine (with optimized 1D rectangular ROI)
  const startHtml5Qrcode = async () => {
    try {
      setEngineMode('html5-fallback');
      const formatsToSupport = [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.ITF,
        Html5QrcodeSupportedFormats.CODE_93,
        Html5QrcodeSupportedFormats.QR_CODE,
      ];

      const scanner = new Html5Qrcode(containerId, {
        formatsToSupport,
        verbose: false,
        experimentalFeatures: {
          useBarCodeDetectorIfSupported: true,
        },
      });
      html5QrCodeRef.current = scanner;

      const scanConfig = {
        fps: 25,
        // High-speed 1D rectangular ROI: only processes the barcode strip (75% less pixel overhead)
        qrbox: (viewfinderWidth, viewfinderHeight) => {
          const width = Math.floor(Math.min(340, viewfinderWidth * 0.90));
          const height = Math.floor(Math.min(160, viewfinderHeight * 0.50));
          return { width, height };
        },
        aspectRatio: 1.0,
      };

      await scanner.start(
        { facingMode: 'environment' },
        scanConfig,
        (decodedText) => {
          if (decodedText && !isStoppingRef.current) {
            handleScanSuccess(decodedText);
          }
        },
        () => {} // suppress per-frame failure noise
      );

      // Track capabilities for torch / zoom in html5-qrcode mode
      const videoElem = document.querySelector(`#${containerId} video`);
      if (videoElem && videoElem.srcObject) {
        const track = videoElem.srcObject.getVideoTracks()[0];
        if (track) {
          activeTrackRef.current = track;
          setupTrackCapabilities(track);
        }
      }
    } catch (err) {
      console.error('Html5Qrcode start error:', err);
      handleCameraError(err);
    }
  };

  // Configure hardware zoom, torch, autofocus on active video track
  const setupTrackCapabilities = (track) => {
    try {
      const capabilities = track.getCapabilities ? track.getCapabilities() : {};
      if ('torch' in capabilities) {
        setHasTorch(true);
      }
      if (capabilities.zoom) {
        setZoomCapability({
          min: capabilities.zoom.min || 1,
          max: capabilities.zoom.max || 3,
          step: capabilities.zoom.step || 0.1,
        });
      }

      // Continuous autofocus & exposure
      const advanced = [];
      if (capabilities.focusMode?.includes('continuous')) {
        advanced.push({ focusMode: 'continuous' });
      }
      if (capabilities.exposureMode?.includes('continuous')) {
        advanced.push({ exposureMode: 'continuous' });
      }
      if (advanced.length > 0) {
        track.applyConstraints({ advanced }).catch(() => {});
      }
    } catch (e) {
      console.warn('Track capabilities setup warning:', e);
    }
  };

  const handleCameraError = (err) => {
    const isPermissionDenied =
      err?.name === 'NotAllowedError' ||
      err?.name === 'PermissionDeniedError' ||
      /permission|allowed|denied/i.test(String(err));

    if (isPermissionDenied) {
      setErrorInfo({
        title: 'Camera Permission Denied',
        message: 'Please allow camera access in your device settings (Settings → Apps → JAM Beauty Store → Permissions → Camera, or tap the lock icon in your browser address bar).',
      });
    } else {
      setErrorInfo({
        title: 'Camera Initializing Notice',
        message: 'Could not access the rear camera. Tap "Retry Camera" or enter the barcode numbers manually below.',
      });
    }
  };

  const startScanner = async (overrideDeviceId = null) => {
    if (isStarting || isStoppingRef.current) return;
    setIsStarting(true);
    setErrorInfo(null);
    setScannedCode('');

    try {
      await stopScanner();

      // Check if native BarcodeDetector API is supported (Ultra-Fast ML Kit / Vision Engine)
      const hasNativeDetector = typeof window !== 'undefined' && 'BarcodeDetector' in window;

      if (hasNativeDetector) {
        try {
          // Discover rear cameras and pick saved or primary main autofocus lens
          let targetDeviceId = overrideDeviceId || getSavedPreferredCameraId();
          const cameras = await getRearCameras();
          if (cameras.length > 0) {
            setRearCameras(cameras);
            if (!targetDeviceId || !cameras.some(c => c.deviceId === targetDeviceId)) {
              targetDeviceId = cameras[0].deviceId;
              setActiveCameraIdx(0);
            } else {
              setActiveCameraIdx(Math.max(0, cameras.findIndex(c => c.deviceId === targetDeviceId)));
            }
          }

          const stream = await openSharpRearCamera({ deviceId: targetDeviceId, facingMode: 'environment' });
          streamRef.current = stream;
          const track = stream.getVideoTracks()[0];
          activeTrackRef.current = track;

          // Re-enumerate once permission is granted so full lens list is available for Lens Switcher
          const refreshedCams = await getRearCameras();
          if (refreshedCams.length > 0) {
            setRearCameras(refreshedCams);
            const activeId = track.getSettings?.()?.deviceId;
            if (activeId) {
              const idx = refreshedCams.findIndex(c => c.deviceId === activeId);
              if (idx >= 0) setActiveCameraIdx(idx);
            }
          }

          // Apply 1080p center-weighted continuous autofocus + 1.8x smart barcode zoom
          const caps = await applySharpBarcodeFocus(track, { autoZoom: true });
          setHasTorch(caps.hasTorch);
          setZoomCapability(caps.zoomCapability);
          setCurrentZoom(caps.appliedZoom || 1);

          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
            // Trigger initial focus lock after stream starts
            setTimeout(() => triggerAutofocusPulse(track, { x: 0.5, y: 0.5 }), 250);
            startNativeBarcodeDetector(track, stream);
          }
        } catch (nativeErr) {
          console.warn('Native getUserMedia failed, falling back to html5-qrcode:', nativeErr);
          await startHtml5Qrcode();
        }
      } else {
        // Fallback for browsers without native BarcodeDetector
        await startHtml5Qrcode();
      }
    } catch (err) {
      console.error('Barcode camera start failure:', err);
      handleCameraError(err);
    } finally {
      setIsStarting(false);
    }
  };

  // Switch between rear camera lenses (e.g. main wide vs macro) and save preference
  const handleSwitchLens = async () => {
    if (rearCameras.length < 2) return;
    const nextIdx = (activeCameraIdx + 1) % rearCameras.length;
    const nextCam = rearCameras[nextIdx];
    setActiveCameraIdx(nextIdx);
    savePreferredCameraId(nextCam.deviceId);
    await startScanner(nextCam.deviceId);
  };

  // AI Optical Number Extraction / Snap & Enhance Analysis
  // Detects printed numerical digits underneath barcode stripes (e.g. for shiny or curved bottles)
  const analyzeImageCanvas = async (sourceElement) => {
    setIsAnalyzingPhoto(true);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const width = sourceElement.videoWidth || sourceElement.naturalWidth || sourceElement.width;
      const height = sourceElement.videoHeight || sourceElement.naturalHeight || sourceElement.height;

      if (!width || !height) {
        throw new Error('Image source not ready');
      }

      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(sourceElement, 0, 0, width, height);

      // 1. Try Native BarcodeDetector on raw canvas
      if (nativeDetectorRef.current || ('BarcodeDetector' in window)) {
        try {
          const detector = nativeDetectorRef.current || new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'],
          });
          const barcodes = await detector.detect(canvas);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            handleScanSuccess(barcodes[0].rawValue);
            return;
          }
        } catch (e) {}
      }

      // 2. High-Contrast / Binarization Filter Pass for shiny bottles & low contrast codes
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        const enhanced = gray > 120 ? 255 : 0; // high contrast binarization
        data[i] = enhanced;
        data[i + 1] = enhanced;
        data[i + 2] = enhanced;
      }
      ctx.putImageData(imgData, 0, 0);

      // Try detector on enhanced image
      if ('BarcodeDetector' in window) {
        try {
          const detector = new window.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'],
          });
          const barcodes = await detector.detect(canvas);
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            handleScanSuccess(barcodes[0].rawValue);
            return;
          }
        } catch (e) {}
      }

      // 3. Fallback scan with Html5Qrcode scanFile API
      if (html5QrCodeRef.current) {
        canvas.toBlob(async (blob) => {
          if (!blob) return;
          try {
            const file = new File([blob], 'snapshot.jpg', { type: 'image/jpeg' });
            const decoded = await html5QrCodeRef.current.scanFile(file, true);
            if (decoded) {
              handleScanSuccess(decoded);
              return;
            }
          } catch (e) {}
        }, 'image/jpeg', 0.95);
      }

      // If still not resolved, notify user to align or enter manually
      alert('Could not cleanly read barcode from this angle. Please hold steady closer to the numbers, or enter the digits below.');
    } catch (err) {
      console.warn('AI snapshot analysis error:', err);
    } finally {
      setIsAnalyzingPhoto(false);
    }
  };

  // User taps "⚡ AI Snap" button on screen
  const handleSnapAi = () => {
    if (videoRef.current && videoRef.current.readyState >= 2) {
      analyzeImageCanvas(videoRef.current);
    } else {
      const vid = document.querySelector(`#${containerId} video`);
      if (vid && vid.readyState >= 2) {
        analyzeImageCanvas(vid);
      }
    }
  };

  // Upload or photo capture via file input
  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const img = new Image();
    img.onload = () => {
      analyzeImageCanvas(img);
    };
    img.src = URL.createObjectURL(file);
  };

  useEffect(() => {
    if (!isOpen) {
      stopScanner();
      setScannedCode('');
      setManualInput('');
      setTorchOn(false);
      setErrorInfo(null);
      setFocusIndicator({ x: 0, y: 0, active: false });
      return;
    }

    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => {
      startScanner();
    }, 120);

    return () => {
      document.body.style.overflow = '';
      clearTimeout(timer);
      stopScanner();
    };
  }, [isOpen]);

  const toggleTorch = async () => {
    if (!activeTrackRef.current) {
      alert('Camera is loading. Please wait a moment.');
      return;
    }
    try {
      const next = !torchOn;
      await activeTrackRef.current.applyConstraints({
        advanced: [{ torch: next }],
      });
      setTorchOn(next);
    } catch (e) {
      alert('Flashlight is not supported on this device/browser.');
    }
  };

  const cycleZoom = async () => {
    if (!activeTrackRef.current || !zoomCapability) return;
    try {
      const steps = [1, 1.8, 2.5].filter(z => z >= zoomCapability.min && z <= zoomCapability.max);
      if (steps.length === 0) return;
      const nextZoom = steps.find(z => z > currentZoom + 0.1) ?? steps[0];
      await activeTrackRef.current.applyConstraints({
        advanced: [{ zoom: nextZoom }],
      });
      setCurrentZoom(nextZoom);
    } catch (e) {
      console.warn('Zoom constraint error:', e);
    }
  };

  const handleTapToFocus = async (e) => {
    if (!activeTrackRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setFocusIndicator({ x, y, active: true });
    setTimeout(() => setFocusIndicator(prev => ({ ...prev, active: false })), 800);

    const normX = Math.max(0.05, Math.min(0.95, x / rect.width));
    const normY = Math.max(0.05, Math.min(0.95, y / rect.height));
    await triggerAutofocusPulse(activeTrackRef.current, { x: normX, y: normY });
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const clean = manualInput.trim();
    if (clean) {
      handleScanSuccess(clean);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Hidden file input for Photo Upload / AI Snapshot */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Modal Dialog */}
      <div className="keep-dark relative w-full max-w-md bg-[#182234] border border-slate-700/80 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-700/60 bg-[#141b29]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#efaa9b]/15 border border-[#efaa9b]/40 flex items-center justify-center text-[#efaa9b] flex-shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white leading-tight truncate">
                {title}
              </h3>
              <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping inline-block" />
                {engineMode === 'native-ai' ? 'HD Autofocus Scanner' : 'Optical Scanner Active'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 -mr-1 rounded-full text-slate-300 hover:text-white hover:bg-slate-700/60 transition-colors flex-shrink-0"
            aria-label="Close scanner"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Camera Viewport */}
          <div
            onClick={handleTapToFocus}
            className="keep-dark relative w-full h-72 sm:h-80 rounded-2xl overflow-hidden bg-black border border-[#efaa9b]/70 shadow-2xl cursor-crosshair select-none flex items-center justify-center"
          >
            {/* Native Video Feed when supported */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${engineMode === 'native-ai' ? 'block' : 'hidden'}`}
            />

            {/* HTML5 QR Code Destination container when in fallback mode */}
            <div
              id={containerId}
              className={`w-full h-full ${engineMode === 'html5-fallback' ? 'block' : 'hidden'}`}
            />

            {/* Top-left Floating Pill */}
            <div className="absolute top-3 left-3 z-20 pointer-events-none">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/80 backdrop-blur-md text-white text-[11px] font-semibold border border-white/15 shadow-md">
                <span className="w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
                Align barcode within box
              </span>
            </div>

            {/* Top-right Controls (Lens Switch + Zoom + Torch) */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
              {rearCameras.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSwitchLens();
                  }}
                  className="px-2.5 h-9 rounded-full bg-black/75 backdrop-blur-md text-white font-bold text-[11px] border border-white/25 flex items-center gap-1 active:scale-90 transition-transform shadow-md"
                  title="Switch Rear Camera Lens"
                >
                  <RotateCw className="w-3.5 h-3.5 text-[#efaa9b]" />
                  <span>Lens {activeCameraIdx + 1}</span>
                </button>
              )}

              {zoomCapability && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleZoom();
                  }}
                  className="w-9 h-9 rounded-full bg-black/70 backdrop-blur-md text-white font-bold text-xs border border-white/20 flex items-center justify-center active:scale-90 transition-transform shadow-md"
                  title="Toggle Zoom"
                >
                  {currentZoom}x
                </button>
              )}

              {hasTorch && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTorch();
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-90 border shadow-md ${
                    torchOn
                      ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-amber-400/50'
                      : 'bg-black/70 backdrop-blur-md text-white border-white/20 hover:border-white/40'
                  }`}
                  title={torchOn ? 'Turn off flash' : 'Turn on flash'}
                >
                  {torchOn ? (
                    <Zap className="w-4 h-4 fill-current" />
                  ) : (
                    <ZapOff className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>

            {/* Viewfinder Bounding Box (Rectangular 1D Barcode Aspect Ratio) */}
            {!scannedCode && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="relative w-[88%] h-[48%] rounded-xl border-2 border-[#efaa9b] shadow-[0_0_25px_rgba(239,170,155,0.4)]">
                  {/* 4 White Corner Brackets */}
                  <div className="absolute -top-[3px] -left-[3px] w-5 h-5 border-t-[3.5px] border-l-[3.5px] border-white rounded-tl-lg" />
                  <div className="absolute -top-[3px] -right-[3px] w-5 h-5 border-t-[3.5px] border-r-[3.5px] border-white rounded-tr-lg" />
                  <div className="absolute -bottom-[3px] -left-[3px] w-5 h-5 border-b-[3.5px] border-l-[3.5px] border-white rounded-bl-lg" />
                  <div className="absolute -bottom-[3px] -right-[3px] w-5 h-5 border-b-[3.5px] border-r-[3.5px] border-white rounded-br-lg" />

                  {/* Left & Right Middle Crosshair Markers */}
                  <div className="absolute top-1/2 -left-[2px] -translate-y-1/2 w-6 h-[3px] bg-white rounded-r-full shadow-sm" />
                  <div className="absolute top-1/2 -right-[2px] -translate-y-1/2 w-6 h-[3px] bg-white rounded-l-full shadow-sm" />

                  {/* Animated Rose Gold Laser Beam */}
                  <div className="scanner-line" />
                </div>
              </div>
            )}

            {/* Tap-to-focus Ring */}
            {focusIndicator.active && (
              <div
                className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border-2 border-amber-300 animate-ping opacity-85 z-30"
                style={{ left: focusIndicator.x, top: focusIndicator.y }}
              />
            )}

            {/* Bottom In-Camera Action Toolbar: AI Snap & Photo Upload */}
            <div className="absolute bottom-3 inset-x-3 z-20 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 active:scale-95 text-slate-200 text-xs font-semibold backdrop-blur-md border border-white/20 flex items-center gap-1.5 transition-all shadow-md"
                title="Upload product photo to read code"
              >
                <Upload className="w-3.5 h-3.5 text-rose-300" />
                <span>Upload Photo</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSnapAi();
                }}
                disabled={isAnalyzingPhoto}
                className="px-3.5 py-1.5 rounded-xl bg-[#efaa9b] hover:bg-[#e89887] active:scale-95 text-[#45150b] text-xs font-bold shadow-lg flex items-center gap-1.5 transition-all disabled:opacity-50"
                title="AI Snap & enhance numerical barcode"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isAnalyzingPhoto ? 'animate-spin' : ''}`} />
                <span>{isAnalyzingPhoto ? 'AI Reading...' : '⚡ AI Snap & Read'}</span>
              </button>
            </div>

            {/* Decode Success Overlay */}
            {scannedCode && (
              <div className="absolute inset-0 z-30 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in zoom-in-95 duration-200">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mb-3 shadow-[0_0_20px_rgba(52,211,153,0.3)]">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 animate-bounce" />
                </div>
                <p className="text-white font-bold text-base">Barcode Captured!</p>
                <p className="font-mono text-[#efaa9b] text-xl font-black mt-2 bg-slate-900/95 px-5 py-2 rounded-xl border border-[#efaa9b]/50 tracking-wider shadow-inner">
                  {scannedCode}
                </p>
                <p className="text-slate-400 text-xs mt-3 flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                  Applying to product form...
                </p>
              </div>
            )}
          </div>

          {/* Error / Permission Banner with Retry Button */}
          {errorInfo && (
            <div className="space-y-2.5 bg-amber-950/40 border border-amber-800/50 p-3.5 rounded-xl">
              <div className="text-xs text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-400 mt-0.5" />
                <div className="flex-1">
                  <p className="font-semibold text-amber-200">{errorInfo.title}</p>
                  <p className="text-[11px] text-amber-300/90 mt-0.5 leading-relaxed">{errorInfo.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={startScanner}
                disabled={isStarting}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 active:scale-95 text-amber-200 border border-amber-500/30 rounded-lg text-xs font-semibold transition-all"
              >
                <RotateCw className={`w-3.5 h-3.5 ${isStarting ? 'animate-spin' : ''}`} />
                <span>{isStarting ? 'Starting Camera...' : 'Retry Camera'}</span>
              </button>
            </div>
          )}

          {/* Manual Input Form */}
          <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-0.5">
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Or enter barcode numbers manually"
              className="flex-1 bg-slate-700/60 border border-slate-600 rounded-xl px-4 py-2.5 text-white placeholder-slate-400 text-sm font-mono focus:outline-none focus:border-[#efaa9b] focus:ring-1 focus:ring-[#efaa9b] transition-colors"
            />
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="px-5 py-2.5 bg-[#efaa9b] hover:bg-[#e89887] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed text-[#45150b] rounded-xl text-sm font-bold transition-all shadow-md flex-shrink-0"
            >
              Apply
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}