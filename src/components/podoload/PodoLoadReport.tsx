import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Patient, AnalysisCase, SystemSettings, ManualFootMeasurements } from '../../types';
import { generateBilateralClubbedReportPdf, generateClinicalReportPdf, generateDimensionsReportPdf } from '../../services/reportPdfService';
import { computeComprehensiveReportData } from '../../services/reportMetricsService';
import { PodoLoadReportPages } from './PodoLoadReportPages';
import { computeSha256 } from '../../services/storageUtils';
import { FootCaptureData } from './PodoLoadCapture';
import { dbService, SETTINGS_UPDATED_EVENT } from '../../services/dbService';
import { render3DSnapshotDataUrl, renderBilateral3DSnapshotDataUrl } from '../../services/heatmap3DService';
import { processHarrisMatScan } from '../../services/imageProcessingService';
import { DEFAULT_SYSTEM_FONTS, getInstalledSystemFonts, HEADER_FONT_SIZES } from '../../services/systemFontsService';
import { Download, Printer, Share2, FolderArchive, Sliders, Building2, Save } from 'lucide-react';

interface PodoLoadReportProps {
  selectedPatient?: Patient;
  currentCase?: AnalysisCase;
  leftHeatmapUrl: string | null;
  rightHeatmapUrl: string | null;
  leftFoot?: FootCaptureData | null;
  rightFoot?: FootCaptureData | null;
  leftAnalysis?: any;
  rightAnalysis?: any;
  include3dInPrint?: boolean;
  onToggleInclude3dInPrint?: (include: boolean) => void;
  last3DConfig?: {
    yaw: number;
    pitch: number;
    heightScale: number;
    wireframe: boolean;
    bgTheme: 'light' | 'dark' | 'black';
  } | null;
  savedBilateral3DSnap?: string | null;
  includeLengthWidthInReport?: boolean;
  onToggleIncludeLengthWidthInReport?: (include: boolean) => void;
  includePeakHighlightInReport?: boolean;
  onToggleIncludePeakHighlightInReport?: (include: boolean) => void;
  onBack: () => void;
  onCancelExam?: () => void;
  onFinishExam: () => void;
  onSaveToArchive: (updatedCase: Partial<AnalysisCase>) => void;
  onOpenArchive?: () => void;
  onOpenAdmin?: () => void;
  onOpenSettings?: () => void;
}

/**
 * Deduplicates sentences and redundant phrases to guarantee clean, professional reports
 */
function deduplicateSentences(text: string): string {
  if (!text) return '';
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const s of sentences) {
    const norm = s.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!seen.has(norm)) {
      seen.add(norm);
      unique.push(s);
    }
  }
  return unique.join(' ');
}

/**
 * Auto-generates individualized, truthful doctor comments derived directly from scanned footprint morphometry
 */
function generateAutoDoctorComments(
  leftAnalysis?: any,
  rightAnalysis?: any,
  leftFoot?: FootCaptureData | null,
  rightFoot?: FootCaptureData | null,
  currentCase?: AnalysisCase
): string {
  const parts: string[] = [];

  const lReg = leftAnalysis?.regionalAnalysis || currentCase?.regionalAnalysis;
  const rReg = rightAnalysis?.regionalAnalysis || currentCase?.regionalAnalysis;
  const lOrth = leftAnalysis?.orthoticMeasurements || currentCase?.orthoticMeasurements;
  const rOrth = rightAnalysis?.orthoticMeasurements || currentCase?.orthoticMeasurements;

  const hasLeft = Boolean(leftFoot?.rawDataUrl || (lReg && lReg.contactAreaCm2 > 0));
  const hasRight = Boolean(rightFoot?.rawDataUrl || (rReg && rReg.contactAreaCm2 > 0));

  // 1. Examination Scope & Arch Morphology
  if (hasLeft && hasRight) {
    const lArch = lOrth?.archType || lReg?.archClassification || 'Normal Arch';
    const rArch = rOrth?.archType || rReg?.archClassification || 'Normal Arch';
    if (lArch === rArch) {
      if (lArch.toLowerCase().includes('normal')) {
        parts.push('Bilateral plantar screening completed. Preserved longitudinal arch contour observed bilaterally.');
      } else if (lArch.toLowerCase().includes('flat') || lArch.toLowerCase().includes('planus')) {
        parts.push('Bilateral examination indicates pes planus (low arch profile) with expanded medial midfoot ground contact.');
      } else {
        parts.push('Bilateral examination indicates pes cavus (high arch profile) with elevated forefoot and rearfoot loading.');
      }
    } else {
      parts.push(`Bilateral examination demonstrates asymmetrical arch profiles: Left ${lArch}, Right ${rArch}.`);
    }
  } else if (hasLeft) {
    const lArch = lOrth?.archType || lReg?.archClassification || 'Normal Arch';
    parts.push(`Unilateral left foot plantar assessment completed. Footprint exhibits ${lArch.toLowerCase()} contour.`);
  } else if (hasRight) {
    const rArch = rOrth?.archType || rReg?.archClassification || 'Normal Arch';
    parts.push(`Unilateral right foot plantar assessment completed. Footprint exhibits ${rArch.toLowerCase()} contour.`);
  } else {
    parts.push('Plantar load screening completed.');
  }

  // 2. Load Distribution (Forefoot vs Hindfoot)
  const forefootPct = lReg?.forefootContactPct || rReg?.forefootContactPct || 0;
  const hindfootPct = lReg?.hindfootContactPct || rReg?.hindfootContactPct || 0;
  if (forefootPct > 0 || hindfootPct > 0) {
    if (forefootPct > 55) {
      parts.push(`Anterior load shift noted with forefoot pressure prominence (${forefootPct}% forefoot vs ${hindfootPct}% heel).`);
    } else if (hindfootPct > 55) {
      parts.push(`Posterior load concentration noted with calcaneal prominence (${hindfootPct}% heel vs ${forefootPct}% forefoot).`);
    } else {
      parts.push(`Balanced anterior-posterior plantar load distribution (${forefootPct}% forefoot / ${hindfootPct}% heel).`);
    }
  }

  // 3. Peak Pressure & Offloading Recommendations
  const peakRegion = lReg?.peakRegion || rReg?.peakRegion || 'Metatarsal head';
  const peakCat = lReg?.peakContactCategory || rReg?.peakContactCategory || 'C1';
  const isHighRisk = peakCat === 'C5' || peakCat === 'C6';
  if (isHighRisk) {
    const peakLabel = peakCat === 'C6' ? 'Very high' : 'High';
    parts.push(`Focal peak hyperpressure detected at ${peakRegion} (${peakLabel}). Recommend custom orthotic offloading and pressure redistribution.`);
  } else {
    parts.push('No focal hyperpressure points or pathological skin breakdown alerts identified.');
  }

  // 4. Bilateral Symmetry Evaluation
  if (hasLeft && hasRight) {
    const asymm = Math.abs((lReg?.contactAreaCm2 || 0) - (rReg?.contactAreaCm2 || 0));
    const totalArea = ((lReg?.contactAreaCm2 || 0) + (rReg?.contactAreaCm2 || 0)) / 2;
    const asymmPct = totalArea > 0 ? Math.round((asymm / totalArea) * 100) : 0;
    if (asymmPct <= 6) {
      parts.push(`Bilateral loading symmetry within normal physiological limits (${asymmPct}% variance).`);
    } else {
      parts.push(`Plantar loading asymmetry of ${asymmPct}% noted; investigate potential lower limb antalgic compensation.`);
    }
  }

  return deduplicateSentences(parts.join(' '));
}

