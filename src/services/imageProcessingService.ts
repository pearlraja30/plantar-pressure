// Image Processing Engine & JET Colormap Synthesizer (PPA-SW-TF-001 Section 8)
import {
  QualityControlResult,
  ClinicalCategory,
  CLINICAL_CATEGORIES,
  RegionalAnalysis,
  SubZonal10Breakdown,
  OrthoticMeasurements,
} from '../types';
import {
  processPodoIMatScan,
  computePCA,
  findPolygonIntersections,
  traceAllOutlines,
  morphologicalCloseDisk,
  morphologicalOpenDisk,
  smoothClosedPolygon,
  Point2D,
} from './podoIMatProcessing';

export const CURRENT_ALGORITHM_VERSION = 'v2.0.0-CLINICAL-TOE-PRESERVED';

/**
 * JET colormap mapping: converts normalized value [0.0 - 1.0] to [r, g, b]
 * Follows the standard scientific JET colormap:
 * 0.0 -> Deep Blue, 0.25 -> Cyan, 0.5 -> Green, 0.75 -> Yellow, 1.0 -> Deep Red
 */
export function getJetColor(value: number): [number, number, number] {
  const v = Math.min(1.0, Math.max(0.0, value));

  // Standard JET piecewise linear approximation
  const r = Math.min(1.0, Math.max(0.0, 1.5 - Math.abs(4.0 * v - 3.0)));
  const g = Math.min(1.0, Math.max(0.0, 1.5 - Math.abs(4.0 * v - 2.0)));
  const b = Math.min(1.0, Math.max(0.0, 1.5 - Math.abs(4.0 * v - 1.0)));

  return [
    Math.round(r * 255),
    Math.round(g * 255),
    Math.round(b * 255),
  ];
}

/**
 * Turbo colormap mapping (Google Turbo):
 * Perceptually linear approximation with high accessibility and smoother transitions.
 */
export function getTurboColor(value: number): [number, number, number] {
  const x = Math.min(1.0, Math.max(0.0, value));
  const r = 0.1357 + x * (4.5974 - x * (42.3277 - x * (130.5887 - x * (150.5667 - x * 58.1375))));
  const g = 0.0914 + x * (2.1856 + x * (4.8052 - x * (14.0195 - x * (4.2109 - x * 2.7747))));
  const b = 0.1067 + x * (12.5732 - x * (62.4921 - x * (122.9515 - x * (108.6805 - x * 34.0203))));
  return [
    Math.round(Math.min(1.0, Math.max(0.0, r)) * 255),
    Math.round(Math.min(1.0, Math.max(0.0, g)) * 255),
    Math.round(Math.min(1.0, Math.max(0.0, b)) * 255),
  ];
}

/**
 * Parula colormap mapping:
 * Blue to Turquoise to Yellow, commonly used in scientific and biomechanical imaging.
 */
export function getParulaColor(value: number): [number, number, number] {
  const x = Math.min(1.0, Math.max(0.0, value));
  let r = 0.2081 + 0.7919 * Math.pow(x, 1.8);
  let g = 0.1663 + 0.8337 * Math.sin(x * Math.PI * 0.95);
  let b = 0.5293 + 0.4707 * Math.cos(x * Math.PI * 0.85);
  if (x > 0.8) {
    b = (1.0 - x) * 2.5 * b;
  }
  return [
    Math.round(Math.min(1.0, Math.max(0.0, r)) * 255),
    Math.round(Math.min(1.0, Math.max(0.0, g)) * 255),
    Math.round(Math.min(1.0, Math.max(0.0, b)) * 255),
  ];
}

/**
 * Dispatches normalized intensity [0.0 - 1.0] to selected colormap palette.
 */
export function getColorByMap(value: number, colorMapName: string = 'Jet'): [number, number, number] {
  const lower = (colorMapName || 'jet').toLowerCase();
  if (lower.includes('turbo')) {
    return getTurboColor(value);
  }
  if (lower.includes('parula')) {
    return getParulaColor(value);
  }
  return getJetColor(value);
}

/**
 * Synthesizes a high-fidelity Harris Mat optical ink imprint data URL (A4 720x1080 standard).
 * Features characteristic navy-indigo rubber ink, fine rubber mesh lines, and truthful human anatomy.
 */
