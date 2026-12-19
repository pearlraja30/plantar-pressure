/**
 * Podo I Mat (Image Processing) Clinical Algorithm
 * Implementation adhering strictly to Steps 01 to 39:
 * 
 * Preprocessing (01-02)
 * Foot Outline Detection (03-06)
 * Overall Foot Image Preparation (07-08)
 * Individual Foot Processing (09-38)
 *   - Foot Axis Detection (10)
 *   - Foot Orientation Detection (11-14)
 *   - Foot Side Detection (15-18)
 *   - Foot Outline Normalization (19-20)
 *   - Foot Image Extraction (21-23)
 *   - Heel Axis Detection (24-25)
 *   - Foot Length Segment Detection (26-29)
 *   - Heel Breadth Segment Detection (30-33)
 *   - Ball Breadth Segment Detection (34-36)
 *   - Partial Result Preparation (37)
 * Final Result (39)
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface Segment2D {
  p1: Point2D;
  p2: Point2D;
  lengthMm: number;
}

export interface PodoIMatFootResult {
  side: 'Left' | 'Right';
  outline: Point2D[];
  normalizedOutline: Point2D[];
  footImageBase64: string;
  heatmapImageBase64: string;
  empiricalMean: Point2D;
  rotationAngleRad: number;
  rotationAngleDeg: number;

  // Axes
  footAxis: { origin: Point2D; direction: Point2D };
  heelAxis: { origin: Point2D; direction: Point2D };

  // Key landmarks
  heelVertex: Point2D;
  toeVertex: Point2D;
  heelCentre: Point2D;

  // Segments & measurements
  footLengthSegment: Segment2D;
  heelBreadthSegment: Segment2D;
  ballBreadthSegment: Segment2D;

  measurements: {
    footLengthMm: number;
    ballBreadthMm: number; // forefoot width
    heelBreadthMm: number; // heel width
    cavanaghArchIndex: number;
    contactAreaCm2: number;
  };

  stepLog: { step: number; title: string; detail: string }[];
}

export interface PodoIMatScanResult {
  feet: PodoIMatFootResult[];
  overallImageBase64: string;
  timestamp: string;
  processingTimeMs: number;
  dpi: number;
}

// ----------------------------------------------------------------------------
// Mathematical & PCA Utilities
// ----------------------------------------------------------------------------

export function computeEmpiricalMean(points: Point2D[]): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < points.length; i++) {
    sumX += points[i].x;
    sumY += points[i].y;
  }
  return { x: sumX / points.length, y: sumY / points.length };
}

export function computePCA(points: Point2D[]): { mean: Point2D; direction: Point2D; eigenvalue: number } {
  const mean = computeEmpiricalMean(points);
  const n = points.length;
  if (n < 2) return { mean, direction: { x: 0, y: 1 }, eigenvalue: 0 };

  let varX = 0;
  let varY = 0;
  let covXY = 0;

  for (let i = 0; i < n; i++) {
    const dx = points[i].x - mean.x;
    const dy = points[i].y - mean.y;
    varX += dx * dx;
    varY += dy * dy;
    covXY += dx * dy;
  }
  varX /= n;
  varY /= n;
  covXY /= n;

  // Eigenvalues of 2x2 covariance matrix
  const trace = varX + varY;
  const det = varX * varY - covXY * covXY;
  const discr = Math.max(0, trace * trace - 4 * det);
  const lambda1 = (trace + Math.sqrt(discr)) / 2;

  let vx = 0;
  let vy = 1;

  if (Math.abs(covXY) > 1e-7) {
    vx = lambda1 - varY;
    vy = covXY;
  } else if (varX >= varY) {
    vx = 1;
    vy = 0;
  } else {
    vx = 0;
    vy = 1;
  }

  const len = Math.hypot(vx, vy);
  if (len > 1e-7) {
    vx /= len;
    vy /= len;
  }

  return { mean, direction: { x: vx, y: vy }, eigenvalue: lambda1 };
}

export function findLineIntersection(
  p1: Point2D,
  v1: Point2D,
  p2: Point2D,
  v2: Point2D
): Point2D | null {
  const det = v1.x * v2.y - v1.y * v2.x;
  if (Math.abs(det) < 1e-6) return null; // Parallel

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const t = (dx * v2.y - dy * v2.x) / det;

  return {
    x: p1.x + t * v1.x,
    y: p1.y + t * v1.y,
  };
}

export function rotatePoint(p: Point2D, center: Point2D, angleRad: number): Point2D {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const dx = p.x - center.x;
  const dy = p.y - center.y;
  return {
    x: center.x + (dx * cos - dy * sin),
    y: center.y + (dx * sin + dy * cos),
  };
}

export function lineSegmentIntersection(
  p1: Point2D,
  p2: Point2D,
  linePt: Point2D,
  lineDir: Point2D
): Point2D | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const det = dx * lineDir.y - dy * lineDir.x;
  if (Math.abs(det) < 1e-7) return null;

  const qx = linePt.x - p1.x;
  const qy = linePt.y - p1.y;
  const s = (qx * lineDir.y - qy * lineDir.x) / det;

  if (s >= 0 && s <= 1) {
    return {
      x: p1.x + s * dx,
      y: p1.y + s * dy,
    };
  }
  return null;
}

export function isPointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
  let inside = false;
  const n = polygon.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect = ((yi > pt.y) !== (yj > pt.y)) && (pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function normalizeAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function findPolygonIntersections(polygon: Point2D[], linePt: Point2D, lineDir: Point2D): Point2D[] {
  const results: Point2D[] = [];
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const p1 = polygon[i];
    const p2 = polygon[(i + 1) % n];
    const pt = lineSegmentIntersection(p1, p2, linePt, lineDir);
    if (pt) {
      // Avoid duplicate adjacent intersection
      const isDuplicate = results.some((r) => Math.hypot(r.x - pt.x, r.y - pt.y) < 1.0);
      if (!isDuplicate) results.push(pt);
    }
  }
  return results;
}

// ----------------------------------------------------------------------------
// Core Podo I Mat 39-Step Processing Function
// ----------------------------------------------------------------------------

export async function processPodoIMatScan(
  imageSource: HTMLImageElement | HTMLCanvasElement,
  options: {
    dpi?: number;
    maxDimension?: number;
    paperHeightMm?: number;
    skipHorizontalFlip?: boolean;
  } = {}
): Promise<PodoIMatScanResult> {
  const t0 = performance.now();
  const dpi = options.dpi || 300;
  const maxDim = options.maxDimension || 1400;

  let origWidth = ('naturalWidth' in imageSource ? imageSource.naturalWidth : imageSource.width) || imageSource.width;
  let origHeight = ('naturalHeight' in imageSource ? imageSource.naturalHeight : imageSource.height) || imageSource.height;

  // --------------------------------------------------------------------------
  // STEP 01: flip the feet scan horizontally
  // STEP 02: IF the feet scan resolution is too big THEN down sample the feet scan
  // --------------------------------------------------------------------------
  let scale = 1.0;
  if (origWidth > maxDim || origHeight > maxDim) {
    scale = maxDim / Math.max(origWidth, origHeight);
  }
  const width = Math.round(origWidth * scale);
  const height = Math.round(origHeight * scale);

  // Calibrate mmPerPixel using configured sheet height on preview-res scans or true DPI on full scans
  let mmPerPixel = 25.4 / dpi;
  const aspectRatio = origHeight / Math.max(1, origWidth);
  if (origHeight <= 1800 && aspectRatio > 1.25 && aspectRatio < 2.25) {
    const targetHeightMm = options.paperHeightMm || 297.0;
    mmPerPixel = targetHeightMm / Math.max(1, origHeight);
  }
  const scaledMmPerPixel = mmPerPixel / scale;

  const prepCanvas = document.createElement('canvas');
  prepCanvas.width = width;
  prepCanvas.height = height;
  const prepCtx = prepCanvas.getContext('2d', { willReadFrequently: true })!;

  // Step 01: Horizontal Flip
  prepCtx.save();
  if (!options.skipHorizontalFlip) {
    prepCtx.translate(width, 0);
    prepCtx.scale(-1, 1);
  }
  prepCtx.drawImage(imageSource, 0, 0, width, height);
  prepCtx.restore();

  const srcImgData = prepCtx.getImageData(0, 0, width, height);
  const srcData = srcImgData.data;

  // --------------------------------------------------------------------------
  // STEP 03: apply Gaussian filtering to the feet scan to get filtered image
  // --------------------------------------------------------------------------
  const grayscale = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    const a = srcData[idx + 3];
    if (a < 128) {
      grayscale[i] = 0;
      continue;
    }
    const lum = 0.299 * srcData[idx] + 0.587 * srcData[idx + 1] + 0.114 * srcData[idx + 2];
    grayscale[i] = (255.0 - lum) / 255.0; // Inverted darkness [0.0 - 1.0]
  }

  // Gaussian blur (sigma = 2.0)
  const filtered = gaussianBlur1D(grayscale, width, height, 2.0);

  // --------------------------------------------------------------------------
  // STEP 04: threshold the filtered image to get binary image
  // --------------------------------------------------------------------------
  const binary = new Uint8Array(width * height);
  const thresholdVal = 0.12; // Harris mat contact threshold
  for (let i = 0; i < width * height; i++) {
    binary[i] = filtered[i] > thresholdVal ? 1 : 0;
  }

  // --------------------------------------------------------------------------
  // STEP 05: morphologically close the binary image to get closed binary image
  // --------------------------------------------------------------------------
  const closedBinary = morphologicalClose(binary, width, height, 4);

  // --------------------------------------------------------------------------
  // STEP 06: trace all outlines in the closed binary image
  // --------------------------------------------------------------------------
  const rawOutlines = traceAllOutlines(closedBinary, width, height);

  // --------------------------------------------------------------------------
  // STEP 07: apply Gaussian filtering to the binary image to get grayscale mask
  // --------------------------------------------------------------------------
  const binaryFloat = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) binaryFloat[i] = closedBinary[i];
  const grayscaleMask = gaussianBlur1D(binaryFloat, width, height, 2.5);

  // --------------------------------------------------------------------------
  // STEP 08: apply this mask to the feet scan to get overall foot image
  // --------------------------------------------------------------------------
  const overallCanvas = document.createElement('canvas');
  overallCanvas.width = width;
  overallCanvas.height = height;
  const overallCtx = overallCanvas.getContext('2d')!;
  const overallImgData = overallCtx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    const m = grayscaleMask[i];
    if (m > 0.05) {
      overallImgData.data[idx] = srcData[idx];
      overallImgData.data[idx + 1] = srcData[idx + 1];
      overallImgData.data[idx + 2] = srcData[idx + 2];
      overallImgData.data[idx + 3] = Math.round(m * 255);
    } else {
      overallImgData.data[idx + 3] = 0; // transparent
    }
  }
  overallCtx.putImageData(overallImgData, 0, 0);
  const overallImageBase64 = overallCanvas.toDataURL('image/png');

  // Filter significant foot outlines (area threshold >= 900 px)
  const validOutlines = rawOutlines.filter((pts) => pts.length >= 20 && computePolygonArea(pts) > 900);

  // --------------------------------------------------------------------------
  // STEP 09: FOREACH recognized foot outline DO
  // --------------------------------------------------------------------------
  const feetResults: PodoIMatFootResult[] = [];

  for (const outline of validOutlines) {
    const stepLog: { step: number; title: string; detail: string }[] = [];

    // ------------------------------------------------------------------------
    // STEP 10: compute principal component of the foot outline to get foot axis
    // ------------------------------------------------------------------------
    const pca = computePCA(outline);
    const empiricalMean = pca.mean;
    let footAxisDir = pca.direction;
    stepLog.push({
      step: 10,
      title: 'Foot axis detection',
      detail: `PCA foot axis computed at origin (${empiricalMean.x.toFixed(1)}, ${empiricalMean.y.toFixed(1)}), direction: (${footAxisDir.x.toFixed(3)}, ${footAxisDir.y.toFixed(3)})`,
    });

    // ------------------------------------------------------------------------
    // STEP 11: split the foot outline along the foot axis into two parts
    // ------------------------------------------------------------------------
    const axisNormal = { x: -footAxisDir.y, y: footAxisDir.x };
    const part1: Point2D[] = [];
    const part2: Point2D[] = [];

    for (const pt of outline) {
      const signedDist = (pt.x - empiricalMean.x) * axisNormal.x + (pt.y - empiricalMean.y) * axisNormal.y;
      if (signedDist >= 0) part1.push(pt);
      else part2.push(pt);
    }
    stepLog.push({
      step: 11,
      title: 'Foot split along axis',
      detail: `Part 1 points: ${part1.length}, Part 2 points: ${part2.length}`,
    });

    // ------------------------------------------------------------------------
    // STEP 12: compute principal components of these two parts
    // ------------------------------------------------------------------------
    const pca1 = computePCA(part1);
    const pca2 = computePCA(part2);

    // ------------------------------------------------------------------------
    // STEP 13: find the intersection of these principal components
    // ------------------------------------------------------------------------
    const intersection = findLineIntersection(pca1.mean, pca1.direction, pca2.mean, pca2.direction);

    // ------------------------------------------------------------------------
    // STEP 14: determine the orientation using this intersection
    // ------------------------------------------------------------------------
    // The medial and lateral borders converge towards the heel (posterior)
    if (intersection) {
      const toMean = { x: empiricalMean.x - intersection.x, y: empiricalMean.y - intersection.y };
      const dot = toMean.x * footAxisDir.x + toMean.y * footAxisDir.y;
      if (dot < 0) {
        // Reverse direction so footAxisDir points towards toes (anterior)
        footAxisDir = { x: -footAxisDir.x, y: -footAxisDir.y };
      }
    } else {
      // Fallback: in typical vertical alignment, toes are top (negative Y in canvas space)
      if (footAxisDir.y > 0) {
        footAxisDir = { x: -footAxisDir.x, y: -footAxisDir.y };
      }
    }
    stepLog.push({
      step: 14,
      title: 'Foot orientation determined',
      detail: `Orientation vector pointing anteriorly towards toes: (${footAxisDir.x.toFixed(3)}, ${footAxisDir.y.toFixed(3)})`,
    });

    // ------------------------------------------------------------------------
    // STEP 15: prepare line perpendicular to the foot axis
    // STEP 16: find intersections of the foot outline with this line
    // STEP 17: compare distances of these intersections
    // STEP 18: determine the side using the farther intersection
    // ------------------------------------------------------------------------
    const perpDir = { x: -footAxisDir.y, y: footAxisDir.x };
    const perpIntersections = findPolygonIntersections(outline, empiricalMean, perpDir);

    let determinedSide: 'Left' | 'Right' = 'Right';
    if (perpIntersections.length >= 2) {
      let minProj = Infinity;
      let maxProj = -Infinity;
      for (const pt of perpIntersections) {
        const proj = (pt.x - empiricalMean.x) * perpDir.x + (pt.y - empiricalMean.y) * perpDir.y;
        if (proj < minProj) minProj = proj;
        if (proj > maxProj) maxProj = proj;
      }
      // Lateral border extends farther from the foot axis at the midfoot than the recessed medial arch.
      // With footAxisDir pointing anteriorly (-Y), perpDir points right (+X):
      // farther on +perpDir => Right foot; farther on -perpDir => Left foot.
      determinedSide = Math.abs(maxProj) > Math.abs(minProj) ? 'Right' : 'Left';
    } else {
      determinedSide = empiricalMean.x < width / 2 ? 'Left' : 'Right';
    }
    stepLog.push({
      step: 18,
      title: 'Foot side detected',
      detail: `Classified as ${determinedSide} foot via perpendicular excursion differential.`,
    });

    // ------------------------------------------------------------------------
    // STEP 19: compute oriented angle between foot orientation and positive y-axis
    // STEP 20: rotate the foot outline around its empirical mean by this angle
    // ------------------------------------------------------------------------
    // Target is anterior Y (-Y in canvas coordinates where toes point straight up)
    const currentAngle = Math.atan2(footAxisDir.y, footAxisDir.x);
    const targetAngle = -Math.PI / 2;
    const rotationAngle = normalizeAngleRad(targetAngle - currentAngle);

    const normalizedOutline = outline.map((pt) => rotatePoint(pt, empiricalMean, rotationAngle));
    stepLog.push({
      step: 20,
      title: 'Foot outline normalized',
      detail: `Rotated outline by ${(rotationAngle * (180 / Math.PI)).toFixed(1)}° around empirical mean.`,
    });

    // ------------------------------------------------------------------------
    // STEP 21: find pixel equivalent to the empirical mean of the foot outline
    // STEP 22: rotate the overall foot image around this pixel by the same angle
    // STEP 23: crop out foot image from the rotated overall foot image
    // ------------------------------------------------------------------------
    // Compute bounding box of normalized outline first so rotation never clips toes or heel
    let nMinX = Infinity;
    let nMaxX = -Infinity;
    let nMinY = Infinity;
    let nMaxY = -Infinity;
    for (const pt of normalizedOutline) {
      if (pt.x < nMinX) nMinX = pt.x;
      if (pt.x > nMaxX) nMaxX = pt.x;
      if (pt.y < nMinY) nMinY = pt.y;
      if (pt.y > nMaxY) nMaxY = pt.y;
    }

    const pad = 20;
    const cropX = Math.floor(nMinX - pad);
    const cropY = Math.floor(nMinY - pad);
    const cropW = Math.max(1, Math.ceil(nMaxX - nMinX + pad * 2));
    const cropH = Math.max(1, Math.ceil(nMaxY - nMinY + pad * 2));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = cropW;
    cropCanvas.height = cropH;
    const cropCtx = cropCanvas.getContext('2d')!;
    cropCtx.save();
    cropCtx.translate(-cropX, -cropY);
    cropCtx.translate(empiricalMean.x, empiricalMean.y);
    cropCtx.rotate(rotationAngle);
    cropCtx.translate(-empiricalMean.x, -empiricalMean.y);
    cropCtx.drawImage(overallCanvas, 0, 0);
    cropCtx.restore();
    const footImageBase64 = cropCanvas.toDataURL('image/png');

    // ------------------------------------------------------------------------
    // STEP 24: cut off the upper third of the foot outline to get its heel part
    // STEP 25: compute principal component of this heel part to get heel axis
    // ------------------------------------------------------------------------
    const footHeight = Math.max(1, nMaxY - nMinY);
    const heelCutoffY = nMinY + (2 / 3) * footHeight; // Keep posterior heel third (Y increases downwards)
    const heelPoints = normalizedOutline.filter((pt) => pt.y >= heelCutoffY);
    const heelPCA = heelPoints.length >= 3
      ? computePCA(heelPoints)
      : { mean: { x: empiricalMean.x, y: nMinY + 0.82 * footHeight }, direction: { x: 0, y: -1 }, eigenvalue: 0 };
    let heelAxisDir = heelPCA.direction;
    if (heelAxisDir.y > 0) {
      heelAxisDir = { x: -heelAxisDir.x, y: -heelAxisDir.y };
    }
    const heelAxisMean = heelPCA.mean;
    stepLog.push({
      step: 25,
      title: 'Heel axis detection',
      detail: `Heel PCA axis computed on posterior third (${heelPoints.length} vertices).`,
    });

    // ------------------------------------------------------------------------
    // STEP 26: find intersections of the foot outline with the heel axis
    // STEP 27: mark the intersection at heel as the heel vertex
    // STEP 28: find the farthest toe vertex on the foot outline
    // STEP 29: mark this vertex and the heel vertex as the foot length segment
    // ------------------------------------------------------------------------
    const heelIntersections = findPolygonIntersections(normalizedOutline, heelAxisMean, heelAxisDir);
    let heelVertex: Point2D = { x: heelAxisMean.x, y: nMaxY };

    if (heelIntersections.length > 0) {
      // Bottom-most intersection along Y is the posterior heel vertex
      heelIntersections.sort((a, b) => b.y - a.y);
      heelVertex = heelIntersections[0];
    }

    // Farthest toe vertex on the foot outline from the heel vertex
    let toeVertex: Point2D = { x: heelAxisMean.x, y: nMinY };
    let maxDist = 0;
    for (const pt of normalizedOutline) {
      const d = Math.hypot(pt.x - heelVertex.x, pt.y - heelVertex.y);
      if (d > maxDist) {
        maxDist = d;
        toeVertex = pt;
      }
    }

    const footLengthPx = Math.hypot(toeVertex.x - heelVertex.x, toeVertex.y - heelVertex.y);
    const footLengthMm = Math.round(footLengthPx * scaledMmPerPixel);
    const footLengthSegment: Segment2D = {
      p1: heelVertex,
      p2: toeVertex,
      lengthMm: footLengthMm,
    };
    stepLog.push({
      step: 29,
      title: 'Foot length segment detection',
      detail: `Foot length: ${footLengthMm} mm (Heel: [${heelVertex.x.toFixed(0)}, ${heelVertex.y.toFixed(0)}], Toe: [${toeVertex.x.toFixed(0)}, ${toeVertex.y.toFixed(0)}])`,
    });

    // ------------------------------------------------------------------------
    // STEP 30: compute location of the heel centre using the foot length segment
    // STEP 31: prepare line perpendicular to the heel axis at the heel centre
    // STEP 32: find intersections of the foot outline with this line
    // STEP 33: mark these intersections as the heel breadth segment
    // ------------------------------------------------------------------------
    // Anatomical heel center is ~18% anterior from posterior heel vertex along foot length segment
    const heelCentre: Point2D = {
      x: heelVertex.x + 0.18 * (toeVertex.x - heelVertex.x),
      y: heelVertex.y + 0.18 * (toeVertex.y - heelVertex.y),
    };

    const heelBreadthDir = { x: -heelAxisDir.y, y: heelAxisDir.x };
    const heelBreadthIntersections = findPolygonIntersections(normalizedOutline, heelCentre, heelBreadthDir);

    let heelBreadthSegment: Segment2D;
    if (heelBreadthIntersections.length >= 2) {
      heelBreadthIntersections.sort(
        (a, b) =>
          (a.x - heelCentre.x) * heelBreadthDir.x + (a.y - heelCentre.y) * heelBreadthDir.y -
          ((b.x - heelCentre.x) * heelBreadthDir.x + (b.y - heelCentre.y) * heelBreadthDir.y)
      );
      const p1 = heelBreadthIntersections[0];
      const p2 = heelBreadthIntersections[heelBreadthIntersections.length - 1];
      const breadthPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      heelBreadthSegment = { p1, p2, lengthMm: Math.round(breadthPx * scaledMmPerPixel) };
    } else {
      const defaultBreadthMm = Math.round(footLengthMm * 0.25);
      heelBreadthSegment = {
        p1: { x: heelCentre.x - 20, y: heelCentre.y },
        p2: { x: heelCentre.x + 20, y: heelCentre.y },
        lengthMm: defaultBreadthMm,
      };
    }
    stepLog.push({
      step: 33,
      title: 'Heel breadth segment detection',
      detail: `Heel width: ${heelBreadthSegment.lengthMm} mm at heel centre (${heelCentre.x.toFixed(0)}, ${heelCentre.y.toFixed(0)})`,
    });

    // ------------------------------------------------------------------------
    // STEP 34: find the leftmost vertex on the foot outline from its axis
    // STEP 35: find the rightmost vertex on the foot outline from its axis
    // STEP 36: mark these vertices as the ball breadth segment
    // ------------------------------------------------------------------------
    // Forefoot/metatarsal ball zone (55%-82% of foot length from heel, falling back to full outline)
    const metatarsalMinY = heelVertex.y - 0.82 * footLengthPx;
    const metatarsalMaxY = heelVertex.y - 0.55 * footLengthPx;
    const ballCandidates = normalizedOutline.filter((pt) => pt.y >= metatarsalMinY && pt.y <= metatarsalMaxY);
    const searchSet = ballCandidates.length >= 2 ? ballCandidates : normalizedOutline;

    let ballP1 = searchSet[0] || { x: nMinX, y: (metatarsalMinY + metatarsalMaxY) / 2 };
    let ballP2 = searchSet[0] || { x: nMaxX, y: (metatarsalMinY + metatarsalMaxY) / 2 };
    let minSignedX = Infinity;
    let maxSignedX = -Infinity;
    for (const pt of searchSet) {
      const offsetFromAxis = pt.x - empiricalMean.x;
      if (offsetFromAxis < minSignedX) {
        minSignedX = offsetFromAxis;
        ballP1 = pt;
      }
      if (offsetFromAxis > maxSignedX) {
        maxSignedX = offsetFromAxis;
        ballP2 = pt;
      }
    }

    const ballBreadthPx = Math.hypot(ballP2.x - ballP1.x, ballP2.y - ballP1.y);
    const ballBreadthSegment: Segment2D = {
      p1: ballP1,
      p2: ballP2,
      lengthMm: Math.round(ballBreadthPx * scaledMmPerPixel),
    };
    stepLog.push({
      step: 36,
      title: 'Ball breadth segment detection',
      detail: `Forefoot ball breadth: ${ballBreadthSegment.lengthMm} mm (between metatarsal margins)`,
    });

    // Cavanagh Arch Index computed from genuine regional longitudinal distribution
    const contactAreaCm2 = Math.round((computePolygonArea(normalizedOutline) * scaledMmPerPixel * scaledMmPerPixel) / 100);

    let hindCount = 0;
    let midCount = 0;
    let foreCount = 0;
    const stepSize = Math.max(2, Math.round(footHeight / 60));
    const oneThirdY = nMinY + (1 / 3) * footHeight;
    const twoThirdsY = nMinY + (2 / 3) * footHeight;

    for (let py = Math.floor(nMinY); py <= Math.ceil(nMaxY); py += stepSize) {
      for (let px = Math.floor(nMinX); px <= Math.ceil(nMaxX); px += stepSize) {
        if (isPointInPolygon({ x: px, y: py }, normalizedOutline)) {
          if (py >= twoThirdsY) {
            hindCount++;
          } else if (py >= oneThirdY) {
            midCount++;
          } else {
            foreCount++;
          }
        }
      }
    }
    const totalCount = hindCount + midCount + foreCount;
    const cavanaghArchIndex = totalCount > 0 ? Number((midCount / totalCount).toFixed(3)) : 0.22;

    // ------------------------------------------------------------------------
    // STEP 37: prepare foot outline, image, and measurements for this foot
    // ------------------------------------------------------------------------
    feetResults.push({
      side: determinedSide,
      outline,
      normalizedOutline,
      footImageBase64,
      heatmapImageBase64: footImageBase64,
      empiricalMean,
      rotationAngleRad: rotationAngle,
      rotationAngleDeg: Number((rotationAngle * (180 / Math.PI)).toFixed(1)),
      footAxis: { origin: empiricalMean, direction: footAxisDir },
      heelAxis: { origin: heelAxisMean, direction: heelAxisDir },
      heelVertex,
      toeVertex,
      heelCentre,
      footLengthSegment,
      heelBreadthSegment,
      ballBreadthSegment,
      measurements: {
        footLengthMm: footLengthSegment.lengthMm,
        ballBreadthMm: ballBreadthSegment.lengthMm,
        heelBreadthMm: heelBreadthSegment.lengthMm,
        cavanaghArchIndex,
        contactAreaCm2,
      },
      stepLog,
    });
  }

  // Sort feet: Left foot first, then Right foot
  feetResults.sort((a, _b) => (a.side === 'Left' ? -1 : 1));

  // --------------------------------------------------------------------------
  // STEP 38: END
  // STEP 39: RETURN foot outline, image, and measurements of each foot
  // --------------------------------------------------------------------------
  return {
    feet: feetResults,
    overallImageBase64,
    timestamp: new Date().toISOString(),
    processingTimeMs: Math.round(performance.now() - t0),
    dpi,
  };
}

// ----------------------------------------------------------------------------
// Image Math Helpers
// ----------------------------------------------------------------------------

function gaussianBlur1D(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 2.5));
  const kSize = radius * 2 + 1;
  const kernel = new Float32Array(kSize);
  let kSum = 0;
  for (let i = -radius; i <= radius; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = v;
    kSum += v;
  }
  for (let i = 0; i < kSize; i++) kernel[i] /= kSum;

  const temp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const px = Math.min(w - 1, Math.max(0, x + k));
        sum += src[row + px] * kernel[k + radius];
      }
      temp[row + x] = sum;
    }
  }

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
 * True 2D Separable Morphological Closing (2D Dilation followed by 2D Erosion)
 */
