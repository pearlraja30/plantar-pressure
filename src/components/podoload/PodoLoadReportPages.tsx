import React, { useEffect, useState } from 'react';
import { ComprehensiveReportData, FootSideMetrics, MeasurementSourceTag } from '../../services/reportMetricsService';
import { cropFootZoneDataUrl } from '../../services/imageProcessingService';
import { renderRawImpressionWithOutline, trimWhiteMarginsFromDataUrl } from '../../services/impressionDetectionService';
import { dbService } from '../../services/dbService';
import { EGYPTIAN_TOE_DATA_URL, ROMAN_TOE_DATA_URL, GREEK_TOE_DATA_URL } from '../../assets/toeTypesReferenceDataUrl';
import {
  ARCH_MID_HIGH_DATA_URL,
  ARCH_NORMAL_DATA_URL,
  ARCH_MILD_FLAT_DATA_URL,
  ARCH_MODERATE_FLAT_DATA_URL,
  ARCH_SEVERE_FLAT_DATA_URL,
} from '../../assets/archTypesReferenceDataUrl';
import { LENGTH_MEASUREMENT_REFERENCE_DATA_URL } from '../../assets/lengthMeasurementReferenceDataUrl';
import { WIDTH_MEASUREMENT_REFERENCE_DATA_URL } from '../../assets/widthMeasurementReferenceDataUrl';
import { HEIGHT_MEASUREMENT_REFERENCE_DATA_URL } from '../../assets/heightMeasurementReferenceDataUrl';
import { GIRTH_MEASUREMENT_REFERENCE_DATA_URL } from '../../assets/girthMeasurementReferenceDataUrl';
import { ClinicalCategory } from '../../types';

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

