// 3D Plantar Pressure Surface Engine (Ported from heatmap_to_3d.py)
// Converts transparent JET plantar pressure heatmaps into watertight Three.js 3D meshes
// and high-resolution offscreen 3D snapshots for clinical printing & PDF export.

import * as THREE from 'three';

export interface Heatmap3DGrid {
  width: number;
  height: number;
  /** Normalized relative intensity [0..1] per cell */
  values: Float32Array;
  /** Binary mask (1 = inside foot, 0 = outside) */
  mask: Uint8Array;
  /** Compact 8-bit representation matching heatmap_to_3d.py (0..254 intensity, 255 = outside) */
  encoded: Uint8Array;
  minIntensity: number;
  maxIntensity: number;
  meanIntensity: number;
}

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

export function jetRgbFloat(v: number): [number, number, number] {
  return [
    clamp01(1.5 - Math.abs(4 * v - 3)),
    clamp01(1.5 - Math.abs(4 * v - 2)),
    clamp01(1.5 - Math.abs(4 * v - 1)),
  ];
}

function buildJetLut256(): Array<[number, number, number]> {
  const lut: Array<[number, number, number]> = new Array(256);
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = jetRgbFloat(i / 255);
    lut[i] = [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }
  return lut;
}

const JET_LUT = buildJetLut256();

function gaussianBlur2D(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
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

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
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

function erodeBinary5x5(src: Uint8Array, w: number, h: number, r = 2): Uint8Array {
  const erodH = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let ok = 1;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let px = x0; px <= x1; px++) {
        if (src[row + px] === 0) {
          ok = 0;
          break;
        }
      }
      erodH[row + x] = ok;
    }
  }

  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let ok = 1;
      for (let py = y0; py <= y1; py++) {
        if (erodH[py * w + x] === 0) {
          ok = 0;
          break;
        }
      }
      out[y * w + x] = ok;
    }
  }
  return out;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/**
 * Steps 1-4 of heatmap_to_3d.py:
 * 1. Read RGBA image; alpha marks foot mask, erode 2px (5x5) to drop soft edge.
 * 2. Invert JET colormap via nearest RGB neighbour in 256-entry LUT.
 * 3. Smooth inside mask using normalized Gaussian convolution (sigma = 3).
 * 4. Area-average downsample to ~140 x 360 grid.
 */
