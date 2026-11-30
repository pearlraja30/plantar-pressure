/**
 * End-to-End Runtime Functional Validation Suite
 * Executes real TypeScript modules (Image Processing, Report Metrics, jsPDF, Three.js 3D, Auth/DB)
 * Run with: node_modules/.bin/jiti scripts/e2e_functional_validation.ts
 */

import {
  computePCA,
  findLineIntersection,
  rotatePoint,
  morphologicalClose,
  traceAllOutlines,
  computePolygonArea,
  normalizeAngleRad,
} from '../src/services/podoIMatProcessing';
import { computeComprehensiveReportData } from '../src/services/reportMetricsService';
import {
  generateClinicalReportPdf,
  generateBilateralClubbedReportPdf,
  cleanScannerModelName,
} from '../src/services/reportPdfService';
import {
  jetRgbFloat,
  buildThreeJSFootGeometry,
  Heatmap3DGrid,
} from '../src/services/heatmap3DService';
import { computeSha256 } from '../src/services/storageUtils';
import {
  dbService,
  encryptPassword,
  verifyPassword,
} from '../src/services/dbService';
import { AnalysisCase, Patient } from '../src/types';
import * as THREE from 'three';

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string, detail?: string) {
  if (cond) {
    console.log(`  [PASS] ${name}${detail ? ` — ${detail}` : ''}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${name}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

async function run() {
  console.log('======================================================================');
  console.log('  PODOPRESS END-TO-END RUNTIME FUNCTIONAL VALIDATION');
  console.log('======================================================================\n');

  // --------------------------------------------------------------------------
  // 1. IMAGE PROCESSING & PODO I MAT GEOMETRY (RUNTIME EXECUTION)
  // --------------------------------------------------------------------------
  console.log('--- 1. Image Processing & Podo I Mat Geometry ---');
  const w = 100;
  const h = 220;
  const bin = new Uint8Array(w * h);
  // Draw a realistic foot silhouette (heel + midfoot + ball + toes)
  for (let y = 20; y < 200; y++) {
    const relY = (200 - y) / 180; // 0 = heel, 1 = toes
    let halfW = 18;
    if (relY > 0.58 && relY < 0.85) halfW = 28; // ball
    else if (relY >= 0.30 && relY <= 0.58) halfW = 11; // midfoot arch
    else if (relY >= 0.85) halfW = 24; // toes
    for (let x = 50 - halfW; x <= 50 + halfW; x++) {
      bin[y * w + x] = 1;
    }
  }
  // Introduce a 1px hole inside the heel
  bin[180 * w + 50] = 0;

  const closed = morphologicalClose(bin, w, h, 2);
  assert(closed[180 * w + 50] === 1, 'morphologicalClose seals 1px interior hole');

  const outlines = traceAllOutlines(closed, w, h);
  assert(outlines.length >= 1 && outlines[0].length > 80, 'traceAllOutlines extracts closed foot boundary', `points=${outlines[0]?.length}`);

  const areaPx = computePolygonArea(outlines[0]);
  assert(areaPx > 5000, 'computePolygonArea computes positive plantar area', `areaPx=${Math.round(areaPx)}`);

  const pca = computePCA(outlines[0]);
  const dirNorm = Math.hypot(pca.direction.x, pca.direction.y);
  assert(Math.abs(dirNorm - 1.0) < 1e-4, 'computePCA returns unit principal axis');

  const inter = findLineIntersection({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 10 }, { x: 1, y: -1 });
  assert(inter !== null && Math.abs(inter.x - 5) < 1e-4 && Math.abs(inter.y - 5) < 1e-4, 'findLineIntersection solves 2D intersection');

  const rot = rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, Math.PI / 2);
  assert(Math.abs(rot.x) < 1e-4 && Math.abs(rot.y - 1) < 1e-4, 'rotatePoint rotates 90 deg cleanly');
  assert(Math.abs(normalizeAngleRad(Math.PI * 3) - Math.PI) < 1e-4, 'normalizeAngleRad normalizes angle');

  // --------------------------------------------------------------------------
  // 2. REPORT METRICS ENGINE (BILATERAL + MANUAL MEASUREMENTS)
  // --------------------------------------------------------------------------
  console.log('\n--- 2. Comprehensive 4-Page Report Metrics Engine ---');
  const mockPatient: Patient = {
    id: 'pat-e2e-1',
    mrn: 'PP-E2E-001',
    name: 'Rajesh Kumar',
    dateOfBirth: '1974-05-10',
    gender: 'Male',
    weightKg: 78,
    heightCm: 168,
    phone: '+91 9876543210',
    referringDoctor: 'Dr. A. Sharma',
    clinicalNotes: 'Bilateral plantar pressure screening',
    createdAt: '2026-11-30T10:00:00.000Z',
  };

  const makeCase = (side: 'Left' | 'Right', len: number, width: number, heel: number, ai: number, peakCat: 'C5' | 'C6', peakReg: string): AnalysisCase => ({
    id: `case-${side.toLowerCase()}`,
    caseNumber: 'PPA-2026-E2E',
    patientId: mockPatient.id,
    footSide: side,
    indication: mockPatient.clinicalNotes,
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    operatorName: 'S. Devi',
    clinicName: 'Technomind Healthcare Systems',
    rawScanDataUrl: '',
    processedHeatMapDataUrl: '',
    scanMetadata: {
      scannerModel: 'Epson EcoTank / L-Series (L3250 / L3210 / L3150 / L4150)',
      scannerDriver: 'WIA',
      dpi: 300,
      colorMode: 'RGB',
      orientationDeg: 0,
      captureTimestamp: '2026-11-30T10:00:00.000Z',
    },
    qcResult: {
      passed: true,
      score: 94,
      flags: { isBlank: false, isClipped: false, isLowResolution: false, isBlurred: false, isLowContrast: false },
      detectedDpi: 300,
      warnings: [],
    },
    algorithmVersion: 'v2.0.0',
    categoryDistribution: [
      { category: 'C1', percentage: 40, areaMm2: 4500 },
      { category: 'C2', percentage: 20, areaMm2: 2200 },
      { category: 'C3', percentage: 15, areaMm2: 1700 },
      { category: 'C4', percentage: 12, areaMm2: 1300 },
      { category: 'C5', percentage: 8, areaMm2: 900 },
      { category: 'C6', percentage: 5, areaMm2: 600 },
    ],
    regionalAnalysis: {
      forefootContactPct: 49.4,
      midfootContactPct: side === 'Left' ? 19.7 : 22.8,
      hindfootContactPct: side === 'Left' ? 31.0 : 27.8,
      halluxContactPct: 5.5,
      peakContactCategory: peakCat,
      peakRegion: peakReg,
      contactAreaCm2: side === 'Left' ? 112.4 : 121.7,
      cavanaghArchIndex: ai,
      archClassification: ai > 0.26 ? 'Flat Foot (Pes Planus)' : 'Normal Arch',
      chippauxSmirakIndex: side === 'Left' ? 32.4 : 36.9,
      staheliIndex: side === 'Left' ? 0.5 : 0.58,
      diabeticUlcerRisk: {
        iwgdfRiskCategory: 2,
        riskLabel: 'Moderate Risk',
        offloadingDepthMm: 6,
        focalHyperpressureAlert: true,
        recommendations: ['Metatarsal offloading pad'],
      },
    },
    landmarks: {
      heelCenter: { x: 100, y: 200 },
      heelMedial: { x: 80, y: 200 },
      heelLateral: { x: 120, y: 200 },
      metatarsal1: { x: 75, y: 80 },
      metatarsal5: { x: 135, y: 90 },
      longestToe: { x: 95, y: 20 },
      archApex: { x: 85, y: 140 },
    },
    orthoticMeasurements: {
      footLengthMm: len,
      forefootWidthMm: width,
      heelWidthMm: heel,
      ballGirthMm: Math.round(width * 2.45),
      archIndex: ai,
      archType: ai > 0.26 ? 'Flat Foot (Pes Planus)' : 'Normal Arch',
      scaleMmPerPixel: 0.085,
      measurementMethod: 'Podo I Mat 39-Step PCA Morphometry',
      calibratedAt: '2026-11-30T10:00:00.000Z',
      recommendations: ['Medial arch contour'],
    },
    syncStatus: 'synced',
    integrityHash: 'test-hash',
  });

  const leftCase = makeCase('Left', 254.8, 97.2, 62.4, 0.23, 'C5', '2nd–3rd MT heads');
  const rightCase = makeCase('Right', 256.1, 99.6, 63.9, 0.265, 'C6', '1st MT head');

  const reportData = computeComprehensiveReportData(
    { regionalAnalysis: leftCase.regionalAnalysis, orthoticMeasurements: leftCase.orthoticMeasurements, qcResult: leftCase.qcResult },
    { regionalAnalysis: rightCase.regionalAnalysis, orthoticMeasurements: rightCase.orthoticMeasurements, qcResult: rightCase.qcResult },
    leftCase,
    rightCase,
    { left: { instepHeightMm: 67.9, navicularHeightMm: 20.5, heelSlantDeg: 1.7 }, right: { instepHeightMm: 65.9, navicularHeightMm: 14.8, heelSlantDeg: 1.1 } }
  );

  assert(reportData.left.footLengthMm === 254.8 && reportData.right.footLengthMm === 256.1, 'Report preserves exact image-measured foot lengths');
  assert(reportData.left.regions.length === 8 && reportData.right.regions.length === 8, 'Report computes all 8 plantar sub-regions bilaterally');
  assert(reportData.highestFoot === 'Right' && reportData.highestCategory === 'C6', 'Report identifies highest peak foot & category', `${reportData.highestFoot} ${reportData.highestCategory}`);
  assert(reportData.left.heights.H01 === 20.5 && reportData.right.angles.A03 === 1.1, 'Report propagates manual navicular height & heel slant angle');
  assert(Object.keys(reportData.left.lengths).length === 15 && Object.keys(reportData.left.widths).length === 9, 'Report computes full L01-L15 and W01-W09 tables');

  // --------------------------------------------------------------------------
  // 3. END-TO-END PDF GENERATION (4 PAGES + OPTIONAL 5TH 3D PAGE)
  // --------------------------------------------------------------------------
  console.log('\n--- 3. End-to-End PDF Generation (jsPDF) ---');
  assert(cleanScannerModelName('Epson EcoTank / L-Series (L3250 / L3210)') === 'Epson EcoTank (L3210 Series)', 'cleanScannerModelName formats scanner name cleanly');

  const doc4 = await generateClinicalReportPdf(leftCase, mockPatient, { include3dInPrint: false });
  const pages4 = doc4.getNumberOfPages();
  const pdfOut4 = doc4.output('arraybuffer');
  assert(pages4 === 4, 'generateClinicalReportPdf produces 4 pages without 3D', `pages=${pages4}`);
  assert(pdfOut4.byteLength > 2000, '4-page PDF has valid non-empty byte buffer', `bytes=${pdfOut4.byteLength}`);

  // Minimal 1x1 PNG data URL for 3D snapshot embedding test
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const doc5 = await generateBilateralClubbedReportPdf(leftCase, rightCase, mockPatient, {
    include3dInPrint: true,
    left3DSnapshot: tinyPng,
    right3DSnapshot: tinyPng,
  });
  const pages5 = doc5.getNumberOfPages();
  const pdfOut5 = doc5.output('arraybuffer');
  assert(pages5 === 5, 'generateBilateralClubbedReportPdf produces 5 pages with 3D enabled', `pages=${pages5}`);
  assert(pdfOut5.byteLength > pdfOut4.byteLength, '5-page PDF embeds 3D page cleanly', `bytes=${pdfOut5.byteLength}`);

  // --------------------------------------------------------------------------
  // 4. 3D FOOT GEOMETRY & ORIENTATION VALIDATION (THREE.JS)
  // --------------------------------------------------------------------------
  console.log('\n--- 4. 3D Foot Geometry & Bounding-Box Centering ---');
  const gw = 50;
  const gh = 110;
  const vals = new Float32Array(gw * gh);
  const gMask = new Uint8Array(gw * gh);
  const enc = new Uint8Array(gw * gh);
  for (let y = 10; y < 100; y++) {
    for (let x = 15; x < 35; x++) {
      const idx = y * gw + x;
      gMask[idx] = 1;
      const v = y > 75 ? 0.9 : y < 40 ? 0.8 : 0.3;
      vals[idx] = v;
      enc[idx] = Math.round(v * 254);
    }
  }

  const [r0, g0, b0] = jetRgbFloat(0.0);
  const [r5, g5, b5] = jetRgbFloat(0.5);
  const [r1, g1, b1] = jetRgbFloat(1.0);
  assert(b0 > r0 && g5 > 0.9 && r1 > b1, 'jetRgbFloat maps 0->Blue, 0.5->Green, 1.0->Red');

  const grid: Heatmap3DGrid = {
    width: gw,
    height: gh,
    values: vals,
    mask: gMask,
    encoded: enc,
    minIntensity: 0.3,
    maxIntensity: 0.9,
    meanIntensity: 0.6,
  };
  const geom = buildThreeJSFootGeometry(grid, 60, 6);
  const posAttr = geom.getAttribute('position');
  const colAttr = geom.getAttribute('color');
  const indexAttr = geom.getIndex();
  assert(posAttr.count > 0 && colAttr.count === posAttr.count, '3D BufferGeometry builds valid vertices & colors', `verts=${posAttr.count}`);
  assert(indexAttr !== null && indexAttr.count > 0 && indexAttr.count % 3 === 0, '3D BufferGeometry builds valid watertight triangle index', `tris=${(indexAttr?.count || 0) / 3}`);

  geom.computeBoundingBox();
  const box = geom.boundingBox!;
  const center = new THREE.Vector3();
  box.getCenter(center);
  assert(Math.abs(center.x) < 1e-4 && Math.abs(center.z) < 1e-4, '3D geometry is centered at origin (X=0, Z=0)', `cx=${center.x.toFixed(4)}, cz=${center.z.toFixed(4)}`);
  assert(box.min.y === 0 && box.max.y <= 66, '3D geometry base sits at Y=0 and peak <= baseHeight+heightScale', `minY=${box.min.y}, maxY=${box.max.y.toFixed(1)}`);

  // --------------------------------------------------------------------------
  // 5. CRYPTO & SECURITY VALIDATION
  // --------------------------------------------------------------------------
  console.log('\n--- 5. Security & Hashing ---');
  const hash = computeSha256('podopress-e2e');
  assert(hash.length === 64, 'computeSha256 produces 64-char hex digest');
  const encPw = encryptPassword('Clinic@2026');
  assert(verifyPassword('Clinic@2026', encPw) && !verifyPassword('Wrong', encPw), 'encryptPassword & verifyPassword round-trip accurately');
  assert(dbService.formatMeasurement(297, 'mm') === '297 mm' && dbService.formatMeasurement(297, 'cm') === '29.7 cm', 'dbService.formatMeasurement formats mm & cm accurately');

  console.log('\n======================================================================');
  console.log(`E2E VALIDATION SUMMARY: ${passed} PASSED, ${failed} FAILED out of ${passed + failed} CHECKS`);
  console.log('======================================================================');
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error('E2E validation crashed:', err);
  process.exit(1);
});