export function morphologicalClose(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  // 1. 2D Dilation (Horizontal pass then Vertical pass)
  const dilH = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let maxV = 0;
      const xStart = Math.max(0, x - r);
      const xEnd = Math.min(w - 1, x + r);
      for (let px = xStart; px <= xEnd; px++) {
        if (src[row + px] === 1) {
          maxV = 1;
          break;
        }
      }
      dilH[row + x] = maxV;
    }
  }

  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yStart = Math.max(0, y - r);
    const yEnd = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let maxV = 0;
      for (let py = yStart; py <= yEnd; py++) {
        if (dilH[py * w + x] === 1) {
          maxV = 1;
          break;
        }
      }
      dil[y * w + x] = maxV;
    }
  }

  // 2. 2D Erosion (Horizontal pass then Vertical pass)
  const erodH = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let minV = 1;
      const xStart = Math.max(0, x - r);
      const xEnd = Math.min(w - 1, x + r);
      for (let px = xStart; px <= xEnd; px++) {
        if (dil[row + px] === 0) {
          minV = 0;
          break;
        }
      }
      erodH[row + x] = minV;
    }
  }

  const closed = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const yStart = Math.max(0, y - r);
    const yEnd = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let minV = 1;
      for (let py = yStart; py <= yEnd; py++) {
        if (erodH[py * w + x] === 0) {
          minV = 0;
          break;
        }
      }
      closed[y * w + x] = minV;
    }
  }
  return closed;
}