const ToeTypeReferenceStrip: React.FC = () => {
  return (
    <div style={{ padding: '0.35rem 2.25rem 0.45rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
      <img
        src={EGYPTIAN_TOE_DATA_URL}
        alt="Egyptian Toe"
        style={{ maxHeight: '110px', width: 'auto', maxWidth: '30%', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
      />
      <img
        src={ROMAN_TOE_DATA_URL}
        alt="Roman Toe"
        style={{ maxHeight: '110px', width: 'auto', maxWidth: '30%', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
      />
      <img
        src={GREEK_TOE_DATA_URL}
        alt="Greek Toe"
        style={{ maxHeight: '110px', width: 'auto', maxWidth: '30%', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
      />
    </div>
  );
};

const CroppedZoneImage: React.FC<{
  src?: string | null;
  zone: 'toe' | 'arch' | 'heel';
  alt: string;
  height: string;
}> = ({ src, zone, alt, height }) => {
  const [cropped, setCropped] = useState<string>(src || '');
  useEffect(() => {
    let active = true;
    if (!src) {
      setCropped('');
      return;
    }
    cropFootZoneDataUrl(src, zone).then((res) => {
      if (active) setCropped(res);
    });
    return () => {
      active = false;
    };
  }, [src, zone]);

  if (!cropped) return null;
  return (
    <img
      src={cropped}
      alt={alt}
      style={{ width: '100%', height, objectFit: 'contain', borderRadius: '2px', backgroundColor: '#ffffff' }}
    />
  );
};

export interface ReportPagesProps {
  data: ComprehensiveReportData;
  clinicName: string;
  clinicContact: string;
  logoUrl?: string | null;
  customFooter?: string;
  reportNumber: string;
  examDate: string;
  patientName: string;
  patientId: string;
  patientAge: string;
  patientGender: string;
  heightWeight: string;
  bmi: string;
  referredBy: string;
  operatorName: string;
  doctorName: string;
  comments: string;
  leftHeatmapUrl: string | null;
  rightHeatmapUrl: string | null;
  leftCleanHeatmapUrl?: string | null;
  rightCleanHeatmapUrl?: string | null;
  leftRawUrl?: string | null;
  rightRawUrl?: string | null;
  leftConfidence?: number;
  rightConfidence?: number;
  include3dInPrint?: boolean;
  left3DSnapshot?: string | null;
  right3DSnapshot?: string | null;
  bilateral3DSnapshot?: string | null;
  visiblePage?: 'all' | 'dimensions' | 1 | 2 | 3 | 4 | 5;
}

const CAT_COLOR: Record<ClinicalCategory, string> = {
  C1: '#2563eb',
  C2: '#0891b2',
  C3: '#10b981',
  C4: '#eab308',
  C5: '#f97316',
  C6: '#dc2626',
};

const SourceBadge: React.FC<{ source: MeasurementSourceTag }> = ({ source }) => {
  const bg = source === 'Measured' ? '#0d9488' : source === 'Estimated' ? '#d97706' : '#64748b';
  return (
    <span
      style={{
        display: 'inline-block',
        backgroundColor: bg,
        color: '#ffffff',
        fontSize: '0.54rem',
        fontWeight: 700,
        padding: '1px 6px',
        borderRadius: '999px',
        lineHeight: 1.35,
        whiteSpace: 'nowrap',
      }}
    >
      {source === 'Manual' ? 'Manual' : source}
    </span>
  );
};

const CategoryPill: React.FC<{ cat: ClinicalCategory }> = ({ cat }) => (
  <span
    style={{
      display: 'inline-block',
      backgroundColor: CAT_COLOR[cat],
      color: '#ffffff',
      fontSize: '0.62rem',
      fontWeight: 800,
      padding: '1px 6px',
      borderRadius: '999px',
      lineHeight: 1.35,
    }}
  >
    {CAT_LABEL[cat]}
  </span>
);

const PageHeader: React.FC<{
  title: string;
  subtitle: string;
  clinicName: string;
  clinicContact: string;
  logoUrl?: string | null;
  reportNumber: string;
  pageNum: number;
  totalPages: number;
}> = ({ title, subtitle, clinicName, clinicContact, logoUrl, pageNum, totalPages }) => {
  const clinicalCfg = dbService.getSettingsSync().clinical;
  const hdrFont = clinicalCfg?.reportHeaderFont || 'helvetica';
  const hdrSizePt = clinicalCfg?.reportHeaderFontSizePt || 11;
  const hdrStyle = clinicalCfg?.reportHeaderFontStyle || 'bold';
  const hdrAlign = clinicalCfg?.reportHeaderAlign || clinicalCfg?.toeSampleAlign || 'center';
  const hospitalAddress = [clinicalCfg?.clinicAddress, clinicContact].filter(Boolean).join(' · ');
  const fontFamily =
    hdrFont === 'times'
      ? 'Georgia, "Times New Roman", serif'
      : hdrFont === 'courier'
        ? '"Courier New", monospace'
        : 'system-ui, -apple-system, sans-serif';
  const fontWeight = hdrStyle.includes('bold') ? 800 : 500;
  const fontStyle = hdrStyle.includes('italic') ? 'italic' : 'normal';
  return (
    <>
      <div
        style={{
          backgroundColor: '#0b192c',
          color: '#ffffff',
          padding: '0.55rem 0.85rem',
          borderBottom: '3px solid #0d9488',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
          {logoUrl && (
            <img
              src={logoUrl}
              alt="Hospital Logo"
              style={{ maxHeight: '34px', maxWidth: '58px', objectFit: 'contain', background: '#fff', borderRadius: '4px', padding: '2px' }}
            />
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.15 }}>
              {clinicName || 'Technomind Healthcare Systems'}
            </div>
            {hospitalAddress && (
              <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginTop: '2px' }}>{hospitalAddress}</div>
            )}
          </div>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: '0.66rem', color: '#2dd4bf', fontWeight: 700 }}>
            Page {pageNum} of {totalPages}
          </div>
        </div>
      </div>
      <div style={{ textAlign: hdrAlign, padding: '0.32rem 0.85rem 0.1rem', backgroundColor: '#ffffff' }}>
        <div style={{ fontFamily, fontSize: `${(hdrSizePt / 13.5).toFixed(2)}rem`, fontWeight, fontStyle, color: '#0f172a', letterSpacing: '0.02em', lineHeight: 1.2 }}>
          {title}
        </div>
      </div>
    </>
  );
};

const PageFooter: React.FC<{
  operatorName: string;
  doctorName: string;
  customFooter?: string;
  pageNum: number;
  totalPages: number;
}> = ({ operatorName, doctorName, customFooter, pageNum, totalPages }) => (
  <div
    style={{
      borderTop: '1px solid #cbd5e1',
      padding: '0.4rem 0.85rem 0.5rem',
      marginTop: 'auto',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'flex-end',
      gap: '0.75rem',
      fontSize: '0.72rem',
      color: '#64748b',
      backgroundColor: '#ffffff',
    }}
  >
    <div style={{ minWidth: '125px' }}>
      <div>Examined by</div>
      <div style={{ borderBottom: '1px solid #94a3b8', height: '14px', marginBottom: '2px' }} />
      <div style={{ color: '#334155', fontWeight: 600 }}>Operator: {operatorName || 'Clinical Technician'}</div>
    </div>
    <div style={{ minWidth: '150px' }}>
      <div>Reviewed / signed by</div>
      <div style={{ borderBottom: '1px solid #94a3b8', height: '14px', marginBottom: '2px' }} />
      <div style={{ color: '#334155', fontWeight: 600 }}>{doctorName || 'Attending podiatrist / physician'}</div>
    </div>
    <div style={{ textAlign: 'right', lineHeight: 1.35 }}>
      <div>Automatically generated from image-derived data. Not a diagnosis; clinical review and correlation are required.</div>
      <div style={{ color: '#0d9488', fontWeight: 700 }}>
        {customFooter || 'Software supported by Technomind Healthcare · www.technomindhealthcare.com'}
      </div>
      <div>PodoPress · Page {pageNum} of {totalPages}</div>
    </div>
  </div>
);

const PatientStrip: React.FC<{
  patientName: string;
  patientId: string;
  patientAge: string;
  patientGender: string;
  examDate: string;
  extended?: boolean;
  heightWeight?: string;
  bmi?: string;
  referredBy?: string;
  reportNumber?: string;
}> = ({
  patientName,
  patientId,
  patientAge,
  patientGender,
  examDate,
  extended,
  heightWeight,
  bmi,
  referredBy,
  reportNumber,
}) => (
    <div
      style={{
        backgroundColor: '#f8fafc',
        border: '1px solid #cbd5e1',
        borderRadius: '4px',
        padding: '0.4rem 0.65rem',
        display: 'grid',
        gridTemplateColumns: '1.55fr 1fr 1fr 0.85fr',
        gap: '0.35rem 0.65rem',
      }}
    >
      <div>
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Patient Name</div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>{patientName}</div>
      </div>
      <div>
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Patient ID / MRN</div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>{patientId}</div>
      </div>
      <div>
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Age / Sex</div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a', textTransform: 'capitalize' }}>
          {patientAge} / {patientGender}
        </div>
      </div>
      <div>
        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Exam Date</div>
        <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0f172a' }}>{examDate}</div>
      </div>
      {extended && (
        <>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Height / Weight</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>{heightWeight || '—'}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>BMI</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>{bmi || '—'}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Referred By</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>{referredBy || 'Attending Physician'}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Report No.</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a' }}>{reportNumber}</div>
          </div>
        </>
      )}
    </div>
  );

const TealSectionBar: React.FC<{ title: string; rightNote?: string }> = ({ title, rightNote }) => (
  <div
    style={{
      backgroundColor: '#0d9488',
      color: '#ffffff',
      padding: '0.26rem 0.6rem',
      borderRadius: '3px',
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: '0.5rem',
    }}
  >
    <span style={{ fontSize: '0.82rem', fontWeight: 800, letterSpacing: '0.02em', textTransform: 'uppercase' }}>{title}</span>
    {rightNote && <span style={{ fontSize: '0.72rem', color: '#ccfbf1' }}>{rightNote}</span>}
  </div>
);

const NavySectionBar: React.FC<{ title: string }> = ({ title }) => (
  <div
    style={{
      backgroundColor: '#0b192c',
      color: '#ffffff',
      padding: '0.28rem 0.6rem',
      borderRadius: '3px 3px 0 0',
      fontSize: '0.82rem',
      fontWeight: 800,
      letterSpacing: '0.02em',
      textTransform: 'uppercase',
    }}
  >
    {title}
  </div>
);

const ArchIndexScaleBar: React.FC<{ value: number; compact?: boolean }> = ({ value, compact }) => {
  const clamped = Math.max(0.14, Math.min(0.36, value));
  const pct = ((clamped - 0.14) / (0.36 - 0.14)) * 100;
  return (
    <div style={{ width: '100%', paddingTop: '2px' }}>
      <div style={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>
        ▼ {value.toFixed(3)}
      </div>
      <div style={{ position: 'relative', height: compact ? '12px' : '14px', borderRadius: '2px', overflow: 'hidden', display: 'flex', fontSize: compact ? '0.52rem' : '0.60rem', fontWeight: 700, color: '#fff' }}>
        <div style={{ width: '32%', backgroundColor: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>HIGH</div>
        <div style={{ width: '23%', backgroundColor: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>NORM</div>
        <div style={{ width: '45%', background: 'linear-gradient(90deg, #f59e0b 0%, #dc2626 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>FLAT</div>
        <div
          style={{
            position: 'absolute',
            left: `${pct}%`,
            top: 0,
            bottom: 0,
            width: '2px',
            backgroundColor: '#0f172a',
          }}
        />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', color: '#64748b', marginTop: '1px', padding: '0 22%' }}>
        <span>0.21</span>
        <span>0.26</span>
        {!compact && <span>0.30</span>}
      </div>
    </div>
  );
};

export const PodoLoadReportPages: React.FC<ReportPagesProps> = (props) => {
  const {
    data,
    clinicName,
    clinicContact,
    logoUrl,
    customFooter,
    reportNumber,
    examDate,
    patientName,
    patientId,
    patientAge,
    patientGender,
    heightWeight,
    bmi,
    referredBy,
    operatorName,
    doctorName,
    comments,
    leftHeatmapUrl,
    rightHeatmapUrl,
    leftCleanHeatmapUrl,
    rightCleanHeatmapUrl,
    leftRawUrl,
    rightRawUrl,
    leftConfidence,
    rightConfidence,
    include3dInPrint,
    left3DSnapshot,
    right3DSnapshot,
    bilateral3DSnapshot,
    visiblePage = 'all',
  } = props;

  const [leftRawOutlined, setLeftRawOutlined] = useState<string | null>(leftRawUrl ?? null);
  const [rightRawOutlined, setRightRawOutlined] = useState<string | null>(rightRawUrl ?? null);

  const reportOutlineColor = dbService.getSettingsSync().clinical?.reportOutlineColor || '#dc2626';

  useEffect(() => {
    let active = true;
    if (!leftRawUrl) {
      setLeftRawOutlined(null);
      return;
    }
    setLeftRawOutlined(leftRawUrl);
    renderRawImpressionWithOutline(leftRawUrl, reportOutlineColor, {
      lengthMm: data.left.footLengthMm,
      widthMm: data.left.forefootWidthMm,
      heelWidthMm: data.left.heelWidthMm,
    }).then((out) => {
      if (active) setLeftRawOutlined(out);
    });
    return () => { active = false; };
  }, [leftRawUrl, reportOutlineColor, data.left.footLengthMm, data.left.forefootWidthMm, data.left.heelWidthMm]);

  useEffect(() => {
    let active = true;
    if (!rightRawUrl) {
      setRightRawOutlined(null);
      return;
    }
    setRightRawOutlined(rightRawUrl);
    renderRawImpressionWithOutline(rightRawUrl, reportOutlineColor, {
      lengthMm: data.right.footLengthMm,
      widthMm: data.right.forefootWidthMm,
      heelWidthMm: data.right.heelWidthMm,
    }).then((out) => {
      if (active) setRightRawOutlined(out);
    });
    return () => { active = false; };
  }, [rightRawUrl, reportOutlineColor, data.right.footLengthMm, data.right.forefootWidthMm, data.right.heelWidthMm]);

  const [left3DTrimmed, setLeft3DTrimmed] = useState<string | null>(left3DSnapshot ?? null);
  const [right3DTrimmed, setRight3DTrimmed] = useState<string | null>(right3DSnapshot ?? null);
  const [bilat3DTrimmed, setBilat3DTrimmed] = useState<string | null>(bilateral3DSnapshot ?? null);

  useEffect(() => {
    let active = true;
    if (!left3DSnapshot) { setLeft3DTrimmed(null); return; }
    setLeft3DTrimmed(left3DSnapshot);
    trimWhiteMarginsFromDataUrl(left3DSnapshot).then((t) => { if (active) setLeft3DTrimmed(t); });
    return () => { active = false; };
  }, [left3DSnapshot]);

  useEffect(() => {
    let active = true;
    if (!right3DSnapshot) { setRight3DTrimmed(null); return; }
    setRight3DTrimmed(right3DSnapshot);
    trimWhiteMarginsFromDataUrl(right3DSnapshot).then((t) => { if (active) setRight3DTrimmed(t); });
    return () => { active = false; };
  }, [right3DSnapshot]);

  useEffect(() => {
    let active = true;
    if (!bilateral3DSnapshot) { setBilat3DTrimmed(null); return; }
    setBilat3DTrimmed(bilateral3DSnapshot);
    trimWhiteMarginsFromDataUrl(bilateral3DSnapshot).then((t) => { if (active) setBilat3DTrimmed(t); });
    return () => { active = false; };
  }, [bilateral3DSnapshot]);

  const [leftSideTrimmed, setLeftSideTrimmed] = useState<string | null>(leftHeatmapUrl || leftRawUrl || null);
  const [rightSideTrimmed, setRightSideTrimmed] = useState<string | null>(rightHeatmapUrl || rightRawUrl || null);

  useEffect(() => {
    let active = true;
    const src = leftHeatmapUrl || leftRawUrl || null;
    if (!src) { setLeftSideTrimmed(null); return; }
    setLeftSideTrimmed(src);
    trimWhiteMarginsFromDataUrl(src, 4).then((t) => { if (active) setLeftSideTrimmed(t); });
    return () => { active = false; };
  }, [leftHeatmapUrl, leftRawUrl]);

  useEffect(() => {
    let active = true;
    const src = rightHeatmapUrl || rightRawUrl || null;
    if (!src) { setRightSideTrimmed(null); return; }
    setRightSideTrimmed(src);
    trimWhiteMarginsFromDataUrl(src, 4).then((t) => { if (active) setRightSideTrimmed(t); });
    return () => { active = false; };
  }, [rightHeatmapUrl, rightRawUrl]);

  const has3dPage = Boolean(include3dInPrint && (left3DSnapshot || right3DSnapshot || bilateral3DSnapshot));
  const totalPages = (has3dPage ? 5 : 4) + (visiblePage === 'all' ? 1 : 0);
  const showPage = (n: number) => visiblePage === 'all' || visiblePage === n;

  const delta = (l: number, r: number, dec = 1) => {
    const d = r - l;
    return `${d >= 0 ? '+' : ''}${d.toFixed(dec)}`;
  };

  const secARows: {
    param: string;
    left: string;
    right: string;
    diff: string;
    method: string;
    source: MeasurementSourceTag;
    ref: string;
  }[] = [
      { param: 'Foot length (heel - longest toe)', left: `${data.left.footLengthMm.toFixed(1)} mm`, right: `${data.right.footLengthMm.toFixed(1)} mm`, diff: delta(data.left.footLengthMm, data.right.footLengthMm), method: 'Longest-toe to heel, image scale', source: 'Measured', ref: '—' },
      { param: 'Forefoot (ball) width', left: `${data.left.forefootWidthMm.toFixed(1)} mm`, right: `${data.right.forefootWidthMm.toFixed(1)} mm`, diff: delta(data.left.forefootWidthMm, data.right.forefootWidthMm), method: 'Widest row, metatarsal zone', source: 'Measured', ref: '—' },
      { param: 'Midfoot minimum width', left: `${data.left.midfootMinWidthMm.toFixed(1)} mm`, right: `${data.right.midfootMinWidthMm.toFixed(1)} mm`, diff: delta(data.left.midfootMinWidthMm, data.right.midfootMinWidthMm), method: 'Narrowest row, midfoot zone', source: 'Measured', ref: '—' },
      { param: 'Heel width', left: `${data.left.heelWidthMm.toFixed(1)} mm`, right: `${data.right.heelWidthMm.toFixed(1)} mm`, diff: delta(data.left.heelWidthMm, data.right.heelWidthMm), method: 'Widest row, heel zone', source: 'Measured', ref: '—' },
      { param: 'Ball girth', left: `${data.left.ballGirthMm} mm`, right: `${data.right.ballGirthMm} mm`, diff: delta(data.left.ballGirthMm, data.right.ballGirthMm), method: '≈ 2.45 × forefoot width', source: 'Estimated', ref: '—' },
      { param: 'Instep / dorsal height', left: data.left.heights.H05 ? `${data.left.heights.H05} mm` : '— mm', right: data.right.heights.H05 ? `${data.right.heights.H05} mm` : '— mm', diff: data.left.heights.H05 && data.right.heights.H05 ? delta(data.left.heights.H05, data.right.heights.H05) : '—', method: 'Not visible in plantar image', source: 'Manual', ref: 'Enter by clinician' },
      { param: 'Arch (navicular) height', left: data.left.heights.H01 ? `${data.left.heights.H01} mm` : '— mm', right: data.right.heights.H01 ? `${data.right.heights.H01} mm` : '— mm', diff: data.left.heights.H01 && data.right.heights.H01 ? delta(data.left.heights.H01, data.right.heights.H01) : '—', method: 'Not visible in plantar image', source: 'Manual', ref: 'Enter by clinician' },
      { param: "Clarke's arch angle", left: `${data.left.clarkeAngleDeg}°`, right: `${data.right.clarkeAngleDeg}°`, diff: `${delta(data.left.clarkeAngleDeg, data.right.clarkeAngleDeg, 0)}°`, method: 'Footprint tangent angle', source: 'Measured', ref: 'Normal ≥ 42°' },
      { param: 'Hallux (toe) angle', left: `${data.left.halluxAngleDeg}°`, right: `${data.right.halluxAngleDeg}°`, diff: `${delta(data.left.halluxAngleDeg, data.right.halluxAngleDeg)}°`, method: 'From toe-zone axis', source: 'Estimated', ref: 'Normal < 15°' },
      { param: 'Cavanagh arch index (AI)', left: data.left.archIndex.toFixed(3), right: data.right.archIndex.toFixed(3), diff: delta(data.left.archIndex, data.right.archIndex, 3), method: 'Midfoot ÷ (heel+mid+MT)', source: 'Measured', ref: 'Normal 0.21 - 0.26' },
      { param: 'Chippaux-Smirak index (CSI)', left: `${data.left.csiPct.toFixed(1)} %`, right: `${data.right.csiPct.toFixed(1)} %`, diff: `${delta(data.left.csiPct, data.right.csiPct)}%`, method: 'Midfoot min ÷ forefoot max', source: 'Measured', ref: 'Normal 25 - 45 %' },
      { param: 'Staheli index', left: data.left.staheliIndex.toFixed(2), right: data.right.staheliIndex.toFixed(2), diff: delta(data.left.staheliIndex, data.right.staheliIndex, 2), method: 'Midfoot min ÷ heel width', source: 'Measured', ref: '—' },
    ];

  const lengthRows: [string, string, keyof FootSideMetrics['lengths'], MeasurementSourceTag][] = [
    ['L01', 'Foot length (heel - longest toe)', 'L01', 'Measured'],
    ['L02', 'Sole length (heel - toe base)', 'L02', 'Measured'],
    ['L03', 'Heel to end of arch', 'L03', 'Measured'],
    ['L04', 'Heel to 1st metatarsal head', 'L04', 'Measured'],
    ['L05', 'Heel to 5th metatarsal head', 'L05', 'Measured'],
    ['L06', 'Heel to 2nd toe tip', 'L06', 'Measured'],
    ['L07', 'Medial arch (void) length', 'L07', 'Measured'],
    ['L08', 'Heel print length', 'L08', 'Measured'],
    ['L09', 'Heel back to peak heel pressure', 'L09', 'Measured'],
    ['L10', 'Heel to instep girth line', 'L10', 'Manual'],
    ['L11', 'Heel to ball-flexion line', 'L11', 'Estimated'],
    ['L12', 'Heel to tarsal (navicular) point', 'L12', 'Manual'],
    ['L13', 'Heel to lateral malleolus', 'L13', 'Manual'],
    ['L14', 'Heel to medial malleolus', 'L14', 'Manual'],
    ['L15', 'Heel to widest forefoot row', 'L15', 'Measured'],
  ];

  const widthRows: [string, string, keyof FootSideMetrics['widths'], MeasurementSourceTag][] = [
    ['W01', 'Forefoot (ball) width', 'W01', 'Measured'],
    ['W02', 'Metatarsal head span (MT1 - MT5)', 'W02', 'Measured'],
    ['W03', 'Midfoot minimum contact width', 'W03', 'Measured'],
    ['W04', 'Medial arch void width', 'W04', 'Measured'],
    ['W05', 'Heel width (maximum)', 'W05', 'Measured'],
    ['W06', 'Heel width at 50 % of heel length', 'W06', 'Measured'],
    ['W07', 'Hallux (big toe) width', 'W07', 'Measured'],
    ['W08', 'Toe-zone width (toes 1 - 5)', 'W08', 'Measured'],
    ['W09', 'Foot waist width (full midfoot)', 'W09', 'Measured'],
  ];

  const heightRows: [string, string, string][] = [
    ['H01', 'Navicular (arch) height', 'H01'],
    ['H02', '1st metatarsophalangeal joint height', 'H02'],
    ['H03', 'Hallux (big toe) height', 'H03'],
    ['H04', 'Forefoot dorsum height', 'H04'],
    ['H05', 'Instep (bend point) height', 'H05'],
    ['H06', 'Tarsal dorsum height', 'H06'],
    ['H07', 'Lateral malleolus height', 'H07'],
    ['H08', 'Medial malleolus lower-edge height', 'H08'],
  ];

  const girthRows: [string, string, string, MeasurementSourceTag][] = [
    ['G01', 'Ball (metatarsal) girth', 'G01', 'Estimated'],
    ['G02', 'Tarsal girth', 'G02', 'Manual'],
    ['G03', 'Heel - instep girth', 'G03', 'Manual'],
    ['G04', 'Waist girth', 'G04', 'Manual'],
    ['G05', 'Instep girth', 'G05', 'Manual'],
    ['G06', 'Ankle girth', 'G06', 'Manual'],
  ];

  const angleRows: [string, string, string, MeasurementSourceTag][] = [
    ['A01', '1st metatarsal angle', 'A01', 'Estimated'],
    ['A02', 'Hallux (big toe) angle', 'A02', 'Estimated'],
    ['A03', 'Heel slant angle (posterior view)', 'A03', 'Manual'],
    ['A04', "Clarke's arch angle", 'A04', 'Measured'],
  ];

  const hdrSizePt = dbService.getSettingsSync().clinical?.reportHeaderFontSizePt || 11;
  const bodyFontPt = Math.max(8.5, hdrSizePt - 2);
  const tableFontPt = Math.max(8.5, bodyFontPt - 1.5);
  const tableHdrPt = Math.max(7.5, bodyFontPt - 2.5);

  return (
    <div
      className="podoload-report-pages-stack"
      style={
        {
          '--report-body-pt': `${bodyFontPt}pt`,
          '--report-table-pt': `${tableFontPt}pt`,
          '--report-table-hdr-pt': `${tableHdrPt}pt`,
          fontSize: `${bodyFontPt}pt`,
        } as React.CSSProperties
      }
    >
      {/* ==================== PAGE 1 ==================== */}
      {showPage(1) && (
        <div className="podoload-report-page">
          <PageHeader
            title="PLANTAR PRESSURE ANALYSIS REPORT"
            subtitle="PodoPress · Image-based bilateral plantar pressure & foot measurement system"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={1}
            totalPages={totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
              extended
              heightWeight={heightWeight}
              bmi={bmi}
              referredBy={referredBy}
              reportNumber={reportNumber}
            />

            <TealSectionBar
              title="1 PLANTAR PRESSURE MAP"
            />

            {/* White Background Heatmap Showcase (Clinical Print Standard) */}
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                padding: '0.6rem 0.7rem 0.5rem',
                color: '#0f172a',
                position: 'relative',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '48px 1fr 1fr 78px', gap: '0.4rem', alignItems: 'center' }}>
                {/* Left zone labels */}
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-around', height: '285px', fontSize: '0.68rem', fontWeight: 700, color: '#475569', letterSpacing: '0.04em' }}>
                  <span>TOES</span>
                  <span>METATARSALS</span>
                  <span>MIDFOOT</span>
                  <span>HINDFOOT</span>
                </div>

                {/* Left Foot */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.25rem', fontSize: '0.80rem', fontWeight: 800, color: '#0f172a' }}>
                    <span style={{ backgroundColor: '#0d9488', color: '#fff', borderRadius: '999px', width: '16px', height: '16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem' }}>L</span>
                    LEFT FOOT
                  </div>
                  <div style={{ position: 'relative', height: '268px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' }}>
                    {(leftCleanHeatmapUrl || leftHeatmapUrl) ? (
                      <img src={(leftCleanHeatmapUrl || leftHeatmapUrl)!} alt="Left Foot Map" style={{ maxHeight: '262px', maxWidth: '100%', width: 'auto', height: 'auto', objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                    )}
                  </div>
                  <div style={{ marginTop: '4px', backgroundColor: '#fef9c3', color: '#854d0e', border: '1px solid #eab308', borderRadius: '3px', padding: '2px 6px', fontSize: '0.70rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ display: 'inline-block', width: '7px', height: '7px', borderRadius: '999px', border: '2px solid #eab308', backgroundColor: '#ffffff' }} />
                    HIGH IMPRESSION: {data.left.peakRegion}
                  </div>
                </div>

                {/* Right Foot */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.25rem', fontSize: '0.80rem', fontWeight: 800, color: '#0f172a' }}>
                    <span style={{ backgroundColor: '#0d9488', color: '#fff', borderRadius: '999px', width: '16px', height: '16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem' }}>R</span>
                    RIGHT FOOT
                  </div>
                  <div style={{ position: 'relative', height: '268px', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff' }}>
                    {(rightCleanHeatmapUrl || rightHeatmapUrl) ? (
                      <img src={(rightCleanHeatmapUrl || rightHeatmapUrl)!} alt="Right Foot Map" style={{ maxHeight: '262px', maxWidth: '100%', width: 'auto', height: 'auto', objectFit: 'contain' }} />
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                    )}
                  </div>
                  <div style={{ marginTop: '4px', backgroundColor: '#fef9c3', color: '#854d0e', border: '1px solid #eab308', borderRadius: '3px', padding: '2px 6px', fontSize: '0.70rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ display: 'inline-block', width: '7px', height: '7px', borderRadius: '999px', border: '2px solid #eab308', backgroundColor: '#ffffff' }} />
                    HIGH IMPRESSION: {data.right.peakRegion}
                  </div>
                </div>

                {/* Pressure Intensity Legend */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', height: '285px' }}>
                  <div
                    style={{
                      width: '12px',
                      height: '256px',
                      borderRadius: '2px',
                      background: 'linear-gradient(180deg, #b91c1c 0%, #ef4444 18%, #f59e0b 38%, #22c55e 56%, #06b6d4 75%, #1d4ed8 100%)',
                    }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '256px', fontSize: '0.70rem', fontWeight: 600, color: '#334155' }}>
                    <div>Very high</div>
                    <div>High</div>
                    <div>Elevated</div>
                    <div>Moderate</div>
                    <div>Low</div>
                    <div>Minimal</div>
                  </div>
                </div>
              </div>

              {/* Metadata + Dimensions Quick Strip inside White Panel */}
              <div
                style={{
                  borderTop: '1px solid #e2e8f0',
                  marginTop: '0.4rem',
                  paddingTop: '0.35rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: '0.4rem',
                  fontSize: '0.70rem',
                  color: '#0f172a',
                }}
              >
                <div>
                  <div style={{ color: '#64748b', fontWeight: 700 }}>FOOT LENGTH (HEIGHT)</div>
                  <div><strong>L {data.left.footLengthMm.toFixed(1)} · R {data.right.footLengthMm.toFixed(1)} mm</strong></div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontWeight: 700 }}>FOOT WIDTH (BALL)</div>
                  <div><strong>L {data.left.forefootWidthMm.toFixed(1)} · R {data.right.forefootWidthMm.toFixed(1)} mm</strong></div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontWeight: 700 }}>HEEL WIDTH</div>
                  <div><strong>L {data.left.heelWidthMm.toFixed(1)} · R {data.right.heelWidthMm.toFixed(1)} mm</strong></div>
                </div>
                <div>
                  <div style={{ color: '#64748b', fontWeight: 700 }}>SCAN CONFIDENCE</div>
                  <div>L {leftConfidence ?? data.left.confidencePct}% · R {rightConfidence ?? data.right.confidencePct}%</div>
                </div>
              </div>
              <div style={{ fontSize: '0.64rem', color: '#64748b', marginTop: '0.2rem' }}>
                Dashed lines / zones: hindfoot / midfoot / forefoot / toe boundaries (30 %, 58 %, 84 % of foot length from heel).
              </div>
            </div>

            <TealSectionBar title="2 LOAD DISTRIBUTION & CONTACT SUMMARY" />

            {/* Stacked Bars */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', padding: '0.2rem 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.74rem', color: '#475569' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, background: '#8b5cf6', borderRadius: 2 }} /> Toes</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, background: '#f97316', borderRadius: 2 }} /> Metatarsals</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, background: '#16a34a', borderRadius: 2 }} /> Midfoot</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, background: '#0284c7', borderRadius: 2 }} /> Heel</span>
              </div>

              {([['LEFT', data.left], ['RIGHT', data.right]] as [string, FootSideMetrics][]).map(([label, m]) => (
                <div key={label} style={{ display: 'grid', gridTemplateColumns: '48px 1fr 115px 100px', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem' }}>
                  <strong style={{ color: '#0f172a' }}>{label}</strong>
                  <div style={{ display: 'flex', height: '16px', borderRadius: '3px', overflow: 'hidden', fontSize: '0.72rem', fontWeight: 700, color: '#fff' }}>
                    <div style={{ width: `${m.toesPct}%`, backgroundColor: '#8b5cf6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.toesPct.toFixed(1)}</div>
                    <div style={{ width: `${m.metatarsalsPct}%`, backgroundColor: '#f97316', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.metatarsalsPct.toFixed(1)}</div>
                    <div style={{ width: `${m.midfootPct}%`, backgroundColor: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.midfootPct.toFixed(1)}</div>
                    <div style={{ width: `${m.hindfootPct}%`, backgroundColor: '#0284c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{m.hindfootPct.toFixed(1)}</div>
                  </div>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>Contact {m.contactAreaCm2.toFixed(1)} cm²</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', textAlign: 'right' }}>Fore {m.forefootPct.toFixed(1)}% · Rear {m.hindfootPct.toFixed(1)}%</div>
                </div>
              ))}
            </div>

            {/* 4 KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.4rem' }}>
              <div style={{ border: '1px solid #cbd5e1', borderLeft: '3px solid #f59e0b', borderRadius: '4px', padding: '0.35rem 0.45rem' }}>
                <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b' }}>CONTACT AREA ASYMMETRY</div>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>{data.asymmetryPct}%</div>
                <div style={{ fontSize: '0.70rem', color: '#64748b' }}>{data.asymmetrySide}</div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderLeft: '3px solid #f97316', borderRadius: '4px', padding: '0.35rem 0.45rem' }}>
                <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b' }}>ARCH CLASSIFICATION</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>L: {data.left.archLabel.split(' ')[0]} · R: {data.right.archLabel.split(' ')[0]}</div>
                <div style={{ fontSize: '0.70rem', color: '#64748b' }}>Cavanagh {data.left.archIndex.toFixed(2)} / {data.right.archIndex.toFixed(2)}</div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderLeft: '3px solid #dc2626', borderRadius: '4px', padding: '0.35rem 0.45rem' }}>
                <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b' }}>HIGHEST PRESSURE</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>{data.highestFoot[0]} · {data.highestRegion}</div>
                <div style={{ fontSize: '0.70rem', color: '#64748b' }}>{CAT_LABEL[data.highestCategory]} · focal peak</div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderLeft: '3px solid #0d9488', borderRadius: '4px', padding: '0.35rem 0.45rem' }}>
                <div style={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b' }}>LOAD PATTERN</div>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>{data.loadPatternTitle}</div>
                <div style={{ fontSize: '0.70rem', color: '#64748b' }}>{data.loadPatternSubtitle}</div>
              </div>
            </div>

            {/* Key Findings */}
            <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.45rem 0.6rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0d9488', marginBottom: '0.25rem' }}>KEY FINDINGS (AUTOMATIC SUMMARY)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem', fontSize: '0.76rem', color: '#1e293b' }}>
                {data.keyFindings.map((f, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: f.tone === 'red' ? '#dc2626' : f.tone === 'amber' ? '#f59e0b' : f.tone === 'teal' ? '#0d9488' : '#64748b', flexShrink: 0 }} />
                    <span>{stripCategoryCodes(f.text)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <PageFooter operatorName={operatorName} doctorName={doctorName} customFooter={customFooter} pageNum={1} totalPages={totalPages} />
        </div>
      )}

      {/* ==================== PAGE 2 ==================== */}
      {showPage(2) && (
        <div className="podoload-report-page">
          <PageHeader
            title="PLANTAR PRESSURE ANALYSIS REPORT"
            subtitle="PodoPress · Image-based bilateral plantar pressure & foot measurement system"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={2}
            totalPages={totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
            />

            <TealSectionBar
              title="A FOOT DIMENSIONS, GIRTH, HEIGHT & ANGLES"
              rightNote="Source tag shows how each value was obtained"
            />
            <table className="podoload-report-table">
              <thead>
                <tr>
                  <th>PARAMETER</th>
                  <th>LEFT</th>
                  <th>RIGHT</th>
                  <th>Δ (R-L)</th>
                  <th>METHOD</th>
                  <th>SOURCE</th>
                  <th>REFERENCE</th>
                </tr>
              </thead>
              <tbody>
                {secARows.map((r) => (
                  <tr key={r.param}>
                    <td style={{ fontWeight: 600 }}>{r.param}</td>
                    <td>{r.left}</td>
                    <td>{r.right}</td>
                    <td>{r.diff}</td>
                    <td style={{ color: '#475569' }}>{r.method}</td>
                    <td><SourceBadge source={r.source} /></td>
                    <td style={{ color: '#475569' }}>{r.ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* B & C Row: Left Foot | Zone-wise & Plantar Regions | Right Foot */}
            <div style={{ display: 'grid', gridTemplateColumns: '156px minmax(0, 1fr) 156px', gap: '0.5rem', alignItems: 'stretch' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <TealSectionBar title="LEFT FOOT" />
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.2rem', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff' }}>
                  <div style={{ position: 'relative', width: '100%', flex: 1, minHeight: '280px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {leftSideTrimmed && (
                      <img src={leftSideTrimmed} alt="Left Foot Captured" style={{ width: '100%', height: '100%', maxHeight: '340px', objectFit: 'contain' }} />
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a', paddingBottom: '2px' }}>
                    LEN {data.left.footLengthMm.toFixed(1)} mm
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: 0 }}>
                <TealSectionBar title="C ZONE-WISE MEASUREMENT – FOREFOOT · MIDFOOT · HINDFOOT" />
                <table className="podoload-report-table">
                  <thead>
                    <tr>
                      <th>ZONE</th>
                      <th>FOOT</th>
                      <th>LEN. mm</th>
                      <th>WIDTH mm</th>
                      <th>AREA cm²</th>
                      <th>SHARE %</th>
                      <th>SHARE OF CONTACT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { zone: 'Forefoot (MT + toes)', side: 'L', len: data.left.forefootLenMm, w: data.left.forefootWidthMm, a: data.left.forefootAreaCm2, s: data.left.forefootPct, c: '#f97316' },
                      { zone: '', side: 'R', len: data.right.forefootLenMm, w: data.right.forefootWidthMm, a: data.right.forefootAreaCm2, s: data.right.forefootPct, c: '#f97316' },
                      { zone: 'Midfoot', side: 'L', len: data.left.midfootLenMm, w: data.left.midfootMinWidthMm, a: data.left.midfootAreaCm2, s: data.left.midfootPct, c: '#16a34a' },
                      { zone: '', side: 'R', len: data.right.midfootLenMm, w: data.right.midfootMinWidthMm, a: data.right.midfootAreaCm2, s: data.right.midfootPct, c: '#16a34a' },
                      { zone: 'Hindfoot (heel)', side: 'L', len: data.left.hindfootLenMm, w: data.left.heelWidthMm, a: data.left.hindfootAreaCm2, s: data.left.hindfootPct, c: '#0284c7' },
                      { zone: '', side: 'R', len: data.right.hindfootLenMm, w: data.right.heelWidthMm, a: data.right.hindfootAreaCm2, s: data.right.hindfootPct, c: '#0284c7' },
                    ].map((row, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700 }}>{row.zone}</td>
                        <td>{row.side}</td>
                        <td>{row.len}</td>
                        <td>{row.w.toFixed(1)}</td>
                        <td>{row.a.toFixed(1)}</td>
                        <td>{row.s.toFixed(1)}</td>
                        <td style={{ width: '80px' }}>
                          <div style={{ background: '#e2e8f0', height: '7px', borderRadius: '999px', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.min(100, row.s * 1.6)}%`, height: '100%', backgroundColor: row.c }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0d9488', textTransform: 'uppercase' }}>
                  PLANTAR REGIONS (area, share of foot contact, peak category)
                </div>
                <table className="podoload-report-table">
                  <thead>
                    <tr>
                      <th>REGION</th>
                      <th>L cm²</th>
                      <th>L %</th>
                      <th>L PEAK</th>
                      <th>R cm²</th>
                      <th>R %</th>
                      <th>R PEAK</th>
                      <th>RELATIVE LOAD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.left.regions.map((lr, idx) => {
                      const rr = data.right.regions[idx];
                      return (
                        <tr key={lr.key}>
                          <td style={{ fontWeight: 600 }}>{lr.label}</td>
                          <td>{lr.areaCm2.toFixed(1)}</td>
                          <td>{lr.sharePct.toFixed(1)}</td>
                          <td><CategoryPill cat={lr.peakCategory} /></td>
                          <td>{rr.areaCm2.toFixed(1)}</td>
                          <td>{rr.sharePct.toFixed(1)}</td>
                          <td><CategoryPill cat={rr.peakCategory} /></td>
                          <td style={{ width: '72px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <div style={{ height: '4px', width: `${Math.min(100, lr.sharePct * 4)}%`, backgroundColor: '#0284c7', borderRadius: '2px' }} />
                              <div style={{ height: '4px', width: `${Math.min(100, rr.sharePct * 4)}%`, backgroundColor: '#f97316', borderRadius: '2px' }} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <TealSectionBar title="RIGHT FOOT" />
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.2rem', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff' }}>
                  <div style={{ position: 'relative', width: '100%', flex: 1, minHeight: '280px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {rightSideTrimmed && (
                      <img src={rightSideTrimmed} alt="Right Foot Captured" style={{ width: '100%', height: '100%', maxHeight: '340px', objectFit: 'contain' }} />
                    )}
                  </div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0f172a', paddingBottom: '2px' }}>
                    LEN {data.right.footLengthMm.toFixed(1)} mm
                  </div>
                </div>
              </div>
            </div>

            <TealSectionBar title="D ARCH TYPE ANALYSIS" />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.55rem' }}>
              {([['LEFT FOOT', data.left], ['RIGHT FOOT', data.right]] as [string, FootSideMetrics][]).map(([lbl, side]) => (
                <div key={lbl} style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.4rem 0.55rem', display: 'grid', gridTemplateColumns: '1fr 115px', gap: '0.4rem', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>{lbl}</div>
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>{side.archLabel}</div>
                    <div style={{ fontSize: '0.72rem', color: '#475569' }}>CSI {side.csiPct.toFixed(1)}% · Staheli {side.staheliIndex.toFixed(2)}</div>
                    <div style={{ fontSize: '0.72rem', color: '#475569' }}>Clarke&apos;s angle {side.clarkeAngleDeg}° · Hallux {side.halluxAngleDeg}°</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.70rem', fontWeight: 700, color: '#0f172a', textAlign: 'center' }}>Cavanagh arch index</div>
                    <ArchIndexScaleBar value={side.archIndex} compact />
                  </div>
                </div>
              ))}
            </div>

            <TealSectionBar title="E AUTOMATIC INTERPRETATION" rightNote="Rule-based, generated from the measurements above" />
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.45rem 0.6rem', display: 'flex', flexDirection: 'column', gap: '0.22rem', fontSize: '0.76rem' }}>
              {[
                ['LOAD DISTRIBUTION', '#0d9488', data.interpretation.loadDistribution],
                ['LEFT ARCH', '#16a34a', data.interpretation.leftArch],
                ['RIGHT ARCH', '#f59e0b', data.interpretation.rightArch],
                ['SYMMETRY', '#d97706', data.interpretation.symmetry],
                ['SUGGESTED CONSIDERATIONS', '#0d9488', stripCategoryCodes(comments?.trim() || data.interpretation.suggestedConsiderations)],
              ].map(([tag, color, txt]) => (
                <div key={tag} style={{ display: 'grid', gridTemplateColumns: '135px 1fr', gap: '0.4rem', borderLeft: `3px solid ${color}`, paddingLeft: '0.4rem' }}>
                  <strong style={{ fontSize: '0.70rem', color }}>{tag}</strong>
                  <span style={{ color: '#1e293b' }}>{txt}</span>
                </div>
              ))}
            </div>
          </div>
          <PageFooter operatorName={operatorName} doctorName={doctorName} customFooter={customFooter} pageNum={2} totalPages={totalPages} />
        </div>
      )}

      {/* ==================== PAGE 3 ==================== */}
      {showPage(3) && (
        <div className="podoload-report-page">
          <PageHeader
            title="PLANTAR PRESSURE & FOOT ANALYSIS REPORT"
            subtitle="PodoPress · Bilateral plantar pressure and foot measurement system"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={3}
            totalPages={totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
            />

            {/* HALLUX ANALYSIS */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
              <NavySectionBar title="HALLUX (BIG TOE) ANALYSIS" />
              <div style={{ padding: '0.45rem', display: 'grid', gridTemplateColumns: '114px minmax(0, 1fr) 156px', gap: '0.65rem', alignItems: 'center' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', justifySelf: 'start', width: '100%' }}>
                  {[['LEFT', leftHeatmapUrl], ['RIGHT', rightHeatmapUrl]].map(([lbl, url]) => (
                    <div key={lbl as string} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px', textAlign: 'center', height: '94px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.60rem', fontWeight: 700, color: '#0f172a' }}>{lbl}</span>
                      <CroppedZoneImage src={url as string} zone="toe" alt={`${lbl} Toe`} height="74px" />
                    </div>
                  ))}
                </div>

                <div style={{ minWidth: 0, overflow: 'hidden' }}>
                  <table className="podoload-report-table" style={{ width: '100%', tableLayout: 'auto', fontSize: '0.64rem' }}>
                    <thead>
                      <tr><th>LEFT FOOT</th><th>ITEM</th><th>RIGHT FOOT</th></tr>
                    </thead>
                    <tbody>
                      <tr><td><strong>{data.left.toeType}</strong></td><td style={{ color: '#64748b' }}>Toe type</td><td><strong>{data.right.toeType}</strong></td></tr>
                      <tr><td><strong>{data.left.halluxAngleDeg.toFixed(1)}°</strong></td><td style={{ color: '#64748b' }}>Hallux angle</td><td><strong>{data.right.halluxAngleDeg.toFixed(1)}°</strong></td></tr>
                      <tr><td><strong>{data.left.halluxGrade}</strong></td><td style={{ color: '#64748b' }}>Grade</td><td><strong>{data.right.halluxGrade}</strong></td></tr>
                      <tr><td><strong>{data.left.metatarsal1AngleDeg.toFixed(1)}°</strong></td><td style={{ color: '#64748b' }}>1st MT angle</td><td><strong>{data.right.metatarsal1AngleDeg.toFixed(1)}°</strong></td></tr>
                    </tbody>
                  </table>
                </div>

                <div style={{ minWidth: 0, justifySelf: 'end', width: '100%', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.3rem 0.38rem', fontSize: '0.62rem', overflowWrap: 'anywhere' }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>EVALUATION CRITERIA (hallux angle)</div>
                  <div><span style={{ color: '#16a34a' }}>●</span> Normal: 0° – 10°</div>
                  <div><span style={{ color: '#eab308' }}>●</span> Mild: 10° – 20°</div>
                  <div><span style={{ color: '#f97316' }}>●</span> Moderate: 20° – 30°</div>
                  <div><span style={{ color: '#dc2626' }}>●</span> Severe: &gt; 30°</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '0.62rem', fontWeight: 700, color: '#475569' }}>
                    <span>Egyptian</span><span>Roman</span><span>Greek</span>
                  </div>
                </div>
              </div>
              <ToeTypeReferenceStrip />
            </div>

            {/* ARCH ANALYSIS */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
              <NavySectionBar title="ARCH ANALYSIS" />
              <div style={{ padding: '0.45rem', display: 'grid', gridTemplateColumns: '114px minmax(0, 1fr) 156px', gap: '0.65rem', alignItems: 'center' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', justifySelf: 'start', width: '100%' }}>
                  {[['LEFT', leftHeatmapUrl], ['RIGHT', rightHeatmapUrl]].map(([lbl, url]) => (
                    <div key={lbl as string} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px', textAlign: 'center', height: '104px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.60rem', fontWeight: 700, color: '#0f172a' }}>{lbl}</span>
                      <CroppedZoneImage src={url as string} zone="arch" alt={`${lbl} Arch`} height="84px" />
                    </div>
                  ))}
                </div>

                <div style={{ minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                  <table className="podoload-report-table" style={{ width: '100%', tableLayout: 'auto', fontSize: '0.64rem' }}>
                    <thead>
                      <tr><th>LEFT FOOT</th><th>ITEM</th><th>RIGHT FOOT</th></tr>
                    </thead>
                    <tbody>
                      <tr><td><strong>{data.left.archGradeLabel}</strong></td><td style={{ color: '#64748b' }}>Arch type</td><td><strong>{data.right.archGradeLabel}</strong></td></tr>
                      <tr><td><strong>{data.left.archIndex.toFixed(3)}</strong></td><td style={{ color: '#64748b' }}>Arch index (AI)</td><td><strong>{data.right.archIndex.toFixed(3)}</strong></td></tr>
                      <tr><td><strong>{data.left.clarkeAngleDeg}°</strong></td><td style={{ color: '#64748b' }}>Clarke&apos;s angle</td><td><strong>{data.right.clarkeAngleDeg}°</strong></td></tr>
                      <tr><td><strong>{data.left.csiPct.toFixed(1)} %</strong></td><td style={{ color: '#64748b' }}>Chippaux-Smirak</td><td><strong>{data.right.csiPct.toFixed(1)} %</strong></td></tr>
                      <tr><td><strong>{data.left.staheliIndex.toFixed(2)}</strong></td><td style={{ color: '#64748b' }}>Staheli index</td><td><strong>{data.right.staheliIndex.toFixed(2)}</strong></td></tr>
                    </tbody>
                  </table>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
                    <div>
                      <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#334155' }}>Left foot - arch index scale</div>
                      <ArchIndexScaleBar value={data.left.archIndex} compact />
                    </div>
                    <div>
                      <div style={{ fontSize: '0.64rem', fontWeight: 700, color: '#334155' }}>Right foot - arch index scale</div>
                      <ArchIndexScaleBar value={data.right.archIndex} compact />
                    </div>
                  </div>
                </div>

                <div style={{ minWidth: 0, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.3rem 0.4rem', fontSize: '0.66rem', overflowWrap: 'anywhere' }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>EVALUATION CRITERIA (arch index)</div>
                  <div><span style={{ color: '#0284c7' }}>●</span> High arch: &lt; 0.21</div>
                  <div><span style={{ color: '#16a34a' }}>●</span> Normal arch: 0.21 – 0.26</div>
                  <div><span style={{ color: '#eab308' }}>●</span> Mild flat foot: 0.26 – 0.28</div>
                  <div><span style={{ color: '#f97316' }}>●</span> Moderate flat foot: 0.28 – 0.30</div>
                  <div><span style={{ color: '#dc2626' }}>●</span> Severe flat foot: &gt; 0.30</div>
                  <div style={{ fontSize: '0.62rem', color: '#64748b', marginTop: '4px' }}>
                    Arch (navicular) height needs a side view: see H01 on page 4.
                  </div>
                </div>
              </div>
              <div style={{ padding: '0.35rem 0.75rem 0.45rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                {[
                  [ARCH_MID_HIGH_DATA_URL, 'Mid High Arch'],
                  [ARCH_NORMAL_DATA_URL, 'Normal Arch'],
                  [ARCH_MILD_FLAT_DATA_URL, 'Mild Flat Foot'],
                  [ARCH_MODERATE_FLAT_DATA_URL, 'Moderate Flat Foot'],
                  [ARCH_SEVERE_FLAT_DATA_URL, 'Severe Flat Foot'],
                ].map(([src, alt]) => (
                  <img
                    key={alt}
                    src={src}
                    alt={alt}
                    style={{ maxHeight: '110px', width: 'auto', maxWidth: '18%', objectFit: 'contain', display: 'block', borderRadius: '4px' }}
                  />
                ))}
              </div>
            </div>

            {/* HEEL ANALYSIS */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
              <NavySectionBar title="HEEL ANALYSIS" />
              <div style={{ padding: '0.45rem', display: 'grid', gridTemplateColumns: '114px minmax(0, 1fr) 156px', gap: '0.65rem', alignItems: 'center' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px', justifySelf: 'start', width: '100%' }}>
                  {[['LEFT', leftHeatmapUrl], ['RIGHT', rightHeatmapUrl]].map(([lbl, url]) => (
                    <div key={lbl as string} style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '2px', textAlign: 'center', height: '90px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.60rem', fontWeight: 700, color: '#0f172a' }}>{lbl}</span>
                      <CroppedZoneImage src={url as string} zone="heel" alt={`${lbl} Heel`} height="70px" />
                    </div>
                  ))}
                </div>

                <div style={{ minWidth: 0, overflow: 'hidden' }}>
                  <table className="podoload-report-table" style={{ width: '100%', tableLayout: 'auto', fontSize: '0.64rem' }}>
                    <thead>
                      <tr><th>LEFT FOOT</th><th>ITEM</th><th>RIGHT FOOT</th></tr>
                    </thead>
                    <tbody>
                      <tr><td><strong>{data.left.heelWidthMm.toFixed(1)} mm</strong></td><td style={{ color: '#64748b' }}>Heel width</td><td><strong>{data.right.heelWidthMm.toFixed(1)} mm</strong></td></tr>
                      <tr><td><strong>{data.left.hindfootPct.toFixed(1)} %</strong></td><td style={{ color: '#64748b' }}>Heel share of contact</td><td><strong>{data.right.hindfootPct.toFixed(1)} %</strong></td></tr>
                      <tr><td><strong>{data.left.heelMedialPct} / {data.left.heelLateralPct} %</strong></td><td style={{ color: '#64748b' }}>Medial / lateral heel load</td><td><strong>{data.right.heelMedialPct} / {data.right.heelLateralPct} %</strong></td></tr>
                      <tr><td><strong>{data.left.angles.A03 !== null ? `${data.left.angles.A03}°` : 'Manual'}</strong></td><td style={{ color: '#64748b' }}>Heel slant angle (manual)</td><td><strong>{data.right.angles.A03 !== null ? `${data.right.angles.A03}°` : 'Manual'}</strong></td></tr>
                    </tbody>
                  </table>
                </div>

                <div style={{ minWidth: 0, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.3rem 0.4rem', fontSize: '0.66rem', overflowWrap: 'anywhere' }}>
                  <div style={{ fontWeight: 800, color: '#0f172a', marginBottom: '2px' }}>EVALUATION CRITERIA (heel slant)</div>
                  <div><span style={{ color: '#16a34a' }}>●</span> Normal: 0° – 4°</div>
                  <div><span style={{ color: '#eab308' }}>●</span> Mild: 4° – 8°</div>
                  <div><span style={{ color: '#f97316' }}>●</span> Moderate: 8° – 15°</div>
                  <div><span style={{ color: '#dc2626' }}>●</span> Severe: &gt; 15°</div>
                </div>
              </div>
            </div>

            {/* AUTOMATIC INTERPRETATION & RECOMMENDATION */}
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
              <NavySectionBar title="AUTOMATIC INTERPRETATION & RECOMMENDATION" />
              <div style={{ padding: '0.45rem 0.6rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.74rem' }}>
                {[
                  ['Load distribution', '#0d9488', data.interpretation.loadDistribution],
                  ['Left arch', '#16a34a', data.interpretation.leftArch],
                  ['Right arch', '#f59e0b', data.interpretation.rightArch],
                  ['Hallux', '#eab308', data.interpretation.hallux],
                  ['Symmetry', '#d97706', data.interpretation.symmetry],
                ].map(([lbl, col, val]) => (
                  <div key={lbl} style={{ display: 'grid', gridTemplateColumns: '115px 1fr', gap: '0.4rem', borderLeft: `3px solid ${col}`, paddingLeft: '0.4rem' }}>
                    <strong>{lbl}</strong>
                    <span style={{ color: '#334155' }}>{val}</span>
                  </div>
                ))}
                <div style={{ marginTop: '0.25rem', backgroundColor: '#f0fdfa', border: '1px solid #0d9488', borderRadius: '4px', padding: '0.35rem 0.5rem' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0d9488' }}>RECOMMENDATION</div>
                  <div style={{ fontSize: '0.74rem', color: '#0f172a', marginTop: '1px' }}>{stripCategoryCodes(comments?.trim() || data.interpretation.recommendation)}</div>
                </div>
              </div>
            </div>
          </div>
          <PageFooter operatorName={operatorName} doctorName={doctorName} customFooter={customFooter} pageNum={3} totalPages={totalPages} />
        </div>
      )}

      {/* ==================== PAGE 4 ==================== */}
      {showPage(4) && (
        <div className="podoload-report-page">
          <PageHeader
            title="PLANTAR PRESSURE & FOOT ANALYSIS REPORT"
            subtitle="PodoPress · Bilateral plantar pressure and foot measurement system"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={4}
            totalPages={totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
            />

            {/* Length Measurement */}
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>Length measurement</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: '0.45rem', alignItems: 'stretch' }}>
              <table className="podoload-report-table">
                <thead>
                  <tr><th>ID</th><th>PARAMETER (mm)</th><th>LEFT</th><th>RIGHT</th><th>SOURCE</th></tr>
                </thead>
                <tbody>
                  {lengthRows.map(([id, label, key, src]) => (
                    <tr key={id}>
                      <td style={{ fontWeight: 700 }}>{id}</td>
                      <td>{label}</td>
                      <td>{data.left.lengths[key] !== null ? data.left.lengths[key]!.toFixed(1) : '—'}</td>
                      <td>{data.right.lengths[key] !== null ? data.right.lengths[key]!.toFixed(1) : '—'}</td>
                      <td><SourceBadge source={src} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.35rem', height: '100%', boxSizing: 'border-box' }}>
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}>
                  <img src={LENGTH_MEASUREMENT_REFERENCE_DATA_URL} alt="Length Reference Diagram" style={{ width: '100%', height: '100%', objectFit: 'fill' }} />
                </div>
                <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '4px', flexShrink: 0 }}>L01–L15 referenced to heel baseline</div>
              </div>
            </div>

            {/* Width Measurement */}
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>Width measurement</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: '0.45rem', alignItems: 'stretch' }}>
              <table className="podoload-report-table">
                <thead>
                  <tr><th>ID</th><th>PARAMETER (mm)</th><th>LEFT</th><th>RIGHT</th><th>SOURCE</th></tr>
                </thead>
                <tbody>
                  {widthRows.map(([id, label, key, src]) => (
                    <tr key={id}>
                      <td style={{ fontWeight: 700 }}>{id}</td>
                      <td>{label}</td>
                      <td>{data.left.widths[key] !== null ? data.left.widths[key]!.toFixed(1) : '—'}</td>
                      <td>{data.right.widths[key] !== null ? data.right.widths[key]!.toFixed(1) : '—'}</td>
                      <td><SourceBadge source={src} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.35rem', height: '100%', boxSizing: 'border-box' }}>
                <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}>
                  <img src={WIDTH_MEASUREMENT_REFERENCE_DATA_URL} alt="Width Reference Diagram" style={{ width: '100%', height: '100%', maxHeight: '240px', objectFit: 'contain' }} />
                </div>
                <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '4px', flexShrink: 0 }}>W01–W09 transverse axis span</div>
              </div>
            </div>

            {/* Height Measurement */}
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>Height measurement</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: '0.45rem', alignItems: 'stretch' }}>
              <table className="podoload-report-table">
                <thead>
                  <tr><th>ID</th><th>PARAMETER (mm)</th><th>LEFT</th><th>RIGHT</th><th>SOURCE</th></tr>
                </thead>
                <tbody>
                  {heightRows.map(([id, label, key]) => (
                    <tr key={id}>
                      <td style={{ fontWeight: 700 }}>{id}</td>
                      <td>{label}</td>
                      <td>{data.left.heights[key] !== null ? data.left.heights[key]!.toFixed(1) : '—'}</td>
                      <td>{data.right.heights[key] !== null ? data.right.heights[key]!.toFixed(1) : '—'}</td>
                      <td><SourceBadge source="Manual" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.35rem', height: '100%', boxSizing: 'border-box' }}>
                <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}>
                  <img src={HEIGHT_MEASUREMENT_REFERENCE_DATA_URL} alt="Height Reference Diagram" style={{ width: '100%', height: '100%', maxHeight: '220px', objectFit: 'contain' }} />
                </div>
                <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '4px', flexShrink: 0 }}>H01–H08 dorsal &amp; arch heights</div>
              </div>
            </div>

            {/* Girth & Angle Measurements */}
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>Girth &amp; Angle measurements</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 280px', gap: '0.45rem', alignItems: 'stretch' }}>
              <table className="podoload-report-table">
                <thead>
                  <tr><th>ID</th><th>PARAMETER</th><th>LEFT</th><th>RIGHT</th><th>SOURCE</th></tr>
                </thead>
                <tbody>
                  {girthRows.map(([id, label, key, src]) => (
                    <tr key={id}>
                      <td style={{ fontWeight: 700 }}>{id}</td>
                      <td>{label} (mm)</td>
                      <td>{data.left.girths[key] !== null ? data.left.girths[key]!.toFixed(1) : '—'}</td>
                      <td>{data.right.girths[key] !== null ? data.right.girths[key]!.toFixed(1) : '—'}</td>
                      <td><SourceBadge source={src} /></td>
                    </tr>
                  ))}
                  {angleRows.map(([id, label, key, src]) => (
                    <tr key={id}>
                      <td style={{ fontWeight: 700 }}>{id}</td>
                      <td>{label} (°)</td>
                      <td>{data.left.angles[key] !== null ? data.left.angles[key]!.toFixed(1) : '—'}</td>
                      <td>{data.right.angles[key] !== null ? data.right.angles[key]!.toFixed(1) : '—'}</td>
                      <td><SourceBadge source={src} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '0.35rem', height: '100%', boxSizing: 'border-box' }}>
                <div style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0 }}>
                  <img src={GIRTH_MEASUREMENT_REFERENCE_DATA_URL} alt="Girth Reference Diagram" style={{ width: '100%', height: '100%', maxHeight: '240px', objectFit: 'contain' }} />
                </div>
                <div style={{ fontSize: '0.66rem', color: '#64748b', marginTop: '4px', flexShrink: 0 }}>G01–G06 circumferential girths</div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.72rem', color: '#475569' }}>
              <strong>Source Legend:</strong>
              <SourceBadge source="Measured" />
              <SourceBadge source="Estimated" />
              <SourceBadge source="Manual" />
            </div>
          </div>
          <PageFooter operatorName={operatorName} doctorName={doctorName} customFooter={customFooter} pageNum={4} totalPages={totalPages} />
        </div>
      )}

      {/* ==================== OPTIONAL PAGE 5: 3D SURFACE ==================== */}
      {include3dInPrint && showPage(5) && (left3DSnapshot || right3DSnapshot || bilateral3DSnapshot) && (
        <div className="podoload-report-page">
          <PageHeader
            title="3D PLANTAR LOAD SURFACE RECONSTRUCTION"
            subtitle="PodoPress · Interactive JET elevation mesh (relative ink intensity)"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={5}
            totalPages={totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
            />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
              {left3DTrimmed && (
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.35rem', textAlign: 'center', background: '#ffffff' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>LEFT FOOT · 3D VIEW</div>
                  <img src={left3DTrimmed} alt="Left 3D Surface" style={{ width: '100%', maxHeight: '340px', objectFit: 'contain' }} />
                </div>
              )}
              {right3DTrimmed && (
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.35rem', textAlign: 'center', background: '#ffffff' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>RIGHT FOOT · 3D VIEW</div>
                  <img src={right3DTrimmed} alt="Right 3D Surface" style={{ width: '100%', maxHeight: '340px', objectFit: 'contain' }} />
                </div>
              )}
            </div>
            {bilat3DTrimmed && (
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.35rem', textAlign: 'center', background: '#ffffff' }}>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>BILATERAL (LEFT &amp; RIGHT) · 3D VIEW</div>
                <img src={bilat3DTrimmed} alt="Bilateral 3D Surface" style={{ width: '100%', maxHeight: '360px', objectFit: 'contain' }} />
              </div>
            )}
          </div>
          <PageFooter operatorName={operatorName} doctorName={doctorName} customFooter={customFooter} pageNum={5} totalPages={totalPages} />
        </div>
      )}

      {/* ==================== DEDICATED FOOT DIMENSIONS REPORT (HEIGHT / WIDTH / HEEL WIDTH) ==================== */}
      {(visiblePage === 'all' || visiblePage === 'dimensions') && (
        <div className="podoload-report-page">
          <PageHeader
            title="FOOT DIMENSIONS MEASUREMENT REPORT"
            subtitle="PodoPress · Foot Height (Length), Foot Width &amp; Heel Width Summary"
            clinicName={clinicName}
            clinicContact={clinicContact}
            logoUrl={logoUrl}
            reportNumber={reportNumber}
            pageNum={visiblePage === 'dimensions' ? 1 : totalPages}
            totalPages={visiblePage === 'dimensions' ? 1 : totalPages}
          />
          <div className="podoload-report-page-body">
            <PatientStrip
              patientName={patientName}
              patientId={patientId}
              patientAge={patientAge}
              patientGender={patientGender}
              examDate={examDate}
              extended
              heightWeight={heightWeight}
              bmi={bmi}
              referredBy={referredBy}
              reportNumber={reportNumber}
            />
            <TealSectionBar title="BILATERAL FOOT DIMENSIONS SUMMARY" rightNote="Units: mm (DPI-Calibrated)" />
            <table className="podoload-report-table">
              <thead>
                <tr>
                  <th>DIMENSION</th>
                  <th>LEFT FOOT</th>
                  <th>RIGHT FOOT</th>
                  <th>VARIANCE (Δ)</th>
                  <th>METHOD</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>Foot Height (Length)</strong></td>
                  <td><strong>{data.left.footLengthMm.toFixed(1)} mm</strong></td>
                  <td><strong>{data.right.footLengthMm.toFixed(1)} mm</strong></td>
                  <td>{delta(data.left.footLengthMm, data.right.footLengthMm)} mm</td>
                  <td>Heel-to-longest-toe axis</td>
                </tr>
                <tr>
                  <td><strong>Foot Width (Ball Breadth)</strong></td>
                  <td><strong>{data.left.forefootWidthMm.toFixed(1)} mm</strong></td>
                  <td><strong>{data.right.forefootWidthMm.toFixed(1)} mm</strong></td>
                  <td>{delta(data.left.forefootWidthMm, data.right.forefootWidthMm)} mm</td>
                  <td>Transverse metatarsal span</td>
                </tr>
                <tr>
                  <td><strong>Heel Width (Calcaneal Breadth)</strong></td>
                  <td><strong>{data.left.heelWidthMm.toFixed(1)} mm</strong></td>
                  <td><strong>{data.right.heelWidthMm.toFixed(1)} mm</strong></td>
                  <td>{delta(data.left.heelWidthMm, data.right.heelWidthMm)} mm</td>
                  <td>Widest heel row</td>
                </tr>
                <tr>
                  <td><strong>Midfoot Minimum Width</strong></td>
                  <td>{data.left.midfootMinWidthMm.toFixed(1)} mm</td>
                  <td>{data.right.midfootMinWidthMm.toFixed(1)} mm</td>
                  <td>{delta(data.left.midfootMinWidthMm, data.right.midfootMinWidthMm)} mm</td>
                  <td>Minimum midfoot contact</td>
                </tr>
                <tr>
                  <td><strong>High Pressure Peak</strong></td>
                  <td>{data.left.peakRegion} ({CAT_LABEL[data.left.peakCategory]})</td>
                  <td>{data.right.peakRegion} ({CAT_LABEL[data.right.peakCategory]})</td>
                  <td>—</td>
                  <td>Maximum plantar intensity</td>
                </tr>
              </tbody>
            </table>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.35rem' }}>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.4rem', textAlign: 'center', background: '#ffffff' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>LEFT FOOT · OUTLINE &amp; DIMENSIONS</div>
                {leftHeatmapUrl ? (
                  <img src={leftHeatmapUrl} alt="Left Foot Dimensions" style={{ width: '100%', maxHeight: '190px', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                )}
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.4rem', textAlign: 'center', background: '#ffffff' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>RIGHT FOOT · OUTLINE &amp; DIMENSIONS</div>
                {rightHeatmapUrl ? (
                  <img src={rightHeatmapUrl} alt="Right Foot Dimensions" style={{ width: '100%', maxHeight: '190px', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                )}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.35rem' }}>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.4rem', textAlign: 'center', background: '#ffffff' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>LEFT FOOT · CAPTURED IMPRESSION</div>
                {leftRawOutlined ? (
                  <img src={leftRawOutlined} alt="Left Foot Captured Impression" style={{ width: '100%', maxHeight: '190px', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                )}
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '0.4rem', textAlign: 'center', background: '#ffffff' }}>
                <div style={{ fontSize: '0.76rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.25rem' }}>RIGHT FOOT · CAPTURED IMPRESSION</div>
                {rightRawOutlined ? (
                  <img src={rightRawOutlined} alt="Right Foot Captured Impression" style={{ width: '100%', maxHeight: '190px', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Not Scanned</span>
                )}
              </div>
            </div>
          </div>
          <PageFooter
            operatorName={operatorName}
            doctorName={doctorName}
            customFooter={customFooter}
            pageNum={visiblePage === 'dimensions' ? 1 : totalPages}
            totalPages={visiblePage === 'dimensions' ? 1 : totalPages}
          />
        </div>
      )}
    </div>
  );
};
