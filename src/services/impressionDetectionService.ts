/**
 * Impression Detection Service
 * 
 * Performs pixel-by-pixel scanning to autodetect the genuine foot impression boundary
 * on Harris Mat papers and scanner beds, eliminating extraneous borders, blank margins,
 * and scanner frame edges while strictly preserving original pixel data.
 */

export interface ImpressionCropResult {
  hasImpression: boolean;
  originalWidth: number;
  originalHeight: number;
  bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  croppedDataUrl: string;
  originalDataUrl: string;
}

/**
 * Autodetects the foot impression on an ingested scan or photograph pixel-by-pixel.
 * Crops cleanly to the bounding box with clinical margin padding.
 */
export async function detectAndCropImpression(
  sourceUrl: string,
  paddingPx = 16,
  preferredAspect?: number
): Promise<ImpressionCropResult> {
  return new Promise((resolve) => {
    if (!sourceUrl || typeof window === 'undefined') {
      return resolve({
        hasImpression: false,
        originalWidth: 0,
        originalHeight: 0,
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        croppedDataUrl: sourceUrl,
        originalDataUrl: sourceUrl,
      });
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;

      if (w <= 0 || h <= 0) {
        return resolve({
          hasImpression: false,
          originalWidth: w,
          originalHeight: h,
          bounds: { x: 0, y: 0, width: w, height: h },
          croppedDataUrl: sourceUrl,
          originalDataUrl: sourceUrl,
        });
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        return resolve({
          hasImpression: false,
          originalWidth: w,
          originalHeight: h,
          bounds: { x: 0, y: 0, width: w, height: h },
          croppedDataUrl: sourceUrl,
          originalDataUrl: sourceUrl,
        });
      }

      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const data = imgData.data;

      // 1. Build a 256-bin luminance histogram of the image to find the true paper background
      const hist = new Int32Array(256);
      const sampleStepX = Math.max(1, Math.floor(w / 120));
      const sampleStepY = Math.max(1, Math.floor(h / 120));
      let sampleCount = 0;

      for (let y = 0; y < h; y += sampleStepY) {
        const rowOffset = y * w * 4;
        for (let x = 0; x < w; x += sampleStepX) {
          const idx = rowOffset + x * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
          hist[lum]++;
          sampleCount++;
        }
      }

      // Find dominant paper background luminance (typically in the brighter range >= 140)
      let maxCount = 0;
      let bgLum = 245;
      for (let l = 140; l < 256; l++) {
        if (hist[l] > maxCount) {
          maxCount = hist[l];
          bgLum = l;
        }
      }

      // Fallback if background is darker (e.g. specialized photo paper)
      if (maxCount < sampleCount * 0.1) {
        for (let l = 0; l < 256; l++) {
          if (hist[l] > maxCount) {
            maxCount = hist[l];
            bgLum = l;
          }
        }
      }

      // Local row-baseline threshold: tolerates uneven top/bottom shadows while catching faint toe tips & heels
      const borderX = w > 40 ? 6 : 0;
      const borderY = h > 40 ? 6 : 0;
      const rowBgLums = new Float32Array(h);
      for (let y = borderY; y < h - borderY; y++) {
        const rowOffset = y * w * 4;
        const rowSamples: number[] = [];
        for (let x = borderX; x < w - borderX; x += Math.max(1, Math.floor(w / 80))) {
          const idx = rowOffset + x * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          rowSamples.push(lum);
        }
        rowSamples.sort((a, b) => a - b);
        const p85 = rowSamples.length > 0 ? rowSamples[Math.floor(rowSamples.length * 0.85)] : bgLum;
        rowBgLums[y] = Math.min(255, Math.max(bgLum - 40, Math.min(bgLum + 20, p85)));
      }

      // 2. Build row & column occupancy profiles (ignoring 6px outer scanner lid border)
      const rowCounts = new Int32Array(h);
      const colCounts = new Int32Array(w);

      for (let y = borderY; y < h - borderY; y++) {
        const rowOffset = y * w * 4;
        const localBg = rowBgLums[y] || bgLum;
        const localThresh = Math.max(16, localBg * 0.085);
        let rowDark = 0;
        for (let x = borderX; x < w - borderX; x++) {
          const idx = rowOffset + x * 4;
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          if (localBg - lum > localThresh) {
            rowDark++;
          }
        }
        if (rowDark < (w - borderX * 2) * 0.72) {
          rowCounts[y] = rowDark;
        }
      }

      for (let x = borderX; x < w - borderX; x++) {
        let colDark = 0;
        for (let y = borderY; y < h - borderY; y++) {
          const idx = (y * w + x) * 4;
          const localBg = rowBgLums[y] || bgLum;
          const localThresh = Math.max(16, localBg * 0.085);
          const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          if (localBg - lum > localThresh) {
            colDark++;
          }
        }
        if (colDark < (h - borderY * 2) * 0.72) {
          colCounts[x] = colDark;
        }
      }

      // Robust minimum pixel thresholds to preserve narrow toe tips & heel base while rejecting dust (0.5% of dimension)
      const minRowPixels = Math.max(4, Math.floor(w * 0.005));
      const minColPixels = Math.max(4, Math.floor(h * 0.005));

      // Find active spans of rows/columns and merge anatomical blocks (forefoot + toes + disconnected cavus heel)
      const findMergedFootSpan = (
        counts: Int32Array,
        minThreshold: number,
        maxGap: number,
        minBlockLen: number,
        mergeBeforePad: number,
        mergeAfterPad: number
      ) => {
        const spans: { start: number; end: number; length: number }[] = [];
        let start = -1;
        let lastActive = -1;

        for (let i = 0; i < counts.length; i++) {
          if (counts[i] >= minThreshold) {
            if (start === -1) start = i;
            lastActive = i;
          } else {
            if (start !== -1 && i - lastActive > maxGap) {
              spans.push({ start, end: lastActive, length: lastActive - start + 1 });
              start = -1;
              lastActive = -1;
            }
          }
        }
        if (start !== -1) {
          spans.push({ start, end: lastActive, length: lastActive - start + 1 });
        }

        if (spans.length === 0) return null;
        spans.sort((a, b) => b.length - a.length);
        const primary = spans[0];
        let mergedStart = primary.start;
        let mergedEnd = primary.end;

        for (let i = 1; i < spans.length; i++) {
          const s = spans[i];
          if (s.length < minBlockLen) continue;
          if (s.start >= primary.start - mergeBeforePad && s.end <= primary.end + mergeAfterPad) {
            if (s.start < mergedStart) mergedStart = s.start;
            if (s.end > mergedEnd) mergedEnd = s.end;
          }
        }

        return { start: mergedStart, end: mergedEnd, length: mergedEnd - mergedStart + 1 };
      };

      const ySpan = findMergedFootSpan(
        rowCounts,
        minRowPixels,
        16,
        Math.max(20, Math.round(h * 0.03)),
        Math.round(h * 0.45),
        Math.round(h * 0.55)
      );
      const xSpan = findMergedFootSpan(
        colCounts,
        minColPixels,
        Math.max(24, Math.round(w * 0.06)),
        Math.max(15, Math.round(w * 0.025)),
        Math.round(w * 0.25),
        Math.round(w * 0.25)
      );

      // If no valid impression detected or bounding box occupies negligible area
      if (
        !ySpan ||
        !xSpan ||
        xSpan.length < 30 ||
        ySpan.length < 50
      ) {
        return resolve({
          hasImpression: false,
          originalWidth: w,
          originalHeight: h,
          bounds: { x: 0, y: 0, width: w, height: h },
          croppedDataUrl: sourceUrl,
          originalDataUrl: sourceUrl,
        });
      }

      // 3. Add generous clinical padding and normalize to uniform bilateral aspect ratio (0.65 W:H)
      const minX = xSpan.start;
      const maxX = xSpan.end;
      const minY = ySpan.start;
      const maxY = ySpan.end;

      const pad = Math.max(paddingPx, Math.round(Math.min(w, h) * 0.035));
      const rawCropX = Math.max(0, minX - pad);
      const rawCropY = Math.max(0, minY - pad);
      const rawCropX1 = Math.min(w, maxX + 1 + pad);
      const rawCropY1 = Math.min(h, maxY + 1 + pad);
      const rawCropW = Math.max(1, rawCropX1 - rawCropX);
      const rawCropH = Math.max(1, rawCropY1 - rawCropY);

      const targetAspect = preferredAspect && preferredAspect > 0.25 && preferredAspect < 2.0 ? preferredAspect : 0.65;
      const cropW = Math.max(rawCropW, Math.round(rawCropH * targetAspect));
      const cropH = Math.max(rawCropH, Math.round(cropW / targetAspect));
      const dstX = Math.round((cropW - rawCropW) / 2);
      const dstY = Math.round((cropH - rawCropH) / 2);

      // Crop canvas onto uniform aspect-ratio bed so Left & Right always match in ratio
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cropW;
      cropCanvas.height = cropH;
      const cropCtx = cropCanvas.getContext('2d')!;
      const bgVal = Math.min(255, Math.max(200, Math.round(bgLum)));
      cropCtx.fillStyle = `rgb(${bgVal}, ${bgVal}, ${bgVal})`;
      cropCtx.fillRect(0, 0, cropW, cropH);
      cropCtx.drawImage(canvas, rawCropX, rawCropY, rawCropW, rawCropH, dstX, dstY, rawCropW, rawCropH);

      const croppedDataUrl = cropCanvas.toDataURL('image/png');

      resolve({
        hasImpression: true,
        originalWidth: w,
        originalHeight: h,
        bounds: { x: rawCropX, y: rawCropY, width: cropW, height: cropH },
        croppedDataUrl,
        originalDataUrl: sourceUrl,
      });
    };

    img.onerror = () => {
      resolve({
        hasImpression: false,
        originalWidth: 0,
        originalHeight: 0,
        bounds: { x: 0, y: 0, width: 0, height: 0 },
        croppedDataUrl: sourceUrl,
        originalDataUrl: sourceUrl,
      });
    };

    img.src = sourceUrl;
  });
}
