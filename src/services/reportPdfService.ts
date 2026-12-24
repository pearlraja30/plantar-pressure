// Medical Report Generation Service (PPA-SW-TF-001 Appendix A & Section 10)
import jsPDF from 'jspdf';
import { AnalysisCase, ClinicalCategory, Patient } from '../types';
import { computeComprehensiveReportData, MeasurementSourceTag } from './reportMetricsService';
import { cropFootZoneDataUrl } from './imageProcessingService';
import { renderRawImpressionWithOutline, trimWhiteMarginsFromDataUrl } from './impressionDetectionService';
import { EGYPTIAN_TOE_DATA_URL, ROMAN_TOE_DATA_URL, GREEK_TOE_DATA_URL } from '../assets/toeTypesReferenceDataUrl';
import {
  ARCH_MID_HIGH_DATA_URL,
  ARCH_NORMAL_DATA_URL,
  ARCH_MILD_FLAT_DATA_URL,
  ARCH_MODERATE_FLAT_DATA_URL,
  ARCH_SEVERE_FLAT_DATA_URL,
} from '../assets/archTypesReferenceDataUrl';
import { LENGTH_MEASUREMENT_REFERENCE_DATA_URL } from '../assets/lengthMeasurementReferenceDataUrl';
import { WIDTH_MEASUREMENT_REFERENCE_DATA_URL } from '../assets/widthMeasurementReferenceDataUrl';
import { HEIGHT_MEASUREMENT_REFERENCE_DATA_URL } from '../assets/heightMeasurementReferenceDataUrl';
import { GIRTH_MEASUREMENT_REFERENCE_DATA_URL } from '../assets/girthMeasurementReferenceDataUrl';
import { dbService } from './dbService';
import { resolvePdfFont } from './systemFontsService';

const CAT_LABEL: Record<ClinicalCategory, string> = {
  C1: 'Minimal',
  C2: 'Low',
  C3: 'Moderate',
  C4: 'Elevated',
  C5: 'High',
  C6: 'Very high',
};

const stripCategoryCodes = (text: string): string =>
  text
    .replace(/\s*\(C[1-6]\)/g, '')
    .replace(/\bC1\b/g, 'Minimal')
    .replace(/\bC2\b/g, 'Low')
    .replace(/\bC3\b/g, 'Moderate')
    .replace(/\bC4\b/g, 'Elevated')
    .replace(/\bC5\b/g, 'High')
    .replace(/\bC6\b/g, 'Very high');

/**
 * Safely adds an image to jsPDF document with automatic format inference (PNG/JPEG/WEBP)
 * and error recovery to avoid blank spots or hard crashes.
 */
function safeAddImageToDoc(
  doc: jsPDF,
  dataUrl: string,
  x: number,
  y: number,
  w: number,
  h: number,
  fallbackLabel: string = '[Scan Preview Available]'
) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(fallbackLabel, x + 4, y + h / 2);
    return;
  }
  let format = 'PNG';
  if (dataUrl.includes('image/jpeg') || dataUrl.includes('image/jpg')) {
    format = 'JPEG';
  } else if (dataUrl.includes('image/webp')) {
    format = 'WEBP';
  }
  let drawX = x;
  let drawY = y;
  let drawW = w;
  let drawH = h;
  try {
    const props = doc.getImageProperties(dataUrl);
    if (props && props.width > 0 && props.height > 0) {
      const scale = Math.min(w / props.width, h / props.height);
      drawW = props.width * scale;
      drawH = props.height * scale;
      drawX = x + (w - drawW) / 2;
      drawY = y + (h - drawH) / 2;
    }
  } catch {
    // Fallback to provided box dimensions if image properties cannot be parsed
  }
  try {
    doc.addImage(dataUrl, format, drawX, drawY, drawW, drawH);
  } catch {
    try {
      doc.addImage(dataUrl, '', drawX, drawY, drawW, drawH);
    } catch (fallbackErr) {
      console.warn('Failed to embed image in PDF report:', fallbackErr);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(fallbackLabel, x + 4, y + h / 2);
    }
  }
}

/**
 * Formats verbose multi-model scanner hardware strings into clean, professional labels
 * that fit crisply within tabular columns without truncation or bleed.
 */