export async function extract3DIntensityGrid(
  heatmapDataUrl: string,
  options: { targetMaxGrid?: number; sigma?: number } = {}
): Promise<Heatmap3DGrid> {
  const img = await loadImageElement(heatmapDataUrl);
  const w = img.naturalWidth || img.width || 300;
  const h = img.naturalHeight || img.height || 600;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h).data;

  // Step 1: Alpha mask + 5x5 erosion (or non-white/non-black fallback for opaque inputs)
  const rawMask = new Uint8Array(w * h);
  let hasAlphaBg = false;
  for (let i = 0; i < w * h; i++) {
    if (imgData[i * 4 + 3] < 240) {
      hasAlphaBg = true;
      break;
    }
  }

  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const r = imgData[idx];
    const g = imgData[idx + 1];
    const b = imgData[idx + 2];
    const isDarkBanner = r < 65 && g < 65 && b < 80 && Math.max(r, g, b) - Math.min(r, g, b) < 35;
    if (hasAlphaBg) {
      rawMask[i] = imgData[idx + 3] > 200 && !isDarkBanner ? 1 : 0;
    } else {
      const isWhite = r > 245 && g > 245 && b > 245;
      const isBlack = r < 10 && g < 10 && b < 10;
      rawMask[i] = !isWhite && !isBlack && !isDarkBanner ? 1 : 0;
    }
  }

  // Strip thin horizontal overlay lines (L:/W:/HW:) and heel/paper-edge spurs (<= 8px tall) from rawMask
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    let spurStart = -1;
    for (let x = 0; x <= w; x++) {
      let isThin = false;
      if (x < w && rawMask[row + x] === 1) {
        let up = 0;
        while (up < 10 && y - up - 1 >= 0 && rawMask[(y - up - 1) * w + x] === 1) up++;
        let down = 0;
        while (down < 10 && y + down + 1 < h && rawMask[(y + down + 1) * w + x] === 1) down++;
        isThin = (1 + up + down) <= 8;
      }
      if (isThin && spurStart === -1) {
        spurStart = x;
      } else if (!isThin && spurStart !== -1) {
        if (x - spurStart >= 10) {
          for (let rx = spurStart; rx < x; rx++) {
            for (let dy = -4; dy <= 4; dy++) {
              const yy = y + dy;
              if (yy >= 0 && yy < h) rawMask[yy * w + rx] = 0;
            }
          }
        }
        spurStart = -1;
      }
    }
  }

  const erodeRadius = hasAlphaBg ? 0 : Math.min(w, h) >= 260 ? 1 : 0;
  const mask = erodeRadius > 0 ? erodeBinary5x5(rawMask, w, h, erodeRadius) : rawMask;

  // Step 2: Undo JET colormap via nearest-neighbour RGB match
  const inten = new Float32Array(w * h);
  const maskFloat = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    if (mask[i] === 0) continue;
    maskFloat[i] = 1.0;
    const idx = i * 4;
    const r = imgData[idx];
    const g = imgData[idx + 1];
    const b = imgData[idx + 2];

    let bestDist = Infinity;
    let bestIndex = 0;
    for (let k = 0; k < 256; k++) {
      const dr = r - JET_LUT[k][0];
      const dg = g - JET_LUT[k][1];
      const db = b - JET_LUT[k][2];
      const dist = dr * dr + dg * dg + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = k;
        if (dist === 0) break;
      }
    }
    inten[i] = bestIndex / 255.0;
  }

  // Step 3: Normalized Gaussian convolution inside mask (removes colour-step banding)
  const sigma = options.sigma ?? Math.max(4.0, Math.min(w, h) * 0.022);
  const intenMasked = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) intenMasked[i] = inten[i] * maskFloat[i];

  const blurInten = gaussianBlur2D(intenMasked, w, h, sigma);
  const blurMask = gaussianBlur2D(maskFloat, w, h, sigma);

  const smoothMasked = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (mask[i] === 1) {
      smoothMasked[i] = blurInten[i] / (blurMask[i] + 1e-6);
    }
  }

  // Step 4: Area-averaging downsample to target grid (~140 x 360 cells)
  const targetMax = options.targetMaxGrid ?? 220;
  const step = Math.max(1, Math.round(Math.max(w, h) / targetMax));
  const gw = Math.max(8, Math.floor(w / step));
  const gh = Math.max(8, Math.floor(h / step));

  const values = new Float32Array(gw * gh);
  const outMask = new Uint8Array(gw * gh);
  const encoded = new Uint8Array(gw * gh);

  let minI = 1.0;
  let maxI = 0.0;
  let sumI = 0.0;
  let countI = 0;

  for (let gy = 0; gy < gh; gy++) {
    const y0 = gy * step;
    const y1 = Math.min(h, y0 + step);
    for (let gx = 0; gx < gw; gx++) {
      const x0 = gx * step;
      const x1 = Math.min(w, x0 + step);
      let areaVal = 0;
      let areaMask = 0;
      let totalPx = 0;
      for (let py = y0; py < y1; py++) {
        const row = py * w;
        for (let px = x0; px < x1; px++) {
          areaVal += smoothMasked[row + px] * maskFloat[row + px];
          areaMask += maskFloat[row + px];
          totalPx++;
        }
      }
      const avgMask = totalPx > 0 ? areaMask / totalPx : 0;
      const outIdx = gy * gw + gx;
      if (avgMask > 0.5) {
        const v = clamp01(areaVal / Math.max(areaMask, 1e-6));
        values[outIdx] = v;
        outMask[outIdx] = 1;
        encoded[outIdx] = Math.round(v * 254);
        if (v < minI) minI = v;
        if (v > maxI) maxI = v;
        sumI += v;
        countI++;
      } else {
        values[outIdx] = 0;
        outMask[outIdx] = 0;
        encoded[outIdx] = 255;
      }
    }
  }

  return {
    width: gw,
    height: gh,
    values,
    mask: outMask,
    encoded,
    minIntensity: countI > 0 ? minI : 0,
    maxIntensity: countI > 0 ? maxI : 0,
    meanIntensity: countI > 0 ? sumI / countI : 0,
  };
}