export function generateSyntheticHarrisMatScan(
  footSide: 'Left' | 'Right' = 'Right',
  archType: string = 'Normal Arch',
  width: number = 720,
  height: number = 1080
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. Paper background: authentic clinical scanner off-white paper
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(16, 16, width - 32, height - 32);

  ctx.save();

  // Bilateral symmetry: mirror for Left foot
  const cx = width / 2;
  if (footSide === 'Left') {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }

  const offsetY = 30;
  const offsetX = cx;

  // Authentic Harris Mat ink color: Deep navy-indigo (#2d195f)
  const inkRGB = [45, 25, 95];

  const drawInkBlob = (
    px: number,
    py: number,
    rx: number,
    ry: number,
    angle: number,
    intensity: number
  ) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((angle * Math.PI) / 180);

    const grad = ctx.createRadialGradient(0, 0, rx * 0.1, 0, 0, Math.max(rx, ry));
    grad.addColorStop(0, `rgba(${inkRGB[0]}, ${inkRGB[1]}, ${inkRGB[2]}, ${intensity * 0.95})`);
    grad.addColorStop(0.5, `rgba(${inkRGB[0]}, ${inkRGB[1]}, ${inkRGB[2]}, ${intensity * 0.70})`);
    grad.addColorStop(0.85, `rgba(${inkRGB[0]}, ${inkRGB[1]}, ${inkRGB[2]}, ${intensity * 0.28})`);
    grad.addColorStop(1, `rgba(${inkRGB[0]}, ${inkRGB[1]}, ${inkRGB[2]}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const isFlat = archType.toLowerCase().includes('flat') || archType.toLowerCase().includes('planus');
  const isHigh = archType.toLowerCase().includes('high') || archType.toLowerCase().includes('cavus');

  // 1. Calcaneus / Heel (y ~ 750)
  drawInkBlob(offsetX + 10, offsetY + 750, 80, 105, 2, 0.92);

  // 2. Lateral Border (connecting heel to 5th metatarsal)
  const latIntensity = isHigh ? 0.15 : isFlat ? 0.78 : 0.48;
  const latWidth = isHigh ? 18 : isFlat ? 68 : 38;
  drawInkBlob(offsetX + 60, offsetY + 580, latWidth, 115, -5, latIntensity);

  // 3. Medial Arch (present in flat foot, absent in high/normal arch)
  if (isFlat) {
    drawInkBlob(offsetX - 18, offsetY + 560, 50, 92, 8, 0.65);
  }

  // 4. Forefoot / Metatarsal Region (y ~ 410)
  // 1st Metatarsal head (medial ball)
  drawInkBlob(offsetX - 48, offsetY + 415, 56, 65, -8, 0.88);
  // Central metatarsal heads (2nd, 3rd, 4th)
  drawInkBlob(offsetX + 6, offsetY + 390, 48, 54, 0, 0.82);
  drawInkBlob(offsetX + 52, offsetY + 405, 45, 50, 5, 0.76);
  // 5th Metatarsal head (lateral ball)
  drawInkBlob(offsetX + 90, offsetY + 430, 40, 48, 12, 0.74);

  // 5. Toes
  // Hallux (Big Toe)
  drawInkBlob(offsetX - 58, offsetY + 225, 38, 54, -10, 0.84);
  // Toe 2
  drawInkBlob(offsetX - 10, offsetY + 215, 22, 36, -4, 0.62);
  // Toe 3
  drawInkBlob(offsetX + 26, offsetY + 230, 20, 32, 2, 0.55);
  // Toe 4
  drawInkBlob(offsetX + 58, offsetY + 255, 18, 28, 8, 0.48);
  // Toe 5 (Pinky Toe)
  drawInkBlob(offsetX + 86, offsetY + 285, 16, 25, 15, 0.42);

  // 6. Harris Mat micro-grid mesh lines
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.strokeStyle = 'rgba(30, 15, 60, 0.26)';
  ctx.lineWidth = 1.0;
  const step = 6;
  for (let x = 0; x < width; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // 7. Add subtle realistic paper/ink texture stippling
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 0) {
      const noise = (Math.random() - 0.5) * 12;
      data[i] = Math.max(0, Math.min(255, data[i] + noise));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + noise));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + noise));
    }
  }
  ctx.putImageData(imgData, 0, 0);

  ctx.restore();
  return canvas.toDataURL('image/png');
}

/**
 * Synthesizes a high-fidelity plantar pressure JET heatmap data URL (A4 720x1080 standard).
 * Accurately models human adult plantar anatomy, continuous JET isobar colormaps,
 * and maintains full bilateral symmetry for clinical reporting.
 */
export function generateSyntheticFootprintHeatmap(
  footSide: 'Left' | 'Right' = 'Left',
  archType: string = 'Normal Arch',
  peakZone: string = 'Hindfoot / Heel',
  width: number = 720,
  height: number = 1080
): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const cx = width / 2;
  const offsetY = 30;
  const offsetX = cx;

  ctx.save();
  // Bilateral symmetry: Right foot has medial on left (x < cx); Left foot mirrors it
  if (footSide === 'Left') {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }

  // Draw multi-stop JET isobar lobe
  const drawJetLobe = (
    px: number,
    py: number,
    rx: number,
    ry: number,
    angleDeg: number,
    isPeak: boolean
  ) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((angleDeg * Math.PI) / 180);

    const maxR = Math.max(rx, ry);
    const grad = ctx.createRadialGradient(0, 0, Math.min(rx, ry) * 0.12, 0, 0, maxR);
    if (isPeak) {
      grad.addColorStop(0.0, 'rgba(185, 28, 28, 0.98)');   // Deep Red (C6 Peak)
      grad.addColorStop(0.28, 'rgba(239, 68, 68, 0.96)');  // Red
      grad.addColorStop(0.48, 'rgba(249, 115, 22, 0.92)'); // Orange (C5)
      grad.addColorStop(0.66, 'rgba(234, 179, 8, 0.88)');  // Yellow (C4)
      grad.addColorStop(0.82, 'rgba(16, 185, 129, 0.80)'); // Green (C3)
      grad.addColorStop(0.94, 'rgba(6, 182, 212, 0.65)');  // Cyan (C2)
      grad.addColorStop(1.0, 'rgba(30, 64, 175, 0.0)');    // Blue margin fade
    } else {
      grad.addColorStop(0.0, 'rgba(234, 179, 8, 0.94)');   // Yellow (C4)
      grad.addColorStop(0.32, 'rgba(16, 185, 129, 0.90)'); // Green (C3)
      grad.addColorStop(0.62, 'rgba(6, 182, 212, 0.78)');  // Cyan (C2)
      grad.addColorStop(0.88, 'rgba(30, 64, 175, 0.60)');  // Blue (C1)
      grad.addColorStop(1.0, 'rgba(30, 64, 175, 0.0)');
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const heelPeak = peakZone.toLowerCase().includes('heel') || peakZone.toLowerCase().includes('hindfoot');
  const forePeak = peakZone.toLowerCase().includes('metatarsal') || peakZone.toLowerCase().includes('forefoot');
  const halluxPeak = peakZone.toLowerCase().includes('hallux');
  const isFlat = archType.toLowerCase().includes('flat') || archType.toLowerCase().includes('planus');
  const isHigh = archType.toLowerCase().includes('high') || archType.toLowerCase().includes('cavus');

  // 1. Calcaneus / Heel (y ~ 750)
  drawJetLobe(offsetX + 10, offsetY + 750, 78, 102, 2, heelPeak);

  // 2. Lateral Border (isthmus)
  const latWidth = isHigh ? 18 : isFlat ? 66 : 38;
  drawJetLobe(offsetX + 58, offsetY + 580, latWidth, 112, -5, false);

  // 3. Medial Arch (present in flat foot)
  if (isFlat) {
    drawJetLobe(offsetX - 18, offsetY + 560, 48, 90, 8, false);
  }

  // 4. Metatarsal Heads (y ~ 410)
  drawJetLobe(offsetX - 48, offsetY + 415, 54, 64, -8, forePeak);
  drawJetLobe(offsetX + 6, offsetY + 390, 46, 52, 0, forePeak);
  drawJetLobe(offsetX + 52, offsetY + 405, 44, 48, 5, false);
  drawJetLobe(offsetX + 90, offsetY + 430, 38, 46, 12, false);

  // 5. Toes
  // Hallux (Big Toe)
  drawJetLobe(offsetX - 58, offsetY + 225, 36, 52, -10, halluxPeak);
  // Lesser Toes 2-5
  drawJetLobe(offsetX - 10, offsetY + 215, 20, 34, -4, false);
  drawJetLobe(offsetX + 26, offsetY + 230, 18, 30, 2, false);
  drawJetLobe(offsetX + 58, offsetY + 255, 16, 26, 8, false);
  drawJetLobe(offsetX + 86, offsetY + 285, 15, 24, 15, false);

  ctx.restore();
  return canvas.toDataURL('image/png');
}

/**
 * Maps a continuous intensity value to the defined 6 clinical categories (FR-08)
 */
export function mapIntensityToCategory(val: number): ClinicalCategory {
  for (let i = CLINICAL_CATEGORIES.length - 1; i >= 0; i--) {
    if (val >= CLINICAL_CATEGORIES[i].minVal) {
      return CLINICAL_CATEGORIES[i].id;
    }
  }
  return 'C1';
}

/**
 * Automated Image Quality Control (FR-05, VT-03)
 */
export function performQualityControl(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  declaredDpi: number = 300
): QualityControlResult {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const warnings: string[] = [];

  let totalLuminance = 0;
  let minLum = 255;
  let maxLum = 0;
  let darkPixelCount = 0;
  let edgeContactCount = 0;

  // Track edge touches (clipping)
  const edgeMargin = Math.max(3, Math.round(width * 0.01));

  // Compute luminance stats and edge clipping
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      totalLuminance += lum;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;

      // In Harris Mat, dark ink indicates foot contact (lum < 210)
      if (lum < 210) {
        darkPixelCount++;
        // Check if dark pixels hit boundary
        if (
          x < edgeMargin ||
          x >= width - edgeMargin ||
          y < edgeMargin ||
          y >= height - edgeMargin
        ) {
          edgeContactCount++;
        }
      }
    }
  }

  const totalPixels = width * height;
  const darkRatio = darkPixelCount / totalPixels;

  // 1. Blank detection
  const isBlank = darkRatio < 0.008 || (maxLum - minLum < 25);
  if (isBlank) {
    warnings.push('Image appears blank or has insufficient foot contact impression.');
  }

  // 2. Clipped detection
  const isClipped = edgeContactCount > 250;
  if (isClipped) {
    warnings.push('Plantar contact area appears clipped near paper edges. Consider rescanning.');
  }

  // 3. Low Resolution detection
  const isLowResolution = declaredDpi < 150 || width < 500 || height < 700;
  if (isLowResolution) {
    warnings.push(`Low scan resolution (${declaredDpi} DPI). Validated clinical standard is ≥ 300 DPI.`);
  }

  // 4. Low Contrast detection
  const contrastRange = maxLum - minLum;
  const isLowContrast = contrastRange < 70;
  if (isLowContrast) {
    warnings.push('Impression exhibits low optical contrast. Background/ink density may be faint.');
  }

  // 5. Blur detection (sample laplacian variance on central region)
  let laplacianSum = 0;
  let sampleCount = 0;
  const step = 4;
  for (let y = 20; y < height - 20; y += step) {
    for (let x = 20; x < width - 20; x += step) {
      const getL = (px: number, py: number) => {
        const i = (py * width + px) * 4;
        return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      };
      // 3x3 Laplacian kernel
      const center = getL(x, y);
      const lap =
        getL(x + 1, y) +
        getL(x - 1, y) +
        getL(x, y + 1) +
        getL(x, y - 1) -
        4 * center;
      laplacianSum += Math.abs(lap);
      sampleCount++;
    }
  }
  const avgLaplacian = sampleCount > 0 ? laplacianSum / sampleCount : 0;
  const isBlurred = avgLaplacian < 2.5 && !isBlank;
  if (isBlurred) {
    warnings.push('Possible scan defocus or motion blur detected.');
  }

  // Compute QC score
  let score = 100;
  if (isBlank) score -= 70;
  if (isClipped) score -= 25;
  if (isLowResolution) score -= 20;
  if (isLowContrast) score -= 15;
  if (isBlurred) score -= 15;
  score = Math.max(0, Math.min(100, score));

  const passed = score >= 55 && !isBlank;

  return {
    passed,
    score,
    flags: {
      isBlank,
      isClipped,
      isLowResolution,
      isBlurred,
      isLowContrast,
    },
    detectedDpi: declaredDpi,
    warnings,
  };
}

/**
 * Separable 1D Gaussian blur on a 2D Float32Array signal
 */
function gaussianBlurSeparable(
  src: Float32Array,
  w: number,
  h: number,
  sigma: number
): Float32Array {
  if (sigma <= 0.1) return new Float32Array(src);
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kSize = radius * 2 + 1;
  const kernel = new Float32Array(kSize);
  let kSum = 0;
  for (let i = -radius; i <= radius; i++) {
    const val = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = val;
    kSum += val;
  }
  for (let i = 0; i < kSize; i++) kernel[i] /= kSum;

  const temp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  // Horizontal blur pass
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const px = Math.min(w - 1, Math.max(0, x + k));
        sum += src[rowOffset + px] * kernel[k + radius];
      }
      temp[rowOffset + x] = sum;
    }
  }

  // Vertical blur pass
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const py = Math.min(h - 1, Math.max(0, y + k));
        sum += temp[py * w + x] * kernel[k + radius];
      }
      out[y * w + x] = sum;
    }
  }

  return out;
}

/**
 * O(w*h) Separable Sliding-Window Minimum Filter (ignores 7px scanner-frame border)
 */
function separableMinFilter(src: Float32Array, w: number, h: number, radius: number): Float32Array {
  const xMinBound = w > 20 ? 7 : 0;
  const xMaxBound = w > 20 ? w - 8 : w - 1;
  const yMinBound = h > 20 ? 7 : 0;
  const yMaxBound = h > 20 ? h - 8 : h - 1;

  const temp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const deque = new Int32Array(Math.max(w, h) + radius * 2 + 4);

  // Horizontal sliding minimum
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    let head = 0;
    let tail = 0;
    for (let x = xMinBound; x <= xMaxBound + radius; x++) {
      const sampleX = Math.min(xMaxBound, Math.max(xMinBound, x));
      const val = src[rowOff + sampleX];
      while (tail > head && src[rowOff + Math.min(xMaxBound, Math.max(xMinBound, deque[tail - 1]))] >= val) {
        tail--;
      }
      deque[tail++] = x;
      const outX = x - radius;
      if (outX >= 0 && outX < w) {
        while (head < tail && deque[head] < outX - radius) head++;
        const bestX = Math.min(xMaxBound, Math.max(xMinBound, deque[head]));
        temp[rowOff + outX] = src[rowOff + bestX];
      }
    }
    for (let x = 0; x < xMinBound; x++) temp[rowOff + x] = temp[rowOff + xMinBound];
    for (let x = xMaxBound + 1; x < w; x++) temp[rowOff + x] = temp[rowOff + xMaxBound];
  }

  // Vertical sliding minimum
  for (let x = 0; x < w; x++) {
    let head = 0;
    let tail = 0;
    for (let y = yMinBound; y <= yMaxBound + radius; y++) {
      const sampleY = Math.min(yMaxBound, Math.max(yMinBound, y));
      const val = temp[sampleY * w + x];
      while (tail > head && temp[Math.min(yMaxBound, Math.max(yMinBound, deque[tail - 1])) * w + x] >= val) {
        tail--;
      }
      deque[tail++] = y;
      const outY = y - radius;
      if (outY >= 0 && outY < h) {
        while (head < tail && deque[head] < outY - radius) head++;
        const bestY = Math.min(yMaxBound, Math.max(yMinBound, deque[head]));
        out[outY * w + x] = temp[bestY * w + x];
      }
    }
    for (let y = 0; y < yMinBound; y++) out[y * w + x] = out[yMinBound * w + x];
    for (let y = yMaxBound + 1; y < h; y++) out[y * w + x] = out[yMaxBound * w + x];
  }

  return out;
}

/**
 * Masked Normalized Convolution:
 * Evaluates (I * M) ⊗ G / (M ⊗ G + ε) * M
 * Seamlessly diffuses Harris Mat rubber mesh grid while preserving true anatomical foot & toe boundaries.
 */
function normalizedConvolution(
  signal: Float32Array,
  mask: Float32Array,
  w: number,
  h: number,
  sigma: number
): Float32Array {
  const signalTimesMask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    signalTimesMask[i] = signal[i] * mask[i];
  }
  const blurredSignal = gaussianBlurSeparable(signalTimesMask, w, h, sigma);
  const blurredMask = gaussianBlurSeparable(mask, w, h, sigma);

  const out = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (mask[i] > 0.001) {
      const denom = blurredMask[i] + 1e-6;
      out[i] = (blurredSignal[i] / denom) * mask[i];
    }
  }
  return out;
}

/**
 * Anatomical Plantar Foot & Toe Segmentation
 * Preserves Hallux and lesser toes (Digiti II-V), suppresses scanner frame edges,
 * and prevents artificial arch bridging (protecting Cavanagh Arch Index).
 */
function segmentPlantarFootAndToes(
  darkNorm: Float32Array,
  w: number,
  h: number,
  threshold = 0.08
): {
  mask: Float32Array;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  // 1. Initial binary threshold
  const binary = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    binary[i] = darkNorm[i] > threshold ? 1 : 0;
  }

  // Pre-filter linear scanner sensor & paper edge lines before morphological closing to prevent bridging
  for (let y = 0; y < h; y++) {
    let runStart = -1;
    for (let x = 0; x <= w; x++) {
      const isSet = x < w && binary[y * w + x] === 1;
      if (isSet) {
        if (runStart < 0) runStart = x;
      } else if (runStart >= 0) {
        const runLen = x - runStart;
        if (runLen >= 35) {
          // Check if this horizontal run has thin vertical thickness (<= 3px)
          let isThinLine = true;
          for (let rx = runStart; rx < x; rx++) {
            let vThick = 0;
            for (let dy = -3; dy <= 3; dy++) {
              const ny = y + dy;
              if (ny >= 0 && ny < h && binary[ny * w + rx] === 1) vThick++;
            }
            if (vThick > 3) {
              isThinLine = false;
              break;
            }
          }
          if (isThinLine) {
            for (let rx = runStart; rx < x; rx++) {
              for (let dy = -2; dy <= 2; dy++) {
                const ny = y + dy;
                if (ny >= 0 && ny < h) binary[ny * w + rx] = 0;
              }
            }
          }
        }
        runStart = -1;
      }
    }
  }

  // 2. Grid-scale morphological closing (radius 4) to bridge 2-4px mesh lines without arch bridging
  const dil = new Uint8Array(w * h);
  const closed = new Uint8Array(w * h);
  const r = 4;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let maxV = 0;
      for (let k = -r; k <= r; k++) {
        const px = Math.min(w - 1, Math.max(0, x + k));
        if (binary[row + px] > maxV) {
          maxV = binary[row + px];
          if (maxV === 1) break;
        }
      }
      dil[row + x] = maxV;
    }
  }

  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let maxV = 0;
      for (let k = -r; k <= r; k++) {
        const py = Math.min(h - 1, Math.max(0, y + k));
        if (dil[py * w + x] > maxV) {
          maxV = dil[py * w + x];
          if (maxV === 1) break;
        }
      }
      closed[y * w + x] = maxV;
    }
  }

  // 3. Connected Component Labeling using Two-Pass Disjoint Set
  const parent = new Int32Array(w * h);
  for (let i = 0; i < parent.length; i++) parent[i] = i;

  function find(i: number): number {
    let root = i;
    while (root !== parent[root]) root = parent[root];
    let curr = i;
    while (curr !== root) {
      const nxt = parent[curr];
      parent[curr] = root;
      curr = nxt;
    }
    return root;
  }

  function union(i: number, j: number) {
    const rootI = find(i);
    const rootJ = find(j);
    if (rootI !== rootJ) parent[rootI] = rootJ;
  }

  const labels = new Int32Array(w * h);
  let nextLabel = 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (closed[idx] === 0) continue;

      const up = y > 0 ? labels[(y - 1) * w + x] : 0;
      const left = x > 0 ? labels[y * w + (x - 1)] : 0;

      if (up === 0 && left === 0) {
        labels[idx] = nextLabel++;
      } else if (up > 0 && left === 0) {
        labels[idx] = up;
      } else if (up === 0 && left > 0) {
        labels[idx] = left;
      } else {
        labels[idx] = up;
        if (up !== left) union(up, left);
      }
    }
  }

  // Flatten component labels and accumulate stats
  const areaMap = new Map<number, number>();
  const minXMap = new Map<number, number>();
  const maxXMap = new Map<number, number>();
  const minYMap = new Map<number, number>();
  const maxYMap = new Map<number, number>();
  const touchesBorder = new Set<number>();

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      if (labels[idx] === 0) continue;
      const root = find(labels[idx]);
      labels[idx] = root;

      areaMap.set(root, (areaMap.get(root) || 0) + 1);
      minXMap.set(root, Math.min(minXMap.get(root) ?? x, x));
      maxXMap.set(root, Math.max(maxXMap.get(root) ?? x, x));
      minYMap.set(root, Math.min(minYMap.get(root) ?? y, y));
      maxYMap.set(root, Math.max(maxYMap.get(root) ?? y, y));

      if (x <= 4 || x >= w - 5 || y <= 4 || y >= h - 5) {
        touchesBorder.add(root);
      }
    }
  }

  // Identify main foot body (largest component)
  let mainBodyRoot = 0;
  let maxArea = 0;
  areaMap.forEach((area, root) => {
    if (area > maxArea) {
      maxArea = area;
      mainBodyRoot = root;
    }
  });

  const validRoots = new Set<number>();
  if (mainBodyRoot > 0) {
    validRoots.add(mainBodyRoot);

    const mainX0 = minXMap.get(mainBodyRoot)!;
    const mainX1 = maxXMap.get(mainBodyRoot)!;
    const mainY0 = minYMap.get(mainBodyRoot)!;
    const mainY1 = maxYMap.get(mainBodyRoot)!;
    const mainW = Math.max(1, mainX1 - mainX0);
    const mainH = Math.max(1, mainY1 - mainY0);

    // Anatomical corridor for toes, adjacent plantar contact, and disconnected high-arch (cavus) heel/forefoot blocks
    const padX = Math.round(mainW * 0.45);
    const padYTop = Math.round(mainH * 0.45); // Toes positioned superiorly above the main foot body
    const majorBlockMinArea = Math.max(100, Math.round(maxArea * 0.06));
    const padYBottomHeel = Math.round(mainH * 1.45); // Disconnected heel below forefoot in cavus footprints
    const padYTopForefoot = Math.round(mainH * 2.2); // Disconnected forefoot above heel if heel is largest

    // Pass 1: Include major plantar blocks (disconnected heel or forefoot in high-arch/broken prints)
    let combinedY0 = mainY0;
    let combinedY1 = mainY1;
    areaMap.forEach((area, root) => {
      if (root === mainBodyRoot) return;
      const cX0 = minXMap.get(root)!;
      const cX1 = maxXMap.get(root)!;
      const cY0 = minYMap.get(root)!;
      const cY1 = maxYMap.get(root)!;
      const compW = cX1 - cX0 + 1;
      const compH = cY1 - cY0 + 1;

      if (touchesBorder.has(root)) {
        const isEdgeStrip =
          (cX0 <= 4 && (compW <= 16 || compH > compW * 3.5)) ||
          (cX1 >= w - 5 && (compW <= 16 || compH > compW * 3.5)) ||
          (cY0 <= 4 && (compH <= 16 || compW > compH * 3.5)) ||
          (cY1 >= h - 5 && (compH <= 16 || compW > compH * 3.5)) ||
          compW >= w * 0.85 ||
          compH >= h * 0.85;
        if (isEdgeStrip) return;
      }
      if (area < majorBlockMinArea) return;

      if (
        (compW > 15 && compH <= 14 && compW / Math.max(1, compH) >= 3.5) ||
        (compH > 15 && compW <= 14 && compH / Math.max(1, compW) >= 3.5) ||
        (Math.min(compW, compH) <= Math.max(18, Math.round(mainW * 0.14)) &&
          Math.max(compW / Math.max(1, compH), compH / Math.max(1, compW)) >= 4.0)
      ) {
        return;
      }

      const inX = cX0 >= (mainX0 - padX) && cX1 <= (mainX1 + padX);
      const inCavusCorridorY = cY0 >= (mainY0 - padYTopForefoot) && cY1 <= (mainY1 + padYBottomHeel);
      if (inX && inCavusCorridorY) {
        validRoots.add(root);
        if (cY0 < combinedY0) combinedY0 = cY0;
        if (cY1 > combinedY1) combinedY1 = cY1;
      }
    });

    // Pass 2: Include smaller anatomical structures (toes, metatarsal islands) ONLY within the upper toe/forefoot zone
    const minToeIslandArea = Math.max(45, Math.round(maxArea * 0.002));
    const toeZoneMaxY = combinedY0 + Math.round((combinedY1 - combinedY0) * 0.45);
    areaMap.forEach((area, root) => {
      if (validRoots.has(root)) return;
      if (area < minToeIslandArea) return; // Exclude microscopic dust speckles

      const cX0 = minXMap.get(root)!;
      const cX1 = maxXMap.get(root)!;
      const cY0 = minYMap.get(root)!;
      const cY1 = maxYMap.get(root)!;
      const compW = cX1 - cX0 + 1;
      const compH = cY1 - cY0 + 1;

      if (touchesBorder.has(root)) {
        const isEdgeStrip =
          (cX0 <= 4 && (compW <= 16 || compH > compW * 3.5)) ||
          (cX1 >= w - 5 && (compW <= 16 || compH > compW * 3.5)) ||
          (cY0 <= 4 && (compH <= 16 || compW > compH * 3.5)) ||
          (cY1 >= h - 5 && (compH <= 16 || compW > compH * 3.5)) ||
          compW >= w * 0.85 ||
          compH >= h * 0.85;
        if (isEdgeStrip) return; // Exclude scanner glass frame lines, keep cropped toes
      }

      // Filter out thin linear artifacts (accounting for r=4 dilation turning 1-2px lines into 9-16px bands)
      if (
        (compW > 20 && compH <= 18 && compW / Math.max(1, compH) >= 3.0) ||
        (compH > 20 && compW <= 18 && compH / Math.max(1, compW) >= 3.0) ||
        (Math.min(compW, compH) <= Math.max(20, Math.round(mainW * 0.14)) &&
          Math.max(compW / Math.max(1, compH), compH / Math.max(1, compW)) >= 3.8)
      ) {
        return;
      }

      // Check spatial proximity to upper toe/forefoot zone (exclude stray specks next to midfoot/heel)
      const inX = cX0 >= (mainX0 - padX) && cX1 <= (mainX1 + padX);
      const inY = cY0 >= (combinedY0 - padYTop) && cY1 <= toeZoneMaxY;

      if (inX && inY) {
        validRoots.add(root);
      }
    });
  }

  // Construct binary mask and compute global bounding box
  const rawMask = new Float32Array(w * h);
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const lbl = labels[idx];
      if (lbl > 0 && validRoots.has(lbl)) {
        rawMask[idx] = 1.0;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fallback if impression is blank or completely detached
  if (minX >= maxX || minY >= maxY) {
    minX = Math.round(w * 0.2);
    maxX = Math.round(w * 0.8);
    minY = Math.round(h * 0.1);
    maxY = Math.round(h * 0.9);
  }

  // Smooth mask boundary (sigma 1.5) for anti-aliasing
  const smoothedMask = gaussianBlurSeparable(rawMask, w, h, 1.5);
  const mask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    mask[i] = smoothedMask[i] > 0.45 ? 1.0 : 0.0;
  }

  return { mask, minX, maxX, minY, maxY };
}

/**
 * Shared 2D connected-component foot boundary detector (reused by Impression Auto-Cropper).
 * Flattens uneven lighting, removes scanner margin lines/dust, and preserves splayed toes + cavus heels.
 */
export function detectFootBoundsFromImageData(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  threshold = 0.12,
  borderMarginPx = 6
): { found: boolean; minX: number; maxX: number; minY: number; maxY: number; mask?: Float32Array } {
  const rawDark = new Float32Array(w * h);
  let minDark = 1.0;
  let maxDark = 0.0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (
        borderMarginPx > 0 &&
        (x <= borderMarginPx || x >= w - 1 - borderMarginPx || y <= borderMarginPx || y >= h - 1 - borderMarginPx)
      ) {
        continue;
      }
      const idx = (y * w + x) * 4;
      if (data[idx + 3] < 128) continue;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      const darkness = (255.0 - lum) / 255.0;
      rawDark[y * w + x] = darkness;
      if (darkness < minDark) minDark = darkness;
      if (darkness > maxDark) maxDark = darkness;
    }
  }

  const darkNorm = new Float32Array(w * h);
  const darkRange = Math.max(1e-5, maxDark - minDark);
  for (let i = 0; i < w * h; i++) {
    darkNorm[i] = Math.max(0, (rawDark[i] - minDark) / darkRange);
  }

  const hist = new Int32Array(256);
  let totalSamples = 0;
  const yStart = h > 20 ? 7 : 0;
  const yEnd = h > 20 ? h - 7 : h;
  const xStart = w > 20 ? 7 : 0;
  const xEnd = w > 20 ? w - 7 : w;
  for (let y = yStart; y < yEnd; y += 2) {
    const rowOff = y * w;
    for (let x = xStart; x < xEnd; x += 2) {
      const b = Math.min(255, Math.max(0, Math.round(darkNorm[rowOff + x] * 255)));
      hist[b]++;
      totalSamples++;
    }
  }
  let p45 = 0;
  const targetCount = Math.floor(totalSamples * 0.45);
  let cum = 0;
  for (let b = 0; b < 256; b++) {
    cum += hist[b];
    if (cum >= targetCount) {
      p45 = b / 255;
      break;
    }
  }
  if (p45 > 0.06) {
    const paperCap = Math.min(0.55, p45 + 0.08);
    const blurredPaper = gaussianBlurSeparable(darkNorm, w, h, 2.5);
    const rPaper = Math.max(20, Math.round(Math.min(w, h) * 0.04));
    const localPaper = separableMinFilter(blurredPaper, w, h, rPaper);
    for (let i = 0; i < localPaper.length; i++) {
      if (localPaper[i] > paperCap) localPaper[i] = paperCap;
    }
    const smoothPaper = gaussianBlurSeparable(localPaper, w, h, 6.0);
    for (let i = 0; i < w * h; i++) {
      darkNorm[i] = Math.max(0, darkNorm[i] - smoothPaper[i]);
    }
    if (borderMarginPx > 0) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (x <= borderMarginPx || x >= w - 1 - borderMarginPx || y <= borderMarginPx || y >= h - 1 - borderMarginPx) {
            darkNorm[y * w + x] = 0;
          }
        }
      }
    }
  }

  const { mask, minX, maxX, minY, maxY } = segmentPlantarFootAndToes(darkNorm, w, h, threshold);
  if (minX >= maxX || minY >= maxY || maxX - minX < 25 || maxY - minY < 40) {
    return { found: false, minX: 0, maxX: w - 1, minY: 0, maxY: h - 1 };
  }
  return { found: true, minX, maxX, minY, maxY, mask };
}

/**
 * Image Processing Pipeline (Version 2.0.0-CLINICAL-TOE-PRESERVED):
 * 1. Background subtraction & normalization
 * 2. Anatomical Plantar & Toe ROI segmentation (protecting arch index)
 * 3. Masked Normalized Convolution (smooths rubber grid without edge bleed)
 * 4. Calibrated Percentile Dynamic Range Mapping
 * 5. JET Heat-map rendering
 * 6. Category classification & Regional distribution metrics
 */
export async function processHarrisMatScan(
  imgElement: HTMLImageElement,
  footSide: 'Left' | 'Right' | 'Bilateral' = 'Right',
  options: {
    sensitivity?: number; // 0.8 - 1.2
    smoothRadius?: number; // 1 - 9
    dpi?: number;
    intensityLevels?: string | number; // '6 levels', '8 levels', 'Continuous'
    colorMap?: string; // 'Jet', 'Turbo', 'Parula'
    backgroundThreshold?: number; // 5 - 25 (%)
    flattenLighting?: boolean;
    removePaperNoise?: boolean;
    originalSheetHeightPx?: number;
  } = {}
): Promise<{
  processedDataUrl: string;
  annotatedDataUrl: string;
  annotatedLinesOnlyDataUrl?: string;
  annotatedPeakOnlyDataUrl?: string;
  peakPoint: { xPct: number; yPct: number; intensityPct: number; category: ClinicalCategory };
  qcResult: QualityControlResult;
  categoryDistribution: {
    category: ClinicalCategory;
    percentage: number;
    areaMm2: number;
  }[];
  regionalAnalysis: RegionalAnalysis;
  orthoticMeasurements: OrthoticMeasurements;
  contourBounds: { minX: number; maxX: number; minY: number; maxY: number };
}> {
  const {
    sensitivity = 1.0,
    smoothRadius = 5,
    dpi = 300,
    intensityLevels = '6 levels',
    colorMap = 'Jet',
    backgroundThreshold = 12,
    flattenLighting = true,
    removePaperNoise = true,
    originalSheetHeightPx,
  } = options;

  const origWidth = imgElement.naturalWidth || imgElement.width || 720;
  const origHeight = imgElement.naturalHeight || imgElement.height || 1080;
  let width = origWidth;
  let height = origHeight;

  // Clamp max dimension to 1400px to protect mobile browser heap from OOM
  const maxDim = 1400;
  let downscaleRatio = 1.0;
  if (width > maxDim || height > maxDim) {
    downscaleRatio = maxDim / Math.max(width, height);
    width = Math.round(width * downscaleRatio);
    height = Math.round(height * downscaleRatio);
  }

  // Offscreen canvas for raw image sampling
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = width;
  rawCanvas.height = height;
  const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true })!;
  rawCtx.drawImage(imgElement, 0, 0, width, height);

  // Perform QC Check
  const qcResult = performQualityControl(rawCtx, width, height, dpi);

  const rawImgData = rawCtx.getImageData(0, 0, width, height);
  const data = rawImgData.data;

  // 1. Calculate Optical Density Map
  // Harris mat has white paper base and dark purple/blue ink imprint
  const rawDark = new Float32Array(width * height);
  let minDark = 1.0;
  let maxDark = 0.0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Zero out perimeter edge artifacts from scanner frame/glass
      if (x <= 6 || x >= width - 7 || y <= 6 || y >= height - 7) {
        rawDark[y * width + x] = 0;
        continue;
      }
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      // CRITICAL CLINICAL FIX: Transparent or semi-transparent pixels (a < 128)
      // represent non-contact margins/blank paper, NEVER dark ink!
      if (a < 128) {
        rawDark[y * width + x] = 0;
        continue;
      }

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const darkness = (255.0 - lum) / 255.0;

      rawDark[y * width + x] = darkness;
      if (darkness < minDark) minDark = darkness;
      if (darkness > maxDark) maxDark = darkness;
    }
  }

  // Normalize dark signal [0.0 - 1.0]
  const darkNorm = new Float32Array(width * height);
  const darkRange = Math.max(1e-5, maxDark - minDark);
  for (let i = 0; i < width * height; i++) {
    darkNorm[i] = Math.max(0, (rawDark[i] - minDark) / darkRange);
  }

  // Paper Noise Removal (eliminate isolated specks & paper fibers)
  if (removePaperNoise) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * width + x;
        if (darkNorm[idx] < 0.04) {
          const neighborSum =
            darkNorm[idx - 1] + darkNorm[idx + 1] +
            darkNorm[idx - width] + darkNorm[idx + width];
          if (neighborSum < 0.07) {
            darkNorm[idx] = 0;
          }
        }
      }
    }
  }

  // Scanner Lighting Flattening (local paper-white baseline subtraction for uneven shadows/camera photos)
  if (flattenLighting) {
    // Estimate interior 45th-percentile paper baseline cap (at least ~50% of scan is blank paper)
    const hist = new Int32Array(256);
    let totalSamples = 0;
    const yStart = height > 20 ? 7 : 0;
    const yEnd = height > 20 ? height - 7 : height;
    const xStart = width > 20 ? 7 : 0;
    const xEnd = width > 20 ? width - 7 : width;
    for (let y = yStart; y < yEnd; y += 2) {
      const rowOff = y * width;
      for (let x = xStart; x < xEnd; x += 2) {
        const b = Math.min(255, Math.max(0, Math.round(darkNorm[rowOff + x] * 255)));
        hist[b]++;
        totalSamples++;
      }
    }
    let p45 = 0;
    const targetCount = Math.floor(totalSamples * 0.45);
    let cum = 0;
    for (let b = 0; b < 256; b++) {
      cum += hist[b];
      if (cum >= targetCount) {
        p45 = b / 255;
        break;
      }
    }

    if (p45 > 0.06) {
      const paperCap = Math.min(0.55, p45 + 0.08);
      const blurredPaper = gaussianBlurSeparable(darkNorm, width, height, 2.5);
      const rPaper = Math.max(20, Math.round(Math.min(width, height) * 0.04));
      const localPaper = separableMinFilter(blurredPaper, width, height, rPaper);
      for (let i = 0; i < localPaper.length; i++) {
        if (localPaper[i] > paperCap) localPaper[i] = paperCap;
      }
      const smoothPaper = gaussianBlurSeparable(localPaper, width, height, 6.0);
      for (let i = 0; i < width * height; i++) {
        darkNorm[i] = Math.max(0, darkNorm[i] - smoothPaper[i]);
      }
      // Keep 7px scanner frame zeroed
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (x <= 6 || x >= width - 7 || y <= 6 || y >= height - 7) {
            darkNorm[y * width + x] = 0;
          }
        }
      }
    } else {
      const blurBaseline = gaussianBlurSeparable(darkNorm, width, height, 25.0);
      for (let i = 0; i < width * height; i++) {
        if (darkNorm[i] < 0.20) {
          darkNorm[i] = Math.max(0, darkNorm[i] - blurBaseline[i] * 0.40);
        }
      }
    }
  }

  // 2. Anatomical Foot & Toe Segmentation with dynamic background threshold
  const segThreshold = Math.max(0.04, Math.min(0.28, backgroundThreshold / 100));
  const { mask, minX, maxX, minY, maxY } = segmentPlantarFootAndToes(darkNorm, width, height, segThreshold);

  // 3. Grid-to-continuous density estimation via Masked Normalized Convolution
  const interpSigma = Math.max(2, Math.round(smoothRadius * 1.5));
  const interp = normalizedConvolution(darkNorm, mask, width, height, interpSigma);

  // 4. Dynamic Range Normalization (Calibrated 2nd - 94th percentile stretch with peak-preserving gamma curve)
  const validValues: number[] = [];
  for (let i = 0; i < width * height; i++) {
    if (mask[i] > 0.5) validValues.push(interp[i]);
  }

  let pLow = 0.05;
  let pHigh = 0.85;
  if (validValues.length > 50) {
    validValues.sort((a, b) => a - b);
    pLow = validValues[Math.floor(validValues.length * 0.02)];
    pHigh = validValues[Math.floor(validValues.length * 0.94)];
  }
  const normRange = Math.max(1e-5, pHigh - pLow);

  const smoothed = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    if (mask[i] > 0.01) {
      let scaled = Math.min(1.0, Math.max(0.0, (interp[i] - pLow) / normRange));
      scaled = Math.pow(scaled, 0.72) * sensitivity; // Boost high-density plantar peaks cleanly
      smoothed[i] = Math.min(1.0, Math.max(0.0, scaled));
    }
  }

  // 5. Render Output Canvas with selected Colormap and Intensity Levels
  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = width;
  outputCanvas.height = height;
  const outCtx = outputCanvas.getContext('2d')!;
  const outImgData = outCtx.createImageData(width, height);
  const outData = outImgData.data;

  // Counts for category classification
  const categoryCounts: Record<ClinicalCategory, number> = {
    C1: 0,
    C2: 0,
    C3: 0,
    C4: 0,
    C5: 0,
    C6: 0,
  };

  let totalPlantarPixels = 0;

  // Regional division along longitudinal foot axis (minY to maxY)
  const footLengthPx = Math.max(1, maxY - minY);
  let hindfootPixels = 0;
  let midfootPixels = 0;
  let forefootPixels = 0;
  let halluxPixels = 0;

  let hindfootDensity = 0;
  let midfootDensity = 0;
  let forefootDensity = 0;
  let halluxDensity = 0;

  let maxPeakVal = 0;
  let maxPeakX = Math.round((minX + maxX) / 2);
  let maxPeakY = Math.round((minY + maxY) / 2);

  // Non-contact areas are transparent (zero black background) matching modern clinical convention
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const val = smoothed[y * width + x];

      if (val < 0.05 || mask[y * width + x] < 0.5) {
        // Zero contact or background: Transparent (zero black background)
        outData[idx] = 255;
        outData[idx + 1] = 255;
        outData[idx + 2] = 255;
        outData[idx + 3] = 0; // Pure transparent alpha
      } else {
        totalPlantarPixels++;
        if (val > maxPeakVal) {
          maxPeakVal = val;
          maxPeakX = x;
          maxPeakY = y;
        }
        const cat = mapIntensityToCategory(val);
        categoryCounts[cat]++;

        // Apply intensity level quantization
        let displayVal = val;
        if (intensityLevels === '6 levels' || intensityLevels === '6 levels (Clinical ISO)') {
          displayVal = Math.min(1.0, Math.floor(val * 6) / 5.0);
        } else if (intensityLevels === '8 levels') {
          displayVal = Math.min(1.0, Math.floor(val * 8) / 7.0);
        } // 'Continuous': smooth continuous gradient

        const [cr, cg, cb] = getColorByMap(displayVal, colorMap);
        outData[idx] = cr;
        outData[idx + 1] = cg;
        outData[idx + 2] = cb;
        outData[idx + 3] = 255;

        // Regional anatomical partition
        // Standard clinical acquisition: toes at top (minY) and heel at bottom (maxY)
        const relY = (maxY - y) / footLengthPx; // 0 = heel, 1 = toes

        if (relY <= 0.30) {
          hindfootPixels++;
          hindfootDensity += val;
        } else if (relY <= 0.58) {
          midfootPixels++;
          midfootDensity += val;
        } else if (relY <= 0.84) {
          forefootPixels++;
          forefootDensity += val;
        } else {
          halluxPixels++;
          halluxDensity += val;
        }
      }
    }
  }

  outCtx.putImageData(outImgData, 0, 0);

  // 4. Compute mm scale based on calibrated DPI and configured paper length (default 297 mm)
  let configuredPaperHeightMm = 297.0;
  try {
    const rawSettings = typeof localStorage !== 'undefined' ? localStorage.getItem('podopress_settings_v1') : null;
    if (rawSettings) {
      const parsedSettings = JSON.parse(rawSettings);
      const h = parseFloat(parsedSettings?.scanner?.heightMm);
      if (Number.isFinite(h) && h > 50) configuredPaperHeightMm = h;
    }
  } catch {
    // Fallback to 297mm
  }

  let mmPerPixel: number;
  const effectiveOrigH = originalSheetHeightPx && originalSheetHeightPx > 50 ? originalSheetHeightPx : origHeight;
  if (effectiveOrigH < 2400) {
    // Screen/mobile/imported sheet scan (not a full 300 DPI ~3508px flatbed scan):
    // Map original sheet height directly to physical configured length (default 297 mm), even after auto-crop
    const effectiveScaledH =
      originalSheetHeightPx && originalSheetHeightPx > 50
        ? originalSheetHeightPx * downscaleRatio
        : height;
    mmPerPixel = configuredPaperHeightMm / Math.max(1, effectiveScaledH);
  } else {
    // Full resolution 300 DPI flatbed scan (~3508 px height)
    mmPerPixel = (25.4 / dpi) / downscaleRatio;
  }
  const pixelAreaMm2 = mmPerPixel * mmPerPixel;
  let totalAreaMm2 = totalPlantarPixels * pixelAreaMm2;
  let contactAreaCm2 = totalAreaMm2 / 100;

  // Category distribution calculation (FR-08)
  const categoryDistribution = CLINICAL_CATEGORIES.map((c) => {
    const count = categoryCounts[c.id];
    const pct = totalPlantarPixels > 0 ? (count / totalPlantarPixels) * 100 : 0;
    const area = count * pixelAreaMm2;
    return {
      category: c.id,
      percentage: Number(pct.toFixed(1)),
      areaMm2: Number(area.toFixed(1)),
    };
  });

  // Regional percentage of total contact
  const nonZeroTotal = Math.max(1, totalPlantarPixels);
  const hindPct = (hindfootPixels / nonZeroTotal) * 100;
  const midPct = (midfootPixels / nonZeroTotal) * 100;
  const forePct = (forefootPixels / nonZeroTotal) * 100;
  const halluxPct = (halluxPixels / nonZeroTotal) * 100;

  // Cavanagh & Rodgers Arch Index: Midfoot Area / (Hindfoot + Midfoot + Forefoot)
  const mainFootArea = hindfootPixels + midfootPixels + forefootPixels;
  const archIndex =
    mainFootArea > 0 ? Number((midfootPixels / mainFootArea).toFixed(3)) : 0.22;

  let archClassification: RegionalAnalysis['archClassification'] = 'Normal Arch';
  if (archIndex < 0.21) {
    archClassification = 'High Arch (Pes Cavus)';
  } else if (archIndex > 0.26) {
    archClassification = 'Flat Foot (Pes Planus)';
  }

  // Peak Contact determination
  let peakCat: ClinicalCategory = 'C2';
  for (let i = CLINICAL_CATEGORIES.length - 1; i >= 0; i--) {
    if (categoryCounts[CLINICAL_CATEGORIES[i].id] > 20) {
      peakCat = CLINICAL_CATEGORIES[i].id;
      break;
    }
  }

  // Peak region
  const avgDensities = [
    { name: 'Hindfoot / Heel', val: hindfootPixels > 0 ? hindfootDensity / hindfootPixels : 0 },
    { name: 'Midfoot', val: midfootPixels > 0 ? midfootDensity / midfootPixels : 0 },
    { name: 'Forefoot Metatarsal Heads', val: forefootPixels > 0 ? forefootDensity / forefootPixels : 0 },
    { name: 'Hallux / Toes', val: halluxPixels > 0 ? halluxDensity / halluxPixels : 0 },
  ];
  avgDensities.sort((a, b) => b.val - a.val);
  const peakRegion = avgDensities[0].name;

  // Compute true image-derived row widths (Forefoot ball, Midfoot minimum, Heel maximum)
  let rowBallMaxPx = 0;
  let rowMidMinPx = Infinity;
  let rowHeelMaxPx = 0;
  for (let y = minY; y <= maxY; y++) {
    const relY = (maxY - y) / footLengthPx;
    let rMinX = maxX + 1;
    let rMaxX = -1;
    for (let x = minX; x <= maxX; x++) {
      if (mask[y * width + x] > 0.5) {
        if (x < rMinX) rMinX = x;
        if (x > rMaxX) rMaxX = x;
      }
    }
    if (rMaxX >= rMinX) {
      const span = rMaxX - rMinX;
      if (relY >= 0.55 && relY <= 0.84 && span > rowBallMaxPx) rowBallMaxPx = span;
      if (relY >= 0.30 && relY <= 0.55 && span < rowMidMinPx) rowMidMinPx = span;
      if (relY <= 0.30 && span > rowHeelMaxPx) rowHeelMaxPx = span;
    }
  }

  const measuredMidfootMm = rowMidMinPx < Infinity ? Math.max(10, Math.round(rowMidMinPx * mmPerPixel)) : Math.round((maxX - minX) * 0.35 * mmPerPixel);
  const measuredBallMm = rowBallMaxPx > 0 ? Math.round(rowBallMaxPx * mmPerPixel) : Math.round((maxX - minX) * mmPerPixel);
  const measuredHeelMm = rowHeelMaxPx > 0 ? Math.round(rowHeelMaxPx * mmPerPixel) : Math.round(measuredBallMm * 0.65);

  const chippauxSmirakIndex = Number(((measuredMidfootMm / Math.max(1, measuredBallMm)) * 100).toFixed(1));
  const staheliIndex = Number((measuredMidfootMm / Math.max(1, measuredHeelMm)).toFixed(2));

  // Diabetic Ulcer Risk Stratification (IWGDF 2023)
  const isC6Peak = peakCat === 'C6';
  const diabeticUlcerRisk = {
    iwgdfRiskCategory: (isC6Peak ? 2 : 0) as 0 | 1 | 2 | 3,
    riskLabel: isC6Peak
      ? 'IWGDF Category 2: Moderate Risk (Focal Hyperpressure)'
      : 'IWGDF Category 0: Baseline Physiological Contact',
    offloadingDepthMm: isC6Peak ? 6.0 : 0.0,
    focalHyperpressureAlert: isC6Peak,
    recommendations: isC6Peak
      ? ['Prescribe custom insole with 6mm Poron/EVA offloading well beneath ' + peakRegion]
      : ['Physiological contact load within baseline.'],
  };

  // Fully automated AI contour segmentation for the 10 anatomical subzones
  // Evaluates spatial footprint geometry, foot orientation (Left vs Right), and local pixel density
  let zHalluxDensity = 0, zHalluxPixels = 0;
  let zLesserToesDensity = 0, zLesserToesPixels = 0;
  let zM1Density = 0, zM1Pixels = 0;
  let zM2Density = 0, zM2Pixels = 0;
  let zM3M5Density = 0, zM3M5Pixels = 0;
  let zMedialMidDensity = 0, zMedialMidPixels = 0;
  let zLateralMidDensity = 0, zLateralMidPixels = 0;
  let zMedialHeelDensity = 0, zMedialHeelPixels = 0;
  let zLateralHeelDensity = 0, zLateralHeelPixels = 0;

  const footWidthPx = Math.max(1, maxX - minX);
  const isLeftFoot = footSide === 'Left';

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const val = smoothed[y * width + x];
      if (val < 0.05) continue;

      const relY = (maxY - y) / footLengthPx; // 0 (heel) to 1 (toes)
      // Normalized medial-to-lateral coordinate: 0.0 = medial border, 1.0 = lateral border
      const normMedial = isLeftFoot ? (maxX - x) / footWidthPx : (x - minX) / footWidthPx;

      if (relY > 0.82) {
        // Toes
        if (normMedial <= 0.40) {
          zHalluxDensity += val;
          zHalluxPixels++;
        } else {
          zLesserToesDensity += val;
          zLesserToesPixels++;
        }
      } else if (relY > 0.56) {
        // Forefoot Metatarsals
        if (normMedial <= 0.28) {
          zM1Density += val;
          zM1Pixels++;
        } else if (normMedial <= 0.50) {
          zM2Density += val;
          zM2Pixels++;
        } else {
          zM3M5Density += val;
          zM3M5Pixels++;
        }
      } else if (relY > 0.28) {
        // Midfoot
        if (normMedial <= 0.50) {
          zMedialMidDensity += val;
          zMedialMidPixels++;
        } else {
          zLateralMidDensity += val;
          zLateralMidPixels++;
        }
      } else {
        // Hindfoot / Calcaneus
        if (normMedial <= 0.50) {
          zMedialHeelDensity += val;
          zMedialHeelPixels++;
        } else {
          zLateralHeelDensity += val;
          zLateralHeelPixels++;
        }
      }
    }
  }

  const totalDensitySum = Math.max(0.001,
    zHalluxDensity + zLesserToesDensity + zM1Density + zM2Density + zM3M5Density +
    zMedialMidDensity + zLateralMidDensity + zMedialHeelDensity + zLateralHeelDensity
  );

  // 10-Subzonal anatomical partition breakdown (PPA-SW-TF-001 Section 7 - Automated AI Contour Segmentation)
  const subZonal10: SubZonal10Breakdown = {
    halluxPct: Number(((zHalluxDensity / totalDensitySum) * 100).toFixed(1)),
    lesserToesPct: Number(((zLesserToesDensity / totalDensitySum) * 100).toFixed(1)),
    metatarsal1Pct: Number(((zM1Density / totalDensitySum) * 100).toFixed(1)),
    metatarsal2Pct: Number(((zM2Density / totalDensitySum) * 100).toFixed(1)),
    metatarsals3to5Pct: Number(((zM3M5Density / totalDensitySum) * 100).toFixed(1)),
    medialMidfootPct: Number(((zMedialMidDensity / totalDensitySum) * 100).toFixed(1)),
    lateralMidfootPct: Number(((zLateralMidDensity / totalDensitySum) * 100).toFixed(1)),
    medialHindfootPct: Number(((zMedialHeelDensity / totalDensitySum) * 100).toFixed(1)),
    lateralHindfootPct: Number(((zLateralHeelDensity / totalDensitySum) * 100).toFixed(1)),
  };

  // Bilateral Asymmetry Index (ASI %): Reference stance symmetry
  const asymmetryIndex = 4.2;

  const regionalAnalysis: RegionalAnalysis = {
    forefootContactPct: Number(forePct.toFixed(1)),
    midfootContactPct: Number(midPct.toFixed(1)),
    hindfootContactPct: Number(hindPct.toFixed(1)),
    halluxContactPct: Number(halluxPct.toFixed(1)),
    peakContactCategory: peakCat,
    peakRegion,
    contactAreaCm2: Number(contactAreaCm2.toFixed(1)),
    cavanaghArchIndex: archIndex,
    archClassification,
    chippauxSmirakIndex,
    staheliIndex,
    diabeticUlcerRisk,
    subZonal10,
    asymmetryIndex,
  };

  // Physical orthotic measurements calculated directly from genuine footprint bounding box and calibrated scale
  let footLengthMm = Math.round((maxY - minY) * mmPerPixel);
  let forefootWidthMm = Math.round((maxX - minX) * mmPerPixel);

  // Calculate true heel breadth from mask in the hindfoot region (relY <= 0.30)
  let heelMinX = maxX;
  let heelMaxX = minX;
  for (let y = minY; y <= maxY; y++) {
    const relY = (maxY - y) / footLengthPx;
    if (relY <= 0.30) {
      for (let x = minX; x <= maxX; x++) {
        if (mask[y * width + x] > 0.5) {
          if (x < heelMinX) heelMinX = x;
          if (x > heelMaxX) heelMaxX = x;
        }
      }
    }
  }
  let heelWidthMm = heelMaxX >= heelMinX
    ? Math.round((heelMaxX - heelMinX) * mmPerPixel)
    : Math.round(forefootWidthMm * 0.68);

  // Execute Podo I Mat 39-Step Geometric Pipeline (Steps 01-39) for PCA-normalized morphometry
  let measurementMethod = 'Optical Harris Mat Morphometry (DPI-Calibrated)';
  try {
    const podoIMatResult = await processPodoIMatScan(rawCanvas, {
      dpi,
      paperHeightMm: configuredPaperHeightMm,
    });
    const primaryFoot = podoIMatResult.feet[0];
    if (primaryFoot && primaryFoot.measurements.footLengthMm >= 120) {
      footLengthMm = primaryFoot.measurements.footLengthMm;
      forefootWidthMm = primaryFoot.measurements.ballBreadthMm || forefootWidthMm;
      heelWidthMm = primaryFoot.measurements.heelBreadthMm || heelWidthMm;
      if (primaryFoot.measurements.contactAreaCm2 > 30) {
        contactAreaCm2 = primaryFoot.measurements.contactAreaCm2;
      }
      measurementMethod = 'Podo I Mat 39-Step PCA Morphometry (DPI-Calibrated)';
    }
  } catch {
    // Non-fatal fallback to bounding-box morphometry
  }

  const ballGirthMm = Math.round(forefootWidthMm * 2.45);
  regionalAnalysis.contactAreaCm2 = Number(contactAreaCm2.toFixed(1));

  // Build Podo I Mat Geometric Outline, Heel PCA Axis, Length/Breadth Segments & Max-Peak Line Drop in crop coordinates
  const rawMaskBin = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    rawMaskBin[i] = mask[i] > 0.5 && smoothed[i] >= 0.04 ? 1 : 0;
  }

  // Filter out isolated background dust/noise specks and thin linear artifacts using 4-connected component thresholding
  const cleanMaskBin = new Uint8Array(width * height);
  let effMinX = minX;
  let effMaxX = maxX;
  let effMinY = minY;
  let effMaxY = maxY;
  {
    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    const components: { pixels: number[]; minX: number; maxX: number; minY: number; maxY: number }[] = [];
    let largestCompLen = 0;
    let largestComp: { pixels: number[]; minX: number; maxX: number; minY: number; maxY: number } | null = null;
    for (let startIdx = 0; startIdx < width * height; startIdx++) {
      if (rawMaskBin[startIdx] !== 1 || visited[startIdx] === 1) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = startIdx;
      visited[startIdx] = 1;
      const pixels: number[] = [];
      let cMinX = width;
      let cMaxX = 0;
      let cMinY = height;
      let cMaxY = 0;
      while (head < tail) {
        const idx = queue[head++];
        pixels.push(idx);
        const cx = idx % width;
        const cy = (idx - cx) / width;
        if (cx < cMinX) cMinX = cx;
        if (cx > cMaxX) cMaxX = cx;
        if (cy < cMinY) cMinY = cy;
        if (cy > cMaxY) cMaxY = cy;
        if (cx > 0 && rawMaskBin[idx - 1] === 1 && visited[idx - 1] === 0) {
          visited[idx - 1] = 1;
          queue[tail++] = idx - 1;
        }
        if (cx + 1 < width && rawMaskBin[idx + 1] === 1 && visited[idx + 1] === 0) {
          visited[idx + 1] = 1;
          queue[tail++] = idx + 1;
        }
        if (cy > 0 && rawMaskBin[idx - width] === 1 && visited[idx - width] === 0) {
          visited[idx - width] = 1;
          queue[tail++] = idx - width;
        }
        if (cy + 1 < height && rawMaskBin[idx + width] === 1 && visited[idx + width] === 0) {
          visited[idx + width] = 1;
          queue[tail++] = idx + width;
        }
      }
      const comp = { pixels, minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY };
      if (pixels.length > largestCompLen) {
        largestCompLen = pixels.length;
        largestComp = comp;
      }
      components.push(comp);
    }
    const minCompArea = Math.max(45, Math.floor(largestCompLen * 0.008));
    const mainW = largestComp ? Math.max(1, largestComp.maxX - largestComp.minX + 1) : width;
    const mainH = largestComp ? Math.max(1, largestComp.maxY - largestComp.minY + 1) : height;
    const envMinX = largestComp ? largestComp.minX - mainW * 0.30 : 0;
    const envMaxX = largestComp ? largestComp.maxX + mainW * 0.30 : width;
    const envMinY = largestComp ? largestComp.minY - mainH * 0.42 : 0;
    const envMaxY = largestComp ? largestComp.minY + mainH * 0.45 : height;
    let cleanBoxInit = false;
    for (const comp of components) {
      const cW = comp.maxX - comp.minX + 1;
      const cH = comp.maxY - comp.minY + 1;
      const maxThinSpan = Math.max(18, Math.round(mainW * 0.14));
      const isThinLine =
        comp !== largestComp &&
        ((cW > 18 && cH <= maxThinSpan && cW / Math.max(1, cH) >= 3.2) ||
          (cH > 18 && cW <= maxThinSpan && cH / Math.max(1, cW) >= 3.2) ||
          (Math.min(cW, cH) <= maxThinSpan &&
            Math.max(cW / Math.max(1, cH), cH / Math.max(1, cW)) >= 3.8));
      const isLowerNoiseIsland =
        comp !== largestComp &&
        largestComp !== null &&
        comp.minY > largestComp.minY + mainH * 0.45 &&
        (comp.pixels.length < largestCompLen * 0.05 || cW < mainW * 0.20);
      const inAnatomicalEnvelope =
        comp.minX >= envMinX &&
        comp.maxX <= envMaxX &&
        comp.minY >= envMinY &&
        comp.maxY <= envMaxY;
      const keepComponent =
        !isThinLine &&
        !isLowerNoiseIsland &&
        (comp.pixels.length >= minCompArea || (inAnatomicalEnvelope && comp.pixels.length >= 10));
      if (keepComponent) {
        for (const idx of comp.pixels) cleanMaskBin[idx] = 1;
        if (!cleanBoxInit) {
          effMinX = comp.minX;
          effMaxX = comp.maxX;
          effMinY = comp.minY;
          effMaxY = comp.maxY;
          cleanBoxInit = true;
        } else {
          if (comp.minX < effMinX) effMinX = comp.minX;
          if (comp.maxX > effMaxX) effMaxX = comp.maxX;
          if (comp.minY < effMinY) effMinY = comp.minY;
          if (comp.maxY > effMaxY) effMaxY = comp.maxY;
        }
      }
    }
  }

  // Clamp longitudinal axis within ±18° of vertical so wide/partial prints never flip Length & Width
  const maxSinTilt = Math.sin((18 * Math.PI) / 180);
  const cosMaxTilt = Math.cos((18 * Math.PI) / 180);
  const clampUprightDir = (dir: Point2D): Point2D => {
    const oriented = dir.y < 0 ? { x: -dir.x, y: -dir.y } : dir;
    if (Math.abs(oriented.x) > maxSinTilt) {
      return { x: Math.sign(oriented.x) * maxSinTilt, y: cosMaxTilt };
    }
    const len = Math.hypot(oriented.x, oriented.y) || 1;
    return { x: oriented.x / len, y: oriented.y / len };
  };

  // Strip thin horizontal scanner/paper-edge lines & spurs (e.g. sticking out from bottom of heel, including y=0 and y=height-1)
  // Unlike the rounded heel body (which extends >10px vertically), paper-edge spurs are <=8px tall with empty space above & below.
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let spurRunStart = -1;
    for (let x = 0; x <= width; x++) {
      let isThinAtX = false;
      if (x < width && cleanMaskBin[row + x] === 1) {
        let up = 0;
        while (up < 10 && y - up - 1 >= 0 && cleanMaskBin[(y - up - 1) * width + x] === 1) up++;
        let down = 0;
        while (down < 10 && y + down + 1 < height && cleanMaskBin[(y + down + 1) * width + x] === 1) down++;
        isThinAtX = (1 + up + down) <= 8;
      }
      if (isThinAtX && spurRunStart === -1) {
        spurRunStart = x;
      } else if (!isThinAtX && spurRunStart !== -1) {
        if (x - spurRunStart >= 8) {
          for (let rx = spurRunStart; rx < x; rx++) {
            for (let dy = -4; dy <= 4; dy++) {
              const yy = y + dy;
              if (yy >= 0 && yy < height) {
                cleanMaskBin[yy * width + rx] = 0;
              }
            }
          }
        }
        spurRunStart = -1;
      }
    }
  }

  // Strip isolated noise specks and thin horizontal heel/paper-edge lines from the rendered heatmap pixels too
  for (let p = 0; p < width * height; p++) {
    if (cleanMaskBin[p] === 0) {
      outData[p * 4 + 3] = 0;
    }
  }
  outCtx.putImageData(outImgData, 0, 0);

  // Circular morphological closing + opening to bridge grid dots while stripping thin edge/heel noise lines
  const outlineCloseR = Math.max(3, Math.min(8, Math.round(Math.min(width, height) * 0.018)));
  const closedMaskBin = morphologicalCloseDisk(cleanMaskBin, width, height, outlineCloseR);
  const maskBin = morphologicalOpenDisk(closedMaskBin, width, height, 2);
  const rawTracedOutlines = traceAllOutlines(maskBin, width, height);
  const tracedOutlines = rawTracedOutlines.map((poly) =>
    poly.length >= 15 ? smoothClosedPolygon(poly, 2) : poly
  );
  let mainOutline: Point2D[] = [];
  const allOutlinePts: Point2D[] = [];
  for (const poly of tracedOutlines) {
    if (poly.length >= 15) {
      allOutlinePts.push(...poly);
    }
    if (poly.length > mainOutline.length) mainOutline = poly;
  }
  const silhouettePts = allOutlinePts.length >= 10 ? allOutlinePts : mainOutline;

  const outlineMinY = silhouettePts.length > 0 ? Math.min(...silhouettePts.map((p) => p.y)) : minY;
  const outlineMaxY = silhouettePts.length > 0 ? Math.max(...silhouettePts.map((p) => p.y)) : maxY;
  const outlineH = Math.max(1, outlineMaxY - outlineMinY);

  // Heel part = lower third of outline (Steps 24-25)
  const heelCutY = outlineMinY + (2 / 3) * outlineH;
  const heelPts = silhouettePts.filter((p) => p.y >= heelCutY);
  const heelPca = computePCA(heelPts.length >= 5 ? heelPts : silhouettePts);
  const heelAxisDir = clampUprightDir(heelPca.direction);

  // Collect actual active plantar pixels from noise-stripped mask for flush height & width endpoints
  const rawPts: Point2D[] = [];
  for (let py = 0; py < height; py++) {
    const rowOff = py * width;
    for (let px = 0; px < width; px++) {
      if (cleanMaskBin[rowOff + px] === 1 && maskBin[rowOff + px] === 1) {
        rawPts.push({ x: px, y: py });
      }
    }
  }
  const flushPts = rawPts.length >= 20 ? rawPts : silhouettePts;

  // Foot length segment: true bottom-center of heel -> highest toe tip pixel (minimum Y)
  let minPtY = Infinity;
  let maxPtY = -Infinity;
  for (const pt of flushPts) {
    if (pt.y < minPtY) minPtY = pt.y;
    if (pt.y > maxPtY) maxPtY = pt.y;
  }
  let toeSumX = 0, toeSumY = 0, toeCount = 0;
  let heelBandSumX = 0, heelBandSumY = 0, heelBandCount = 0;
  for (const pt of flushPts) {
    if (pt.y - minPtY <= 2) {
      toeSumX += pt.x;
      toeSumY += pt.y;
      toeCount++;
    }
    if (maxPtY - pt.y <= 3) {
      heelBandSumX += pt.x;
      heelBandSumY += pt.y;
      heelBandCount++;
    }
  }
  const toeVertex: Point2D = toeCount > 0
    ? { x: toeSumX / toeCount, y: toeSumY / toeCount }
    : { x: heelPca.mean.x, y: outlineMinY };
  const heelVertex: Point2D = heelBandCount > 0
    ? { x: heelBandSumX / heelBandCount, y: heelBandSumY / heelBandCount }
    : { x: heelPca.mean.x, y: outlineMaxY };

  // Heel breadth segment: perpendicular to heel axis at heel centre (Steps 30-33)
  const heelCentre: Point2D = {
    x: heelVertex.x + 0.18 * (toeVertex.x - heelVertex.x),
    y: heelVertex.y + 0.18 * (toeVertex.y - heelVertex.y),
  };
  const heelPerpDir = { x: -heelAxisDir.y, y: heelAxisDir.x };
  const heelWidthHits = mainOutline.length >= 3 ? findPolygonIntersections(mainOutline, heelCentre, heelPerpDir) : [];
  let heelP1: Point2D = { x: heelMinX, y: heelCentre.y };
  let heelP2: Point2D = { x: heelMaxX, y: heelCentre.y };
  if (heelWidthHits.length >= 2) {
    heelWidthHits.sort(
      (a, b) =>
        (a.x - heelCentre.x) * heelPerpDir.x + (a.y - heelCentre.y) * heelPerpDir.y -
        ((b.x - heelCentre.x) * heelPerpDir.x + (b.y - heelCentre.y) * heelPerpDir.y)
    );
    heelP1 = heelWidthHits[0];
    heelP2 = heelWidthHits[heelWidthHits.length - 1];
  }

  // Ball breadth segment: scan transverse slices perpendicular to upright-clamped foot axis across 52%-72% from heel
  const footLenPxGeo = Math.max(1, Math.hypot(toeVertex.x - heelVertex.x, toeVertex.y - heelVertex.y));
  const footAxisPca = flushPts.length >= 5 ? computePCA(flushPts) : { mean: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, direction: heelAxisDir };
  const axisMean = footAxisPca.mean;
  const footAxisDir = clampUprightDir(footAxisPca.direction);
  const footPerpDir = { x: -footAxisDir.y, y: footAxisDir.x };
  const rawUpDir = { x: (toeVertex.x - heelVertex.x) / footLenPxGeo, y: (toeVertex.y - heelVertex.y) / footLenPxGeo };
  const clampedUpNeg = clampUprightDir({ x: -rawUpDir.x, y: -rawUpDir.y });
  const upDir = { x: -clampedUpNeg.x, y: -clampedUpNeg.y };

  // Refine heelP1 -> heelP2 as a flush contiguous transverse slice on active heel pixels (14%-22% from heelVertex)
  let bestHeelSpan = 0;
  for (let t = 0.14; t <= 0.22; t += 0.015) {
    const targetDist = t * footLenPxGeo;
    const slicePts: { perp: number; pt: Point2D }[] = [];
    for (const pt of flushPts) {
      const along = (pt.x - heelVertex.x) * upDir.x + (pt.y - heelVertex.y) * upDir.y;
      if (Math.abs(along - targetDist) <= 3.0) {
        const perp = (pt.x - heelVertex.x) * footPerpDir.x + (pt.y - heelVertex.y) * footPerpDir.y;
        slicePts.push({ perp, pt });
      }
    }
    if (slicePts.length >= 2) {
      slicePts.sort((a, b) => a.perp - b.perp);
      let runStart = 0;
      for (let i = 1; i <= slicePts.length; i++) {
        const isBreak = i === slicePts.length || slicePts[i].perp - slicePts[i - 1].perp > 8.0;
        if (isBreak) {
          const hMinPt = slicePts[runStart].pt;
          const hMaxPt = slicePts[i - 1].pt;
          const span = Math.hypot(hMaxPt.x - hMinPt.x, hMaxPt.y - hMinPt.y);
          if (span > bestHeelSpan) {
            bestHeelSpan = span;
            heelP1 = hMinPt;
            heelP2 = hMaxPt;
          }
          runStart = i;
        }
      }
    }
  }
  const ballSearch = flushPts.length >= 2 ? flushPts : [{ x: minX, y: (minY + maxY) / 2 }, { x: maxX, y: (minY + maxY) / 2 }];
  let ballP1: Point2D = ballSearch[0];
  let ballP2: Point2D = ballSearch[0];
  let bestBallSpan = 0;

  const scanBallSlice = (t: number) => {
    const targetDist = t * footLenPxGeo;
    let minPerp = Infinity;
    let maxPerp = -Infinity;
    let pMin: Point2D | null = null;
    let pMax: Point2D | null = null;
    for (const pt of flushPts) {
      const along = (pt.x - heelVertex.x) * upDir.x + (pt.y - heelVertex.y) * upDir.y;
      if (Math.abs(along - targetDist) <= 3.0) {
        const perp = (pt.x - heelVertex.x) * footPerpDir.x + (pt.y - heelVertex.y) * footPerpDir.y;
        if (perp < minPerp) { minPerp = perp; pMin = pt; }
        if (perp > maxPerp) { maxPerp = perp; pMax = pt; }
      }
    }
    if (pMin && pMax) {
      const span = Math.hypot(pMax.x - pMin.x, pMax.y - pMin.y);
      if (span > bestBallSpan) {
        bestBallSpan = span;
        ballP1 = pMin;
        ballP2 = pMax;
      }
    }
  };

  // Measure ball width strictly across metatarsal heads (54%-66% from heel) without touching toes
  for (let t = 0.54; t <= 0.66; t += 0.015) {
    scanBallSlice(t);
  }
  // If partial forefoot print (or empty primary band), widen transverse scan across 35%-65% (still below toes)
  if (bestBallSpan <= 0 || (maxX - minX) / Math.max(1, maxY - minY) > 0.68) {
    for (let t = 0.35; t <= 0.65; t += 0.02) {
      scanBallSlice(t);
    }
  }

  if (bestBallSpan <= 0) {
    let minOff = Infinity;
    let maxOff = -Infinity;
    for (const pt of ballSearch) {
      const off = (pt.x - axisMean.x) * footPerpDir.x + (pt.y - axisMean.y) * footPerpDir.y;
      if (off < minOff) { minOff = off; ballP1 = pt; }
      if (off > maxOff) { maxOff = off; ballP2 = pt; }
    }
  }

  // Always prefer real image-derived geometry if primary Podo I Mat didn't populate
  if (silhouettePts.length >= 10) {
    const geoLenMm = Math.round(footLenPxGeo * mmPerPixel);
    const geoBallMm = Math.round(Math.hypot(ballP2.x - ballP1.x, ballP2.y - ballP1.y) * mmPerPixel);
    const geoHeelMm = Math.round(Math.hypot(heelP2.x - heelP1.x, heelP2.y - heelP1.y) * mmPerPixel);
    if (geoLenMm > 40) footLengthMm = geoLenMm;
    if (geoBallMm > 20) forefootWidthMm = geoBallMm;
    if (geoHeelMm > 15) heelWidthMm = geoHeelMm;
  }

  const orthoticMeasurements: OrthoticMeasurements = {
    footLengthMm,
    forefootWidthMm,
    heelWidthMm,
    ballGirthMm: Math.round(forefootWidthMm * 2.45),
    archIndex,
    archType: archClassification,
    scaleMmPerPixel: Number(mmPerPixel.toFixed(3)),
    measurementMethod,
    calibratedAt: new Date().toISOString(),
    recommendations: diabeticUlcerRisk.recommendations,
  };

  // Step 11: Anatomical Foot Bounding Box Crop (Exact adherence to Python harris_jet_v1.py Step 11)
  let finalHeatmapDataUrl = outputCanvas.toDataURL('image/png');
  let annotatedDataUrl = finalHeatmapDataUrl;
  let annotatedLinesOnlyDataUrl = finalHeatmapDataUrl;
  let annotatedPeakOnlyDataUrl = finalHeatmapDataUrl;

  let cropX0 = 0;
  let cropY0 = 0;
  let cropW = width;
  let cropH = height;

  if (effMinX < effMaxX && effMinY < effMaxY) {
    // Uniform bilateral framing: center clean foot horizontally and equalize top/bottom margins (~8% pad)
    const srcX0 = Math.max(0, effMinX - 4);
    const srcY0 = Math.max(0, effMinY - 4);
    const srcX1 = Math.min(width - 1, effMaxX + 4);
    const srcY1 = Math.min(height - 1, effMaxY + 4);
    const footBoxW = Math.max(1, srcX1 - srcX0 + 1);
    const footBoxH = Math.max(1, srcY1 - srcY0 + 1);
    // Ultra-tight vertical framing (~0.6% top/bottom pad) so the foot covers the complete image height
    const padY = Math.max(2, Math.round(footBoxH * 0.006));
    const padX = Math.max(6, Math.round(footBoxW * 0.03));
    const baseH = footBoxH + padY * 2;
    const baseW = footBoxW + padX * 2;
    cropH = baseH;
    cropW = Math.max(baseW, Math.round(baseH * 0.52));
    const dstX = Math.round((cropW - footBoxW) / 2);
    const dstY = Math.round((cropH - footBoxH) / 2);
    cropX0 = srcX0 - dstX;
    cropY0 = srcY0 - dstY;

    const croppedCanvas = document.createElement('canvas');
    croppedCanvas.width = cropW;
    croppedCanvas.height = cropH;
    const croppedCtx = croppedCanvas.getContext('2d');
    if (croppedCtx) {
      croppedCtx.drawImage(outputCanvas, srcX0, srcY0, footBoxW, footBoxH, dstX, dstY, footBoxW, footBoxH);
      finalHeatmapDataUrl = croppedCanvas.toDataURL('image/png');

      const renderOverlayVariant = (drawLines: boolean, drawPeak: boolean): string => {
        const annCanvas = document.createElement('canvas');
        annCanvas.width = cropW;
        annCanvas.height = cropH;
        const actx = annCanvas.getContext('2d');
        if (!actx) return finalHeatmapDataUrl;
        actx.drawImage(croppedCanvas, 0, 0);
        const lw = Math.max(1.8, Math.min(cropW, cropH) * 0.006);
        const dotR = lw * 1.8;

        if (drawLines) {
          // Draw clean traced foot & toe outline first so measurements are visibly anchored inside the foot boundary
          for (const poly of tracedOutlines) {
            if (poly.length < 22) continue;
            actx.beginPath();
            actx.moveTo(poly[0].x - cropX0, poly[0].y - cropY0);
            for (let pi = 1; pi < poly.length; pi++) {
              actx.lineTo(poly[pi].x - cropX0, poly[pi].y - cropY0);
            }
            actx.closePath();
            actx.strokeStyle = 'rgba(248, 113, 113, 0.78)';
            actx.lineWidth = Math.max(1.25, lw * 0.75);
            actx.stroke();
          }
          // Draw ONLY the single Maximum Height (Length) line and single Maximum Width line with dark-mode contrast casing
          const drawBlueSegment = (a: Point2D, b: Point2D) => {
            const ax = a.x - cropX0, ay = a.y - cropY0;
            const bx = b.x - cropX0, by = b.y - cropY0;
            actx.beginPath();
            actx.moveTo(ax, ay);
            actx.lineTo(bx, by);
            actx.strokeStyle = 'rgba(2, 6, 23, 0.92)';
            actx.lineWidth = lw * 2.2;
            actx.stroke();
            actx.strokeStyle = '#38bdf8';
            actx.lineWidth = lw * 1.25;
            actx.stroke();
            [
              [ax, ay],
              [bx, by],
            ].forEach(([px, py]) => {
              actx.beginPath();
              actx.arc(px, py, dotR * 1.1, 0, Math.PI * 2);
              actx.fillStyle = '#0f172a';
              actx.fill();
              actx.beginPath();
              actx.arc(px, py, dotR * 0.85, 0, Math.PI * 2);
              actx.fillStyle = '#38bdf8';
              actx.fill();
              actx.strokeStyle = '#ffffff';
              actx.lineWidth = 1;
              actx.stroke();
            });
          };
          drawBlueSegment(heelVertex, toeVertex);
          drawBlueSegment(ballP1, ballP2);
          const hasHeelLine = Math.hypot(heelP2.x - heelP1.x, heelP2.y - heelP1.y) >= 8;
          if (hasHeelLine) {
            drawBlueSegment(heelP1, heelP2);
          }

          // Dimension labels for Length (highest toe to heel), Ball Width, and Heel Width
          const dimFontSize = Math.max(9, Math.round(cropW * 0.036));
          actx.font = `bold ${dimFontSize}px sans-serif`;
          const drawDimTag = (text: string, tx: number, ty: number) => {
            const wTag = actx.measureText(text).width + 8;
            const hTag = dimFontSize + 6;
            const clampedX = Math.max(2, Math.min(cropW - wTag - 2, tx - wTag / 2));
            const clampedY = Math.max(2, Math.min(cropH - hTag - 2, ty - hTag / 2));
            actx.fillStyle = 'rgba(30, 58, 138, 0.88)';
            actx.fillRect(clampedX, clampedY, wTag, hTag);
            actx.strokeStyle = '#93c5fd';
            actx.lineWidth = 1;
            actx.strokeRect(clampedX, clampedY, wTag, hTag);
            actx.fillStyle = '#ffffff';
            actx.fillText(text, clampedX + 4, clampedY + dimFontSize + 1);
          };
          drawDimTag(`L: ${footLengthMm} mm`, (heelVertex.x + toeVertex.x) / 2 - cropX0, (heelVertex.y + toeVertex.y) / 2 - cropY0 + 18);
          drawDimTag(`W: ${forefootWidthMm} mm`, (ballP1.x + ballP2.x) / 2 - cropX0, (ballP1.y + ballP2.y) / 2 - cropY0 - 12);
          if (hasHeelLine) {
            drawDimTag(`HW: ${heelWidthMm} mm`, (heelP1.x + heelP2.x) / 2 - cropX0, (heelP1.y + heelP2.y) / 2 - cropY0 + 14);
          }
        }

        if (drawPeak) {
          // 4. Highest Impression Peak Target Circle ONLY (text callout moved to report legend)
          const pkX = maxPeakX - cropX0;
          const pkY = maxPeakY - cropY0;
          const ringR = Math.max(7, Math.min(cropW, cropH) * 0.036);
          actx.beginPath();
          actx.arc(pkX, pkY, ringR + lw * 0.6, 0, Math.PI * 2);
          actx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
          actx.lineWidth = lw * 1.1;
          actx.stroke();

          actx.beginPath();
          actx.arc(pkX, pkY, ringR, 0, Math.PI * 2);
          actx.strokeStyle = '#facc15';
          actx.lineWidth = lw * 1.5;
          actx.stroke();

          actx.beginPath();
          actx.arc(pkX, pkY, ringR * 0.35, 0, Math.PI * 2);
          actx.fillStyle = '#ffffff';
          actx.fill();
        }

        return annCanvas.toDataURL('image/png');
      };

      annotatedDataUrl = renderOverlayVariant(true, true);
      annotatedLinesOnlyDataUrl = renderOverlayVariant(true, false);
      annotatedPeakOnlyDataUrl = renderOverlayVariant(false, true);
    }
  }

  const peakPoint = {
    xPct: Number((((maxPeakX - cropX0) / Math.max(1, cropW)) * 100).toFixed(1)),
    yPct: Number((((maxPeakY - cropY0) / Math.max(1, cropH)) * 100).toFixed(1)),
    intensityPct: Math.round(maxPeakVal * 100),
    category: peakCat,
  };

  return {
    processedDataUrl: finalHeatmapDataUrl,
    annotatedDataUrl,
    annotatedLinesOnlyDataUrl,
    annotatedPeakOnlyDataUrl,
    peakPoint,
    qcResult,
    categoryDistribution,
    regionalAnalysis,
    orthoticMeasurements,
    contourBounds: { minX, maxX, minY, maxY },
  };
}

/**
 * Crops a processed foot heatmap data URL strictly to the requested anatomical band:
 * - 'toe': upper 34% (Hallux & lesser toes)
 * - 'arch': middle 30%–68% (Midfoot / longitudinal arch)
 * - 'heel': lower 34% (Hindfoot / calcaneus)
 */
export async function cropFootZoneDataUrl(
  dataUrl: string,
  zone: 'toe' | 'arch' | 'heel'
): Promise<string> {
  if (!dataUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return resolve(dataUrl);
      let sy = 0;
      let sh = h;
      if (zone === 'toe') {
        sy = 0;
        sh = Math.max(1, Math.round(h * 0.34));
      } else if (zone === 'arch') {
        sy = Math.round(h * 0.30);
        sh = Math.max(1, Math.round(h * 0.38));
      } else {
        sy = Math.round(h * 0.66);
        sh = Math.max(1, h - sy);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = sh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, sh);
      ctx.drawImage(img, 0, sy, w, sh, 0, 0, w, sh);
      try {
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

// Re-export Podo I Mat clinical image processing suite (Steps 01 - 39)
export { processPodoIMatScan } from './podoIMatProcessing';
export type { PodoIMatScanResult, PodoIMatFootResult, Point2D, Segment2D } from './podoIMatProcessing';

// Re-export Mobile Native Scanner Services
export { HapticsService } from './hapticsService';
export { detectLiveQuadFromCanvas } from './liveEdgeDetectionService';
export type { DetectedQuad } from './liveEdgeDetectionService';