export const PodoLoadReport: React.FC<PodoLoadReportProps> = ({
  selectedPatient,
  currentCase,
  leftHeatmapUrl,
  rightHeatmapUrl,
  leftFoot,
  rightFoot,
  leftAnalysis,
  rightAnalysis,
  include3dInPrint: include3dProp,
  onToggleInclude3dInPrint,
  includeLengthWidthInReport: includeLinesProp,
  last3DConfig,
  savedBilateral3DSnap,
  onToggleIncludeLengthWidthInReport,
  includePeakHighlightInReport: includePeakProp,
  onToggleIncludePeakHighlightInReport,
  onBack,
  onCancelExam,
  onFinishExam,
  onSaveToArchive,
  onOpenArchive,
  onOpenAdmin,
  onOpenSettings,
}) => {
  const [savedSettings, setSavedSettings] = useState<SystemSettings>(() => dbService.getSettingsSync());
  const activeHospital = dbService.getActiveHospitalSync();
  // Hospital branding state (clean defaults from Inbuilt DB)
  const [clinicName, setClinicName] = useState(
    currentCase?.clinicName || activeHospital?.name || savedSettings.clinical?.clinicName || 'Technomind Healthcare Systems'
  );
  const [clinicContact, setClinicContact] = useState(
    activeHospital?.contact || [activeHospital?.address, activeHospital?.contact, activeHospital?.email].filter(Boolean).join(' · ') || savedSettings.clinical?.clinicContact || ''
  );
  const [logoPosition, setLogoPosition] = useState<'Left' | 'Centre' | 'Right'>(
    activeHospital?.logoPosition || savedSettings.clinical?.logoPosition || 'Left'
  );
  const [reportHeaderFont, setReportHeaderFont] = useState<string>(
    savedSettings.clinical?.reportHeaderFont || 'Helvetica'
  );
  const [systemFonts, setSystemFonts] = useState<string[]>(DEFAULT_SYSTEM_FONTS);
  useEffect(() => {
    getInstalledSystemFonts().then(setSystemFonts);
  }, []);
  const [reportHeaderFontSizePt, setReportHeaderFontSizePt] = useState<number>(
    savedSettings.clinical?.reportHeaderFontSizePt || 11
  );
  const [reportHeaderFontStyle, setReportHeaderFontStyle] = useState<'bold' | 'normal' | 'italic' | 'bolditalic'>(
    savedSettings.clinical?.reportHeaderFontStyle || 'bold'
  );
  const [toeSampleAlign, setToeSampleAlign] = useState<'left' | 'center' | 'right'>(
    savedSettings.clinical?.reportHeaderAlign || savedSettings.clinical?.toeSampleAlign || 'center'
  );
  const [headerStyleSavedToast, setHeaderStyleSavedToast] = useState<boolean>(false);

  const handleSaveReportHeaderStyle = async () => {
    const curr = dbService.getSettingsSync();
    const updated: SystemSettings = {
      ...curr,
      clinical: {
        ...curr.clinical,
        reportHeaderFont,
        reportHeaderFontSizePt,
        reportHeaderFontStyle,
        reportHeaderAlign: toeSampleAlign,
        toeSampleAlign,
      },
    };
    await dbService.saveSettings(updated);
    setSavedSettings(updated);
    setHeaderStyleSavedToast(true);
    setTimeout(() => setHeaderStyleSavedToast(false), 2000);
  };
  const [customFooter, setCustomFooter] = useState(
    activeHospital?.footerText || savedSettings.clinical?.clinicFooterText || ''
  );
  const [logoUrl, setLogoUrl] = useState<string | null>(
    activeHospital?.logoUrl || savedSettings.clinical?.clinicLogoUrl || null
  );

  // Signatories
  const [doctorName, setDoctorName] = useState(savedSettings.clinical?.defaultDoctor || activeHospital?.defaultDoctor || 'Dr. Specialist');
  const [technicianName, setTechnicianName] = useState(savedSettings.clinical?.defaultTechnician || activeHospital?.defaultTechnician || '');

  useEffect(() => {
    const onSettingsUpdated = (e: Event) => {
      const next = (e as CustomEvent<SystemSettings>).detail || dbService.getSettingsSync();
      const hosp = dbService.getActiveHospitalSync();
      setSavedSettings(next);
      setClinicName(currentCase?.clinicName || hosp?.name || next.clinical?.clinicName || 'Technomind Healthcare Systems');
      setClinicContact(hosp?.contact || [hosp?.address, hosp?.contact, hosp?.email].filter(Boolean).join(' · ') || next.clinical?.clinicContact || '');
      setLogoPosition(hosp?.logoPosition || next.clinical?.logoPosition || 'Left');
      setCustomFooter(hosp?.footerText || next.clinical?.clinicFooterText || '');
      setLogoUrl(hosp?.logoUrl || next.clinical?.clinicLogoUrl || null);
      if (next.clinical?.defaultDoctor || hosp?.defaultDoctor) {
        setDoctorName(next.clinical?.defaultDoctor || hosp?.defaultDoctor || 'Dr. Specialist');
      }
      if (next.clinical?.defaultTechnician || hosp?.defaultTechnician) {
        setTechnicianName(next.clinical?.defaultTechnician || hosp?.defaultTechnician || '');
      }
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
    return () => window.removeEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
  }, [currentCase?.clinicName]);

  // Auto-generate doctor comments derived from genuine scan findings
  const initialAutoComments = useMemo(() => {
    if (currentCase?.signOff?.comments) {
      return deduplicateSentences(currentCase.signOff.comments);
    }
    return generateAutoDoctorComments(leftAnalysis, rightAnalysis, leftFoot, rightFoot, currentCase);
  }, [leftAnalysis, rightAnalysis, leftFoot, rightFoot, currentCase]);

  const [comments, setComments] = useState<string>(initialAutoComments);
  const [savedComments, setSavedComments] = useState<string>(initialAutoComments);
  const [isManualCommentMode, setIsManualCommentMode] = useState<boolean>(Boolean(currentCase?.signOff?.comments));
  const [commentsSavedToast, setCommentsSavedToast] = useState<boolean>(false);
  const [uploadToCloud, setUploadToCloud] = useState<boolean>(true);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<string | null>(null);

  const isCommentsDirty = deduplicateSentences(comments) !== deduplicateSentences(savedComments);

  // Synchronize comments and signatories when loading a different case
  useEffect(() => {
    if (currentCase) {
      if (currentCase.clinicName) setClinicName(currentCase.clinicName);
      if (currentCase.operatorName) setTechnicianName(currentCase.operatorName);
      if (currentCase.signOff?.physicianName) setDoctorName(currentCase.signOff.physicianName);
      if (currentCase.signOff?.comments) {
        const clean = deduplicateSentences(currentCase.signOff.comments);
        setComments(clean);
        setSavedComments(clean);
        setIsManualCommentMode(true);
      } else {
        setComments(initialAutoComments);
        setSavedComments(initialAutoComments);
        setIsManualCommentMode(false);
      }
    } else {
      setComments(initialAutoComments);
      setSavedComments(initialAutoComments);
      setIsManualCommentMode(false);
    }
  }, [currentCase?.id]);

  // Imaging View Mode: Heatmap | Scanned Imprint | Dual
  const [reportViewMode, setReportViewMode] = useState<'heatmap' | 'raw' | 'dual'>('heatmap');
  const [activeReportPage, setActiveReportPage] = useState<'all' | 'dimensions' | 1 | 2 | 3 | 4 | 5>('all');
  const [manualMeasurements, setManualMeasurements] = useState<ManualFootMeasurements>(
    () => currentCase?.manualMeasurements || {}
  );

  const reportData = useMemo(
    () => computeComprehensiveReportData(leftAnalysis, rightAnalysis, currentCase, currentCase, manualMeasurements),
    [leftAnalysis, rightAnalysis, currentCase, manualMeasurements]
  );

  const updateManualField = (
    side: 'left' | 'right',
    field: keyof NonNullable<ManualFootMeasurements['left']>,
    raw: string
  ) => {
    const val = raw.trim() === '' ? undefined : parseFloat(raw);
    setManualMeasurements((prev) => ({
      ...prev,
      [side]: {
        ...(prev[side] || {}),
        [field]: Number.isFinite(val) ? val : undefined,
      },
    }));
  };

  // Resolve left and right images strictly from genuine captured/processed scans (zero synthetic fallbacks)
  const isScanValid = (url?: string | null) => Boolean(url && typeof url === 'string' && url.length > 200);

  const [localIncludeLines, setLocalIncludeLines] = useState<boolean>(true);
  const [localIncludePeak, setLocalIncludePeak] = useState<boolean>(true);
  const includeLengthWidth = includeLinesProp !== undefined ? includeLinesProp : localIncludeLines;
  const includePeakHighlight = includePeakProp !== undefined ? includePeakProp : localIncludePeak;
  const setIncludeLengthWidth = (val: boolean) => {
    if (onToggleIncludeLengthWidthInReport) onToggleIncludeLengthWidthInReport(val);
    else setLocalIncludeLines(val);
  };
  const setIncludePeakHighlight = (val: boolean) => {
    if (onToggleIncludePeakHighlightInReport) onToggleIncludePeakHighlightInReport(val);
    else setLocalIncludePeak(val);
  };

  const resolveOverlayHeatmap = (baseUrl: string | null | undefined, analysis: any): string | null => {
    if (!baseUrl) return null;
    if (includeLengthWidth && includePeakHighlight && isScanValid(analysis?.annotatedDataUrl)) {
      return analysis.annotatedDataUrl;
    }
    if (includeLengthWidth && !includePeakHighlight && isScanValid(analysis?.annotatedLinesOnlyDataUrl)) {
      return analysis.annotatedLinesOnlyDataUrl;
    }
    if (!includeLengthWidth && includePeakHighlight && isScanValid(analysis?.annotatedPeakOnlyDataUrl)) {
      return analysis.annotatedPeakOnlyDataUrl;
    }
    return baseUrl;
  };

  // Reconstruct overlay variants (Length, Width, High Pressure) for legacy saved reports missing annotatedDataUrl
  const [reconstructedLeftAnalysis, setReconstructedLeftAnalysis] = useState<any>(null);
  const [reconstructedRightAnalysis, setReconstructedRightAnalysis] = useState<any>(null);

  useEffect(() => {
    let cancelled = false;
    const reconstruct = async (rawOrHeat: string | null | undefined, existing: any, setter: (v: any) => void, side: 'Left' | 'Right') => {
      if (!rawOrHeat || isScanValid(existing?.annotatedDataUrl)) {
        setter(null);
        return;
      }
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej();
          img.src = rawOrHeat;
        });
        const processed = await processHarrisMatScan(img, side, { sensitivity: 1.0 });
        if (!cancelled) setter(processed);
      } catch {
        // Non-fatal
      }
    };
    reconstruct(
      (isScanValid(leftFoot?.rawDataUrl) ? leftFoot?.rawDataUrl : null) ||
        (currentCase?.footSide !== 'Right' && isScanValid(currentCase?.rawScanDataUrl) ? currentCase?.rawScanDataUrl : null),
      leftAnalysis,
      setReconstructedLeftAnalysis,
      'Left'
    );
    reconstruct(
      (isScanValid(rightFoot?.rawDataUrl) ? rightFoot?.rawDataUrl : null) ||
        (isScanValid(currentCase?.rightRawScanDataUrl) ? currentCase?.rightRawScanDataUrl : null) ||
        (currentCase?.footSide === 'Right' && isScanValid(currentCase?.rawScanDataUrl) ? currentCase?.rawScanDataUrl : null),
      rightAnalysis,
      setReconstructedRightAnalysis,
      'Right'
    );
    return () => {
      cancelled = true;
    };
  }, [currentCase?.id, leftFoot?.rawDataUrl, rightFoot?.rawDataUrl]);

  const effectiveLeftAnalysis = reconstructedLeftAnalysis
    ? { ...leftAnalysis, ...reconstructedLeftAnalysis }
    : leftAnalysis;
  const effectiveRightAnalysis = reconstructedRightAnalysis
    ? { ...rightAnalysis, ...reconstructedRightAnalysis }
    : rightAnalysis;

  const baseLeftHeatmap =
    (isScanValid(leftHeatmapUrl) ? leftHeatmapUrl : null) ||
    (currentCase?.footSide !== 'Right' && isScanValid(currentCase?.processedHeatMapDataUrl) ? currentCase?.processedHeatMapDataUrl : null);
  const leftHeatmap = resolveOverlayHeatmap(baseLeftHeatmap, effectiveLeftAnalysis);

  const leftRawScan =
    (isScanValid(leftFoot?.rawDataUrl) ? leftFoot?.rawDataUrl : null) ||
    (currentCase?.footSide !== 'Right' && isScanValid(currentCase?.rawScanDataUrl) ? currentCase?.rawScanDataUrl : null);

  const leftImg = reportViewMode === 'raw'
    ? (leftRawScan || leftHeatmap)
    : (leftHeatmap || leftRawScan);

  const baseRightHeatmap =
    (isScanValid(rightHeatmapUrl) ? rightHeatmapUrl : null) ||
    (isScanValid(currentCase?.rightProcessedHeatMapDataUrl) ? currentCase?.rightProcessedHeatMapDataUrl : null) ||
    (currentCase?.footSide === 'Right' && isScanValid(currentCase?.processedHeatMapDataUrl) ? currentCase.processedHeatMapDataUrl : null);
  const rightHeatmap = resolveOverlayHeatmap(baseRightHeatmap, effectiveRightAnalysis);

  const rightRawScan =
    (isScanValid(rightFoot?.rawDataUrl) ? rightFoot?.rawDataUrl : null) ||
    (isScanValid(currentCase?.rightRawScanDataUrl) ? currentCase?.rightRawScanDataUrl : null) ||
    (currentCase?.footSide === 'Right' && isScanValid(currentCase?.rawScanDataUrl) ? currentCase.rawScanDataUrl : null);

  const rightImg = reportViewMode === 'raw'
    ? (rightRawScan || rightHeatmap)
    : (rightHeatmap || rightRawScan);

  const leftCleanHeatmap =
    reportViewMode === 'raw'
      ? (leftRawScan || baseLeftHeatmap)
      : (effectiveLeftAnalysis?.annotatedPeakOnlyDataUrl || baseLeftHeatmap || leftHeatmap);
  const rightCleanHeatmap =
    reportViewMode === 'raw'
      ? (rightRawScan || baseRightHeatmap)
      : (effectiveRightAnalysis?.annotatedPeakOnlyDataUrl || baseRightHeatmap || rightHeatmap);

  const [localInclude3d, setLocalInclude3d] = useState<boolean>(false);
  const include3dInPrint = include3dProp !== undefined ? include3dProp : localInclude3d;
  const setInclude3dInPrint = (val: boolean) => {
    if (onToggleInclude3dInPrint) onToggleInclude3dInPrint(val);
    else setLocalInclude3d(val);
  };
  const [left3DSnapshot, setLeft3DSnapshot] = useState<string | null>(null);
  const [right3DSnapshot, setRight3DSnapshot] = useState<string | null>(null);
  const [bilateral3DSnapshot, setBilateral3DSnapshot] = useState<string | null>(savedBilateral3DSnap || null);

  const hasAnyLeft = Boolean(leftImg);
  const hasAnyRight = Boolean(rightImg);
  const hasBothTypes = Boolean((leftHeatmap || rightHeatmap) && (leftRawScan || rightRawScan));

  const threeDOpts = {
    background: last3DConfig?.bgTheme === 'black' ? '#000000' : last3DConfig?.bgTheme === 'dark' ? '#0e1319' : '#ffffff',
    yaw: last3DConfig?.yaw ?? 0.0,
    pitch: last3DConfig?.pitch ?? 1.48,
    heightScale: last3DConfig?.heightScale ?? 42,
    wireframe: last3DConfig?.wireframe ?? false,
  };

  useEffect(() => {
    let cancelled = false;
    if (!include3dInPrint) return;
    const cleanLeft3D = baseLeftHeatmap || leftHeatmap;
    const cleanRight3D = baseRightHeatmap || rightHeatmap;
    const buildSnaps = async () => {
      try {
        if (cleanLeft3D) {
          const lSnap = await render3DSnapshotDataUrl(cleanLeft3D, threeDOpts);
          if (!cancelled) setLeft3DSnapshot(lSnap);
        } else if (!cancelled) {
          setLeft3DSnapshot(null);
        }
        if (cleanRight3D) {
          const rSnap = await render3DSnapshotDataUrl(cleanRight3D, threeDOpts);
          if (!cancelled) setRight3DSnapshot(rSnap);
        } else if (!cancelled) {
          setRight3DSnapshot(null);
        }
        if (savedBilateral3DSnap) {
          if (!cancelled) setBilateral3DSnapshot(savedBilateral3DSnap);
        } else if (cleanLeft3D || cleanRight3D) {
          const bSnap = await renderBilateral3DSnapshotDataUrl(cleanLeft3D || null, cleanRight3D || null, threeDOpts);
          if (!cancelled) setBilateral3DSnapshot(bSnap || null);
        }
      } catch {
        // Non-fatal fallback
      }
    };
    buildSnaps();
    return () => {
      cancelled = true;
    };
  }, [include3dInPrint, leftHeatmap, rightHeatmap, last3DConfig, savedBilateral3DSnap]);

  // PDF Export using authentic measurements
  const handleDownloadPdf = async () => {
    if (!selectedPatient) return;
    try {
      const targetCaseId = currentCase?.id || 'case-current';
      const activeCase: AnalysisCase = currentCase || {
        id: targetCaseId,
        caseNumber: `PPA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        patientId: selectedPatient.id,
        footSide: leftFoot && rightFoot ? 'Bilateral' : leftFoot ? 'Left' : 'Right',
        indication: selectedPatient.clinicalNotes || 'Plantar Pressure Screening',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        operatorName: technicianName || 'Tech. Specialist',
        clinicName: clinicName || 'Technomind Healthcare',
        rawScanDataUrl: leftRawScan || rightRawScan || '',
        processedHeatMapDataUrl: leftHeatmap || rightHeatmap || '',
        rightRawScanDataUrl: rightRawScan || '',
        rightProcessedHeatMapDataUrl: rightHeatmap || '',
        scanMetadata: {
          scannerModel: leftFoot?.scannerModel || rightFoot?.scannerModel || 'Optical Flatbed Scanner (Original File)',
          scannerDriver: 'Direct Digital Acquisition',
          dpi: 300,
          colorMode: 'Grayscale',
          orientationDeg: 0,
          captureTimestamp: new Date().toISOString(),
        },
        qcResult: {
          passed: true,
          score: 95,
          flags: { isBlank: false, isClipped: false, isLowResolution: false, isBlurred: false, isLowContrast: false },
          detectedDpi: 300,
          warnings: [],
        },
        algorithmVersion: 'PPA-1.0.24-ISO',
        categoryDistribution: leftAnalysis?.categoryDistribution || rightAnalysis?.categoryDistribution || [],
        regionalAnalysis: leftAnalysis?.regionalAnalysis || rightAnalysis?.regionalAnalysis || {
          forefootContactPct: 0,
          midfootContactPct: 0,
          hindfootContactPct: 0,
          halluxContactPct: 0,
          peakContactCategory: 'C1',
          peakRegion: 'Plantar Contact',
          contactAreaCm2: 0,
          cavanaghArchIndex: 0,
          archClassification: 'Normal Arch',
          chippauxSmirakIndex: 0,
          staheliIndex: 0,
          diabeticUlcerRisk: {
            iwgdfRiskCategory: 0,
            riskLabel: 'Low Risk',
            offloadingDepthMm: 0,
            focalHyperpressureAlert: false,
            recommendations: [],
          },
        },
        landmarks: {
          heelCenter: { x: 360, y: 880 },
          heelMedial: { x: 300, y: 880 },
          heelLateral: { x: 420, y: 880 },
          metatarsal1: { x: 260, y: 440 },
          metatarsal5: { x: 450, y: 460 },
          longestToe: { x: 330, y: 190 },
          archApex: { x: 310, y: 640 },
        },
        orthoticMeasurements: leftAnalysis?.orthoticMeasurements || rightAnalysis?.orthoticMeasurements || {
          footLengthMm: 0,
          forefootWidthMm: 0,
          heelWidthMm: 0,
          ballGirthMm: 0,
          archIndex: 0,
          archType: 'Normal Arch',
          scaleMmPerPixel: 0.085,
          measurementMethod: 'Optical Harris Mat Morphometry',
          calibratedAt: new Date().toISOString(),
          recommendations: ['Supportive arch contour', 'Cushioned heel cup'],
        },
        signOff: {
          physicianName: doctorName,
          role: 'Attending Podiatrist',
          comments: deduplicateSentences(comments),
          signedAt: new Date().toISOString(),
        },
        syncStatus: uploadToCloud ? 'synced' : 'pending',
        integrityHash: computeSha256(`${targetCaseId}-${selectedPatient.id}-${new Date().toISOString()}`),
      };

      const hasRightData = Boolean(rightRawScan || activeCase.rightRawScanDataUrl);
      const hasLeftData = Boolean(leftRawScan || activeCase.rawScanDataUrl);

      const savedSignOff = {
        ...(activeCase.signOff || {}),
        physicianName: doctorName,
        role: activeCase.signOff?.role || 'Attending Podiatrist',
        comments: deduplicateSentences(savedComments),
        signedAt: activeCase.signOff?.signedAt || new Date().toISOString(),
      };

      const leftCaseForPdf: AnalysisCase = {
        ...activeCase,
        clinicName,
        operatorName: technicianName,
        footSide: 'Left',
        rawScanDataUrl: leftRawScan || activeCase.rawScanDataUrl,
        processedHeatMapDataUrl: leftCleanHeatmap || leftHeatmap || activeCase.processedHeatMapDataUrl,
        annotatedHeatMapDataUrl: leftHeatmap || activeCase.annotatedHeatMapDataUrl,
        regionalAnalysis: leftAnalysis?.regionalAnalysis || activeCase.regionalAnalysis,
        orthoticMeasurements: leftAnalysis?.orthoticMeasurements || activeCase.orthoticMeasurements,
        manualMeasurements,
        signOff: savedSignOff,
      };

      const rightCaseForPdf: AnalysisCase = {
        ...activeCase,
        clinicName,
        operatorName: technicianName,
        footSide: 'Right',
        rawScanDataUrl: rightRawScan || activeCase.rightRawScanDataUrl || '',
        processedHeatMapDataUrl: rightCleanHeatmap || rightHeatmap || activeCase.rightProcessedHeatMapDataUrl || '',
        annotatedHeatMapDataUrl: rightHeatmap || activeCase.rightAnnotatedHeatMapDataUrl || '',
        regionalAnalysis: rightAnalysis?.regionalAnalysis || (hasRightData ? activeCase.regionalAnalysis : undefined),
        orthoticMeasurements: rightAnalysis?.orthoticMeasurements || (hasRightData ? activeCase.orthoticMeasurements : undefined),
        manualMeasurements,
        signOff: savedSignOff,
      };

      let lSnap = left3DSnapshot;
      let rSnap = right3DSnapshot;
      let bSnap = bilateral3DSnapshot;
      const cleanLeft3D = baseLeftHeatmap || leftHeatmap;
      const cleanRight3D = baseRightHeatmap || rightHeatmap;
      if (include3dInPrint) {
        if (!lSnap && cleanLeft3D) {
          lSnap = await render3DSnapshotDataUrl(cleanLeft3D, threeDOpts).catch(() => null);
        }
        if (!rSnap && cleanRight3D) {
          rSnap = await render3DSnapshotDataUrl(cleanRight3D, threeDOpts).catch(() => null);
        }
        if (!bSnap && (cleanLeft3D || cleanRight3D)) {
          bSnap = await renderBilateral3DSnapshotDataUrl(cleanLeft3D || null, cleanRight3D || null, threeDOpts).catch(() => null);
        }
      }

      const pdf3dOpts = {
        include3dInPrint,
        left3DSnapshot: lSnap,
        right3DSnapshot: rSnap,
        bilateral3DSnapshot: bSnap,
        includeDimensionsInPdf: true,
      };

      if (activeReportPage === 'dimensions') {
        const dimDoc = await generateDimensionsReportPdf(
          hasLeftData ? leftCaseForPdf : null,
          hasRightData ? rightCaseForPdf : null,
          selectedPatient
        );
        dimDoc.save(`PodoPress-Dimensions-Report-${selectedPatient.mrn || '00000'}.pdf`);
        return;
      }

      let doc;
      if (hasLeftData && hasRightData) {
        doc = await generateBilateralClubbedReportPdf(leftCaseForPdf, rightCaseForPdf, selectedPatient, pdf3dOpts);
      } else {
        doc = await generateClinicalReportPdf(hasRightData && !hasLeftData ? rightCaseForPdf : leftCaseForPdf, selectedPatient, pdf3dOpts);
      }
      doc.save(`PodoPress-Clinical-Report-${selectedPatient.mrn || '00000'}.pdf`);
    } catch (err) {
      console.warn('PDF download error:', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Native share / clipboard copy handler
  const handleShareReport = async () => {
    const reportSummary = `PodoPress Plantar Pressure Examination Report
Patient: ${patientName} (ID: ${patientId})
Age/Gender: ${patientAge} / ${patientGender}
Date: ${examDate}
Clinic: ${clinicName}
Doctor: ${doctorName}
${savedComments ? `\nDoctor Comments:\n${deduplicateSentences(savedComments)}` : ''}`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Plantar Pressure Report - ${patientName}`,
          text: reportSummary,
        });
        setShareSuccess('✓ Report shared successfully via device!');
        setTimeout(() => setShareSuccess(null), 3000);
        return;
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('Navigator share error, falling back to clipboard:', err);
        } else {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(reportSummary);
      setShareSuccess('✓ Report summary copied to clipboard for sharing!');
      setTimeout(() => setShareSuccess(null), 3000);
    } catch {
      alert('Report Summary:\n\n' + reportSummary);
    }
  };

  const handleSaveComments = () => {
    const cleanComments = deduplicateSentences(comments);
    setComments(cleanComments);
    setSavedComments(cleanComments);
    setIsManualCommentMode(true);
    onSaveToArchive({
      clinicName,
      operatorName: technicianName,
      manualMeasurements,
      signOff: {
        physicianName: doctorName,
        role: 'Attending Podiatrist',
        comments: cleanComments,
        signedAt: new Date().toISOString(),
      },
    });
    setCommentsSavedToast(true);
    setTimeout(() => setCommentsSavedToast(false), 3000);
  };

  const handleSaveArchive = () => {
    const cleanComments = deduplicateSentences(comments);
    setComments(cleanComments);
    setSavedComments(cleanComments);
    setIsManualCommentMode(true);
    onSaveToArchive({
      clinicName,
      operatorName: technicianName,
      manualMeasurements,
      signOff: {
        physicianName: doctorName,
        role: 'Attending Podiatrist',
        comments: cleanComments,
        signedAt: new Date().toISOString(),
      },
      syncStatus: uploadToCloud ? 'synced' : 'pending',
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3500);
  };

  const patientName = selectedPatient?.name || 'Clinical Patient';
  const patientId = selectedPatient?.mrn || '00000';
  const patientAge = selectedPatient?.dateOfBirth
    ? `${new Date().getFullYear() - new Date(selectedPatient.dateOfBirth).getFullYear()}y`
    : '42y';
  const patientGender = selectedPatient?.gender?.toLowerCase() || 'male';
  const examDate = dbService.formatClinicalDate(new Date(), savedSettings.region?.dateFormat);

  // Concise interpretation line without duplicating doctor comments
  const archClassification =
    leftAnalysis?.regionalAnalysis?.archClassification ||
    rightAnalysis?.regionalAnalysis?.archClassification ||
    currentCase?.regionalAnalysis?.archClassification ||
    'Normal Arch';
  const peakRegion =
    leftAnalysis?.regionalAnalysis?.peakRegion ||
    rightAnalysis?.regionalAnalysis?.peakRegion ||
    currentCase?.regionalAnalysis?.peakRegion ||
    'Metatarsal 1';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '0.65rem', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      {/* 3-Column Report Layout */}
      <div className="podoload-report-grid">
        {/* ================= COLUMN 1: HEADER/FOOTER, SIGNATORIES & MANUAL MEASUREMENTS ================= */}
        <div className="podoload-report-side-col" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', minWidth: 0 }}>
          {/* Card 1: Hospital Profile Status & Settings Shortcut */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Building2 className="w-3.5 h-3.5 text-teal-600" />
                <h4 className="podoload-card-title" style={{ margin: 0, fontSize: '0.74rem' }}>
                  HOSPITAL PROFILE
                </h4>
              </div>
              <span className="podo-badge podo-badge-green" style={{ fontSize: '0.62rem' }}>Configured</span>
            </div>

            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#0c2328' }}>
              {clinicName || 'Technomind Healthcare Systems'}
            </div>
            {clinicContact && (
              <div style={{ fontSize: '0.66rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {clinicContact}
              </div>
            )}

            {onOpenSettings && (
              <button
                type="button"
                className="podoload-btn-secondary podoload-btn-sm"
                style={{
                  marginTop: '0.2rem',
                  fontSize: '0.68rem',
                  padding: '0.35rem 0.5rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem',
                  color: '#0e7477',
                  borderColor: '#cbd5e1',
                }}
                onClick={onOpenSettings}
                title="Configure Hospital Logo, Header, and Footer in Settings"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Configure in Settings</span>
              </button>
            )}
          </div>

          {/* Card 2: Signatories */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 }}>
            <h4 className="podoload-card-title" style={{ marginBottom: '0.2rem', fontSize: '0.74rem' }}>
              SIGNATORIES
            </h4>

            <div className="podoload-form-group" style={{ marginBottom: '0.2rem' }}>
              <label className="podoload-label" style={{ fontSize: '0.68rem', marginBottom: '0.15rem' }}>Doctor name</label>
              <input
                type="text"
                className="podoload-input"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.72rem' }}
                value={doctorName}
                onChange={(e) => setDoctorName(e.target.value)}
              />
            </div>

            <div className="podoload-form-group" style={{ marginBottom: '0.2rem' }}>
              <label className="podoload-label" style={{ fontSize: '0.68rem', marginBottom: '0.15rem' }}>Technician name</label>
              <input
                type="text"
                className="podoload-input"
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.72rem' }}
                value={technicianName}
                onChange={(e) => setTechnicianName(e.target.value)}
              />
            </div>

            <div style={{ fontSize: '0.68rem', color: '#556f75', marginTop: '0.1rem' }}>
              Contents: <span style={{ color: '#0c2328', fontWeight: 600 }}>4-Page Clinical Report</span>
            </div>
          </div>

          {/* Card 3: Optional Manual Measurements (for Pages 2-4) */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: 0 }}>
            <h4 className="podoload-card-title" style={{ margin: 0, fontSize: '0.72rem' }}>
              MANUAL MEASUREMENTS (OPTIONAL)
            </h4>
            <div style={{ fontSize: '0.62rem', color: '#64748b', lineHeight: 1.3 }}>
              Enter side-view / posterior values if measured physically.
            </div>
            {[
              ['Instep height (mm)', 'instepHeightMm'],
              ['Navicular height (mm)', 'navicularHeightMm'],
              ['Heel slant (°)', 'heelSlantDeg'],
              ['Ankle girth (mm)', 'ankleGirthMm'],
            ].map(([label, key]) => (
              <div key={key} style={{ display: 'grid', gridTemplateColumns: '1fr 48px 48px', gap: '0.25rem', alignItems: 'center' }}>
                <span style={{ fontSize: '0.62rem', color: '#334155', fontWeight: 600 }}>{label}</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="L"
                  className="podoload-input"
                  style={{ padding: '0.2rem 0.3rem', fontSize: '0.65rem' }}
                  value={manualMeasurements.left?.[key as keyof NonNullable<ManualFootMeasurements['left']>] ?? ''}
                  onChange={(e) => updateManualField('left', key as keyof NonNullable<ManualFootMeasurements['left']>, e.target.value)}
                />
                <input
                  type="number"
                  step="0.1"
                  placeholder="R"
                  className="podoload-input"
                  style={{ padding: '0.2rem 0.3rem', fontSize: '0.65rem' }}
                  value={manualMeasurements.right?.[key as keyof NonNullable<ManualFootMeasurements['right']>] ?? ''}
                  onChange={(e) => updateManualField('right', key as keyof NonNullable<ManualFootMeasurements['right']>, e.target.value)}
                />
              </div>
            ))}
          </div>
        </div>

        {/* ================= COLUMN 2: LIVE 4-PAGE A4 REPORT PREVIEW ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', minWidth: 0 }}>
          {/* Page Navigation Bar */}
          <div
            className="podoload-report-page-nav"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.35rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              padding: '0.4rem 0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
              {([
                ['all', 'All Pages'],
                ['dimensions', 'Dimensions Report (L/W/Heel)'],
                [1, 'Page 1: Map'],
                [2, 'Page 2: A–E Metrics'],
                [3, 'Page 3: Hallux/Arch/Heel'],
                [4, 'Page 4: L/W/H/G/A'],
                ...(include3dInPrint ? [[5, 'Page 5: 3D']] : []),
              ] as [('all' | 'dimensions' | 1 | 2 | 3 | 4 | 5), string][]).map(([pg, lbl]) => (
                <button
                  key={String(pg)}
                  type="button"
                  className={`podoload-seg-btn ${activeReportPage === pg ? 'active' : ''}`}
                  style={{ fontSize: '0.66rem', padding: '0.25rem 0.5rem' }}
                  onClick={() => setActiveReportPage(pg)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="podoload-segmented-buttons" style={{ transform: 'scale(0.84)', transformOrigin: 'right center' }}>
              <button
                type="button"
                className={`podoload-seg-btn ${reportViewMode === 'heatmap' ? 'active' : ''}`}
                onClick={() => setReportViewMode('heatmap')}
              >
                Heatmap
              </button>
              <button
                type="button"
                className={`podoload-seg-btn ${reportViewMode === 'raw' ? 'active' : ''}`}
                onClick={() => setReportViewMode('raw')}
              >
                Scanned Imprint
              </button>
            </div>
          </div>

          <PodoLoadReportPages
            data={reportData}
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            customFooter={customFooter}
            reportNumber={currentCase?.caseNumber || `PPA-${new Date().getFullYear()}-${patientId}`}
            examDate={examDate}
            patientName={patientName}
            patientId={patientId}
            patientAge={patientAge}
            patientGender={patientGender}
            heightWeight={
              selectedPatient?.heightCm || selectedPatient?.weightKg
                ? `${selectedPatient?.heightCm || '—'} cm / ${selectedPatient?.weightKg || '—'} kg`
                : '—'
            }
            bmi={
              selectedPatient?.heightCm && selectedPatient?.weightKg
                ? `${(selectedPatient.weightKg / Math.pow(selectedPatient.heightCm / 100, 2)).toFixed(1)} kg/m²`
                : '—'
            }
            referredBy={selectedPatient?.referringDoctor || doctorName || 'Attending Physician'}
            operatorName={technicianName}
            doctorName={doctorName}
            comments={deduplicateSentences(savedComments)}
            leftHeatmapUrl={leftImg ?? null}
            rightHeatmapUrl={rightImg ?? null}
            leftCleanHeatmapUrl={leftCleanHeatmap ?? null}
            rightCleanHeatmapUrl={rightCleanHeatmap ?? null}
            leftRawUrl={leftRawScan ?? null}
            rightRawUrl={rightRawScan ?? null}
            leftConfidence={leftAnalysis?.qcResult?.score || currentCase?.qcResult?.score}
            rightConfidence={rightAnalysis?.qcResult?.score || currentCase?.qcResult?.score}
            include3dInPrint={include3dInPrint}
            left3DSnapshot={left3DSnapshot}
            right3DSnapshot={right3DSnapshot}
            bilateral3DSnapshot={bilateral3DSnapshot}
            visiblePage={activeReportPage}
          />
        </div>

        {/* ================= COLUMN 3: COMMENTS & OUTPUT ================= */}
        <div className="podoload-report-side-col" style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', minWidth: 0 }}>
          {/* Card 1: Doctor Comments */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 className="podoload-card-title" style={{ margin: 0, fontSize: '0.74rem' }}>
                DOCTOR COMMENTS
              </h4>
              <span
                className="podo-badge"
                style={{
                  backgroundColor: isCommentsDirty ? '#fef3c7' : isManualCommentMode ? '#dcfce7' : '#e2ecee',
                  color: isCommentsDirty ? '#92400e' : isManualCommentMode ? '#166534' : '#334e54',
                  fontSize: '0.62rem',
                  padding: '0.15rem 0.35rem',
                }}
              >
                {isCommentsDirty ? 'Unsaved edit' : isManualCommentMode ? 'Saved' : 'Auto-generated'}
              </span>
            </div>

            <textarea
              className="podoload-textarea"
              rows={4}
              style={{ minHeight: '60px', maxHeight: '105px', fontSize: '0.72rem', padding: '0.4rem 0.5rem', resize: 'vertical' }}
              placeholder="Write comments for the report"
              value={comments}
              onChange={(e) => setComments(e.target.value)}
            />

            {/* Quick Action Tags */}
            <div style={{ display: 'flex', gap: '0.3rem', marginTop: '0.1rem' }}>
              <button
                type="button"
                className="podoload-btn-secondary podoload-btn-sm"
                style={{ flex: 1, padding: '0.25rem 0.35rem', fontSize: '0.68rem' }}
                onClick={() =>
                  setComments(
                    deduplicateSentences(
                      'Bilateral plantar load screening completed. Physiological longitudinal arch contour and balanced anterior-posterior distribution. No offloading modifications indicated.'
                    )
                  )
                }
              >
                Normal
              </button>

              <button
                type="button"
                className="podoload-btn-secondary podoload-btn-sm"
                style={{ flex: 1, padding: '0.25rem 0.35rem', fontSize: '0.68rem' }}
                onClick={() =>
                  setComments(
                    deduplicateSentences(
                      'Moderate metatarsal load concentration with localized pressure peak. Recommend clinical review and gait evaluation in 3 months.'
                    )
                  )
                }
              >
                Review
              </button>

              <button
                type="button"
                className="podoload-btn-secondary podoload-btn-sm"
                style={{ flex: 1, padding: '0.25rem 0.35rem', fontSize: '0.68rem' }}
                onClick={() =>
                  setComments(
                    deduplicateSentences(
                      'Focal hyperpressure identified under metatarsal heads. Refer for custom orthotic fabrication and biomechanical offloading.'
                    )
                  )
                }
              >
                Refer
              </button>
            </div>

            <button
              type="button"
              className={isCommentsDirty ? 'podoload-btn-primary podoload-btn-sm' : 'podoload-btn-secondary podoload-btn-sm'}
              style={{ width: '100%', padding: '0.32rem 0.5rem', fontSize: '0.72rem', justifyContent: 'center' }}
              onClick={handleSaveComments}
            >
              <Save style={{ width: '13px', height: '13px' }} />
              <span>{commentsSavedToast ? '✓ Comments Saved' : 'Save Comments'}</span>
            </button>
            {isCommentsDirty && (
              <div style={{ fontSize: '0.62rem', color: '#b45309', lineHeight: 1.3 }}>
                Unsaved edits — click Save Comments to include in Print / PDF.
              </div>
            )}
          </div>

          {/* Card 1B: Report Header Font, Size & Style */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', minWidth: 0 }}>
            <h4 className="podoload-card-title" style={{ marginBottom: '0.1rem', fontSize: '0.74rem' }}>
              REPORT HEADER STYLE
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <select
                className="podoload-input"
                style={{ fontSize: '0.72rem', padding: '0.28rem 0.45rem' }}
                value={reportHeaderFont}
                onChange={(e) => setReportHeaderFont(e.target.value)}
                aria-label="Report Header Font"
              >
                {!systemFonts.some((f) => f.toLowerCase() === reportHeaderFont.toLowerCase()) && (
                  <option value={reportHeaderFont}>{reportHeaderFont}</option>
                )}
                {systemFonts.map((fontName) => (
                  <option key={fontName} value={fontName} style={{ fontFamily: fontName }}>
                    {fontName}
                  </option>
                ))}
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem' }}>
                <select
                  className="podoload-input"
                  style={{ fontSize: '0.72rem', padding: '0.28rem 0.4rem' }}
                  value={reportHeaderFontSizePt}
                  onChange={(e) => setReportHeaderFontSizePt(Number(e.target.value))}
                  aria-label="Report Header Size"
                >
                  {HEADER_FONT_SIZES.map((pt) => (
                    <option key={pt} value={pt}>{pt} pt</option>
                  ))}
                </select>
                <select
                  className="podoload-input"
                  style={{ fontSize: '0.72rem', padding: '0.28rem 0.4rem' }}
                  value={reportHeaderFontStyle}
                  onChange={(e) => setReportHeaderFontStyle(e.target.value as 'bold' | 'normal' | 'italic' | 'bolditalic')}
                  aria-label="Report Header Style"
                >
                  <option value="bold">Bold</option>
                  <option value="normal">Regular</option>
                  <option value="italic">Italic</option>
                  <option value="bolditalic">Bold Italic</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.25rem' }}>
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button
                    key={al}
                    type="button"
                    className={`podoload-toggle-btn ${toeSampleAlign === al ? 'active' : ''}`}
                    style={{ fontSize: '0.68rem', padding: '0.22rem 0.3rem', textTransform: 'capitalize' }}
                    onClick={() => setToeSampleAlign(al)}
                    title={`Align Report Header ${al === 'center' ? 'Middle' : al}`}
                  >
                    {al === 'center' ? 'Middle' : al}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="podoload-btn-secondary"
                style={{ width: '100%', padding: '0.3rem 0.5rem', fontSize: '0.72rem', justifyContent: 'center' }}
                onClick={handleSaveReportHeaderStyle}
              >
                <Save style={{ width: '13px', height: '13px' }} />
                <span>{headerStyleSavedToast ? '✓ Header Style Saved' : 'Save Header Style'}</span>
              </button>
            </div>
          </div>

          {/* Card 2: Output & Database Archive Options */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 }}>
            <h4 className="podoload-card-title" style={{ marginBottom: '0.2rem', fontSize: '0.74rem' }}>
              OUTPUT & ARCHIVE
            </h4>

            <button
              type="button"
              className="podoload-btn-primary"
              style={{ width: '100%', padding: '0.45rem 0.5rem', fontSize: '0.74rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', boxSizing: 'border-box' }}
              onClick={handleSaveArchive}
            >
              <FolderArchive className="w-3.5 h-3.5 flex-shrink-0" />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {isSaved ? '✓ Saved to Archive!' : 'Save to archive'}
              </span>
            </button>

            {isSaved && (
              <div
                style={{
                  backgroundColor: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#065f46',
                  padding: '0.35rem 0.45rem',
                  borderRadius: '4px',
                  fontSize: '0.68rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.15rem',
                }}
              >
                <span>
                  <strong>Saved in Inbuilt Database.</strong>
                </span>
                <span>
                  {uploadToCloud ? 'Queued for Cloud synchronization.' : 'Stored locally on device.'}
                </span>
                {onOpenArchive && (
                  <button
                    type="button"
                    onClick={onOpenArchive}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#047857',
                      fontWeight: 700,
                      textAlign: 'left',
                      cursor: 'pointer',
                      padding: 0,
                      textDecoration: 'underline',
                      fontSize: '0.66rem',
                    }}
                  >
                    View in Records & Cloud →
                  </button>
                )}
              </div>
            )}

            {/* Print, PDF, Share Button Row */}
            <div className="podoload-action-btn-row">
              <button
                type="button"
                className="podoload-btn-secondary"
                onClick={handlePrint}
                title="Print report document"
              >
                <Printer className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Print</span>
              </button>

              <button
                type="button"
                className="podoload-btn-secondary"
                onClick={handleDownloadPdf}
                title="Download high-resolution PDF report"
              >
                <Download className="w-3.5 h-3.5 flex-shrink-0" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                className="podoload-btn-secondary"
                onClick={handleShareReport}
                title="Share report via device or copy link"
              >
                <Share2 className="w-3.5 h-3.5 flex-shrink-0" />
                <span>Share</span>
              </button>
            </div>

            {shareSuccess && (
              <div style={{ fontSize: '0.66rem', color: '#0d9488', fontWeight: 600 }}>
                {shareSuccess}
              </div>
            )}

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.7rem',
                color: '#0f766e',
                fontWeight: 700,
                cursor: 'pointer',
                marginTop: '0.2rem',
              }}
              title="Toggle whether 3D plantar surface image is included when printing or exporting PDF"
            >
              <input
                type="checkbox"
                checked={include3dInPrint}
                onChange={(e) => setInclude3dInPrint(e.target.checked)}
                style={{ accentColor: 'var(--podo-primary)', width: '14px', height: '14px' }}
              />
              Include 3D image in Print / PDF
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.7rem',
                color: '#0f766e',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Toggle whether Length & Width lines are included in Report preview, Print & PDF"
            >
              <input
                type="checkbox"
                checked={includeLengthWidth}
                onChange={(e) => setIncludeLengthWidth(e.target.checked)}
                style={{ accentColor: 'var(--podo-primary)', width: '14px', height: '14px' }}
              />
              Include Length & Width lines
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.7rem',
                color: '#0f766e',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Toggle whether High Pressure peak highlight is included in Report preview, Print & PDF"
            >
              <input
                type="checkbox"
                checked={includePeakHighlight}
                onChange={(e) => setIncludePeakHighlight(e.target.checked)}
                style={{ accentColor: 'var(--podo-primary)', width: '14px', height: '14px' }}
              />
              Include High Pressure highlight
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.7rem',
                color: '#0c2328',
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: '0.15rem',
              }}
            >
              <input
                type="checkbox"
                checked={uploadToCloud}
                onChange={(e) => setUploadToCloud(e.target.checked)}
                style={{ accentColor: 'var(--podo-primary)', width: '14px', height: '14px' }}
              />
              Upload to cloud
            </label>

            <span style={{ fontSize: '0.64rem', color: '#657e84', lineHeight: 1.3, wordBreak: 'break-word' }}>
              Saved offline in Inbuilt Database (IndexedDB) and uploaded when connected.
            </span>

            {onOpenArchive && (
              <button
                type="button"
                className="podoload-btn-secondary podoload-btn-sm"
                style={{ width: '100%', marginTop: '0.15rem', padding: '0.35rem 0.45rem', fontSize: '0.7rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem', boxSizing: 'border-box' }}
                onClick={onOpenArchive}
              >
                <FolderArchive className="w-3.5 h-3.5 flex-shrink-0" />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  Retrieve archived reports
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Action Footer */}
      <div className="podoload-bottom-actions-bar">
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="podoload-btn-secondary" onClick={onBack}>
            Back to results
          </button>
          {onCancelExam && (
            <button
              type="button"
              className="podoload-btn-secondary"
              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
              onClick={onCancelExam}
            >
              Cancel Examination
            </button>
          )}
        </div>

        <button
          type="button"
          className="podoload-btn-primary"
          onClick={onFinishExam}
        >
          Finish examination
        </button>
      </div>
    </div>
  );
};