/**
 * Circular (Euclidean disk) Morphological Closing to bridge grid mesh gaps
 * without squaring off rounded anatomical contours like the heel and toes.
 */
export function morphologicalCloseDisk(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const offsets: [number, number][] = [];
  const rSq = r * r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= rSq) {
        offsets.push([dx, dy]);
      }
    }
  }

  const dil = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y * w + x] === 1) {
        dil[y * w + x] = 1;
        continue;
      }
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && src[ny * w + nx] === 1) {
          dil[y * w + x] = 1;
          break;
        }
      }
    }
  }

  const closed = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (dil[y * w + x] === 0) continue;
      let allSet = true;
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        if (dil[ny * w + nx] === 0) {
          allSet = false;
          break;
        }
      }
      if (allSet) closed[y * w + x] = 1;
    }
  }
  return closed;
}

/**
 * Circular (Euclidean disk) Morphological Opening (Erosion followed by Dilation)
 * to strip thin horizontal/vertical scanner lines and stray specks even when touching the foot.
 */
export function morphologicalOpenDisk(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const offsets: [number, number][] = [];
  const rSq = r * r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= rSq) {
        offsets.push([dx, dy]);
      }
    }
  }

  const erod = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[y * w + x] === 0) continue;
      let allSet = true;
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        if (src[ny * w + nx] === 0) {
          allSet = false;
          break;
        }
      }
      if (allSet) erod[y * w + x] = 1;
    }
  }

  const opened = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (erod[y * w + x] === 1) {
        opened[y * w + x] = 1;
        continue;
      }
      for (let k = 0; k < offsets.length; k++) {
        const nx = x + offsets[k][0];
        const ny = y + offsets[k][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && erod[ny * w + nx] === 1) {
          opened[y * w + x] = 1;
          break;
        }
      }
    }
  }
  return opened;
}