/**
 * Steps 5-6 of heatmap_to_3d.py:
 * Builds a watertight 3D BufferGeometry (top JET surface, bottom base plate, boundary side walls).
 */
export function buildThreeJSFootGeometry(
  grid: Heatmap3DGrid,
  heightScale = 60,
  baseHeight = 6
): THREE.BufferGeometry {
  const { width: W, height: H, values, mask } = grid;

  // Smooth interior pressure transitions (2-pass 3x3 weighted filter) and taper outer boundary rings
  // so the 3D surface slopes cleanly into the plinth without jagged pixel-cliff walls.
  let smoothVals = new Float32Array(values);
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(smoothVals);
    for (let j = 1; j < H - 1; j++) {
      for (let i = 1; i < W - 1; i++) {
        const cIdx = j * W + i;
        if (mask[cIdx] === 0) continue;
        let sum = smoothVals[cIdx] * 4;
        let wSum = 4;
        const neighbors = [cIdx - 1, cIdx + 1, cIdx - W, cIdx + W];
        for (const nb of neighbors) {
          if (mask[nb] === 1) {
            sum += smoothVals[nb];
            wSum += 1;
          }
        }
        next[cIdx] = sum / wSum;
      }
    }
    smoothVals = next;
  }

  const ring1 = new Uint8Array(W * H);
  const ring2 = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const cIdx = j * W + i;
      if (mask[cIdx] === 0) continue;
      if (
        i === 0 || i === W - 1 || j === 0 || j === H - 1 ||
        mask[cIdx - 1] === 0 || mask[cIdx + 1] === 0 || mask[cIdx - W] === 0 || mask[cIdx + W] === 0
      ) {
        ring1[cIdx] = 1;
      }
    }
  }
  for (let j = 1; j < H - 1; j++) {
    for (let i = 1; i < W - 1; i++) {
      const cIdx = j * W + i;
      if (mask[cIdx] === 0 || ring1[cIdx] === 1) continue;
      if (ring1[cIdx - 1] === 1 || ring1[cIdx + 1] === 1 || ring1[cIdx - W] === 1 || ring1[cIdx + W] === 1) {
        ring2[cIdx] = 1;
      }
    }
  }

  const T = new Int32Array(W * H).fill(-1);
  let n = 0;
  const pos: number[] = [];
  const col: number[] = [];

  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const idx = j * W + i;
      if (mask[idx] === 0) continue;
      const vRaw = smoothVals[idx];
      const taper = ring1[idx] ? 0.22 : ring2[idx] ? 0.62 : 1.0;
      const v = vRaw * taper;
      T[idx] = n++;
      pos.push(i - W / 2, baseHeight + heightScale * v, j - H / 2);
      const [r, g, b] = jetRgbFloat(vRaw);
      col.push(r, g, b);
    }
  }

  const idx: number[] = [];
  const edges = new Map<number, { c: number; u: number; w: number }>();
  const edgeKey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);

  const addTri = (a: number, b: number, c: number) => {
    idx.push(a, b, c);
    const pairs: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, w] of pairs) {
      const k = edgeKey(u, w);
      const existing = edges.get(k);
      if (existing) {
        existing.c += 1;
      } else {
        edges.set(k, { c: 1, u, w });
      }
    }
  };

  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const a = T[j * W + i];
      const b = T[j * W + i + 1];
      const c = T[(j + 1) * W + i];
      const d = T[(j + 1) * W + i + 1];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      addTri(a, c, b);
      addTri(b, c, d);
    }
  }

  const topN = n;
  const P = pos.slice();
  const C = col.slice();
  const I = idx.slice();

  // Bottom copy at y = 0
  for (let t = 0; t < topN; t++) {
    P.push(pos[3 * t], 0, pos[3 * t + 2]);
    C.push(0.18, 0.22, 0.3);
  }
  for (let k = 0; k < idx.length; k += 3) {
    I.push(topN + idx[k], topN + idx[k + 2], topN + idx[k + 1]);
  }

  // Side walls along boundary edges (count === 1)
  let m = P.length / 3;
  for (const e of edges.values()) {
    if (e.c !== 1) continue;
    const { u, w } = e;
    P.push(
      pos[3 * u], pos[3 * u + 1], pos[3 * u + 2],
      pos[3 * w], pos[3 * w + 1], pos[3 * w + 2],
      pos[3 * u], 0, pos[3 * u + 2],
      pos[3 * w], 0, pos[3 * w + 2]
    );
    C.push(
      col[3 * u] * 0.45 + 0.16, col[3 * u + 1] * 0.45 + 0.20, col[3 * u + 2] * 0.45 + 0.26,
      col[3 * w] * 0.45 + 0.16, col[3 * w + 1] * 0.45 + 0.20, col[3 * w + 2] * 0.45 + 0.26,
      0.16, 0.20, 0.28,
      0.16, 0.20, 0.28
    );
    I.push(m, m + 1, m + 2, m + 1, m + 3, m + 2);
    m += 4;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geometry.setIndex(I);
  geometry.computeBoundingBox();
  if (geometry.boundingBox) {
    const center = new THREE.Vector3();
    geometry.boundingBox.getCenter(center);
    geometry.translate(-center.x, 0, -center.z);
    geometry.computeBoundingBox();
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Shared offscreen WebGL snapshot renderer for single or bilateral 3D foot meshes.
 */
async function renderFootMeshesSnapshot(
  items: { heatmapDataUrl: string; offsetX: number }[],
  options: {
    heightScale?: number;
    yaw?: number;
    pitch?: number;
    dist?: number;
    width?: number;
    height?: number;
    background?: string;
    wireframe?: boolean;
  } = {}
): Promise<string> {
  const heightScale = options.heightScale ?? 42;
  const baseHeight = 3;
  const renderW = options.width ?? 520;
  const renderH = options.height ?? 640;

  const canvas = document.createElement('canvas');
  canvas.width = renderW;
  canvas.height = renderH;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(renderW, renderH, false);
  if (options.background) {
    renderer.setClearColor(options.background, 1);
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, renderW / renderH, 1, 5000);
  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.85));
  const sun = new THREE.DirectionalLight(0xffffff, 0.65);
  sun.position.set(-220, 420, 280);
  scene.add(sun);
  const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.35);
  fillLight.position.set(240, 260, -200);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xffffff, 0.25);
  rimLight.position.set(0, 180, -340);
  scene.add(rimLight);

  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  for (const item of items) {
    const grid = await extract3DIntensityGrid(item.heatmapDataUrl, { targetMaxGrid: 220 });
    const geometry = buildThreeJSFootGeometry(grid, heightScale, baseHeight);
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.05,
      wireframe: Boolean(options.wireframe),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.x = item.offsetX;
    group.add(mesh);
    geometries.push(geometry);
    materials.push(material);
  }
  scene.add(group);

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3(160, baseHeight + heightScale, 220);
  const center = new THREE.Vector3(0, size.y * 0.36, 0);
  if (!box.isEmpty()) {
    box.getSize(size);
    box.getCenter(center);
  }

  const yaw = options.yaw ?? 0.0;
  const pitch = options.pitch ?? 1.48;
  const radius = Math.max(size.length() * 0.5, 60);
  const fovRad = THREE.MathUtils.degToRad(camera.fov);
  const fovH = 2 * Math.atan(Math.tan(fovRad / 2) * (renderW / renderH));
  const minFov = Math.min(fovRad, fovH);
  const fitDist = (radius / Math.sin(minFov / 2)) * 1.18;
  const dist = Math.max(options.dist ?? 0, fitDist);
  const targetY = center.y * 0.85;

  camera.position.set(
    center.x + dist * Math.cos(pitch) * Math.sin(yaw),
    targetY + dist * Math.sin(pitch),
    center.z + dist * Math.cos(pitch) * Math.cos(yaw)
  );
  camera.lookAt(center.x, targetY, center.z);
  renderer.render(scene, camera);

  // Auto-crop excess empty background margin around the rendered 3D foot mesh
  let dataUrl = canvas.toDataURL('image/png');
  try {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = renderW;
    tmpCanvas.height = renderH;
    const tCtx = tmpCanvas.getContext('2d', { willReadFrequently: true });
    if (tCtx) {
      tCtx.drawImage(canvas, 0, 0);
      const px = tCtx.getImageData(0, 0, renderW, renderH).data;
      let minX = renderW, maxX = -1, minY = renderH, maxY = -1;
      for (let y = 0; y < renderH; y++) {
        const row = y * renderW * 4;
        for (let x = 0; x < renderW; x++) {
          const i = row + x * 4;
          if (px[i + 3] > 10 && (px[i] < 248 || px[i + 1] < 248 || px[i + 2] < 248)) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX > minX && maxY > minY) {
        const pad = Math.max(4, Math.round(Math.max(maxX - minX, maxY - minY) * 0.025));
        const cx0 = Math.max(0, minX - pad);
        const cy0 = Math.max(0, minY - pad);
        const cx1 = Math.min(renderW - 1, maxX + pad);
        const cy1 = Math.min(renderH - 1, maxY + pad);
        const cw = Math.max(1, cx1 - cx0 + 1);
        const ch = Math.max(1, cy1 - cy0 + 1);
        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = cw;
        cropCanvas.height = ch;
        const cCtx = cropCanvas.getContext('2d');
        if (cCtx) {
          cCtx.fillStyle = options.background || '#ffffff';
          cCtx.fillRect(0, 0, cw, ch);
          cCtx.drawImage(tmpCanvas, cx0, cy0, cw, ch, 0, 0, cw, ch);
          dataUrl = cropCanvas.toDataURL('image/png');
        }
      }
    }
  } catch {
    // Non-fatal fallback to uncropped 3D snapshot
  }

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  renderer.dispose();
  return dataUrl;
}

