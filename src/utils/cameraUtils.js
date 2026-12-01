/**
 * Smart Android / Mobile Camera & Barcode Autofocus Utilities
 * - Picks the primary autofocus rear lens (avoids fixed-focus ultra-wide lenses on multi-camera Android phones)
 * - Requests 1080p Full HD for razor-sharp 1D retail barcodes (EAN-13, UPC-A, Code 128)
 * - Applies center-weighted continuous autofocus, exposure, and optional 1.8x optical/digital zoom
 * - Provides cropped high-contrast frame extraction to cut through glossy bottle glare
 */

const PREFERRED_CAMERA_KEY = 'jam_preferred_rear_camera_id';

export function getSavedPreferredCameraId() {
  try {
    return localStorage.getItem(PREFERRED_CAMERA_KEY) || '';
  } catch {
    return '';
  }
}

export function savePreferredCameraId(deviceId) {
  try {
    if (deviceId) localStorage.setItem(PREFERRED_CAMERA_KEY, deviceId);
  } catch {}
}

/**
 * Enumerate all rear-facing cameras, sorted so the primary autofocus main lens comes first.
 */
export async function getRearCameras() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter(d => d.kind === 'videoinput');
    if (videoInputs.length === 0) return [];

    // Filter rear cameras (or return all if labels aren't exposed yet)
    const rear = videoInputs.filter(d => {
      const lbl = (d.label || '').toLowerCase();
      if (!lbl) return true;
      return !lbl.includes('front') && !lbl.includes('user') && !lbl.includes('selfie');
    });

    const candidates = rear.length > 0 ? rear : videoInputs;

    // Score each lens: prefer main back lens ("camera2 0", "facing back", non-ultra-wide)
    const scoreCamera = (cam) => {
      const lbl = (cam.label || '').toLowerCase();
      let score = 0;
      if (lbl.includes('back') || lbl.includes('rear') || lbl.includes('environment')) score += 20;
      if (lbl.includes('camera2 0') || lbl.includes('camera 0')) score += 30;
      if (lbl.includes('main') || lbl.includes('primary')) score += 25;
      // Penalize ultra-wide / telephoto / macro fixed-focus auxiliary lenses
      if (lbl.includes('ultra') || lbl.includes('0.5') || lbl.includes('wide angle')) score -= 25;
      if (lbl.includes('tele') || lbl.includes('depth') || lbl.includes('tof')) score -= 30;
      return score;
    };

    return [...candidates].sort((a, b) => scoreCamera(b) - scoreCamera(a));
  } catch {
    return [];
  }
}

/**
 * Open a crisp 1080p rear camera stream with fallback to 720p.
 */
export async function openSharpRearCamera({ deviceId = '', facingMode = 'environment' } = {}) {
  const buildConstraints = (w, h, useDeviceId) => ({
    video: useDeviceId
      ? {
          deviceId: { exact: useDeviceId },
          width: { ideal: w },
          height: { ideal: h },
          frameRate: { ideal: 30, min: 15 },
        }
      : {
          facingMode: { ideal: facingMode },
          width: { ideal: w },
          height: { ideal: h },
          frameRate: { ideal: 30, min: 15 },
        },
    audio: false,
  });

  // Try Full HD (1920x1080) first for razor-sharp thin barcode stripes, then fallback to 1280x720
  const attempts = deviceId
    ? [
        buildConstraints(1920, 1080, deviceId),
        buildConstraints(1280, 720, deviceId),
        buildConstraints(1920, 1080, ''),
        buildConstraints(1280, 720, ''),
      ]
    : [
        buildConstraints(1920, 1080, ''),
        buildConstraints(1280, 720, ''),
        { video: { facingMode: 'environment' }, audio: false },
      ];

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Unable to access camera');
}

/**
 * Configure continuous center-weighted autofocus, auto-exposure, white balance,
 * and optional 1.8x barcode zoom (lets staff hold bottles at the sharp focus sweet spot).
 */
