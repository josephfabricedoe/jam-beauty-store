/**
 * Utility to automatically detect and remove dark/black backgrounds from product photos
 * and replace them with a crisp, professional studio white background (#ffffff).
 *
 * Uses perimeter sampling and breadth-first boundary traversal (Flood Fill)
 * to ensure that black text, black labels, or dark product caps inside the product
 * are completely preserved, while the surrounding black background is converted to pure white.
 */

export function removeBlackBackground(imageElement, options = {}) {
  const {
    maxSize = 400,
    darkThreshold = 65,      // Luminance below this is considered dark/black
    colorDistance = 55,       // Max RGB color distance from sampled background
    featherFringe = true,     // Soften transition edge to prevent black halo
    quality = 0.88,
  } = options;

  const canvas = document.createElement('canvas');
  let width = imageElement.naturalWidth || imageElement.videoWidth || imageElement.width || 320;
  let height = imageElement.naturalHeight || imageElement.videoHeight || imageElement.height || 320;

  // Scale down to maxSize while preserving aspect ratio
  if (width > height) {
    if (width > maxSize) {
      height = Math.round((height * maxSize) / width);
      width = maxSize;
    }
  } else {
    if (height > maxSize) {
      width = Math.round((width * maxSize) / height);
      height = maxSize;
    }
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  
  // Fill background white first
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(imageElement, 0, 0, width, height);

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // 1. Sample perimeter pixels (top, bottom, left, right edges)
  let sumR = 0, sumG = 0, sumB = 0, edgeCount = 0;
  let darkEdgeCount = 0;

  const sampleEdgePixel = (idx) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sumR += r;
    sumG += g;
    sumB += b;
    edgeCount++;
    if (lum < darkThreshold) {
      darkEdgeCount++;
    }
  };

  for (let x = 0; x < width; x++) {
    sampleEdgePixel((x) * 4); // top row
    sampleEdgePixel(((height - 1) * width + x) * 4); // bottom row
  }
  for (let y = 1; y < height - 1; y++) {
    sampleEdgePixel((y * width) * 4); // left column
    sampleEdgePixel((y * width + (width - 1)) * 4); // right column
  }

  const isDarkBackground = (darkEdgeCount / edgeCount) > 0.40;
  if (!isDarkBackground && !options.force) {
    // If background is already light or white, return canvas directly
    return canvas.toDataURL('image/jpeg', quality);
  }

  const avgR = sumR / edgeCount;
  const avgG = sumG / edgeCount;
  const avgB = sumB / edgeCount;

  // 2. Breadth-First Flood Fill from all perimeter edges
  // Identifies outer black background without touching black parts inside the product
  const visited = new Uint8Array(width * height);
  const queue = [];

  const isBackgroundPixel = (r, g, b) => {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < darkThreshold) return true;
    const dist = Math.sqrt((r - avgR) ** 2 + (g - avgG) ** 2 + (b - avgB) ** 2);
    return dist < colorDistance && lum < 85;
  };

  // Seed queue with border pixels that match background
  for (let x = 0; x < width; x++) {
    const topIdx = x;
    const topOffset = topIdx * 4;
    if (isBackgroundPixel(data[topOffset], data[topOffset + 1], data[topOffset + 2])) {
      visited[topIdx] = 1;
      queue.push(topIdx);
    }

    const btmIdx = (height - 1) * width + x;
    const btmOffset = btmIdx * 4;
    if (isBackgroundPixel(data[btmOffset], data[btmOffset + 1], data[btmOffset + 2])) {
      visited[btmIdx] = 1;
      queue.push(btmIdx);
    }
  }

  for (let y = 1; y < height - 1; y++) {
    const leftIdx = y * width;
    const leftOffset = leftIdx * 4;
    if (!visited[leftIdx] && isBackgroundPixel(data[leftOffset], data[leftOffset + 1], data[leftOffset + 2])) {
      visited[leftIdx] = 1;
      queue.push(leftIdx);
    }

    const rightIdx = y * width + (width - 1);
    const rightOffset = rightIdx * 4;
    if (!visited[rightIdx] && isBackgroundPixel(data[rightOffset], data[rightOffset + 1], data[rightOffset + 2])) {
      visited[rightIdx] = 1;
      queue.push(rightIdx);
    }
  }

  // BFS traversal
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = Math.floor(curr / width);

    // Check 4 neighbors
    const neighbors = [
      cx > 0 ? curr - 1 : -1,
      cx < width - 1 ? curr + 1 : -1,
      cy > 0 ? curr - width : -1,
      cy < height - 1 ? curr + width : -1,
    ];

    for (let i = 0; i < 4; i++) {
      const n = neighbors[i];
      if (n !== -1 && visited[n] === 0) {
        const offset = n * 4;
        if (isBackgroundPixel(data[offset], data[offset + 1], data[offset + 2])) {
          visited[n] = 1;
          queue.push(n);
        }
      }
    }
  }

  // 3. Replace all visited background pixels with pure Studio White (#ffffff)
  for (let i = 0; i < width * height; i++) {
    if (visited[i] === 1) {
      const offset = i * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = 255;
    }
  }

  // 4. Anti-aliasing / Feathering along the transition border
  // Brighten pixels right on the perimeter of the product to eliminate dark fringe halos
  if (featherFringe) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (visited[idx] === 0) {
          // If this is a product pixel adjacent to a background pixel
          const hasBgNeighbor =
            visited[idx - 1] === 1 ||
            visited[idx + 1] === 1 ||
            visited[idx - width] === 1 ||
            visited[idx + width] === 1;

          if (hasBgNeighbor) {
            const offset = idx * 4;
            const r = data[offset];
            const g = data[offset + 1];
            const b = data[offset + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;

            // If the edge pixel is dark, softly blend it towards white to remove black halo
            if (lum < 110) {
              const blend = 0.55;
              data[offset] = Math.round(r + (255 - r) * blend);
              data[offset + 1] = Math.round(g + (255 - g) * blend);
              data[offset + 2] = Math.round(b + (255 - b) * blend);
            }
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Helper to process an uploaded File or Image URL asynchronously
 */
export async function processImageStudioWhite(fileOrUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      try {
        const resultDataUrl = removeBlackBackground(img, options);
        resolve(resultDataUrl);
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = (e) => reject(new Error('Failed to load image for processing'));

    if (typeof fileOrUrl === 'string') {
      img.src = fileOrUrl;
    } else if (fileOrUrl instanceof File || fileOrUrl instanceof Blob) {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(fileOrUrl);
    } else {
      reject(new Error('Unsupported image input type'));
    }
  });
}