/**
 * Chaikin corner-cutting smoothing for closed anatomical contour polygons.
 */
export function smoothClosedPolygon(poly: Point2D[], iterations = 2): Point2D[] {
  if (poly.length < 4) return poly;
  let pts = poly;
  for (let it = 0; it < iterations; it++) {
    const next: Point2D[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[i];
      const p1 = pts[(i + 1) % n];
      next.push({ x: 0.75 * p0.x + 0.25 * p1.x, y: 0.75 * p0.y + 0.25 * p1.y });
      next.push({ x: 0.25 * p0.x + 0.75 * p1.x, y: 0.25 * p0.y + 0.75 * p1.y });
    }
    pts = next;
  }
  return pts;
}

/**
 * Step 06: Trace all genuine foot outlines in the closed binary image
 * using 8-connected component BFS labeling + Moore-Neighbor contour tracing.
 */
export function traceAllOutlines(bin: Uint8Array, w: number, h: number): Point2D[][] {
  const labels = new Int32Array(w * h);
  const queue = new Int32Array(w * h);
  interface CompInfo {
    id: number;
    area: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    startX: number;
    startY: number;
  }
  const components: CompInfo[] = [];
  let nextLabel = 1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const startIdx = y * w + x;
      if (bin[startIdx] === 1 && labels[startIdx] === 0) {
        const label = nextLabel++;
        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        labels[startIdx] = label;

        let area = 0;
        let minX = x;
        let maxX = x;
        let minY = y;
        let maxY = y;

        while (head < tail) {
          const curr = queue[head++];
          const cx = curr % w;
          const cy = (curr - cx) / w;
          area++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            if (ny < 0 || ny >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx;
              if (nx < 0 || nx >= w) continue;
              const nIdx = ny * w + nx;
              if (bin[nIdx] === 1 && labels[nIdx] === 0) {
                labels[nIdx] = label;
                queue[tail++] = nIdx;
              }
            }
          }
        }

        components.push({
          id: label,
          area,
          minX,
          maxX,
          minY,
          maxY,
          startX: x,
          startY: y,
        });
      }
    }
  }

  // Moore-Neighbor clockwise offsets starting from West (left)
  const mooreDirs = [
    [-1, 0], [-1, -1], [0, -1], [1, -1],
    [1, 0], [1, 1], [0, 1], [-1, 1],
  ];

  const outlines: Point2D[][] = [];
  for (const comp of components) {
    if (comp.area < 150) continue;

    // Trace boundary of this labeled component using Moore-Neighbor Tracing
    const contour: Point2D[] = [];
    let cx = comp.startX;
    let cy = comp.startY;
    let backDir = 0; // entered from West

    const maxSteps = Math.min(comp.area * 4 + 100, w * h);
    let steps = 0;
    let foundStartAgain = false;

    contour.push({ x: cx, y: cy });

    while (steps < maxSteps && !foundStartAgain) {
      steps++;
      let moved = false;
      for (let i = 0; i < 8; i++) {
        const dirIdx = (backDir + i) % 8;
        const nx = cx + mooreDirs[dirIdx][0];
        const ny = cy + mooreDirs[dirIdx][1];
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && labels[ny * w + nx] === comp.id) {
          if (nx === comp.startX && ny === comp.startY && contour.length > 2) {
            foundStartAgain = true;
            moved = true;
            break;
          }
          contour.push({ x: nx, y: ny });
          cx = nx;
          cy = ny;
          // Backtrack direction is opposite of entry (+4), then +1 clockwise (+5 mod 8)
          backDir = (dirIdx + 5) % 8;
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }

    // Subsample dense contours cleanly (keeping ~120-250 vertices for fast PCA/intersections)
    if (contour.length >= 16) {
      const stride = Math.max(1, Math.floor(contour.length / 200));
      const sampled: Point2D[] = [];
      for (let i = 0; i < contour.length; i += stride) {
        sampled.push(contour[i]);
      }
      outlines.push(sampled);
    }
  }

  return outlines;
}

export function computePolygonArea(pts: Point2D[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += pts[i].x * pts[j].y;
    area -= pts[j].x * pts[i].y;
  }
  return Math.abs(area) / 2;
}