/**
 * Renders a high-resolution static 3D PNG snapshot offscreen for direct printing and PDF report embedding.
 */
export async function render3DSnapshotDataUrl(
  heatmapDataUrl: string,
  options: {
    heightScale?: number;
    yaw?: number;
    pitch?: number;
    dist?: number;
    width?: number;
    height?: number;
    background?: string;
    wireframe?: boolean;
  } = {}
): Promise<string> {
  return renderFootMeshesSnapshot([{ heatmapDataUrl, offsetX: 0 }], options);
}

/**
 * Renders a bilateral (both Left & Right) 3D PNG snapshot offscreen for clinical reports.
 */
export async function renderBilateral3DSnapshotDataUrl(
  leftHeatmapDataUrl: string | null,
  rightHeatmapDataUrl: string | null,
  options: {
    heightScale?: number;
    yaw?: number;
    pitch?: number;
    dist?: number;
    width?: number;
    height?: number;
    background?: string;
    wireframe?: boolean;
  } = {}
): Promise<string> {
  const items: { heatmapDataUrl: string; offsetX: number }[] = [];
  if (leftHeatmapDataUrl && rightHeatmapDataUrl) {
    items.push({ heatmapDataUrl: leftHeatmapDataUrl, offsetX: -85 });
    items.push({ heatmapDataUrl: rightHeatmapDataUrl, offsetX: 85 });
  } else if (leftHeatmapDataUrl) {
    items.push({ heatmapDataUrl: leftHeatmapDataUrl, offsetX: 0 });
  } else if (rightHeatmapDataUrl) {
    items.push({ heatmapDataUrl: rightHeatmapDataUrl, offsetX: 0 });
  }
  if (items.length === 0) return '';
  return renderFootMeshesSnapshot(items, {
    ...options,
    width: options.width ?? 680,
    height: options.height ?? 560,
  });
}