export function cleanScannerModelName(raw: string | undefined): string {
  if (!raw) return 'Diagnostic Flatbed Scanner';
  const str = raw.trim();
  if (str.includes('EcoTank') || str.includes('L-Series')) {
    if (str.includes('L3210')) return 'Epson EcoTank (L3210 Series)';
    if (str.includes('L3250')) return 'Epson EcoTank (L3250 Series)';
    if (str.includes('L3150')) return 'Epson EcoTank (L3150 Series)';
    if (str.includes('L4150')) return 'Epson EcoTank (L4150 Series)';
    return 'Epson EcoTank L-Series';
  }
  return str
    .replace(/\s*\(Default\s+Printer(?:\s+cum\s+Scanner)?\)/gi, '')
    .replace(/cum Scanner/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Replaces non-WinAnsi Unicode glyphs (e.g. ≈, ≥, ≤, Δ, →) with ASCII-safe equivalents
 * so jsPDF's built-in Helvetica font never switches into UTF-16 spacing/glyph corruption.
 */
function sanitizePdfText(text: string): string {
  return text
    .replace(/≈/g, '~')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/Δ/g, 'Diff')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/✓/g, 'OK')
    .replace(/[^\x00-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, '');
}

/**
 * Safely prints text inside a table cell with strict boundary clipping / ellipsis truncation
 * to guarantee zero horizontal bleed, zero column collisions, and zero text overlays.
 */
function drawSafeCellText(
  doc: jsPDF,
  text: string | number | undefined | null,
  x: number,
  y: number,
  maxW: number,
  options?: { align?: 'left' | 'center' | 'right' }
) {
  if (text === undefined || text === null || text === '') {
    doc.text('—', x, y, options);
    return;
  }
  const str = sanitizePdfText(String(text).trim());
  if (doc.getTextWidth(str) <= maxW) {
    doc.text(str, x, y, options);
    return;
  }
  let truncated = str;
  while (truncated.length > 0 && doc.getTextWidth(truncated + '…') > maxW) {
    truncated = truncated.slice(0, -1);
  }
  doc.text(truncated.trim() + '…', x, y, options);
}

export interface Report3DPrintOptions {
  include3dInPrint?: boolean;
  left3DSnapshot?: string | null;
  right3DSnapshot?: string | null;
  bilateral3DSnapshot?: string | null;
  includeDimensionsInPdf?: boolean;
}

const CAT_RGB: Record<ClinicalCategory, [number, number, number]> = {
  C1: [37, 99, 235],
  C2: [8, 145, 178],
  C3: [16, 185, 129],
  C4: [234, 179, 8],
  C5: [249, 115, 22],
  C6: [220, 38, 38],
};

function drawSourcePill(doc: jsPDF, source: MeasurementSourceTag, x: number, y: number) {
  const rgb: [number, number, number] =
    source === 'Measured' ? [13, 148, 136] : source === 'Estimated' ? [217, 119, 6] : [100, 116, 139];
  doc.setFillColor(...rgb);
  doc.roundedRect(x, y - 3.2, 16, 4.2, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.8);
  doc.setTextColor(255, 255, 255);
  doc.text(source, x + 8, y - 0.3, { align: 'center' });
}

function drawCategoryPill(doc: jsPDF, cat: ClinicalCategory, x: number, y: number) {
  doc.setFillColor(...CAT_RGB[cat]);
  doc.roundedRect(x, y - 3.2, 13.5, 4.2, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(255, 255, 255);
  doc.text(CAT_LABEL[cat], x + 6.75, y - 0.3, { align: 'center' });
}

async function append3DSurfacePage(
  doc: jsPDF,
  drawHeader: (pageNum: number, title: string) => void,
  drawFooter: (pageNum: number) => void,
  totalPages: number,
  options?: Report3DPrintOptions
) {
  if (!options?.include3dInPrint) return;
  const hasLeft = Boolean(options.left3DSnapshot);
  const hasRight = Boolean(options.right3DSnapshot);
  const hasBilateral = Boolean(options.bilateral3DSnapshot);
  if (!hasLeft && !hasRight && !hasBilateral) return;

  const [left3DImg, right3DImg, bilat3DImg] = await Promise.all([
    options.left3DSnapshot ? trimWhiteMarginsFromDataUrl(options.left3DSnapshot) : Promise.resolve(''),
    options.right3DSnapshot ? trimWhiteMarginsFromDataUrl(options.right3DSnapshot) : Promise.resolve(''),
    options.bilateral3DSnapshot ? trimWhiteMarginsFromDataUrl(options.bilateral3DSnapshot) : Promise.resolve(''),
  ]);

  doc.addPage();
  drawHeader(totalPages, '3D PLANTAR LOAD SURFACE RECONSTRUCTION');

  const margin = 12;
  const contentWidth = 210 - margin * 2;
  let curY = 30;

  doc.setFillColor(13, 148, 136);
  doc.roundedRect(margin, curY, contentWidth, 6, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('3D PLANTAR LOAD SURFACE RECONSTRUCTION (RELATIVE INTENSITY)', margin + 3, curY + 4.3);
  curY += 8;

  const boxW = hasLeft && hasRight ? (contentWidth - 6) / 2 : contentWidth;
  const boxH = hasBilateral ? 116 : 228;

  if (hasLeft && left3DImg) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, curY, boxW, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('LEFT FOOT · 3D VIEW', margin + boxW / 2, curY + 5.5, { align: 'center' });
    safeAddImageToDoc(doc, left3DImg, margin + 2, curY + 8, boxW - 4, boxH - 10);
  }

  if (hasRight && right3DImg) {
    const rx = hasLeft ? margin + boxW + 6 : margin;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(rx, curY, boxW, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('RIGHT FOOT · 3D VIEW', rx + boxW / 2, curY + 5.5, { align: 'center' });
    safeAddImageToDoc(doc, right3DImg, rx + 2, curY + 8, boxW - 4, boxH - 10);
  }

  if (hasBilateral && bilat3DImg) {
    if (hasLeft || hasRight) curY += boxH + 4;
    const bilatH = (hasLeft || hasRight) ? 116 : 228;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, curY, contentWidth, bilatH, 2, 2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('BILATERAL (LEFT & RIGHT) · 3D VIEW', margin + contentWidth / 2, curY + 5.5, { align: 'center' });
    safeAddImageToDoc(doc, bilat3DImg, margin + 2, curY + 8, contentWidth - 4, bilatH - 10);
    curY += bilatH + 4;
  } else {
    curY += boxH + 4;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Note: 3D vertical extrusion height represents relative ink intensity, not calibrated kPa pressure.',
    margin,
    curY
  );
  drawFooter(totalPages);
}

async function appendDimensionsSummaryPage(
  doc: jsPDF,
  drawHeader: (pageNum: number, title: string) => void,
  drawFooter: (pageNum: number) => void,
  pageNum: number,
  leftCase: AnalysisCase | null,
  rightCase: AnalysisCase | null,
  data: ReturnType<typeof computeComprehensiveReportData>
) {
  doc.addPage();
  drawHeader(pageNum, 'FOOT DIMENSIONS MEASUREMENT REPORT');

  const margin = 12;
  const contentWidth = 210 - margin * 2;
  let curY = 30;

  doc.setFillColor(13, 148, 136);
  doc.roundedRect(margin, curY, contentWidth, 6, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('BILATERAL FOOT DIMENSIONS SUMMARY (LENGTH / WIDTH / HEEL WIDTH)', margin + 3, curY + 4.2);
  curY += 9;

  const deltaStr = (l: number, r: number) => {
    const d = r - l;
    return `${d >= 0 ? '+' : ''}${d.toFixed(1)} mm`;
  };

  doc.setFillColor(11, 25, 44);
  doc.rect(margin, curY, contentWidth, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  const cols = [margin + 3, margin + 58, margin + 92, margin + 126, margin + 154];
  ['DIMENSION', 'LEFT FOOT', 'RIGHT FOOT', 'VARIANCE', 'METHOD'].forEach((h, i) => doc.text(h, cols[i], curY + 3.8));
  curY += 5.5;

  const dimRows = [
    ['Foot Height (Length)', `${data.left.footLengthMm.toFixed(1)} mm`, `${data.right.footLengthMm.toFixed(1)} mm`, deltaStr(data.left.footLengthMm, data.right.footLengthMm), 'Heel-to-toe axis'],
    ['Foot Width (Ball)', `${data.left.forefootWidthMm.toFixed(1)} mm`, `${data.right.forefootWidthMm.toFixed(1)} mm`, deltaStr(data.left.forefootWidthMm, data.right.forefootWidthMm), 'Transverse ball span'],
    ['Heel Width (Calcaneal)', `${data.left.heelWidthMm.toFixed(1)} mm`, `${data.right.heelWidthMm.toFixed(1)} mm`, deltaStr(data.left.heelWidthMm, data.right.heelWidthMm), 'Widest heel row'],
    ['Midfoot Min Width', `${data.left.midfootMinWidthMm.toFixed(1)} mm`, `${data.right.midfootMinWidthMm.toFixed(1)} mm`, deltaStr(data.left.midfootMinWidthMm, data.right.midfootMinWidthMm), 'Minimum midfoot'],
    ['High Pressure Peak', `${data.left.peakRegion} (${CAT_LABEL[data.left.peakCategory]})`, `${data.right.peakRegion} (${CAT_LABEL[data.right.peakCategory]})`, '—', 'Max plantar peak'],
  ];

  dimRows.forEach((row, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, curY, contentWidth, 6, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text(row[0], cols[0], curY + 4.1);
    doc.text(row[1], cols[1], curY + 4.1);
    doc.text(row[2], cols[2], curY + 4.1);
    doc.setFont('helvetica', 'normal');
    doc.text(row[3], cols[3], curY + 4.1);
    doc.text(row[4], cols[4], curY + 4.1);
    curY += 6;
  });

  curY += 6;
  const imgBoxW = (contentWidth - 8) / 2;
  const imgBoxH = 94;
  const lImg = leftCase?.annotatedHeatMapDataUrl || leftCase?.processedHeatMapDataUrl || leftCase?.rawScanDataUrl || '';
  const rImg = rightCase?.annotatedHeatMapDataUrl || rightCase?.rightAnnotatedHeatMapDataUrl || rightCase?.processedHeatMapDataUrl || rightCase?.rightProcessedHeatMapDataUrl || rightCase?.rightRawScanDataUrl || '';
  const outlineColor = dbService.getSettingsSync().clinical?.reportOutlineColor || '#dc2626';
  const lRawImg = leftCase?.rawScanDataUrl
    ? await renderRawImpressionWithOutline(leftCase.rawScanDataUrl, outlineColor, {
        lengthMm: data.left.footLengthMm,
        widthMm: data.left.forefootWidthMm,
        heelWidthMm: data.left.heelWidthMm,
      })
    : '';
  const rawRightSrc = rightCase?.rightRawScanDataUrl || (rightCase?.footSide === 'Right' ? rightCase?.rawScanDataUrl : '') || '';
  const rRawImg = rawRightSrc
    ? await renderRawImpressionWithOutline(rawRightSrc, outlineColor, {
        lengthMm: data.right.footLengthMm,
        widthMm: data.right.forefootWidthMm,
        heelWidthMm: data.right.heelWidthMm,
      })
    : '';

  const drawDimImageRow = (rowY: number, leftTitle: string, leftSrc: string, rightTitle: string, rightSrc: string) => {
    [
      [leftTitle, leftSrc, margin],
      [rightTitle, rightSrc, margin + imgBoxW + 8],
    ].forEach(([label, src, xPos]) => {
      const bx = xPos as number;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(bx, rowY, imgBoxW, imgBoxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(label as string, bx + imgBoxW / 2, rowY + 5.5, { align: 'center' });
      if (src) safeAddImageToDoc(doc, src as string, bx + 6, rowY + 9, imgBoxW - 12, imgBoxH - 12);
    });
  };

  drawDimImageRow(curY, 'LEFT FOOT · OUTLINE & DIMENSIONS', lImg, 'RIGHT FOOT · OUTLINE & DIMENSIONS', rImg);
  drawDimImageRow(curY + imgBoxH + 4, 'LEFT FOOT · CAPTURED IMPRESSION', lRawImg, 'RIGHT FOOT · CAPTURED IMPRESSION', rRawImg);

  drawFooter(pageNum);
}

async function buildComprehensive4PagePdf(
  leftCase: AnalysisCase | null,
  rightCase: AnalysisCase | null,
  patient: Patient,
  options?: Report3DPrintOptions
): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const primaryCase = leftCase || rightCase!;
  const has3D = Boolean(
    options?.include3dInPrint && (options.left3DSnapshot || options.right3DSnapshot || options.bilateral3DSnapshot)
  );
  const hasDim = Boolean(options?.includeDimensionsInPdf);
  const totalPages = 4 + (has3D ? 1 : 0) + (hasDim ? 1 : 0);

  const data = computeComprehensiveReportData(
    leftCase ? { regionalAnalysis: leftCase.regionalAnalysis, orthoticMeasurements: leftCase.orthoticMeasurements, qcResult: leftCase.qcResult } : null,
    rightCase ? { regionalAnalysis: rightCase.regionalAnalysis, orthoticMeasurements: rightCase.orthoticMeasurements, qcResult: rightCase.qcResult } : null,
    leftCase,
    rightCase,
    primaryCase.manualMeasurements
  );

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const clinicName = primaryCase.clinicName || 'Technomind Healthcare Systems';
  const reportNumber = primaryCase.caseNumber || `PPA-${new Date().getFullYear()}-${patient.mrn || '001'}`;
  const examDate = new Date(primaryCase.createdAt || Date.now()).toLocaleDateString('en-GB').replace(/\//g, '-');
  const ageYears = patient.dateOfBirth
    ? `${Math.max(1, new Date().getFullYear() - new Date(patient.dateOfBirth).getFullYear())} y`
    : '42 y';
  const genderLabel = (patient.gender || 'Male').charAt(0).toUpperCase() + (patient.gender || 'male').slice(1);
  const bmi =
    patient.heightCm && patient.weightKg
      ? `${(patient.weightKg / Math.pow(patient.heightCm / 100, 2)).toFixed(1)} kg/m²`
      : '—';

  const drawHeader = (pageNum: number, title: string) => {
    doc.setFillColor(11, 25, 44);
    doc.rect(0, 0, pageWidth, 21, 'F');
    doc.setFillColor(13, 148, 136);
    doc.rect(0, 21, pageWidth, 1.4, 'F');

    const clinicalCfg = dbService.getSettingsSync().clinical;
    const hdrFont = resolvePdfFont(clinicalCfg?.reportHeaderFont);
    const hdrSizePt = clinicalCfg?.reportHeaderFontSizePt || 11;
    const hdrStyle = clinicalCfg?.reportHeaderFontStyle || 'bold';

    const hospitalName = clinicalCfg?.clinicName || clinicName;
    const hospitalAddress = [clinicalCfg?.clinicAddress, clinicalCfg?.clinicContact].filter(Boolean).join(' · ');
    const logoUrl = clinicalCfg?.clinicLogoUrl || '';

    let textStartX = margin;
    if (logoUrl && logoUrl.startsWith('data:image')) {
      safeAddImageToDoc(doc, logoUrl, margin, 3, 15, 15, '');
      textStartX = margin + 18;
    }

    const maxNameW = pageWidth - margin - 24 - textStartX;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    let nameFontSize = 10.5;
    doc.setFontSize(nameFontSize);
    while (nameFontSize > 7.5 && doc.getTextWidth(hospitalName) > maxNameW) {
      nameFontSize -= 0.5;
      doc.setFontSize(nameFontSize);
    }
    const nameLines = doc.splitTextToSize(hospitalName, maxNameW) as string[];
    if (nameLines.length === 1) {
      doc.text(nameLines[0], textStartX, 9.5);
    } else {
      doc.setFontSize(Math.min(nameFontSize, 8.8));
      doc.text(nameLines.slice(0, 2), textStartX, 7.2);
    }

    if (hospitalAddress) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      const addrY = nameLines.length > 1 ? 17.5 : 15.5;
      drawSafeCellText(doc, hospitalAddress, textStartX, addrY, maxNameW);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(45, 212, 191);
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, 12.5, { align: 'right' });

    // Report title aligned (left / center / right) below header, above patient info
    const hdrAlign = clinicalCfg?.reportHeaderAlign || clinicalCfg?.toeSampleAlign || 'center';
    const titleX = hdrAlign === 'left' ? margin : hdrAlign === 'right' ? pageWidth - margin : pageWidth / 2;
    doc.setFont(hdrFont, hdrStyle);
    doc.setFontSize(hdrSizePt);
    doc.setTextColor(15, 23, 42);
    drawSafeCellText(doc, title, titleX, 27.2, contentWidth, { align: hdrAlign });
  };

  const drawFooter = (pageNum: number) => {
    const footY = pageHeight - 10;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(margin, footY - 8, pageWidth - margin, footY - 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Examined by', margin, footY - 4.5);
    doc.line(margin, footY - 1.5, margin + 35, footY - 1.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Operator: ${primaryCase.operatorName || 'Clinical Technician'}`, margin, footY + 1.8);

    doc.setTextColor(100, 116, 139);
    doc.text('Reviewed / signed by', margin + 45, footY - 4.5);
    doc.line(margin + 45, footY - 1.5, margin + 88, footY - 1.5);
    doc.setTextColor(51, 65, 85);
    doc.text(primaryCase.signOff?.physicianName || 'Attending podiatrist / physician', margin + 45, footY + 1.8);

    doc.setTextColor(100, 116, 139);
    doc.text(
      'Automatically generated from image-derived data. Not a diagnosis; clinical review required.',
      pageWidth - margin,
      footY - 4,
      { align: 'right' }
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(13, 148, 136);
    doc.text(
      `Software supported by Technomind Healthcare · PodoPress · Page ${pageNum} of ${totalPages}`,
      pageWidth - margin,
      footY + 0.5,
      { align: 'right' }
    );
  };

  const hdrCfg = dbService.getSettingsSync().clinical;
  const hdrBasePt = hdrCfg?.reportHeaderFontSizePt || 11;
  const bodyFontPt = Math.max(8.5, hdrBasePt - 2);
  const labelFontPt = Math.max(7.2, bodyFontPt - 2);

  const drawPatientStrip = (startY: number, extended: boolean): number => {
    const h = extended ? 18.5 : 11;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(margin, startY, contentWidth, h, 1.5, 1.5, 'FD');

    const colWidths = [contentWidth * 0.34, contentWidth * 0.23, contentWidth * 0.23, contentWidth * 0.20];
    const colOffsets = [
      0,
      colWidths[0],
      colWidths[0] + colWidths[1],
      colWidths[0] + colWidths[1] + colWidths[2],
    ];
    const drawCell = (col: number, row: number, label: string, val: string) => {
      const cx = margin + colOffsets[col] + 2.5;
      const cy = startY + (row === 0 ? 3.8 : 12.4);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(labelFontPt);
      doc.setTextColor(100, 116, 139);
      doc.text(label, cx, cy);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(bodyFontPt);
      doc.setTextColor(15, 23, 42);
      drawSafeCellText(doc, val, cx, cy + 4.4, colWidths[col] - 4);
    };

    drawCell(0, 0, 'PATIENT NAME', patient.name || 'Clinical Patient');
    drawCell(1, 0, 'PATIENT ID / MRN', patient.mrn || '—');
    drawCell(2, 0, 'AGE / SEX', `${ageYears} / ${genderLabel}`);
    drawCell(3, 0, 'EXAM DATE', examDate);

    if (extended) {
      drawCell(0, 1, 'HEIGHT / WEIGHT', `${patient.heightCm || '—'} cm / ${patient.weightKg || '—'} kg`);
      drawCell(1, 1, 'BMI', bmi);
      drawCell(2, 1, 'REFERRED BY', patient.referringDoctor || primaryCase.signOff?.physicianName || 'Attending Physician');
      drawCell(3, 1, 'REPORT NO.', reportNumber);
    }

    return startY + h + 3.5;
  };

  const drawSectionBar = (y: number, title: string, rightText?: string, dark = false): number => {
    if (dark) {
      doc.setFillColor(11, 25, 44);
    } else {
      doc.setFillColor(13, 148, 136);
    }
    doc.roundedRect(margin, y, contentWidth, 6.2, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(Math.min(bodyFontPt, 11.5));
    doc.setTextColor(255, 255, 255);
    doc.text(title, margin + 2.5, y + 4.3);
    if (rightText) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(Math.max(7.5, bodyFontPt - 2.5));
      doc.setTextColor(204, 251, 241);
      doc.text(rightText, pageWidth - margin - 2.5, y + 4.3, { align: 'right' });
    }
    return y + 7.8;
  };

  // ==================== PAGE 1 ====================
  drawHeader(1, 'PLANTAR PRESSURE ANALYSIS REPORT');
  let y = drawPatientStrip(30, true);
  y = drawSectionBar(y, '1 PLANTAR PRESSURE MAP');

  // White clinical showcase (Print-ready white background, expanded for clinician visibility)
  const mapH = 136;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, mapH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(15, 23, 42);
  doc.text('(L) LEFT FOOT', margin + 55, y + 6.5, { align: 'center' });
  doc.text('(R) RIGHT FOOT', margin + 121, y + 6.5, { align: 'center' });

  doc.setFontSize(6.9);
  doc.setTextColor(71, 85, 105);
  ['TOES', 'METATARSALS', 'MIDFOOT', 'HINDFOOT'].forEach((z, idx) => {
    doc.text(z, margin + 3, y + 22 + idx * 28);
  });

  const leftImg = leftCase?.processedHeatMapDataUrl || leftCase?.rawScanDataUrl || '';
  const rightImg = rightCase?.processedHeatMapDataUrl || rightCase?.rightProcessedHeatMapDataUrl || rightCase?.rightRawScanDataUrl || '';
  if (leftImg) safeAddImageToDoc(doc, leftImg, margin + 25, y + 9, 60, 108, '[Left Scan]');
  if (rightImg) safeAddImageToDoc(doc, rightImg, margin + 91, y + 9, 60, 108, '[Right Scan]');

  // Peak / High Impression circle callout badges
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  const drawHighImpBadge = (centerX: number, label: string) => {
    const text = `HIGH IMPRESSION: ${label}`;
    const textW = doc.getTextWidth(text);
    const pillW = Math.min(64, Math.max(54, textW + 8));
    const pillX = centerX - pillW / 2;
    doc.setFillColor(254, 249, 195);
    doc.setDrawColor(234, 179, 8);
    doc.roundedRect(pillX, y + 117.2, pillW, 5.2, 1, 1, 'FD');
    doc.setDrawColor(202, 138, 4);
    doc.setFillColor(255, 255, 255);
    doc.circle(pillX + 3.2, y + 119.8, 1.3, 'FD');
    doc.setTextColor(133, 77, 14);
    drawSafeCellText(doc, text, pillX + 6, y + 120.7, pillW - 7.5);
  };
  drawHighImpBadge(margin + 55, data.left.peakRegion);
  drawHighImpBadge(margin + 121, data.right.peakRegion);

  // Pressure intensity bar (clean intensity labels without C1-C6 tags)
  const barX = pageWidth - margin - 26;
  const cats: [ClinicalCategory, string][] = [
    ['C6', 'Very high'],
    ['C5', 'High'],
    ['C4', 'Elevated'],
    ['C3', 'Moderate'],
    ['C2', 'Low'],
    ['C1', 'Minimal'],
  ];
  cats.forEach(([c, lbl], idx) => {
    doc.setFillColor(...CAT_RGB[c]);
    doc.rect(barX, y + 13 + idx * 17, 4.5, 17, 'F');
    doc.setFontSize(7.0);
    doc.setTextColor(51, 65, 85);
    doc.text(lbl, barX + 6, y + 23 + idx * 17);
  });

  // Metadata + Dimensions strip inside white map
  doc.setDrawColor(226, 232, 240);
  doc.line(margin + 3, y + 124, pageWidth - margin - 3, y + 124);
  const metaCols = [
    ['FOOT LENGTH (HEIGHT)', `L ${data.left.footLengthMm.toFixed(1)} · R ${data.right.footLengthMm.toFixed(1)} mm`],
    ['FOOT WIDTH (BALL)', `L ${data.left.forefootWidthMm.toFixed(1)} · R ${data.right.forefootWidthMm.toFixed(1)} mm`],
    ['HEEL WIDTH', `L ${data.left.heelWidthMm.toFixed(1)} · R ${data.right.heelWidthMm.toFixed(1)} mm`],
    ['SCAN CONFIDENCE', `L ${data.left.confidencePct}% · R ${data.right.confidencePct}%`],
  ];
  metaCols.forEach(([k, v], idx) => {
    const mx = margin + 4 + idx * (contentWidth / 4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(100, 116, 139);
    doc.text(k, mx, y + 128.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    drawSafeCellText(doc, v, mx, y + 132.5, contentWidth / 4 - 4);
  });

  y += mapH + 4;
  y = drawSectionBar(y, '2 LOAD DISTRIBUTION & CONTACT SUMMARY');

  // Stacked bars Left & Right
  (['LEFT', 'RIGHT'] as const).forEach((sideLbl, idx) => {
    const m = idx === 0 ? data.left : data.right;
    const by = y + idx * 8.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text(sideLbl, margin, by + 4);

    const trackX = margin + 15;
    const trackW = 100;
    const segs: [number, [number, number, number]][] = [
      [m.toesPct, [139, 92, 246]],
      [m.metatarsalsPct, [249, 115, 22]],
      [m.midfootPct, [22, 163, 74]],
      [m.hindfootPct, [2, 132, 199]],
    ];
    let sx = trackX;
    segs.forEach(([pct, rgb]) => {
      const w = (pct / 100) * trackW;
      doc.setFillColor(...rgb);
      doc.rect(sx, by + 0.5, w, 5, 'F');
      if (w > 8) {
        doc.setFontSize(6.9);
        doc.setTextColor(255, 255, 255);
        doc.text(pct.toFixed(1), sx + w / 2, by + 4, { align: 'center' });
      }
      sx += w;
    });

    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`Contact ${m.contactAreaCm2.toFixed(1)} cm²`, trackX + trackW + 4, by + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Fore ${m.forefootPct.toFixed(1)}% · Rear ${m.hindfootPct.toFixed(1)}%`, pageWidth - margin, by + 4, { align: 'right' });
  });

  y += 20;
  // 4 KPI Cards
  const kpiW = (contentWidth - 9) / 4;
  const kpis = [
    ['CONTACT AREA ASYMMETRY', `${data.asymmetryPct}%`, data.asymmetrySide, [245, 158, 11]],
    ['ARCH CLASSIFICATION', `L: ${data.left.archLabel.split(' ')[0]} · R: ${data.right.archLabel.split(' ')[0]}`, `Cavanagh ${data.left.archIndex.toFixed(2)} / ${data.right.archIndex.toFixed(2)}`, [249, 115, 22]],
    ['HIGHEST PRESSURE', `${data.highestFoot[0]} · ${data.highestRegion}`, `${CAT_LABEL[data.highestCategory]} · focal peak`, [220, 38, 38]],
    ['LOAD PATTERN', data.loadPatternTitle, data.loadPatternSubtitle, [13, 148, 136]],
  ] as const;

  kpis.forEach(([t, v, sub, rgb], idx) => {
    const kx = margin + idx * (kpiW + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(kx, y, kpiW, 17, 1, 1, 'FD');
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(kx, y, 1.3, 17, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    drawSafeCellText(doc, t, kx + 3, y + 4.2, kpiW - 4);
    doc.setFontSize(8.6);
    doc.setTextColor(15, 23, 42);
    drawSafeCellText(doc, v, kx + 3, y + 9.5, kpiW - 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(100, 116, 139);
    drawSafeCellText(doc, sub, kx + 3, y + 14.2, kpiW - 4);
  });

  y += 20.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 30, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(13, 148, 136);
  doc.text('KEY FINDINGS (AUTOMATIC SUMMARY)', margin + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.7);
  doc.setTextColor(30, 41, 59);
  data.keyFindings.forEach((f, idx) => {
    drawSafeCellText(doc, `• ${stripCategoryCodes(f.text)}`, margin + 3, y + 10.5 + idx * 5, contentWidth - 6);
  });

  drawFooter(1);

  // ==================== PAGE 2 ====================
  doc.addPage();
  drawHeader(2, 'PLANTAR PRESSURE ANALYSIS REPORT');
  y = drawPatientStrip(30, false);
  y = drawSectionBar(y, 'A FOOT DIMENSIONS, GIRTH, HEIGHT & ANGLES', 'Source tag shows how each value was obtained');

  const delta = (l: number, r: number, dec = 1) => `${r - l >= 0 ? '+' : ''}${(r - l).toFixed(dec)}`;
  const secARows: [string, string, string, string, string, MeasurementSourceTag, string][] = [
    ['Foot length (heel - longest toe)', `${data.left.footLengthMm.toFixed(1)} mm`, `${data.right.footLengthMm.toFixed(1)} mm`, delta(data.left.footLengthMm, data.right.footLengthMm), 'Longest-toe to heel', 'Measured', '—'],
    ['Forefoot (ball) width', `${data.left.forefootWidthMm.toFixed(1)} mm`, `${data.right.forefootWidthMm.toFixed(1)} mm`, delta(data.left.forefootWidthMm, data.right.forefootWidthMm), 'Widest row, MT zone', 'Measured', '—'],
    ['Midfoot minimum width', `${data.left.midfootMinWidthMm.toFixed(1)} mm`, `${data.right.midfootMinWidthMm.toFixed(1)} mm`, delta(data.left.midfootMinWidthMm, data.right.midfootMinWidthMm), 'Narrowest row, midfoot', 'Measured', '—'],
    ['Heel width', `${data.left.heelWidthMm.toFixed(1)} mm`, `${data.right.heelWidthMm.toFixed(1)} mm`, delta(data.left.heelWidthMm, data.right.heelWidthMm), 'Widest row, heel zone', 'Measured', '—'],
    ['Ball girth', `${data.left.ballGirthMm} mm`, `${data.right.ballGirthMm} mm`, delta(data.left.ballGirthMm, data.right.ballGirthMm), '2.45 × forefoot width', 'Estimated', '—'],
    ['Instep / dorsal height', data.left.heights.H05 ? `${data.left.heights.H05} mm` : '— mm', data.right.heights.H05 ? `${data.right.heights.H05} mm` : '— mm', '—', 'Not in plantar image', 'Manual', 'Clinician entry'],
    ['Arch (navicular) height', data.left.heights.H01 ? `${data.left.heights.H01} mm` : '— mm', data.right.heights.H01 ? `${data.right.heights.H01} mm` : '— mm', '—', 'Not in plantar image', 'Manual', 'Clinician entry'],
    ["Clarke's arch angle", `${data.left.clarkeAngleDeg}°`, `${data.right.clarkeAngleDeg}°`, `${delta(data.left.clarkeAngleDeg, data.right.clarkeAngleDeg, 0)}°`, 'Footprint tangent', 'Measured', 'Normal >= 42°'],
    ['Hallux (toe) angle', `${data.left.halluxAngleDeg}°`, `${data.right.halluxAngleDeg}°`, `${delta(data.left.halluxAngleDeg, data.right.halluxAngleDeg)}°`, 'Toe-zone axis', 'Estimated', 'Normal < 15°'],
    ['Cavanagh arch index (AI)', data.left.archIndex.toFixed(3), data.right.archIndex.toFixed(3), delta(data.left.archIndex, data.right.archIndex, 3), 'Midfoot ÷ total', 'Measured', 'Normal 0.21–0.26'],
    ['Chippaux-Smirak index (CSI)', `${data.left.csiPct.toFixed(1)} %`, `${data.right.csiPct.toFixed(1)} %`, `${delta(data.left.csiPct, data.right.csiPct)}%`, 'Midfoot ÷ forefoot', 'Measured', 'Normal 25–45%'],
    ['Staheli index', data.left.staheliIndex.toFixed(2), data.right.staheliIndex.toFixed(2), delta(data.left.staheliIndex, data.right.staheliIndex, 2), 'Midfoot ÷ heel width', 'Measured', '—'],
  ];

  doc.setFillColor(11, 25, 44);
  doc.rect(margin, y, contentWidth, 5.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  const colsA = [margin + 2, margin + 62, margin + 84, margin + 106, margin + 130, margin + 156];
  ['PARAMETER', 'LEFT', 'RIGHT', 'Diff (R-L)', 'SOURCE', 'REFERENCE'].forEach((h, i) => {
    doc.text(h, colsA[i], y + 3.6);
  });
  y += 5.2;

  secARows.forEach((r, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, 4.8, 'F');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 23, 42);
    drawSafeCellText(doc, r[0], colsA[0], y + 3.4, 58);
    doc.setFont('helvetica', 'normal');
    drawSafeCellText(doc, r[1], colsA[1], y + 3.4, 20);
    drawSafeCellText(doc, r[2], colsA[2], y + 3.4, 20);
    drawSafeCellText(doc, r[3], colsA[3], y + 3.4, 22);
    drawSourcePill(doc, r[5], colsA[4], y + 3.7);
    doc.setTextColor(71, 85, 105);
    drawSafeCellText(doc, r[6], colsA[5], y + 3.4, 28);
    y += 4.8;
  });

  y += 3;
  // Section B & C: Left processed foot | Center Zone-wise & Plantar Regions | Right processed foot
  const sideFootW = 35;
  const centerColX = margin + sideFootW + 2.5;
  const centerColW = contentWidth - (sideFootW + 2.5) * 2;
  const rightFootX = pageWidth - margin - sideFootW;

  const [leftProcessedSideImg, rightProcessedSideImg] = await Promise.all([
    leftImg ? trimWhiteMarginsFromDataUrl(leftImg, 4) : Promise.resolve(''),
    rightImg ? trimWhiteMarginsFromDataUrl(rightImg, 4) : Promise.resolve(''),
  ]);

  const drawSideFootBox = (bx: number, title: string, imgSrc: string, lenMm: number) => {
    doc.setFillColor(13, 148, 136);
    doc.roundedRect(bx, y, sideFootW, 5.5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text(title, bx + sideFootW / 2, y + 3.8, { align: 'center' });
    doc.setDrawColor(203, 213, 225);
    doc.rect(bx, y + 6.5, sideFootW, 74);
    if (imgSrc) {
      safeAddImageToDoc(doc, imgSrc, bx + 1.5, y + 7.5, sideFootW - 3, 66);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(`LEN ${lenMm.toFixed(1)} mm`, bx + sideFootW / 2, y + 78.2, { align: 'center' });
  };

  drawSideFootBox(margin, 'LEFT FOOT', leftProcessedSideImg, data.left.footLengthMm);
  drawSideFootBox(rightFootX, 'RIGHT FOOT', rightProcessedSideImg, data.right.footLengthMm);

  // C Zone-wise & Plantar regions (Center)
  doc.setFillColor(13, 148, 136);
  doc.roundedRect(centerColX, y, centerColW, 5.5, 1, 1, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(255, 255, 255);
  doc.text('C ZONE-WISE MEASUREMENT – FOREFOOT · MIDFOOT · HINDFOOT', centerColX + 1.5, y + 3.8);

  let cy = y + 6.5;
  doc.setFillColor(11, 25, 44);
  doc.rect(centerColX, cy, centerColW, 4.8, 'F');
  doc.setFontSize(6.2);
  doc.setTextColor(255, 255, 255);
  const cCols = [centerColX + 1.5, centerColX + 32, centerColX + 44, centerColX + 59, centerColX + 75, centerColX + 91];
  ['ZONE', 'FOOT', 'LEN. mm', 'WIDTH mm', 'AREA cm²', 'SHARE %'].forEach((h, i) => doc.text(h, cCols[i], cy + 3.3));
  cy += 4.8;

  const zoneRows = [
    ['Forefoot (MT + toes)', 'L', data.left.forefootLenMm, data.left.forefootWidthMm.toFixed(1), data.left.forefootAreaCm2.toFixed(1), data.left.forefootPct.toFixed(1)],
    ['', 'R', data.right.forefootLenMm, data.right.forefootWidthMm.toFixed(1), data.right.forefootAreaCm2.toFixed(1), data.right.forefootPct.toFixed(1)],
    ['Midfoot', 'L', data.left.midfootLenMm, data.left.midfootMinWidthMm.toFixed(1), data.left.midfootAreaCm2.toFixed(1), data.left.midfootPct.toFixed(1)],
    ['', 'R', data.right.midfootLenMm, data.right.midfootMinWidthMm.toFixed(1), data.right.midfootAreaCm2.toFixed(1), data.right.midfootPct.toFixed(1)],
    ['Hindfoot (heel)', 'L', data.left.hindfootLenMm, data.left.heelWidthMm.toFixed(1), data.left.hindfootAreaCm2.toFixed(1), data.left.hindfootPct.toFixed(1)],
    ['', 'R', data.right.hindfootLenMm, data.right.heelWidthMm.toFixed(1), data.right.hindfootAreaCm2.toFixed(1), data.right.hindfootPct.toFixed(1)],
  ];
  zoneRows.forEach((zr, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(centerColX, cy, centerColW, 4.2, 'F');
    }
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    zr.forEach((val, i) => doc.text(String(val), cCols[i], cy + 3));
    cy += 4.2;
  });

  cy += 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(13, 148, 136);
  doc.text('PLANTAR REGIONS (area, share of foot contact, peak category)', centerColX, cy + 2.5);
  cy += 3.5;

  doc.setFillColor(11, 25, 44);
  doc.rect(centerColX, cy, centerColW, 4.6, 'F');
  doc.setFontSize(5.8);
  doc.setTextColor(255, 255, 255);
  const rCols = [centerColX + 1, centerColX + 34, centerColX + 44, centerColX + 53, centerColX + 71, centerColX + 81.5, centerColX + 91.5];
  ['REGION', 'L cm²', 'L %', 'L PEAK', 'R cm²', 'R %', 'R PEAK'].forEach((h, i) => doc.text(h, rCols[i], cy + 3.2));
  cy += 4.6;

  data.left.regions.forEach((lr, idx) => {
    const rr = data.right.regions[idx];
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(centerColX, cy, centerColW, 4.5, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(15, 23, 42);
    drawSafeCellText(doc, lr.label, rCols[0], cy + 3.1, 33);
    doc.text(lr.areaCm2.toFixed(1), rCols[1], cy + 3.1);
    doc.text(lr.sharePct.toFixed(1), rCols[2], cy + 3.1);
    drawCategoryPill(doc, lr.peakCategory, rCols[3], cy + 3.4);
    doc.setTextColor(15, 23, 42);
    doc.text(rr.areaCm2.toFixed(1), rCols[4], cy + 3.1);
    doc.text(rr.sharePct.toFixed(1), rCols[5], cy + 3.1);
    drawCategoryPill(doc, rr.peakCategory, rCols[6], cy + 3.4);
    cy += 4.5;
  });

  y = Math.max(y + 83, cy + 3);
  y = drawSectionBar(y, 'D ARCH TYPE ANALYSIS');

  const archCardW = (contentWidth - 4) / 2;
  ([['LEFT FOOT', data.left], ['RIGHT FOOT', data.right]] as const).forEach(([lbl, s], idx) => {
    const ax = margin + idx * (archCardW + 4);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(ax, y, archCardW, 18, 1, 1, 'D');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, ax + 3, y + 4);
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(s.archLabel, ax + 3, y + 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(`CSI ${s.csiPct.toFixed(1)}% · Staheli ${s.staheliIndex.toFixed(2)} · Clarke ${s.clarkeAngleDeg}°`, ax + 3, y + 13.5);
    doc.text(`Cavanagh AI: ${s.archIndex.toFixed(3)}`, ax + 3, y + 16.8);
  });

  y += 20.5;
  y = drawSectionBar(y, 'E AUTOMATIC INTERPRETATION', 'Rule-based, generated from the measurements above');
  const interpRows = [
    ['LOAD DISTRIBUTION', data.interpretation.loadDistribution],
    ['LEFT ARCH', data.interpretation.leftArch],
    ['RIGHT ARCH', data.interpretation.rightArch],
    ['SYMMETRY', data.interpretation.symmetry],
    ['SUGGESTED CONSIDERATIONS', stripCategoryCodes(primaryCase.signOff?.comments || data.interpretation.suggestedConsiderations)],
  ];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const interpLineH = 3.5;
  const interpRowGap = 1.5;
  const wrappedInterpRows = interpRows.map(([k, v]) => ({
    k,
    lines: doc.splitTextToSize(String(v || '—'), contentWidth - 47) as string[],
  }));
  const computedBoxH = wrappedInterpRows.reduce(
    (acc, row) => acc + Math.max(1, row.lines.length) * interpLineH + interpRowGap,
    4.5,
  );
  const interpBoxH = Math.max(29, Math.min(computedBoxH, pageHeight - 18 - y));
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, interpBoxH, 1, 1, 'D');
  let iy = y + 4.5;
  wrappedInterpRows.forEach(({ k, lines }) => {
    if (iy > y + interpBoxH - 2) return;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(13, 148, 136);
    doc.text(k, margin + 3, iy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(30, 41, 59);
    lines.forEach((line, li) => {
      if (iy + li * interpLineH <= y + interpBoxH - 1.5) {
        doc.text(line, margin + 44, iy + li * interpLineH);
      }
    });
    iy += Math.max(1, lines.length) * interpLineH + interpRowGap;
  });
  drawFooter(2);

  // ==================== PAGE 3 ====================
  doc.addPage();
  drawHeader(3, 'PLANTAR PRESSURE & FOOT ANALYSIS REPORT');
  y = drawPatientStrip(30, false);

  const [leftToeImg, rightToeImg, leftArchImg, rightArchImg, leftHeelImg, rightHeelImg] = await Promise.all([
    leftImg ? cropFootZoneDataUrl(leftImg, 'toe') : Promise.resolve(''),
    rightImg ? cropFootZoneDataUrl(rightImg, 'toe') : Promise.resolve(''),
    leftImg ? cropFootZoneDataUrl(leftImg, 'arch') : Promise.resolve(''),
    rightImg ? cropFootZoneDataUrl(rightImg, 'arch') : Promise.resolve(''),
    leftImg ? cropFootZoneDataUrl(leftImg, 'heel') : Promise.resolve(''),
    rightImg ? cropFootZoneDataUrl(rightImg, 'heel') : Promise.resolve(''),
  ]);

  const drawPage3Block = (
    title: string,
    rows: [string, string, string][],
    criteriaTitle: string,
    criteriaLines: string[],
    lZoneImg: string,
    rZoneImg: string
  ) => {
    y = drawSectionBar(y, title);
    const blockH = rows.length * 5.2 + 8;
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y - 1.5, contentWidth, blockH);

    // Cropped Left & Right zone thumbnails (Toe / Arch / Heel)
    if (lZoneImg) safeAddImageToDoc(doc, lZoneImg, margin + 2, y, 16, blockH - 4);
    if (rZoneImg) safeAddImageToDoc(doc, rZoneImg, margin + 20, y, 16, blockH - 4);

    // Center table
    const tx = margin + 40;
    const tw = 86;
    doc.setFillColor(241, 245, 249);
    doc.rect(tx, y, tw, 4.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(15, 23, 42);
    doc.text('LEFT FOOT', tx + 2, y + 3.2);
    doc.text('ITEM', tx + tw / 2, y + 3.2, { align: 'center' });
    doc.text('RIGHT FOOT', tx + tw - 2, y + 3.2, { align: 'right' });

    rows.forEach(([lv, item, rv], idx) => {
      const ry = y + 8 + idx * 5;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(lv, tx + 2, ry);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text(item, tx + tw / 2, ry, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(rv, tx + tw - 2, ry, { align: 'right' });
    });

    // Right evaluation criteria
    const ex = tx + tw + 4;
    const ew = contentWidth - (ex - margin) - 2;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(ex, y, ew, blockH - 3, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(criteriaTitle, ex + 2, y + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(71, 85, 105);
    criteriaLines.forEach((line, idx) => {
      doc.text(line, ex + 2, y + 8.5 + idx * 4.2);
    });

    y += blockH + 2.5;
  };

  drawPage3Block(
    'HALLUX (BIG TOE) ANALYSIS',
    [
      [data.left.toeType, 'Toe type', data.right.toeType],
      [`${data.left.halluxAngleDeg.toFixed(1)}°`, 'Hallux angle', `${data.right.halluxAngleDeg.toFixed(1)}°`],
      [data.left.halluxGrade, 'Grade', data.right.halluxGrade],
      [`${data.left.metatarsal1AngleDeg.toFixed(1)}°`, '1st metatarsal angle', `${data.right.metatarsal1AngleDeg.toFixed(1)}°`],
    ],
    'EVALUATION CRITERIA (hallux angle)',
    ['• Normal: 0° – 10°', '• Mild: 10° – 20°', '• Moderate: 20° – 30°', '• Severe: > 30°'],
    leftToeImg,
    rightToeImg
  );

  // Exact Toe Type Reference Cards: Egyptian (Left +1cm), Roman (Center), Greek (Right -1cm)
  const toeCardH = 26;
  const toeCardW = 22;
  safeAddImageToDoc(doc, EGYPTIAN_TOE_DATA_URL, margin + 12, y, toeCardW, toeCardH, '[Egyptian Toe]');
  safeAddImageToDoc(doc, ROMAN_TOE_DATA_URL, margin + (contentWidth - toeCardW) / 2, y, toeCardW, toeCardH, '[Roman Toe]');
  safeAddImageToDoc(doc, GREEK_TOE_DATA_URL, pageWidth - margin - toeCardW - 12, y, toeCardW, toeCardH, '[Greek Toe]');
  y += toeCardH + 2.5;

  drawPage3Block(
    'ARCH ANALYSIS',
    [
      [data.left.archGradeLabel, 'Arch type', data.right.archGradeLabel],
      [data.left.archIndex.toFixed(3), 'Arch index (AI)', data.right.archIndex.toFixed(3)],
      [`${data.left.clarkeAngleDeg}°`, "Clarke's angle", `${data.right.clarkeAngleDeg}°`],
      [`${data.left.csiPct.toFixed(1)} %`, 'Chippaux-Smirak', `${data.right.csiPct.toFixed(1)} %`],
      [data.left.staheliIndex.toFixed(2), 'Staheli index', data.right.staheliIndex.toFixed(2)],
    ],
    'EVALUATION CRITERIA (arch index)',
    ['• High arch: < 0.21', '• Normal arch: 0.21 – 0.26', '• Mild flat foot: 0.26 – 0.28', '• Moderate flat foot: 0.28 – 0.30', '• Severe flat foot: > 0.30'],
    leftArchImg,
    rightArchImg
  );

  // 5 separate Arch Type Reference Cards spaced evenly from left to right (matching Toe card size)
  const archRefCardH = 26;
  const archRefCardW = 18;
  const archRefStartX = margin + 4;
  const archRefEndX = pageWidth - margin - archRefCardW - 4;
  const archRefStepX = (archRefEndX - archRefStartX) / 4;
  const archRefCards: [string, string][] = [
    [ARCH_MID_HIGH_DATA_URL, '[Mid High Arch]'],
    [ARCH_NORMAL_DATA_URL, '[Normal Arch]'],
    [ARCH_MILD_FLAT_DATA_URL, '[Mild Flat Foot]'],
    [ARCH_MODERATE_FLAT_DATA_URL, '[Moderate Flat Foot]'],
    [ARCH_SEVERE_FLAT_DATA_URL, '[Severe Flat Foot]'],
  ];
  archRefCards.forEach(([imgUrl, label], idx) => {
    safeAddImageToDoc(doc, imgUrl, archRefStartX + idx * archRefStepX, y, archRefCardW, archRefCardH, label);
  });
  y += archRefCardH + 2.5;

  drawPage3Block(
    'HEEL ANALYSIS',
    [
      [`${data.left.heelWidthMm.toFixed(1)} mm`, 'Heel width', `${data.right.heelWidthMm.toFixed(1)} mm`],
      [`${data.left.hindfootPct.toFixed(1)} %`, 'Heel share', `${data.right.hindfootPct.toFixed(1)} %`],
      [`${data.left.heelMedialPct}/${data.left.heelLateralPct}%`, 'Medial/lateral load', `${data.right.heelMedialPct}/${data.right.heelLateralPct}%`],
      [data.left.angles.A03 !== null ? `${data.left.angles.A03}°` : 'Manual', 'Heel slant angle', data.right.angles.A03 !== null ? `${data.right.angles.A03}°` : 'Manual'],
    ],
    'EVALUATION CRITERIA (heel slant)',
    ['• Normal: 0° – 4°', '• Mild: 4° – 8°', '• Moderate: 8° – 15°', '• Severe: > 15°'],
    leftHeelImg,
    rightHeelImg
  );

  y = drawSectionBar(y, 'AUTOMATIC INTERPRETATION & RECOMMENDATION');
  doc.setDrawColor(203, 213, 225);
  doc.rect(margin, y - 1.5, contentWidth, 40);
  const p3Interp = [
    ['Load distribution', data.interpretation.loadDistribution],
    ['Left arch', data.interpretation.leftArch],
    ['Right arch', data.interpretation.rightArch],
    ['Hallux', data.interpretation.hallux],
    ['Symmetry', data.interpretation.symmetry],
  ];
  p3Interp.forEach(([k, v], idx) => {
    const iy = y + 2.8 + idx * 4.2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(15, 23, 42);
    doc.text(k, margin + 3, iy);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    drawSafeCellText(doc, v, margin + 38, iy, contentWidth - 42);
  });
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(13, 148, 136);
  doc.roundedRect(margin + 3, y + 26, contentWidth - 6, 11.5, 1, 1, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(13, 148, 136);
  doc.text('RECOMMENDATION', margin + 5, y + 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  const recLines = doc.splitTextToSize(sanitizePdfText(stripCategoryCodes(primaryCase.signOff?.comments || data.interpretation.recommendation)), contentWidth - 12);
  doc.text(recLines.slice(0, 2), margin + 5, y + 34);
  drawFooter(3);

  // ==================== PAGE 4 ====================
  doc.addPage();
  drawHeader(4, 'PLANTAR PRESSURE & FOOT ANALYSIS REPORT');
  y = drawPatientStrip(30, false);

  const drawParamTable = (
    heading: string,
    rows: [string, string, number | null, number | null, MeasurementSourceTag][],
    unitSuffix: string,
    tableW: number
  ) => {
    doc.setFillColor(13, 148, 136);
    doc.roundedRect(margin, y - 2, tableW, 5.2, 0.8, 0.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(255, 255, 255);
    doc.text(heading.toUpperCase(), margin + 2.2, y + 1.8);
    y += 3.6;

    doc.setFillColor(11, 25, 44);
    doc.rect(margin, y, tableW, 4.5, 'F');
    doc.setFontSize(6.8);
    doc.setTextColor(255, 255, 255);
    const tc = [margin + 2, margin + 12, margin + tableW - 44, margin + tableW - 30, margin + tableW - 18];
    ['ID', `PARAMETER (${unitSuffix})`, 'LEFT', 'RIGHT', 'SOURCE'].forEach((h, i) => doc.text(h, tc[i], y + 3.1));
    y += 4.5;

    rows.forEach(([id, label, lv, rv, src], idx) => {
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, tableW, 4.1, 'F');
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.0);
      doc.setTextColor(15, 23, 42);
      doc.text(id, tc[0], y + 2.9);
      doc.setFont('helvetica', 'normal');
      drawSafeCellText(doc, label, tc[1], y + 2.9, tableW - 58);
      doc.text(lv !== null ? lv.toFixed(1) : '—', tc[2], y + 2.9);
      doc.text(rv !== null ? rv.toFixed(1) : '—', tc[3], y + 2.9);
      drawSourcePill(doc, src, tc[4], y + 3.2);
      y += 4.1;
    });
    y += 2.2;
  };

  const lengthStartY = y;
  drawParamTable(
    'Length measurement',
    [
      ['L01', 'Foot length (heel - longest toe)', data.left.lengths.L01, data.right.lengths.L01, 'Measured'],
      ['L02', 'Sole length (heel - toe base)', data.left.lengths.L02, data.right.lengths.L02, 'Measured'],
      ['L03', 'Heel to end of arch', data.left.lengths.L03, data.right.lengths.L03, 'Measured'],
      ['L04', 'Heel to 1st metatarsal head', data.left.lengths.L04, data.right.lengths.L04, 'Measured'],
      ['L05', 'Heel to 5th metatarsal head', data.left.lengths.L05, data.right.lengths.L05, 'Measured'],
      ['L06', 'Heel to 2nd toe tip', data.left.lengths.L06, data.right.lengths.L06, 'Measured'],
      ['L07', 'Medial arch (void) length', data.left.lengths.L07, data.right.lengths.L07, 'Measured'],
      ['L08', 'Heel print length', data.left.lengths.L08, data.right.lengths.L08, 'Measured'],
      ['L09', 'Heel back to peak heel pressure', data.left.lengths.L09, data.right.lengths.L09, 'Measured'],
      ['L10', 'Heel to instep girth line', data.left.lengths.L10, data.right.lengths.L10, 'Manual'],
      ['L11', 'Heel to ball-flexion line', data.left.lengths.L11, data.right.lengths.L11, 'Estimated'],
      ['L12', 'Heel to tarsal (navicular) point', data.left.lengths.L12, data.right.lengths.L12, 'Manual'],
      ['L13', 'Heel to lateral malleolus', data.left.lengths.L13, data.right.lengths.L13, 'Manual'],
      ['L14', 'Heel to medial malleolus', data.left.lengths.L14, data.right.lengths.L14, 'Manual'],
      ['L15', 'Heel to widest forefoot row', data.left.lengths.L15, data.right.lengths.L15, 'Measured'],
    ],
    'mm',
    contentWidth - 76
  );

  const drawRightSideDiagramBox = (
    startY: number,
    endY: number,
    minH: number,
    dataUrl: string,
    fallback: string,
    stretchHeight = false
  ) => {
    const boxX = pageWidth - margin - 74;
    const boxY = startY + 1;
    const boxW = 74;
    const boxH = Math.max(minH, endY - startY - 4);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, 'FD');
    if (stretchHeight) {
      try {
        doc.addImage(dataUrl, 'JPEG', boxX + 1.5, boxY + 1.5, boxW - 3, boxH - 3);
      } catch {
        safeAddImageToDoc(doc, dataUrl, boxX + 1.5, boxY + 1.5, boxW - 3, boxH - 3, fallback);
      }
    } else {
      safeAddImageToDoc(doc, dataUrl, boxX + 1.5, boxY + 1.5, boxW - 3, boxH - 3, fallback);
    }
  };

  // Side diagram for Length — stretched vertically to fill box height without widening box
  drawRightSideDiagramBox(lengthStartY, y, 56, LENGTH_MEASUREMENT_REFERENCE_DATA_URL, '[Length Reference Diagram]', true);

  const widthStartY = y;
  drawParamTable(
    'Width measurement',
    [
      ['W01', 'Forefoot (ball) width', data.left.widths.W01, data.right.widths.W01, 'Measured'],
      ['W02', 'Metatarsal head span (MT1 - MT5)', data.left.widths.W02, data.right.widths.W02, 'Measured'],
      ['W03', 'Midfoot minimum contact width', data.left.widths.W03, data.right.widths.W03, 'Measured'],
      ['W04', 'Medial arch void width', data.left.widths.W04, data.right.widths.W04, 'Measured'],
      ['W05', 'Heel width (maximum)', data.left.widths.W05, data.right.widths.W05, 'Measured'],
      ['W06', 'Heel width at 50 % of heel length', data.left.widths.W06, data.right.widths.W06, 'Measured'],
      ['W07', 'Hallux (big toe) width', data.left.widths.W07, data.right.widths.W07, 'Measured'],
      ['W08', 'Toe-zone width (toes 1 - 5)', data.left.widths.W08, data.right.widths.W08, 'Measured'],
      ['W09', 'Foot waist width (full midfoot)', data.left.widths.W09, data.right.widths.W09, 'Measured'],
    ],
    'mm',
    contentWidth - 76
  );

  // Side diagram for Width — boxed & sized to fill the full right-hand space beside W01–W09
  drawRightSideDiagramBox(widthStartY, y, 40, WIDTH_MEASUREMENT_REFERENCE_DATA_URL, '[Width Reference Diagram]');

  const heightStartY = y;
  drawParamTable(
    'Height measurement',
    [
      ['H01', 'Navicular (arch) height', data.left.heights.H01, data.right.heights.H01, 'Manual'],
      ['H02', '1st metatarsophalangeal joint height', data.left.heights.H02, data.right.heights.H02, 'Manual'],
      ['H03', 'Hallux (big toe) height', data.left.heights.H03, data.right.heights.H03, 'Manual'],
      ['H04', 'Forefoot dorsum height', data.left.heights.H04, data.right.heights.H04, 'Manual'],
      ['H05', 'Instep (bend point) height', data.left.heights.H05, data.right.heights.H05, 'Manual'],
      ['H06', 'Tarsal dorsum height', data.left.heights.H06, data.right.heights.H06, 'Manual'],
      ['H07', 'Lateral malleolus height', data.left.heights.H07, data.right.heights.H07, 'Manual'],
      ['H08', 'Medial malleolus lower-edge height', data.left.heights.H08, data.right.heights.H08, 'Manual'],
    ],
    'mm',
    contentWidth - 76
  );

  // Side diagram for Height — boxed & sized to fill the full right-hand space beside H01–H08
  drawRightSideDiagramBox(heightStartY, y, 36, HEIGHT_MEASUREMENT_REFERENCE_DATA_URL, '[Height Reference Diagram]');

  const girthStartY = y;
  drawParamTable(
    'Girth & Angle measurements',
    [
      ['G01', 'Ball (metatarsal) girth (mm)', data.left.girths.G01, data.right.girths.G01, 'Estimated'],
      ['G02', 'Tarsal girth (mm)', data.left.girths.G02, data.right.girths.G02, 'Manual'],
      ['G03', 'Heel - instep girth (mm)', data.left.girths.G03, data.right.girths.G03, 'Manual'],
      ['G04', 'Waist girth (mm)', data.left.girths.G04, data.right.girths.G04, 'Manual'],
      ['G05', 'Instep girth (mm)', data.left.girths.G05, data.right.girths.G05, 'Manual'],
      ['G06', 'Ankle girth (mm)', data.left.girths.G06, data.right.girths.G06, 'Manual'],
      ['A01', '1st metatarsal angle (°)', data.left.angles.A01, data.right.angles.A01, 'Estimated'],
      ['A02', 'Hallux (big toe) angle (°)', data.left.angles.A02, data.right.angles.A02, 'Estimated'],
      ['A03', 'Heel slant angle (posterior view, °)', data.left.angles.A03, data.right.angles.A03, 'Manual'],
      ['A04', "Clarke's arch angle (°)", data.left.angles.A04, data.right.angles.A04, 'Measured'],
    ],
    'mm / °',
    contentWidth - 76
  );

  // Side diagram for Girth & Angle — boxed & sized to fill the full right-hand space beside G01–A04
  drawRightSideDiagramBox(girthStartY, y, 42, GIRTH_MEASUREMENT_REFERENCE_DATA_URL, '[Girth Reference Diagram]');

  drawFooter(4);

  // ==================== OPTIONAL PAGE 5: 3D SURFACE ====================
  const threeDPageNum = 5;
  await append3DSurfacePage(doc, drawHeader, drawFooter, has3D ? threeDPageNum : totalPages, options);

  // ==================== OPTIONAL DIMENSIONS REPORT PAGE ====================
  if (hasDim) {
    await appendDimensionsSummaryPage(doc, drawHeader, drawFooter, totalPages, leftCase, rightCase, data);
  }

  return doc;
}

/**
 * Generates a standalone 1-page Foot Dimensions Measurement Report PDF (Height, Width & Heel Width)
 */
export async function generateDimensionsReportPdf(
  leftCase: AnalysisCase | null,
  rightCase: AnalysisCase | null,
  patient: Patient
): Promise<jsPDF> {
  const fullDoc = await buildComprehensive4PagePdf(leftCase, rightCase, patient, { includeDimensionsInPdf: true });
  const total = fullDoc.getNumberOfPages();
  // Remove pages 1..4 so only the Dimensions page remains
  for (let p = total - 1; p >= 1; p--) {
    fullDoc.deletePage(p);
  }
  return fullDoc;
}

/**
 * Generates an official 4-page Clinical Plantar Pressure Analysis PDF Report
 */
export async function generateClinicalReportPdf(
  analysisCase: AnalysisCase,
  patient: Patient,
  options?: Report3DPrintOptions
): Promise<jsPDF> {
  const isRightOnly = analysisCase.footSide === 'Right';
  return buildComprehensive4PagePdf(
    isRightOnly ? null : analysisCase,
    isRightOnly ? analysisCase : null,
    patient,
    options
  );
}

/**
 * Generates an official 4-Page Comprehensive Bilateral (Left & Right Clubbed) Plantar Pressure Analysis PDF Report
 */
export async function generateBilateralClubbedReportPdf(
  leftCase: AnalysisCase,
  rightCase: AnalysisCase,
  patient: Patient,
  options?: Report3DPrintOptions
): Promise<jsPDF> {
  return buildComprehensive4PagePdf(leftCase, rightCase, patient, options);
}
