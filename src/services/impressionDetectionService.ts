/**
 * Impression Detection Service
 *
 * Performs 2D connected-component scanning to autodetect the genuine foot impression boundary
 * on Harris Mat papers and scanner beds, eliminating extraneous borders, margin lines,
 * and scanner frame edges while strictly preserving original pixel data.
 */

import { detectFootBoundsFromImageData } from './imageProcessingService';
import { morphologicalCloseDisk, morphologicalOpenDisk, smoothClosedPolygon, traceAllOutlines } from './podoIMatProcessing';
import { getScanLearningProfile, recordScanPattern } from './scanLearningService';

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
  outlinePolygons?: Array<Array<{ x: number; y: number }>>;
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
      let cropW = Math.max(rawCropW, Math.round(rawCropH * targetAspect));
      let cropH = Math.max(rawCropH, Math.round(cropW / targetAspect));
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

      let croppedDataUrl = cropCanvas.toDataURL('image/png');

      // Extract tight foot + toe outline polygons (normalized 0..100) hugging actual ink pixels
      let outlinePolygons: Array<Array<{ x: number; y: number }>> = [];
      try {
        const oScale = Math.min(1, 320 / Math.max(cropW, cropH));
        const ow = Math.max(40, Math.round(cropW * oScale));
        const oh = Math.max(40, Math.round(cropH * oScale));
        const oCanvas = document.createElement('canvas');
        oCanvas.width = ow;
        oCanvas.height = oh;
        const oCtx = oCanvas.getContext('2d', { willReadFrequently: true });
        if (oCtx) {
          oCtx.drawImage(cropCanvas, 0, 0, ow, oh);
          const oData = oCtx.getImageData(0, 0, ow, oh).data;
          // Pass borderMarginPx=0 so cropped toe tips near the top edge are never clipped
          const oRes = detectFootBoundsFromImageData(oData, ow, oh, 0.10, 0);
          if (oRes.found && oRes.mask) {
            const learned = getScanLearningProfile();
            // Use oRes.mask as ROI gate; use sensitive ink threshold (<=12 below bg) so faint heel/arch/toes are never lost
            const inkBin = new Uint8Array(ow * oh);
            const inkThresh = Math.max(40, bgVal - Math.min(12, learned.learnedInkDelta));
            for (let i = 0; i < ow * oh; i++) {
              if (oRes.mask[i] <= 0.5) continue;
              const p = i * 4;
              const lum = 0.299 * oData[p] + 0.587 * oData[p + 1] + 0.114 * oData[p + 2];
              if (lum < inkThresh) {
                inkBin[i] = 1;
              }
            }
            // 0. Strip thin horizontal paper/scanner lines & spurs (<=6px tall, even touching bottom of heel) before closing
            for (let y = 1; y < oh - 1; y++) {
              const row = y * ow;
              let spurStart = -1;
              for (let x = 0; x <= ow; x++) {
                let isThin = false;
                if (x < ow && inkBin[row + x] === 1) {
                  let up = 0;
                  while (up < 8 && y - up - 1 >= 0 && inkBin[(y - up - 1) * ow + x] === 1) up++;
                  let down = 0;
                  while (down < 8 && y + down + 1 < oh && inkBin[(y + down + 1) * ow + x] === 1) down++;
                  isThin = (1 + up + down) <= 6;
                }
                if (isThin && spurStart === -1) {
                  spurStart = x;
                } else if (!isThin && spurStart !== -1) {
                  if (x - spurStart >= 10) {
                    for (let rx = spurStart; rx < x; rx++) {
                      for (let dy = -3; dy <= 3; dy++) {
                        const yy = y + dy;
                        if (yy >= 0 && yy < oh) inkBin[yy * ow + rx] = 0;
                      }
                    }
                  }
                  spurStart = -1;
                }
              }
            }
            // 1. Bridge sparse grid-mesh lines at toe tips (r = 3)
            const baseClosed = morphologicalCloseDisk(inkBin, ow, oh, 3);
            // 2. Gentle r=1 opening only so faint heel/midfoot/toe grid lines are never erased
            const cleaned = morphologicalOpenDisk(baseClosed, ow, oh, 1);
            const toeCutY = Math.round(oRes.minY + 0.38 * Math.max(1, oRes.maxY - oRes.minY));
            const preBridgePolys = traceAllOutlines(cleaned, ow, oh);
            // 3. Pad binary mask by (toeBridgeR + 2) zeros on all 4 sides so closing never clips or sticks to borders
            const toeBridgeR = Math.max(10, Math.round(oh * learned.learnedToeBridgeRatio));
            const mPad = toeBridgeR + 2;
            const pw = ow + mPad * 2;
            const ph = oh + mPad * 2;
            const paddedClean = new Uint8Array(pw * ph);
            for (let y = 0; y < oh; y++) {
              const srcRow = y * ow;
              const dstRow = (y + mPad) * pw + mPad;
              for (let x = 0; x < ow; x++) {
                paddedClean[dstRow + x] = cleaned[srcRow + x];
              }
            }
            const toeClosedPadded = morphologicalCloseDisk(paddedClean, pw, ph, toeBridgeR);
            const paddedToeCutY = toeCutY + mPad;
            for (let y = 0; y <= paddedToeCutY && y < ph; y++) {
              const row = y * pw;
              for (let x = 0; x < pw; x++) {
                paddedClean[row + x] = toeClosedPadded[row + x];
              }
            }
            const rawPolys = traceAllOutlines(paddedClean, pw, ph);
            let largestPoly = rawPolys[0] || [];
            for (let pi = 1; pi < rawPolys.length; pi++) {
              if (rawPolys[pi].length > largestPoly.length) {
                largestPoly = rawPolys[pi];
              }
            }
            if (largestPoly.length >= 20) {
              const minKeepPts = Math.max(16, Math.round(largestPoly.length * 0.08));
              const keptPolys = rawPolys.filter((p) => p.length >= minKeepPts);
              outlinePolygons = keptPolys.map((p) =>
                smoothClosedPolygon(p, 3).map((pt) => ({
                  x: Number((Math.max(0, Math.min(100, ((pt.x - mPad) / ow) * 100))).toFixed(2)),
                  y: Number((Math.max(0, Math.min(100, ((pt.y - mPad) / oh) * 100))).toFixed(2)),
                }))
              );

              let pMinX = cropW, pMaxX = 0, pMinY = cropH, pMaxY = 0;
              for (const poly of outlinePolygons) {
                for (const pt of poly) {
                  const px = (pt.x / 100) * cropW;
                  const py = (pt.y / 100) * cropH;
                  if (px < pMinX) pMinX = px;
                  if (px > pMaxX) pMaxX = px;
                  if (py < pMinY) pMinY = py;
                  if (py > pMaxY) pMaxY = py;
                }
              }
              const polyW = pMaxX - pMinX;
              const polyH = pMaxY - pMinY;

              // Strip background noise (stray marks, paper margin lines) outside the foot/toe/heel outlines + 3px safety halo
              let sourceCanvasForCrop = cropCanvas;
              if (polyW >= 20 && polyH >= cropH * 0.35) {
                const maskCanvas = document.createElement('canvas');
                maskCanvas.width = cropW;
                maskCanvas.height = cropH;
                const maskCtx = maskCanvas.getContext('2d');
                if (maskCtx) {
                  maskCtx.fillStyle = '#000000';
                  maskCtx.strokeStyle = '#000000';
                  maskCtx.lineWidth = 6;
                  maskCtx.lineJoin = 'round';
                  maskCtx.beginPath();
                  for (const poly of outlinePolygons) {
                    if (poly.length < 3) continue;
                    maskCtx.moveTo((poly[0].x / 100) * cropW, (poly[0].y / 100) * cropH);
                    for (let i = 1; i < poly.length; i++) {
                      maskCtx.lineTo((poly[i].x / 100) * cropW, (poly[i].y / 100) * cropH);
                    }
                    maskCtx.closePath();
                  }
                  maskCtx.fill();
                  maskCtx.stroke();
                  maskCtx.globalCompositeOperation = 'source-in';
                  maskCtx.drawImage(cropCanvas, 0, 0);

                  const cleanCanvas = document.createElement('canvas');
                  cleanCanvas.width = cropW;
                  cleanCanvas.height = cropH;
                  const cleanCtx = cleanCanvas.getContext('2d');
                  if (cleanCtx) {
                    cleanCtx.fillStyle = '#ffffff';
                    cleanCtx.fillRect(0, 0, cropW, cropH);
                    cleanCtx.drawImage(maskCanvas, 0, 0);
                    sourceCanvasForCrop = cleanCanvas;
                    croppedDataUrl = cleanCanvas.toDataURL('image/png');
                  }
                }
              }

              // Re-center & tighten around the cleaned foot outlines if noise expanded the initial bounds
              if (
                polyW >= 20 &&
                polyH >= 20 &&
                (pMinY > cropH * 0.14 || cropH - pMaxY > cropH * 0.14 || polyH < cropH * 0.78)
              ) {
                const tightPad = Math.max(12, Math.round(Math.min(polyW, polyH) * 0.04));
                const srcX = Math.max(0, Math.floor(pMinX - tightPad));
                const srcY = Math.max(0, Math.floor(pMinY - tightPad));
                const srcX1 = Math.min(cropW, Math.ceil(pMaxX + tightPad));
                const srcY1 = Math.min(cropH, Math.ceil(pMaxY + tightPad));
                const srcW = Math.max(1, srcX1 - srcX);
                const srcH = Math.max(1, srcY1 - srcY);
                const finalW = Math.max(srcW, Math.round(srcH * targetAspect));
                const finalH = Math.max(srcH, Math.round(finalW / targetAspect));
                const finalDstX = Math.round((finalW - srcW) / 2);
                const finalDstY = Math.round((finalH - srcH) / 2);

                const finalCanvas = document.createElement('canvas');
                finalCanvas.width = finalW;
                finalCanvas.height = finalH;
                const finalCtx = finalCanvas.getContext('2d');
                if (finalCtx) {
                  finalCtx.fillStyle = '#ffffff';
                  finalCtx.fillRect(0, 0, finalW, finalH);
                  finalCtx.drawImage(sourceCanvasForCrop, srcX, srcY, srcW, srcH, finalDstX, finalDstY, srcW, srcH);
                  croppedDataUrl = finalCanvas.toDataURL('image/png');
                  outlinePolygons = outlinePolygons.map((poly) =>
                    poly.map((pt) => {
                      const px = (pt.x / 100) * cropW;
                      const py = (pt.y / 100) * cropH;
                      return {
                        x: Number((Math.max(0, Math.min(100, ((px - srcX + finalDstX) / finalW) * 100))).toFixed(2)),
                        y: Number((Math.max(0, Math.min(100, ((py - srcY + finalDstY) / finalH) * 100))).toFixed(2)),
                      };
                    })
                  );
                  cropW = finalW;
                  cropH = finalH;
                }
              }
            }
            recordScanPattern(bgVal, preBridgePolys.length > 1);
          }
        }
      } catch {
        // Non-fatal: capture preview works without outline overlay
      }

      resolve({
        hasImpression: true,
        originalWidth: w,
        originalHeight: h,
        bounds: { x: rawCropX, y: rawCropY, width: cropW, height: cropH },
        croppedDataUrl,
        originalDataUrl: sourceUrl,
        outlinePolygons,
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

/**
 * Renders the detected foot outline directly onto a raw captured impression data URL (default Red #dc2626 for report),
 * and optionally draws Length (L), Forefoot Width (W), and Heel Width (HW) measurement lines & badges.
 */
export async function renderRawImpressionWithOutline(
  rawDataUrl: string,
  strokeColor: string = '#dc2626',
  dimensions?: { lengthMm?: number; widthMm?: number; heelWidthMm?: number }
): Promise<string> {
  if (!rawDataUrl || typeof document === 'undefined') return rawDataUrl;
  try {
    const res = await detectAndCropImpression(rawDataUrl, 12);
    const baseUrl = res.hasImpression ? res.croppedDataUrl : rawDataUrl;
    if (!res.outlinePolygons || res.outlinePolygons.length === 0) return baseUrl;

    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(baseUrl);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(baseUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        ctx.strokeStyle = strokeColor || '#dc2626';
        ctx.lineWidth = Math.max(2, Math.round(Math.min(w, h) * 0.006));
        ctx.lineJoin = 'round';
        for (const poly of res.outlinePolygons!) {
          if (poly.length < 3) continue;
          ctx.beginPath();
          ctx.moveTo((poly[0].x / 100) * w, (poly[0].y / 100) * h);
          for (let i = 1; i < poly.length; i++) {
            ctx.lineTo((poly[i].x / 100) * w, (poly[i].y / 100) * h);
          }
          ctx.closePath();
          ctx.stroke();
        }

        // Draw Height (Length), Forefoot Width, and Heel Width lines & labels if dimensions provided
        const mainPoly = res.outlinePolygons![0];
        if (dimensions && mainPoly && mainPoly.length >= 10) {
          const pts = mainPoly.map((p) => ({ x: (p.x / 100) * w, y: (p.y / 100) * h }));
          let topPt = pts[0];
          let botPt = pts[0];
          for (const pt of pts) {
            if (pt.y < topPt.y) topPt = pt;
            if (pt.y > botPt.y) botPt = pt;
          }
          const footH = Math.max(1, botPt.y - topPt.y);

          const findWidestSpanInBand = (yFracMin: number, yFracMax: number) => {
            const y0 = topPt.y + footH * yFracMin;
            const y1 = topPt.y + footH * yFracMax;
            let bestSpan = 0;
            let bestY = (y0 + y1) / 2;
            let bestL = topPt.x;
            let bestR = topPt.x;
            const steps = 28;
            for (let s = 0; s <= steps; s++) {
              const sy = y0 + ((y1 - y0) * s) / steps;
              let minX = Infinity;
              let maxX = -Infinity;
              for (let i = 0; i < pts.length; i++) {
                const a = pts[i];
                const b = pts[(i + 1) % pts.length];
                if ((a.y <= sy && b.y >= sy) || (b.y <= sy && a.y >= sy)) {
                  const dy = b.y - a.y;
                  const ix = Math.abs(dy) < 1e-4 ? a.x : a.x + ((sy - a.y) / dy) * (b.x - a.x);
                  if (ix < minX) minX = ix;
                  if (ix > maxX) maxX = ix;
                }
              }
              if (maxX > minX && maxX - minX > bestSpan) {
                bestSpan = maxX - minX;
                bestY = sy;
                bestL = minX;
                bestR = maxX;
              }
            }
            return { x1: bestL, y1: bestY, x2: bestR, y2: bestY, span: bestSpan };
          };

          const ballSpan = findWidestSpanInBand(0.22, 0.48);
          const heelSpan = findWidestSpanInBand(0.72, 0.94);

          const lw = Math.max(1.5, Math.min(w, h) * 0.0045);
          const dotR = Math.max(3, lw * 1.4);
          const drawBlueSeg = (x1: number, y1: number, x2: number, y2: number) => {
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
            ctx.lineWidth = lw * 2.2;
            ctx.stroke();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = lw * 1.25;
            ctx.stroke();
            [[x1, y1], [x2, y2]].forEach(([px, py]) => {
              ctx.beginPath();
              ctx.arc(px, py, dotR * 1.1, 0, Math.PI * 2);
              ctx.fillStyle = '#0f172a';
              ctx.fill();
              ctx.beginPath();
              ctx.arc(px, py, dotR * 0.85, 0, Math.PI * 2);
              ctx.fillStyle = '#38bdf8';
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1;
              ctx.stroke();
            });
          };

          drawBlueSeg(botPt.x, botPt.y, topPt.x, topPt.y);
          if (ballSpan.span >= 10) drawBlueSeg(ballSpan.x1, ballSpan.y1, ballSpan.x2, ballSpan.y2);
          if (heelSpan.span >= 8) drawBlueSeg(heelSpan.x1, heelSpan.y1, heelSpan.x2, heelSpan.y2);

          const dimFontSize = Math.max(10, Math.round(w * 0.036));
          ctx.font = `bold ${dimFontSize}px sans-serif`;
          const drawDimTag = (text: string, tx: number, ty: number) => {
            const wTag = ctx.measureText(text).width + 8;
            const hTag = dimFontSize + 6;
            const cx = Math.max(2, Math.min(w - wTag - 2, tx - wTag / 2));
            const cy = Math.max(2, Math.min(h - hTag - 2, ty - hTag / 2));
            ctx.fillStyle = 'rgba(30, 58, 138, 0.88)';
            ctx.fillRect(cx, cy, wTag, hTag);
            ctx.strokeStyle = '#93c5fd';
            ctx.lineWidth = 1;
            ctx.strokeRect(cx, cy, wTag, hTag);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(text, cx + 4, cy + dimFontSize + 1);
          };

          if (dimensions.lengthMm) {
            drawDimTag(`L: ${Math.round(dimensions.lengthMm)} mm`, (botPt.x + topPt.x) / 2, (botPt.y + topPt.y) / 2 + 16);
          }
          if (dimensions.widthMm && ballSpan.span >= 10) {
            drawDimTag(`W: ${Math.round(dimensions.widthMm)} mm`, (ballSpan.x1 + ballSpan.x2) / 2, ballSpan.y1 - 12);
          }
          if (dimensions.heelWidthMm && heelSpan.span >= 8) {
            drawDimTag(`HW: ${Math.round(dimensions.heelWidthMm)} mm`, (heelSpan.x1 + heelSpan.x2) / 2, heelSpan.y1 + 14);
          }
        }

        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(baseUrl);
      img.src = baseUrl;
    });
  } catch {
    return rawDataUrl;
  }
}

/**
 * Trims excess white margins around a rendered snapshot (e.g. 3D view) so the subject fills its report box.
 */
export async function trimWhiteMarginsFromDataUrl(dataUrl: string, paddingPx = 8): Promise<string> {
  if (!dataUrl || typeof document === 'undefined' || !dataUrl.startsWith('data:image')) return dataUrl;
  try {
    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = w;
        srcCanvas.height = h;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) {
          resolve(dataUrl);
          return;
        }
        sctx.drawImage(img, 0, 0, w, h);
        const pixels = sctx.getImageData(0, 0, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2], a = pixels[idx + 3];
            if (a > 10 && (r < 245 || g < 245 || b < 245)) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX <= minX || maxY <= minY) {
          resolve(dataUrl);
          return;
        }
        const cx0 = Math.max(0, minX - paddingPx);
        const cy0 = Math.max(0, minY - paddingPx);
        const cx1 = Math.min(w, maxX + paddingPx + 1);
        const cy1 = Math.min(h, maxY + paddingPx + 1);
        const cw = cx1 - cx0;
        const ch = cy1 - cy0;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = cw;
        outCanvas.height = ch;
        const octx = outCanvas.getContext('2d');
        if (!octx) {
          resolve(dataUrl);
          return;
        }
        octx.fillStyle = '#ffffff';
        octx.fillRect(0, 0, cw, ch);
        octx.drawImage(srcCanvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
        resolve(outCanvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  } catch {
    return dataUrl;
  }
}
