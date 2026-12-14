/**
 * Impression Detection Service
 *
 * Performs 2D connected-component scanning to autodetect the genuine foot impression boundary
 * on Harris Mat papers and scanner beds, eliminating extraneous borders, margin lines,
 * and scanner frame edges while strictly preserving original pixel data.
 */

import { detectFootBoundsFromImageData } from './imageProcessingService';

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
 * Autodetects the foot impression on an ingested scan or photograph using 2D connected-component
 * paper flattening & segmentation. Crops cleanly to the foot bounding box with uniform ratio.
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

      if (w < 40 || h < 40) {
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

      // Sample paper background luminance for uniform margin fill
      const hist = new Int32Array(256);
      const stepX = Math.max(1, Math.floor(w / 100));
      const stepY = Math.max(1, Math.floor(h / 100));
      let sampleCount = 0;
      for (let y = 0; y < h; y += stepY) {
        const rowOff = y * w * 4;
        for (let x = 0; x < w; x += stepX) {
          const idx = rowOff + x * 4;
          const lum = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
          hist[lum]++;
          sampleCount++;
        }
      }
      let maxCount = 0;
      let bgLum = 245;
      for (let l = 140; l < 256; l++) {
        if (hist[l] > maxCount) {
          maxCount = hist[l];
          bgLum = l;
        }
      }
      if (maxCount < sampleCount * 0.1) {
        for (let l = 0; l < 256; l++) {
          if (hist[l] > maxCount) {
            maxCount = hist[l];
            bgLum = l;
          }
        }
      }

      // Run 2D connected-component foot detection (ignores vertical margin lines & uneven shadows)
      const scale = Math.min(1, 900 / Math.max(w, h));
      const dw = Math.max(40, Math.round(w * scale));
      const dh = Math.max(40, Math.round(h * scale));
      let detBounds: { found: boolean; minX: number; maxX: number; minY: number; maxY: number };
      if (scale < 0.99) {
        const dCanvas = document.createElement('canvas');
        dCanvas.width = dw;
        dCanvas.height = dh;
        const dCtx = dCanvas.getContext('2d', { willReadFrequently: true })!;
        dCtx.drawImage(canvas, 0, 0, dw, dh);
        const dData = dCtx.getImageData(0, 0, dw, dh).data;
        const sub = detectFootBoundsFromImageData(dData, dw, dh, 0.12);
        detBounds = {
          found: sub.found,
          minX: Math.round(sub.minX / scale),
          maxX: Math.round(sub.maxX / scale),
          minY: Math.round(sub.minY / scale),
          maxY: Math.round(sub.maxY / scale),
        };
      } else {
        detBounds = detectFootBoundsFromImageData(data, w, h, 0.12);
      }

      if (!detBounds.found) {
        return resolve({
          hasImpression: false,
          originalWidth: w,
          originalHeight: h,
          bounds: { x: 0, y: 0, width: w, height: h },
          croppedDataUrl: sourceUrl,
          originalDataUrl: sourceUrl,
        });
      }

      const { minX, maxX, minY, maxY } = detBounds;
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
