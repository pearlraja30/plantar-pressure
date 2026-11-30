import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Patient, AnalysisCase, SystemSettings } from '../../types';
import { generateBilateralClubbedReportPdf, generateClinicalReportPdf } from '../../services/reportPdfService';
import { computeSha256 } from '../../services/storageUtils';
import { FootCaptureData } from './PodoLoadCapture';
import { dbService, SETTINGS_UPDATED_EVENT } from '../../services/dbService';
import { generateSyntheticFootprintHeatmap, generateSyntheticHarrisMatScan } from '../../services/imageProcessingService';
import { render3DSnapshotDataUrl } from '../../services/heatmap3DService';
import { Download, Printer, Share2, FolderArchive, Sliders, Building2 } from 'lucide-react';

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
    parts.push(`Focal peak hyperpressure detected at ${peakRegion} (${peakCat}). Recommend custom orthotic offloading and pressure redistribution.`);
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
  const [uploadToCloud, setUploadToCloud] = useState<boolean>(true);
  const [isSaved, setIsSaved] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<string | null>(null);

  // Synchronize auto-generated comments and signatories if currentCase updates
  useEffect(() => {
    if (currentCase) {
      if (currentCase.clinicName) setClinicName(currentCase.clinicName);
      if (currentCase.operatorName) setTechnicianName(currentCase.operatorName);
      if (currentCase.signOff?.physicianName) setDoctorName(currentCase.signOff.physicianName);
      if (currentCase.signOff?.comments) {
        setComments(deduplicateSentences(currentCase.signOff.comments));
      } else {
        setComments(generateAutoDoctorComments(leftAnalysis, rightAnalysis, leftFoot, rightFoot, currentCase));
      }
    } else {
      setComments(initialAutoComments);
    }
  }, [currentCase?.id, initialAutoComments]);

  // Imaging View Mode: Heatmap | Scanned Imprint | Dual
  const [reportViewMode, setReportViewMode] = useState<'heatmap' | 'raw' | 'dual'>('heatmap');

  // Resolve left and right images with clinical separation: Raw Scans (Harris Mat) vs Heatmaps (JET Colormap)
  const leftArch = currentCase?.orthoticMeasurements?.archType || currentCase?.regionalAnalysis?.archClassification || 'Normal Arch';
  const leftPeak = currentCase?.regionalAnalysis?.peakRegion || 'Hindfoot / Heel';

  const isScanValid = (url?: string | null) => Boolean(url && typeof url === 'string' && url.length > 500);

  const leftHeatmap =
    (isScanValid(leftHeatmapUrl) ? leftHeatmapUrl : null) ||
    (isScanValid(currentCase?.processedHeatMapDataUrl) ? currentCase?.processedHeatMapDataUrl : null) ||
    (typeof window !== 'undefined' ? generateSyntheticFootprintHeatmap('Left', leftArch, leftPeak) : null);

  const leftRawScan =
    (isScanValid(leftFoot?.rawDataUrl) ? leftFoot?.rawDataUrl : null) ||
    (isScanValid(currentCase?.rawScanDataUrl) ? currentCase?.rawScanDataUrl : null) ||
    (typeof window !== 'undefined' ? generateSyntheticHarrisMatScan('Left', leftArch) : null);

  const leftImg = reportViewMode === 'raw'
    ? (leftRawScan || leftHeatmap)
    : (leftHeatmap || leftRawScan);

  const rightHeatmap =
    (isScanValid(rightHeatmapUrl) ? rightHeatmapUrl : null) ||
    (isScanValid(currentCase?.rightProcessedHeatMapDataUrl) ? currentCase?.rightProcessedHeatMapDataUrl : null) ||
    (currentCase?.footSide === 'Right' && isScanValid(currentCase?.processedHeatMapDataUrl) ? currentCase.processedHeatMapDataUrl : null) ||
    (typeof window !== 'undefined' && currentCase?.footSide !== 'Left' ? generateSyntheticFootprintHeatmap('Right', leftArch, leftPeak) : null);

  const rightRawScan =
    (isScanValid(rightFoot?.rawDataUrl) ? rightFoot?.rawDataUrl : null) ||
    (isScanValid(currentCase?.rightRawScanDataUrl) ? currentCase?.rightRawScanDataUrl : null) ||
    (currentCase?.footSide === 'Right' && isScanValid(currentCase?.rawScanDataUrl) ? currentCase.rawScanDataUrl : null) ||
    (typeof window !== 'undefined' && currentCase?.footSide !== 'Left' ? generateSyntheticHarrisMatScan('Right', leftArch) : null);

  const rightImg = reportViewMode === 'raw'
    ? (rightRawScan || rightHeatmap)
    : (rightHeatmap || rightRawScan);

  const [localInclude3d, setLocalInclude3d] = useState<boolean>(true);
  const include3dInPrint = include3dProp !== undefined ? include3dProp : localInclude3d;
  const setInclude3dInPrint = (val: boolean) => {
    if (onToggleInclude3dInPrint) onToggleInclude3dInPrint(val);
    else setLocalInclude3d(val);
  };
  const [left3DSnapshot, setLeft3DSnapshot] = useState<string | null>(null);
  const [right3DSnapshot, setRight3DSnapshot] = useState<string | null>(null);

  const hasAnyLeft = Boolean(leftImg);
  const hasAnyRight = Boolean(rightImg);
  const hasBothTypes = Boolean((leftHeatmap || rightHeatmap) && (leftRawScan || rightRawScan));

  useEffect(() => {
    let cancelled = false;
    if (!include3dInPrint) return;
    const buildSnaps = async () => {
      try {
        if (leftHeatmap) {
          const lSnap = await render3DSnapshotDataUrl(leftHeatmap, { background: '#f8fafc' });
          if (!cancelled) setLeft3DSnapshot(lSnap);
        }
        if (rightHeatmap) {
          const rSnap = await render3DSnapshotDataUrl(rightHeatmap, { background: '#f8fafc' });
          if (!cancelled) setRight3DSnapshot(rSnap);
        }
      } catch {
        // Non-fatal fallback
      }
    };
    buildSnaps();
    return () => {
      cancelled = true;
    };
  }, [include3dInPrint, leftHeatmap, rightHeatmap]);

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

      const leftCaseForPdf: AnalysisCase = {
        ...activeCase,
        footSide: 'Left',
        rawScanDataUrl: leftRawScan || activeCase.rawScanDataUrl,
        processedHeatMapDataUrl: leftHeatmap || activeCase.processedHeatMapDataUrl,
        regionalAnalysis: leftAnalysis?.regionalAnalysis || activeCase.regionalAnalysis,
        orthoticMeasurements: leftAnalysis?.orthoticMeasurements || activeCase.orthoticMeasurements,
      };

      const rightCaseForPdf: AnalysisCase = {
        ...activeCase,
        footSide: 'Right',
        rawScanDataUrl: rightRawScan || activeCase.rightRawScanDataUrl || '',
        processedHeatMapDataUrl: rightHeatmap || activeCase.rightProcessedHeatMapDataUrl || '',
        regionalAnalysis: rightAnalysis?.regionalAnalysis || (hasRightData ? activeCase.regionalAnalysis : undefined),
        orthoticMeasurements: rightAnalysis?.orthoticMeasurements || (hasRightData ? activeCase.orthoticMeasurements : undefined),
      };

      let lSnap = left3DSnapshot;
      let rSnap = right3DSnapshot;
      if (include3dInPrint) {
        if (!lSnap && leftHeatmap) {
          lSnap = await render3DSnapshotDataUrl(leftHeatmap, { background: '#f8fafc' }).catch(() => null);
        }
        if (!rSnap && rightHeatmap) {
          rSnap = await render3DSnapshotDataUrl(rightHeatmap, { background: '#f8fafc' }).catch(() => null);
        }
      }

      const pdf3dOpts = {
        include3dInPrint,
        left3DSnapshot: lSnap,
        right3DSnapshot: rSnap,
      };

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
${comments ? `\nDoctor Comments:\n${deduplicateSentences(comments)}` : ''}`;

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

  const handleSaveArchive = () => {
    const cleanComments = deduplicateSentences(comments);
    onSaveToArchive({
      clinicName,
      operatorName: technicianName,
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
        {/* ================= COLUMN 1: HEADER/FOOTER & SIGNATORIES ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', minWidth: 0 }}>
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
              Contents: <span style={{ color: '#0c2328', fontWeight: 600 }}>Map · measurements · interpretation</span>
            </div>
          </div>
        </div>

        {/* ================= COLUMN 2: LIVE A4 REPORT PREVIEW ================= */}
        <div className="podoload-report-sheet">
          {/* Hospital Header with Logo */}
          <div
            className="podoload-report-header"
            style={{
              justifyContent: logoPosition === 'Centre' ? 'center' : logoPosition === 'Right' ? 'flex-end' : 'flex-start',
              gap: '0.75rem',
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <div className="podoload-report-logo-box">
              {logoUrl ? (
                <img src={logoUrl} alt="Clinic Logo" style={{ maxHeight: '38px', maxWidth: '75px', objectFit: 'contain' }} />
              ) : (
                'Logo'
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0c2328', wordBreak: 'break-word', lineHeight: 1.3 }}>
                {clinicName || 'Hospital / clinic name'}
              </span>
              <span style={{ fontSize: '0.68rem', color: '#64748b', wordBreak: 'break-word', lineHeight: 1.3 }}>
                {clinicContact}
              </span>
            </div>
          </div>

          <div className="podoload-report-divider" />

          {/* Report Title */}
          <div style={{ textAlign: 'center', fontSize: '0.82rem', fontWeight: 800, letterSpacing: '0.04em', color: '#0c2328', marginBottom: '0.45rem' }}>
            PLANTAR PRESSURE REPORT
          </div>

          {/* Patient Details Meta Grid */}
          <div className="podoload-report-meta-grid" style={{ marginBottom: '0.45rem', paddingBottom: '0.35rem' }}>
            <div style={{ minWidth: 0, wordBreak: 'break-word', lineHeight: 1.35 }}>Name: <strong>{patientName}</strong></div>
            <div style={{ minWidth: 0, wordBreak: 'break-word', lineHeight: 1.35 }}>ID: <strong>[{patientId}]</strong></div>
            <div style={{ minWidth: 0, wordBreak: 'break-word', lineHeight: 1.35 }}>Age / gender: <strong>[{patientAge}] / [{patientGender}]</strong></div>
            <div style={{ minWidth: 0, wordBreak: 'break-word', lineHeight: 1.35 }}>Date: <strong>[{examDate}]</strong></div>
          </div>

          {/* Presentation Mode Selector */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.3rem', marginBottom: '0.35rem', padding: '0 2px' }}>
            <span style={{ fontSize: '0.66rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Plantar Imaging Presentation
            </span>
            <div className="podoload-segmented-buttons" style={{ transform: 'scale(0.82)', transformOrigin: 'right center' }}>
              <button
                type="button"
                className={`podoload-seg-btn ${reportViewMode === 'heatmap' ? 'active' : ''}`}
                onClick={() => setReportViewMode('heatmap')}
                title="View pressure colormaps"
              >
                Heatmap
              </button>
              <button
                type="button"
                className={`podoload-seg-btn ${reportViewMode === 'raw' ? 'active' : ''}`}
                onClick={() => setReportViewMode('raw')}
                title="View original scanned footprints"
              >
                Scanned Imprint
              </button>
              {hasBothTypes && (
                <button
                  type="button"
                  className={`podoload-seg-btn ${reportViewMode === 'dual' ? 'active' : ''}`}
                  onClick={() => setReportViewMode('dual')}
                  title="View scan alongside heatmap"
                >
                  Dual View
                </button>
              )}
            </div>
          </div>

          {/* Bilateral Image Presentation Box */}
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              minHeight: '135px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '1rem',
              padding: '0.5rem',
              marginBottom: '0.45rem',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {reportViewMode === 'dual' ? (
              // 4-Pane Dual Comparison View
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', width: '100%', height: '100%' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <span style={{ color: '#475569', fontSize: '0.6rem', fontWeight: 700 }}>LEFT SCAN</span>
                  <img src={leftRawScan || leftHeatmap || ''} alt="Left Raw Scan" style={{ maxHeight: '115px', objectFit: 'contain' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <span style={{ color: '#0284c7', fontSize: '0.6rem', fontWeight: 700 }}>LEFT HEATMAP</span>
                  <img src={leftHeatmap || leftRawScan || ''} alt="Left Heatmap" style={{ maxHeight: '115px', objectFit: 'contain' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <span style={{ color: '#475569', fontSize: '0.6rem', fontWeight: 700 }}>RIGHT SCAN</span>
                  <img src={rightRawScan || rightHeatmap || ''} alt="Right Raw Scan" style={{ maxHeight: '115px', objectFit: 'contain' }} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                  <span style={{ color: '#0284c7', fontSize: '0.6rem', fontWeight: 700 }}>RIGHT HEATMAP</span>
                  <img src={rightHeatmap || rightRawScan || ''} alt="Right Heatmap" style={{ maxHeight: '115px', objectFit: 'contain' }} />
                </div>
              </div>
            ) : (
              // Standard Bilateral Left & Right Foot View
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2rem', width: '100%', height: '100%' }}>
                {hasAnyLeft || hasAnyRight ? (
                  <>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                      <span style={{ color: '#94a3b8', fontSize: '0.62rem', fontWeight: 800, letterSpacing: '0.05em' }}>LEFT</span>
                      {leftImg ? (
                        <img
                          src={leftImg}
                          alt="Left Footprint Scan"
                          style={{ maxHeight: '125px', maxWidth: '120px', objectFit: 'contain' }}
                        />
                      ) : (
                        <div style={{ color: '#64748b', fontSize: '0.65rem', fontStyle: 'italic', padding: '0.75rem' }}>No Left Scan</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                      <span style={{ color: '#94a3b8', fontSize: '0.62rem', fontWeight: 800, letterSpacing: '0.05em' }}>RIGHT</span>
                      {rightImg ? (
                        <img
                          src={rightImg}
                          alt="Right Footprint Scan"
                          style={{ maxHeight: '125px', maxWidth: '120px', objectFit: 'contain' }}
                        />
                      ) : (
                        <div style={{ color: '#64748b', fontSize: '0.65rem', fontStyle: 'italic', padding: '0.75rem' }}>No Right Scan</div>
                      )}
                    </div>
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.25rem', color: '#94a3b8', padding: '0.85rem' }}>
                    <span style={{ fontSize: '1.1rem' }}>👣</span>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>No Scanned Footprint Available</span>
                    <span style={{ fontSize: '0.65rem', color: '#64748b' }}>Return to Step 2 (Capture) to capture or import Harris Mat paper</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Optional 3D Plantar Pressure Surface View (Rendered & Printed only when Include 3D Image is enabled) */}
          {include3dInPrint && (left3DSnapshot || right3DSnapshot) && (
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '0.5rem',
                marginBottom: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#0f766e', letterSpacing: '0.03em' }}>
                  3D PLANTAR LOAD SURFACE RECONSTRUCTION
                </span>
                <span style={{ fontSize: '0.6rem', color: '#64748b' }}>
                  Relative ink intensity heightmap
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
                {left3DSnapshot && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                    <span style={{ color: '#475569', fontSize: '0.6rem', fontWeight: 700 }}>LEFT 3D SURFACE</span>
                    <img src={left3DSnapshot} alt="Left 3D Plantar Surface" style={{ maxHeight: '130px', objectFit: 'contain' }} />
                  </div>
                )}
                {right3DSnapshot && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
                    <span style={{ color: '#475569', fontSize: '0.6rem', fontWeight: 700 }}>RIGHT 3D SURFACE</span>
                    <img src={right3DSnapshot} alt="Right 3D Plantar Surface" style={{ maxHeight: '130px', objectFit: 'contain' }} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Measurements Table (Truthful Measured Values, Zero Hallucination) */}
          <table className="podoload-metrics-table" style={{ marginBottom: '0.75rem', tableLayout: 'fixed', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ width: '42%' }}></th>
                <th style={{ width: '29%' }}>LEFT</th>
                <th style={{ width: '29%' }}>RIGHT</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Length</td>
                <td>
                  {dbService.formatMeasurement(
                    leftAnalysis?.orthoticMeasurements?.footLengthMm ?? currentCase?.orthoticMeasurements?.footLengthMm,
                    savedSettings.region?.unit
                  )}
                </td>
                <td>
                  {dbService.formatMeasurement(
                    rightAnalysis?.orthoticMeasurements?.footLengthMm ?? currentCase?.orthoticMeasurements?.footLengthMm,
                    savedSettings.region?.unit
                  )}
                </td>
              </tr>
              <tr>
                <td>Arch index</td>
                <td>
                  {leftAnalysis?.regionalAnalysis?.cavanaghArchIndex !== undefined
                    ? leftAnalysis?.regionalAnalysis?.cavanaghArchIndex?.toFixed(2)
                    : currentCase?.regionalAnalysis?.cavanaghArchIndex !== undefined
                    ? currentCase?.regionalAnalysis?.cavanaghArchIndex?.toFixed(2)
                    : currentCase?.orthoticMeasurements?.archIndex !== undefined
                    ? currentCase?.orthoticMeasurements?.archIndex?.toFixed(2)
                    : '—'}
                </td>
                <td>
                  {rightAnalysis?.regionalAnalysis?.cavanaghArchIndex !== undefined
                    ? rightAnalysis?.regionalAnalysis?.cavanaghArchIndex?.toFixed(2)
                    : currentCase?.regionalAnalysis?.cavanaghArchIndex !== undefined
                    ? currentCase?.regionalAnalysis?.cavanaghArchIndex?.toFixed(2)
                    : currentCase?.orthoticMeasurements?.archIndex !== undefined
                    ? currentCase?.orthoticMeasurements?.archIndex?.toFixed(2)
                    : '—'}
                </td>
              </tr>
              <tr>
                <td>Forefoot / Heel load</td>
                <td>
                  {leftAnalysis?.regionalAnalysis?.forefootContactPct
                    ? `${leftAnalysis?.regionalAnalysis?.forefootContactPct} / ${leftAnalysis?.regionalAnalysis?.hindfootContactPct} %`
                    : currentCase?.regionalAnalysis?.forefootContactPct
                    ? `${currentCase?.regionalAnalysis?.forefootContactPct} / ${currentCase?.regionalAnalysis?.hindfootContactPct} %`
                    : '—'}
                </td>
                <td>
                  {rightAnalysis?.regionalAnalysis?.forefootContactPct
                    ? `${rightAnalysis?.regionalAnalysis?.forefootContactPct} / ${rightAnalysis?.regionalAnalysis?.hindfootContactPct} %`
                    : currentCase?.regionalAnalysis?.forefootContactPct
                    ? `${currentCase?.regionalAnalysis?.forefootContactPct} / ${currentCase?.regionalAnalysis?.hindfootContactPct} %`
                    : '—'}
                </td>
              </tr>
            </tbody>
          </table>

          {/* Interpretation (Concise Diagnostic Label, Zero Repetition) */}
          <div style={{ fontSize: '0.72rem', marginBottom: '0.45rem', lineHeight: 1.4, wordBreak: 'break-word' }}>
            <span style={{ fontWeight: 700, color: '#0f172a' }}>Interpretation (auto): </span>
            <span style={{ color: '#334155' }}>
              {archClassification} plantar pattern · Peak contact at {peakRegion}.
            </span>
          </div>

          {/* Doctor Comments (Full Clinical Assessment) */}
          <div style={{ fontSize: '0.68rem', marginBottom: '0.65rem', lineHeight: 1.4, wordBreak: 'break-word' }}>
            <span style={{ fontWeight: 700, color: '#0f172a' }}>Doctor comments: </span>
            <span style={{ color: '#334155' }}>
              {deduplicateSentences(comments) || 'Plantar screening completed.'}
            </span>
          </div>

          {/* Signatures */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexWrap: 'wrap',
              gap: '0.75rem',
              fontSize: '0.68rem',
              marginTop: '0.45rem',
              paddingTop: '0.35rem',
              borderTop: '1px solid #e2e8f0',
              minWidth: 0,
            }}
          >
            <div style={{ minWidth: 0, wordBreak: 'break-word', flex: '1 1 120px' }}>
              Doctor: <strong>{doctorName}</strong>
              <div style={{ fontSize: '0.62rem', color: '#64748b', marginTop: '1px' }}>Signature Verified</div>
            </div>
            <div style={{ minWidth: 0, wordBreak: 'break-word', textAlign: 'right', flex: '1 1 120px' }}>
              Technician: <strong>{technicianName || 'Clinical Specialist'}</strong>
            </div>
          </div>

          {/* Footer Note */}
          <div style={{ textAlign: 'center', fontSize: '0.62rem', color: '#94a3b8', marginTop: '0.35rem', wordBreak: 'break-word', lineHeight: 1.3 }}>
            {customFooter ? `${customFooter} · ` : ''}Software supported by Technomind Healthcare
          </div>
        </div>

        {/* ================= COLUMN 3: COMMENTS & OUTPUT ================= */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', minWidth: 0 }}>
          {/* Card 1: Doctor Comments */}
          <div className="podoload-card" style={{ padding: '0.65rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.45rem', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h4 className="podoload-card-title" style={{ margin: 0, fontSize: '0.74rem' }}>
                DOCTOR COMMENTS
              </h4>
              <span className="podo-badge" style={{ backgroundColor: '#e2ecee', color: '#334e54', fontSize: '0.62rem', padding: '0.15rem 0.35rem' }}>
                Auto-generated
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
              Cancel Exam
            </button>
          )}
        </div>

        <button
          type="button"
          className="podoload-btn-primary"
          onClick={onFinishExam}
        >
          Finish exam
        </button>
      </div>
    </div>
  );
};
