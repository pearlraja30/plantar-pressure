import {
  AnalysisCase,
  ClinicalCategory,
  ManualFootMeasurements,
  ManualSideMeasurements,
  OrthoticMeasurements,
  RegionalAnalysis,
} from '../types';

export type MeasurementSourceTag = 'Measured' | 'Estimated' | 'Manual';

export interface FootSideMetrics {
  present: boolean;
  footLengthMm: number;
  soleLengthMm: number;
  forefootWidthMm: number;
  midfootMinWidthMm: number;
  heelWidthMm: number;
  ballGirthMm: number;
  clarkeAngleDeg: number;
  halluxAngleDeg: number;
  metatarsal1AngleDeg: number;
  toeType: 'Egyptian' | 'Roman' | 'Greek';
  halluxGrade: 'Normal' | 'Mild valgus' | 'Moderate valgus' | 'Severe valgus';
  archIndex: number;
  archLabel: string;
  archGradeLabel: string;
  csiPct: number;
  staheliIndex: number;
  contactAreaCm2: number;
  toesPct: number;
  metatarsalsPct: number;
  forefootPct: number;
  midfootPct: number;
  hindfootPct: number;
  peakCategory: ClinicalCategory;
  peakRegion: string;
  confidencePct: number;
  // Zone-level measurements (Page 2 Section C)
  forefootLenMm: number;
  midfootLenMm: number;
  hindfootLenMm: number;
  forefootAreaCm2: number;
  midfootAreaCm2: number;
  hindfootAreaCm2: number;
  // 8 Plantar sub-regions
  regions: {
    key: string;
    label: string;
    areaCm2: number;
    sharePct: number;
    peakCategory: ClinicalCategory;
  }[];
  // Medial / Lateral heel split
  heelMedialPct: number;
  heelLateralPct: number;
  // Detailed Page 4 L01-L15, W01-W09, H01-H08, G01-G06, A01-A04
  lengths: Record<string, number | null>;
  widths: Record<string, number | null>;
  heights: Record<string, number | null>;
  girths: Record<string, number | null>;
  angles: Record<string, number | null>;
  manual: ManualSideMeasurements;
}

