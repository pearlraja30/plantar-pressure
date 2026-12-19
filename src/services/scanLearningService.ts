/**
 * Adaptive Scan Pattern Learning Service (On-Device Offline-First)
 *
 * Learns scanner paper luminance, ink contrast, toe-sulcus bridge ratio, and noise-removal
 * thresholds from each processed scan and clinician refinement ("Trim Noise" / "Include Toes"),
 * automatically applying the learned profile to all future scans.
 */

export interface ScanLearningProfile {
  samplesCount: number;
  learnedInkDelta: number; // Luminance drop below paper bg to count as ink (10..34)
  learnedToeBridgeRatio: number; // Toe sulcus bridge radius as fraction of height (0.030..0.065)
  learnedNoiseOpenRadius: number; // Morphological opening radius for noise stripping (1..3)
  learnedBgLumMean: number; // EMA of clinic scanner paper luminance
  lastTrainedAt: string;
}

const STORAGE_KEY = 'podopress_scan_learning_v1';

const DEFAULT_PROFILE: ScanLearningProfile = {
  samplesCount: 0,
  learnedInkDelta: 18,
  learnedToeBridgeRatio: 0.045,
  learnedNoiseOpenRadius: 2,
  learnedBgLumMean: 245,
  lastTrainedAt: '',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getScanLearningProfile(): ScanLearningProfile {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<ScanLearningProfile>;
    return {
      samplesCount: Number.isFinite(parsed.samplesCount) ? Number(parsed.samplesCount) : 0,
      learnedInkDelta: clamp(Number(parsed.learnedInkDelta ?? DEFAULT_PROFILE.learnedInkDelta), 10, 34),
      learnedToeBridgeRatio: clamp(
        Number(parsed.learnedToeBridgeRatio ?? DEFAULT_PROFILE.learnedToeBridgeRatio),
        0.03,
        0.065
      ),
      learnedNoiseOpenRadius: Math.round(
        clamp(Number(parsed.learnedNoiseOpenRadius ?? DEFAULT_PROFILE.learnedNoiseOpenRadius), 1, 3)
      ),
      learnedBgLumMean: clamp(Number(parsed.learnedBgLumMean ?? DEFAULT_PROFILE.learnedBgLumMean), 160, 255),
      lastTrainedAt: typeof parsed.lastTrainedAt === 'string' ? parsed.lastTrainedAt : '',
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

function saveScanLearningProfile(profile: ScanLearningProfile): ScanLearningProfile {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Non-fatal in restricted storage environments
  }
  return profile;
}

/**
 * Automatically updates the learned paper/contrast profile after each scan.
 */
export function recordScanPattern(observedBgLum: number, toeGapDetected: boolean): ScanLearningProfile {
  const cur = getScanLearningProfile();
  const alpha = cur.samplesCount === 0 ? 1.0 : 0.25;
  const nextBg = clamp(cur.learnedBgLumMean * (1 - alpha) + observedBgLum * alpha, 160, 255);
  const nextToeRatio = toeGapDetected
    ? clamp(cur.learnedToeBridgeRatio + 0.002, 0.03, 0.065)
    : cur.learnedToeBridgeRatio;

  return saveScanLearningProfile({
    ...cur,
    samplesCount: cur.samplesCount + 1,
    learnedBgLumMean: Number(nextBg.toFixed(1)),
    learnedToeBridgeRatio: Number(nextToeRatio.toFixed(4)),
    lastTrainedAt: new Date().toISOString(),
  });
}

/**
 * Applies explicit clinician training feedback ("trim-noise" or "include-toes")
 * so both the current scan and all future scans adopt the corrected pattern.
 */
export function trainScanPattern(feedback: 'trim-noise' | 'include-toes' | 'reset'): ScanLearningProfile {
  if (feedback === 'reset') {
    return saveScanLearningProfile({
      ...DEFAULT_PROFILE,
      lastTrainedAt: new Date().toISOString(),
    });
  }
  const cur = getScanLearningProfile();
  if (feedback === 'trim-noise') {
    return saveScanLearningProfile({
      ...cur,
      samplesCount: cur.samplesCount + 1,
      learnedInkDelta: clamp(cur.learnedInkDelta + 3, 10, 34),
      learnedNoiseOpenRadius: clamp(cur.learnedNoiseOpenRadius + 1, 1, 3),
      lastTrainedAt: new Date().toISOString(),
    });
  }
  // 'include-toes'
  return saveScanLearningProfile({
    ...cur,
    samplesCount: cur.samplesCount + 1,
    learnedInkDelta: clamp(cur.learnedInkDelta - 3, 10, 34),
    learnedToeBridgeRatio: Number(clamp(cur.learnedToeBridgeRatio + 0.005, 0.03, 0.065).toFixed(4)),
    lastTrainedAt: new Date().toISOString(),
  });
}