export async function applySharpBarcodeFocus(track, { autoZoom = true } = {}) {
  const result = {
    hasTorch: false,
    zoomCapability: null,
    appliedZoom: 1,
    hasAutofocus: false,
  };

  if (!track) return result;

  try {
    const capabilities = track.getCapabilities ? track.getCapabilities() : {};
    result.hasTorch = Boolean('torch' in capabilities);

    const advanced = [];

    // 1. Continuous autofocus + center point of interest
    if (Array.isArray(capabilities.focusMode)) {
      if (capabilities.focusMode.includes('continuous')) {
        advanced.push({ focusMode: 'continuous' });
        result.hasAutofocus = true;
      } else if (capabilities.focusMode.includes('single-shot')) {
        advanced.push({ focusMode: 'single-shot' });
        result.hasAutofocus = true;
      }
    }

    if ('pointsOfInterest' in capabilities) {
      advanced.push({ pointsOfInterest: [{ x: 0.5, y: 0.5 }] });
    }

    // 2. Continuous exposure & white balance to adapt to shiny cosmetic bottles
    if (Array.isArray(capabilities.exposureMode) && capabilities.exposureMode.includes('continuous')) {
      advanced.push({ exposureMode: 'continuous' });
    }
    if (Array.isArray(capabilities.whiteBalanceMode) && capabilities.whiteBalanceMode.includes('continuous')) {
      advanced.push({ whiteBalanceMode: 'continuous' });
    }

    // 3. Hardware Zoom: apply ~1.8x default for barcode scanning so bottle stays in sharp focus distance
    if (capabilities.zoom && typeof capabilities.zoom.max === 'number' && capabilities.zoom.max > 1.1) {
      const minZ = capabilities.zoom.min || 1;
      const maxZ = Math.min(capabilities.zoom.max, 5);
      const stepZ = capabilities.zoom.step || 0.1;
      result.zoomCapability = { min: minZ, max: maxZ, step: stepZ };

      if (autoZoom) {
        const targetZoom = Math.min(maxZ, Math.max(minZ, 1.8));
        const roundedZoom = Math.round(targetZoom * 10) / 10;
        advanced.push({ zoom: roundedZoom });
        result.appliedZoom = roundedZoom;
      }
    }

    if (advanced.length > 0) {
      await track.applyConstraints({ advanced }).catch(() => {});
    }
  } catch (e) {
    console.warn('Camera capability setup warning:', e);
  }

  return result;
}

/**
 * Trigger an active autofocus pulse (single-shot -> continuous) when the lens is stuck blurry.
 */
export async function triggerAutofocusPulse(track, point = { x: 0.5, y: 0.5 }) {
  if (!track) return;
  try {
    const capabilities = track.getCapabilities ? track.getCapabilities() : {};
    const modes = capabilities.focusMode || [];

    if (modes.includes('single-shot')) {
      const step1 = [{ focusMode: 'single-shot' }];
      if ('pointsOfInterest' in capabilities) {
        step1.push({ pointsOfInterest: [point] });
      }
      await track.applyConstraints({ advanced: step1 }).catch(() => {});
    }

    if (modes.includes('continuous')) {
      setTimeout(() => {
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      }, 350);
    }
  } catch {}
}

/**
 * Draw the central barcode ROI onto an offscreen canvas with contrast enhancement
 * to cut through glossy plastic glare on cosmetic bottles.
 */
export function renderEnhancedBarcodeStrip(video, canvas) {
  if (!video || !canvas || !video.videoWidth || !video.videoHeight) return false;

  const vw = video.videoWidth;
  const vh = video.videoHeight;

  // Crop central horizontal strip where user aligns the barcode
  const cropW = Math.floor(vw * 0.85);
  const cropH = Math.floor(vh * 0.45);
  const sx = Math.floor((vw - cropW) / 2);
  const sy = Math.floor((vh - cropH) / 2);

  // Target fast decode size (max 900px wide)
  const scale = Math.min(1, 900 / cropW);
  const dw = Math.max(320, Math.floor(cropW * scale));
  const dh = Math.max(160, Math.floor(cropH * scale));

  if (canvas.width !== dw) canvas.width = dw;
  if (canvas.height !== dh) canvas.height = dh;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, sx, sy, cropW, cropH, 0, 0, dw, dh);

  // Fast auto-contrast grayscale stretch to pierce glare
  const imgData = ctx.getImageData(0, 0, dw, dh);
  const data = imgData.data;
  let minL = 255;
  let maxL = 0;

  for (let i = 0; i < data.length; i += 16) {
    const l = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }

  const range = Math.max(20, maxL - minL);
  const factor = 255 / range;

  for (let i = 0; i < data.length; i += 4) {
    const l = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    // Contrast boost around midpoint
    let v = (l - minL) * factor;
    v = (v - 128) * 1.45 + 128;
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }

  ctx.putImageData(imgData, 0, 0);
  return true;
}