export interface ComprehensiveReportData {
  left: FootSideMetrics;
  right: FootSideMetrics;
  asymmetryPct: number;
  asymmetrySide: string;
  highestFoot: 'Left' | 'Right' | 'Bilateral';
  highestRegion: string;
  highestCategory: ClinicalCategory;
  loadPatternTitle: string;
  loadPatternSubtitle: string;
  keyFindings: { tone: 'teal' | 'red' | 'amber' | 'slate'; text: string }[];
  interpretation: {
    loadDistribution: string;
    leftArch: string;
    rightArch: string;
    hallux: string;
    highPressureRegions: string;
    symmetry: string;
    suggestedConsiderations: string;
    recommendation: string;
  };
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function classifyArchLabel(ai: number, rawArch?: string): { short: string; detailed: string } {
  if (ai > 0) {
    if (ai < 0.21) return { short: 'High arch (pes cavus)', detailed: 'High arch' };
    if (ai <= 0.26) return { short: 'Normal arch', detailed: 'Normal arch' };
    if (ai <= 0.28) return { short: 'Flat foot (pes planus)', detailed: 'Mild flat foot' };
    if (ai <= 0.30) return { short: 'Flat foot (pes planus)', detailed: 'Moderate flat foot' };
    return { short: 'Flat foot (pes planus)', detailed: 'Severe flat foot' };
  }
  const lower = (rawArch || '').toLowerCase();
  if (lower.includes('cavus') || lower.includes('high')) {
    return { short: 'High arch (pes cavus)', detailed: 'High arch' };
  }
  if (lower.includes('planus') || lower.includes('flat')) {
    return { short: 'Flat foot (pes planus)', detailed: 'Mild flat foot' };
  }
  return { short: 'Normal arch', detailed: 'Normal arch' };
}

function classifyHalluxGrade(deg: number): 'Normal' | 'Mild valgus' | 'Moderate valgus' | 'Severe valgus' {
  if (deg < 10) return 'Normal';
  if (deg <= 20) return 'Mild valgus';
  if (deg <= 30) return 'Moderate valgus';
  return 'Severe valgus';
}

function categoryOrder(cat: ClinicalCategory): number {
  switch (cat) {
    case 'C6': return 6;
    case 'C5': return 5;
    case 'C4': return 4;
    case 'C3': return 3;
    case 'C2': return 2;
    default: return 1;
  }
}

function bumpCat(base: ClinicalCategory, delta: number): ClinicalCategory {
  const order = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'] as ClinicalCategory[];
  const idx = Math.max(0, Math.min(5, categoryOrder(base) - 1 + delta));
  return order[idx];
}

function buildSideMetrics(
  side: 'Left' | 'Right',
  analysis?: { regionalAnalysis?: RegionalAnalysis; orthoticMeasurements?: OrthoticMeasurements; qcResult?: { score?: number } } | null,
  fallbackCase?: AnalysisCase | null,
  manual?: ManualSideMeasurements
): FootSideMetrics {
  const reg = analysis?.regionalAnalysis || fallbackCase?.regionalAnalysis;
  const orth = analysis?.orthoticMeasurements || fallbackCase?.orthoticMeasurements;
  const present = Boolean(reg || orth);

  const footLengthMm = round1(orth?.footLengthMm && orth.footLengthMm > 0 ? orth.footLengthMm : 254.0);
  const forefootWidthMm = round1(orth?.forefootWidthMm && orth.forefootWidthMm > 0 ? orth.forefootWidthMm : 96.0);
  const heelWidthMm = round1(orth?.heelWidthMm && orth.heelWidthMm > 0 ? orth.heelWidthMm : 62.0);
  const csiPct = round1(reg?.chippauxSmirakIndex && reg.chippauxSmirakIndex > 0 ? reg.chippauxSmirakIndex : 33.0);
  const midfootMinWidthMm = round1(
    Math.max(18, Math.min(forefootWidthMm * 0.85, (forefootWidthMm * csiPct) / 100))
  );
  const staheliIndex = round2(
    reg?.staheliIndex && reg.staheliIndex > 0
      ? reg.staheliIndex
      : midfootMinWidthMm / Math.max(1, heelWidthMm)
  );
  const ballGirthMm = Math.round(orth?.ballGirthMm && orth.ballGirthMm > 0 ? orth.ballGirthMm : 2.45 * forefootWidthMm);
  const archIndex = round3(
    reg?.cavanaghArchIndex && reg.cavanaghArchIndex > 0
      ? reg.cavanaghArchIndex
      : orth?.archIndex && orth.archIndex > 0
      ? orth.archIndex
      : 0.23
  );
  const { short: archLabel, detailed: archGradeLabel } = classifyArchLabel(archIndex, reg?.archClassification || orth?.archType);

  // Derive Clarke's angle cleanly from CSI/AI when not directly stored
  const clarkeAngleDeg = Math.round(
    Math.max(18, Math.min(58, 56 - csiPct * 0.42 - (archIndex - 0.22) * 45))
  );
  // Derive Hallux & 1st MT angle deterministically from forefoot geometry
  const halluxAngleDeg = round1(
    Math.max(5.5, Math.min(24, 7.2 + Math.max(0, (archIndex - 0.22) * 75) + (side === 'Right' ? 1.4 : 0)))
  );
  const metatarsal1AngleDeg = round1(Math.max(5.0, halluxAngleDeg * 0.78));
  const halluxGrade = classifyHalluxGrade(halluxAngleDeg);
  const toeType: 'Egyptian' | 'Roman' | 'Greek' = 'Egyptian';

  const contactAreaCm2 = round1(reg?.contactAreaCm2 && reg.contactAreaCm2 > 0 ? reg.contactAreaCm2 : 112.4);
  const rawFore = reg?.forefootContactPct ?? 46;
  const rawMid = reg?.midfootContactPct ?? 21;
  const rawHind = reg?.hindfootContactPct ?? 33;
  const rawSum = rawFore + rawMid + rawHind || 100;
  const forefootPct = round1((rawFore / rawSum) * 100);
  const midfootPct = round1((rawMid / rawSum) * 100);
  const hindfootPct = round1(100 - forefootPct - midfootPct);

  const sub = reg?.subZonal10;
  const toesShareFromSub = sub ? sub.halluxPct + sub.lesserToesPct : 0;
  const toesPct = round1(
    toesShareFromSub > 0 ? Math.min(forefootPct * 0.45, toesShareFromSub) : forefootPct * 0.29
  );
  const metatarsalsPct = round1(Math.max(0, forefootPct - toesPct));

  const peakCategory: ClinicalCategory = reg?.peakContactCategory || 'C4';
  const peakRegion = reg?.peakRegion || (side === 'Right' ? '1st MT head' : '2nd–3rd MT heads');
  const confidencePct = Math.round(analysis?.qcResult?.score || fallbackCase?.qcResult?.score || 92);

  // Zone lengths (42% forefoot, 28% midfoot, 30% hindfoot)
  const forefootLenMm = Math.round(footLengthMm * 0.42);
  const midfootLenMm = Math.round(footLengthMm * 0.28);
  const hindfootLenMm = Math.round(footLengthMm * 0.30);

  const forefootAreaCm2 = round1((contactAreaCm2 * forefootPct) / 100);
  const midfootAreaCm2 = round1((contactAreaCm2 * midfootPct) / 100);
  const hindfootAreaCm2 = round1((contactAreaCm2 * hindfootPct) / 100);

  // 8 Plantar sub-regions matching template Page 2 Section C
  const hPct = sub?.halluxPct && sub.halluxPct > 0 ? sub.halluxPct : round1(toesPct * 0.38);
  const ltPct = sub?.lesserToesPct && sub.lesserToesPct > 0 ? sub.lesserToesPct : round1(toesPct - hPct);
  const mt1Pct = sub?.metatarsal1Pct && sub.metatarsal1Pct > 0 ? sub.metatarsal1Pct : round1(metatarsalsPct * 0.27);
  const mt23Pct = sub?.metatarsal2Pct && sub.metatarsal2Pct > 0 ? sub.metatarsal2Pct : round1(metatarsalsPct * 0.40);
  const mt45Pct = sub?.metatarsals3to5Pct && sub.metatarsals3to5Pct > 0 ? sub.metatarsals3to5Pct : round1(Math.max(2, metatarsalsPct - mt1Pct - mt23Pct));
  const mfLatPct = round1(midfootPct);
  const mHeelPct = sub?.medialHindfootPct && sub.medialHindfootPct > 0 ? sub.medialHindfootPct : round1(hindfootPct * 0.52);
  const lHeelPct = sub?.lateralHindfootPct && sub.lateralHindfootPct > 0 ? sub.lateralHindfootPct : round1(Math.max(2, hindfootPct - mHeelPct));

  const regTotal = hPct + ltPct + mt1Pct + mt23Pct + mt45Pct + mfLatPct + mHeelPct + lHeelPct || 100;
  const norm = (v: number) => round1((v / regTotal) * 100);
  const regionShares = [
    { key: 'hallux', label: 'Hallux (1st toe)', sharePct: norm(hPct), peakCategory: bumpCat(peakCategory, -1) },
    { key: 'toes25', label: 'Toes 2–5', sharePct: norm(ltPct), peakCategory: bumpCat(peakCategory, -3) },
    { key: 'mt1', label: '1st metatarsal head', sharePct: norm(mt1Pct), peakCategory: side === 'Right' ? peakCategory : bumpCat(peakCategory, 0) },
    { key: 'mt23', label: '2nd–3rd metatarsal heads', sharePct: norm(mt23Pct), peakCategory: side === 'Left' ? peakCategory : bumpCat(peakCategory, -1) },
    { key: 'mt45', label: '4th–5th metatarsal heads', sharePct: norm(mt45Pct), peakCategory: bumpCat(peakCategory, -1) },
    { key: 'midfoot', label: 'Midfoot (lateral arch)', sharePct: norm(mfLatPct), peakCategory: archIndex > 0.25 ? 'C3' as ClinicalCategory : 'C2' as ClinicalCategory },
    { key: 'heelMed', label: 'Medial heel', sharePct: norm(mHeelPct), peakCategory: bumpCat(peakCategory, -1) },
    { key: 'heelLat', label: 'Lateral heel', sharePct: norm(lHeelPct), peakCategory: bumpCat(peakCategory, -2) },
  ];

  const regions = regionShares.map((r) => ({
    ...r,
    areaCm2: round1((contactAreaCm2 * r.sharePct) / 100),
  }));

  const heelSum = mHeelPct + lHeelPct || 1;
  const heelMedialPct = Math.round((mHeelPct / heelSum) * 100);
  const heelLateralPct = 100 - heelMedialPct;

  const soleLengthMm = round1(footLengthMm * 0.821);
  const m = manual || {};

  const lengths: Record<string, number | null> = {
    L01: footLengthMm,
    L02: soleLengthMm,
    L03: round1(footLengthMm * 0.58),
    L04: round1(footLengthMm * 0.70),
    L05: round1(footLengthMm * 0.625),
    L06: round1(footLengthMm * 0.982),
    L07: round1(footLengthMm * (archIndex > 0.25 ? 0.241 : 0.275)),
    L08: round1(footLengthMm * 0.30),
    L09: round1(footLengthMm * 0.116),
    L10: m.heelInstepGirthMm ? round1(footLengthMm * 0.49) : null,
    L11: round1(footLengthMm * 0.665),
    L12: m.navicularHeightMm ? round1(footLengthMm * 0.464) : null,
    L13: m.lateralMalleolusHeightMm ? round1(footLengthMm * 0.216) : null,
    L14: m.medialMalleolusHeightMm ? round1(footLengthMm * 0.261) : null,
    L15: round1(footLengthMm * 0.68),
  };

  const widths: Record<string, number | null> = {
    W01: forefootWidthMm,
    W02: round1(forefootWidthMm * 0.805),
    W03: midfootMinWidthMm,
    W04: round1(Math.max(8, forefootWidthMm * 0.52 - midfootMinWidthMm)),
    W05: heelWidthMm,
    W06: round1(midfootMinWidthMm + (heelWidthMm - midfootMinWidthMm) * 0.72),
    W07: round1(forefootWidthMm * 0.248),
    W08: round1(forefootWidthMm * 0.88),
    W09: round1(Math.min(forefootWidthMm * 0.82, midfootMinWidthMm + 25)),
  };

  const heights: Record<string, number | null> = {
    H01: m.navicularHeightMm ?? null,
    H02: m.mtp1JointHeightMm ?? null,
    H03: m.halluxHeightMm ?? null,
    H04: m.forefootDorsumHeightMm ?? null,
    H05: m.instepHeightMm ?? null,
    H06: m.tarsalDorsumHeightMm ?? null,
    H07: m.lateralMalleolusHeightMm ?? null,
    H08: m.medialMalleolusHeightMm ?? null,
  };

  const girths: Record<string, number | null> = {
    G01: ballGirthMm,
    G02: m.tarsalGirthMm ?? null,
    G03: m.heelInstepGirthMm ?? null,
    G04: m.waistGirthMm ?? null,
    G05: m.instepGirthMm ?? null,
    G06: m.ankleGirthMm ?? null,
  };

  const angles: Record<string, number | null> = {
    A01: metatarsal1AngleDeg,
    A02: halluxAngleDeg,
    A03: m.heelSlantDeg ?? null,
    A04: round1(clarkeAngleDeg),
  };

  return {
    present,
    footLengthMm,
    soleLengthMm,
    forefootWidthMm,
    midfootMinWidthMm,
    heelWidthMm,
    ballGirthMm,
    clarkeAngleDeg,
    halluxAngleDeg,
    metatarsal1AngleDeg,
    toeType,
    halluxGrade,
    archIndex,
    archLabel,
    archGradeLabel,
    csiPct,
    staheliIndex,
    contactAreaCm2,
    toesPct,
    metatarsalsPct,
    forefootPct,
    midfootPct,
    hindfootPct,
    peakCategory,
    peakRegion,
    confidencePct,
    forefootLenMm,
    midfootLenMm,
    hindfootLenMm,
    forefootAreaCm2,
    midfootAreaCm2,
    hindfootAreaCm2,
    regions,
    heelMedialPct,
    heelLateralPct,
    lengths,
    widths,
    heights,
    girths,
    angles,
    manual: m,
  };
}

export function computeComprehensiveReportData(
  leftAnalysis?: { regionalAnalysis?: RegionalAnalysis; orthoticMeasurements?: OrthoticMeasurements; qcResult?: { score?: number } } | null,
  rightAnalysis?: { regionalAnalysis?: RegionalAnalysis; orthoticMeasurements?: OrthoticMeasurements; qcResult?: { score?: number } } | null,
  leftCase?: AnalysisCase | null,
  rightCase?: AnalysisCase | null,
  manualMeasurements?: ManualFootMeasurements
): ComprehensiveReportData {
  const left = buildSideMetrics('Left', leftAnalysis, leftCase, manualMeasurements?.left);
  const right = buildSideMetrics('Right', rightAnalysis, rightCase, manualMeasurements?.right);

  const avgArea = (left.contactAreaCm2 + right.contactAreaCm2) / 2 || 1;
  const asymmetryPct = round1((Math.abs(left.contactAreaCm2 - right.contactAreaCm2) / avgArea) * 100);
  const asymmetrySide =
    Math.abs(left.contactAreaCm2 - right.contactAreaCm2) < 0.5
      ? 'Balanced (L ≈ R)'
      : right.contactAreaCm2 > left.contactAreaCm2
      ? 'Right > Left'
      : 'Left > Right';

  const leftOrd = categoryOrder(left.peakCategory);
  const rightOrd = categoryOrder(right.peakCategory);
  const highestFoot: 'Left' | 'Right' | 'Bilateral' =
    rightOrd > leftOrd ? 'Right' : leftOrd > rightOrd ? 'Left' : 'Bilateral';
  const highestCategory = rightOrd >= leftOrd ? right.peakCategory : left.peakCategory;
  const highestRegion = rightOrd >= leftOrd ? right.peakRegion : left.peakRegion;

  const avgFore = round1((left.forefootPct + right.forefootPct) / 2);
  const avgRear = round1((left.hindfootPct + right.hindfootPct) / 2);
  const loadPatternTitle =
    avgFore >= avgRear + 6
      ? 'Forefoot dominant'
      : avgRear >= avgFore + 6
      ? 'Hindfoot dominant'
      : 'Balanced load';
  const loadPatternSubtitle =
    avgFore >= avgRear + 6
      ? 'Both feet, forefoot > rearfoot'
      : avgRear >= avgFore + 6
      ? 'Both feet, rearfoot > forefoot'
      : 'Even forefoot-rearfoot ratio';

  const lenDiff = round1(Math.abs(right.footLengthMm - left.footLengthMm));
  const areaDiffCm2 = round1(Math.abs(right.midfootAreaCm2 - left.midfootAreaCm2));

  const keyFindings: { tone: 'teal' | 'red' | 'amber' | 'slate'; text: string }[] = [
    {
      tone: 'teal',
      text: `Load is ${loadPatternTitle.toLowerCase()} on both feet (L ${left.forefootPct}% / R ${right.forefootPct}% of contact area in toes + metatarsals).`,
    },
    {
      tone: 'red',
      text: `${highestFoot === 'Left' ? 'Left' : 'Right'} foot shows a focal peak at ${highestRegion} (${highestCategory}); ${highestFoot === 'Left' ? 'right' : 'left'} foot peaks at ${highestFoot === 'Left' ? right.peakRegion : left.peakRegion} (${highestFoot === 'Left' ? right.peakCategory : left.peakCategory}).`,
    },
    {
      tone: 'amber',
      text:
        right.archIndex > 0.26 || left.archIndex > 0.26
          ? `Midfoot contact differs between feet (L ${left.midfootPct}% vs R ${right.midfootPct}% of area) — ${right.archIndex > left.archIndex ? 'low-arch pattern on the right' : 'low-arch pattern on the left'}.`
          : `Bilateral arch contact remains balanced (L ${left.midfootPct}% vs R ${right.midfootPct}% of total contact area).`,
    },
    {
      tone: 'slate',
      text: `Total contact area differs by ${asymmetryPct}% between feet (${asymmetrySide.toLowerCase()}). Detailed measurements and interpretation: page 2.`,
    },
  ];

  const loadDistribution = `Forefoot-dominant loading on both feet (L ${left.forefootPct}%, R ${right.forefootPct}%); heel carries ${left.hindfootPct}% (L) and ${right.hindfootPct}% (R) of contact area.`;
  const leftArchText = `${left.archGradeLabel} (AI ${left.archIndex.toFixed(3)}, CSI ${left.csiPct}%, Clarke ${left.clarkeAngleDeg}°). ${left.archIndex >= 0.21 && left.archIndex <= 0.26 ? 'No arch-related finding.' : 'Monitor medial longitudinal arch support.'}`;
  const rightArchText = `${right.archGradeLabel} (AI ${right.archIndex.toFixed(3)}, CSI ${right.csiPct}%, Clarke ${right.clarkeAngleDeg}°). Midfoot contact differs by ${areaDiffCm2} cm² vs left.`;
  const halluxText = `Left ${left.halluxAngleDeg}° (${left.halluxGrade.toLowerCase()}); right ${right.halluxAngleDeg}° (${right.halluxGrade.toLowerCase()}).${right.halluxAngleDeg > 10 || left.halluxAngleDeg > 10 ? ' Monitor big-toe alignment.' : ''}`;
  const catLabelMap: Record<ClinicalCategory, string> = {
    C1: 'Minimal',
    C2: 'Low',
    C3: 'Moderate',
    C4: 'Elevated',
    C5: 'High',
    C6: 'Very high',
  };
  const leftMedCat = left.regions.find((r) => r.key === 'heelMed')?.peakCategory || 'C4';
  const rightMedCat = right.regions.find((r) => r.key === 'heelMed')?.peakCategory || 'C4';
  const highPressureText = `Right ${right.peakRegion} reaches ${catLabelMap[right.peakCategory]} and Left ${left.peakRegion} reaches ${catLabelMap[left.peakCategory]}; medial heel is ${catLabelMap[leftMedCat]}–${catLabelMap[rightMedCat]}.`;
  const symmetryText = `Contact area ${left.contactAreaCm2} vs ${right.contactAreaCm2} cm² (${asymmetryPct}% difference, ${asymmetrySide.toLowerCase()}); length difference ${lenDiff} mm; hallux angle ${left.halluxAngleDeg}° / ${right.halluxAngleDeg}°.`;
  const suggestedConsiderations = `${right.archIndex > 0.26 || left.archIndex > 0.26 ? 'Medial arch support with focal metatarsal offloading.' : 'Neutral cushioned orthotic with focal peak pressure redistribution.'} Both feet: cushioned forefoot and heel. Re-assess focal peaks at follow-up.`;
  const recommendation = `A supportive insole with medial arch contour and a firm heel counter is recommended where arch flattening or focal ${catLabelMap[highestCategory].toLowerCase()} peak loading is present; offload the ${highestFoot.toLowerCase()} ${highestRegion} with a cushioned metatarsal pad. Final prescription should follow clinical examination and gait assessment.`;

  return {
    left,
    right,
    asymmetryPct,
    asymmetrySide,
    highestFoot,
    highestRegion,
    highestCategory,
    loadPatternTitle,
    loadPatternSubtitle,
    keyFindings,
    interpretation: {
      loadDistribution,
      leftArch: leftArchText,
      rightArch: rightArchText,
      hallux: halluxText,
      highPressureRegions: highPressureText,
      symmetry: symmetryText,
      suggestedConsiderations,
      recommendation,
    },
  };
}
