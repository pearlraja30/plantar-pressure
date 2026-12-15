# Technomind Healthcare — Plantar Pressure Analysis System
# Master End-to-End Changes History & Architectural Rationale Log

**Document Identifier:** `PPA-DOC-CHANGELOG-2026`  
**Governing Standards:** IEC 62304 (Medical Device Software Lifecycle Processes) · ISO 14971 (Risk Management to Medical Devices) · 21 CFR Part 11 (Electronic Records & Signatures) · ISO 27001 / HIPAA (Data Protection & Privacy)  
**Maintained by:** Technomind Healthcare Systems & Antigravity AI Engineering  

---

## 📌 Architectural Standard Operating Procedure (SOP) for System Changes

To ensure total traceability, regulatory audit readiness, and engineering clarity, **every system modification must document**:
1. **Clinical & Operational Problem Statement**: The exact failure, clinician obstacle, or regulatory deficit encountered.
2. **Why the Change was Suggested**: The clinical, biomechanical, driver compatibility, security, or ergonomic rationale behind the decision.
3. **Technical Root Cause Analysis**: Low-level code, OS, driver, or architectural failure mechanisms.
4. **End-to-End Architectural Solution**: How data flows through the system, from sensor/hardware capture to database and reporting.
5. **Modified Artifacts & Code Responsibilities**: Exact file paths, line numbers, and duties of each modified module.
6. **Regulatory Verification & Test Battery**: Automated test suite additions, scenario passes, and compiler/bundler health.
7. **Upstream & Downstream System Impact**: Effects on offline kiosks, Supabase cloud sync, native shells, and report generation.

---

## 📑 Chronological End-to-End Version History

---

### [v1.0.129] — 2026-12-15
#### Saved-Case 3D Overlay Banner Safeguard (`heatmap3DService.ts`)

#### 1. Clinical & Operational Problem Statement
- When a previously saved case was reopened from local/cloud history into `4 3D View`, `leftAnalysis?.heatmapDataUrl` is absent and `processedHeatMapDataUrl` (transparent PNG with embedded annotation pills) could pass `hasAlphaBg = true`, bypassing `isDarkBanner`.

#### 2. End-to-End Architectural Solution
- Unified `isDarkBanner` filtering (`r < 65 && g < 65 && b < 80 && max - min < 35`) across both the `hasAlphaBg` and opaque branches in `extract3DIntensityGrid` (`src/services/heatmap3DService.ts`), ensuring dark slate overlay pills are excluded for both live and saved transparent-background scans.

#### 3. Verification
- **Test Battery**: `15/15` clinical scenarios, `149/149` unit tests, `25/25` E2E checks, `tsc -b && vite build`, and `npx cap sync` passed cleanly.

---

### [v1.0.128] — 2026-12-14
#### Clean Unannotated Heatmap Input for 3D Surface & Report Snapshots (`PodoLoadApp.tsx`, `heatmap3DService.ts`)

#### 1. Clinical & Operational Problem Statement
- Left, Right, and Bilateral 3D views extruded horizontal blue bars sticking out of the heel and midfoot because annotated 2D heatmaps (containing `HIGH IMPRESSION`, `L:`, and `W:` pill banners) were passed into `extract3DIntensityGrid`.

#### 2. End-to-End Architectural Solution
- Updated `<PodoLoad3DView />` in `src/components/podoload/PodoLoadApp.tsx` to receive `leftAnalysis?.heatmapDataUrl || leftHeatmapUrl` and `rightAnalysis?.heatmapDataUrl || rightHeatmapUrl` (clean unannotated heatmaps).
- Added `isDarkBanner` filtering in `src/services/heatmap3DService.ts` to reject dark-slate overlay pill pixels.

#### 3. Verification
- **Test Battery**: `15/15` clinical scenarios, `149/149` unit tests, `25/25` E2E checks, `tsc -b && vite build`, and `npx cap sync` passed cleanly.

---

### [v1.0.127] — 2026-12-14
#### WinAnsi PDF Text Sanitization Across All Report Pages (`reportPdfService.ts`)

#### 1. Clinical & Operational Problem Statement
- In `jsPDF`, non-WinAnsi Unicode symbols (`≈` in `Balanced (L ≈ R)`, `≥` in `Normal ≥ 42°`, `Δ` in `Δ (R-L)`) triggered UTF-16 encoding fallback in `Helvetica`, producing garbled glyphs (`(l "H r)`) and stretched character spacing across entire lines.

#### 2. End-to-End Architectural Solution
- Added `sanitizePdfText(text)` in `src/services/reportPdfService.ts` mapping non-WinAnsi symbols (`≈`→`~`, `≥`→`>=`, `≤`→`<=`, `Δ`→`Diff`, `→`→`->`, `←`→`<-`, `✓`→`OK`) and stripping unsupported >`0xFF` glyphs.
- Applied `sanitizePdfText` inside `drawSafeCellText`, `doc.splitTextToSize` (doctor comments/recommendations), and Page 2 headers (`Normal >= 42°`, `Diff (R-L)`).

#### 3. Verification
- **Test Battery**: `15/15` clinical scenarios, `149/149` unit tests, `25/25` E2E checks, `tsc -b && vite build`, and `npx cap sync` passed cleanly.

---

### [v1.0.126] — 2026-12-14
#### Page 1 Foot Image Aspect Ratio Preservation, Enlarged Showcase & Clean Scale Legend (`reportPdfService.ts`, `PodoLoadReportPages.tsx`)

#### 1. Clinical & Operational Problem Statement
- Page 1 bilateral foot heatmaps were stretched vertically by fixed `44 × 76 mm` `jsPDF.addImage` dimensions, the showcase left unused vertical space at the bottom of Page 1, and the pressure bar displayed `C1`–`C6` prefix tags.

#### 2. End-to-End Architectural Solution
- Updated `safeAddImageToDoc` in `src/services/reportPdfService.ts` to read natural dimensions via `doc.getImageProperties(dataUrl)` and scale proportionally (`Math.min(w / props.width, h / props.height)`), centered in the target box.
- Expanded Page 1 PDF showcase (`mapH` `104 → 136 mm`, foot boxes `44×76 → 60×108 mm`) and Page 1 UI preview (`195 → 268 px` height with `width: 'auto', height: 'auto', objectFit: 'contain'`).
- Removed `C1`–`C6` prefixes from the intensity legend in both `reportPdfService.ts` and `PodoLoadReportPages.tsx` (`Very high`, `High`, `Elevated`, `Moderate`, `Low`, `Minimal`).

#### 3. Verification
- **Test Battery**: `15/15` clinical scenarios, `149/149` unit tests, `25/25` E2E checks, `tsc -b && vite build`, and `npx cap sync` passed cleanly.

---

### [v1.0.125] — 2026-12-14
#### Smooth Anatomical Foot Outline & Fragmented Toe Preservation (`podoIMatProcessing.ts`, `imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- A large square `morphologicalClose` kernel (`~25 px`) squared off rounded heel and toe contours into rectangular boxes, while `minCompArea` (`0.8%` of `largestCompLen`) dropped light-pressure fragmented toe clusters inside the forefoot.

#### 2. End-to-End Architectural Solution
- Added `morphologicalCloseDisk` (Euclidean circular disk closing) and `smoothClosedPolygon` (2-pass Chaikin corner-cutting) in `src/services/podoIMatProcessing.ts`.
- Switched `tracedOutlines` in `src/services/imageProcessingService.ts` to `morphologicalCloseDisk` (`r = 3..8 px`) + `smoothClosedPolygon(poly, 2)` and preserved anatomical toe/metatarsal islands (`>= 10 px` and `!isThinLine`) inside `inAnatomicalEnvelope`.
- Updated Section 58 in `scripts/unit_tests.cjs` to assert `morphologicalCloseDisk`, `smoothClosedPolygon`, and `inAnatomicalEnvelope`.

#### 3. Verification
- **Test Battery**: `15/15` clinical scenarios, `149/149` unit tests, `25/25` E2E checks, `tsc -b && vite build`, and `npx cap sync` passed cleanly.

---

### [v1.0.124] — 2026-12-14
#### Original-Sheet Physical Scale Calibration (`originalSheetHeightPx`) & Heel Line Guard (`imageProcessingService.ts`, `PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`)

#### 1. Clinical & Operational Problem Statement
- When `Impression` auto-crop shortened the image height before `3 Process`, `mmPerPixel` was computed from the cropped height (`297 / croppedHeight`) instead of the original full-sheet height (`297 / originalSheetHeightPx`), causing measurement drift between cropped and full-sheet views.
- Added a minimum-span guard (`>= 8 px`) before drawing `heelP1`–`heelP2` and `HW` tag on partial forefoot-only scans.

#### 2. End-to-End Architectural Solution
- Stored `originalHeightPx` on `FootCaptureData` in `PodoLoadCapture.tsx`, passed `originalSheetHeightPx` from `PodoLoadProcess.tsx` into `processHarrisMatScan`, and locked `mmPerPixel` to `configuredPaperHeightMm / (originalSheetHeightPx * downscaleRatio)` in `imageProcessingService.ts`.

#### 3. Verification
- Verified with `npm test` (`15/15` validation scenarios + `149/149` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.123] — 2026-12-14
#### 2D Connected-Component Impression Auto-Cropper (`detectFootBoundsFromImageData`) (`impressionDetectionService.ts`, `imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- 1D row/column projection in `detectAndCropImpression` was fooled by 4–10 px vertical paper margin lines and scanner lid edges, causing `Impression` mode on `2 Capture` to return the full uncropped sheet instead of tightly cropping to the foot impression.

#### 2. End-to-End Architectural Solution
- Exported `detectFootBoundsFromImageData` from `src/services/imageProcessingService.ts` (reusing `separableMinFilter` + `paperCap` local lighting flattening and `segmentPlantarFootAndToes` 2D connected-component segmentation).
- Updated `detectAndCropImpression` in `src/services/impressionDetectionService.ts` to use `detectFootBoundsFromImageData`, ignoring vertical margin lines and border shadows while tightly cropping to the full foot (all 5 toes + disconnected cavus heel) at the exact configured `wMm / hMm` bed ratio.

#### 3. Verification
- Verified with `npm test` (`15/15` validation scenarios + `149/149` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.122] — 2026-12-14
#### Heel Width Line Overlay, Dimensions PDF Export, Process Viewport Height Parity & Local-Row Impression Crop (`imageProcessingService.ts`, `reportPdfService.ts`, `PodoLoadProcess.tsx`, `impressionDetectionService.ts`)

#### 1. End-to-End Fixes Implemented
1. **Heel Width Line & Tag in Processed Image (`imageProcessingService.ts`)**: Added flush transverse heel-width slice (`14%–22%` of foot length from `heelVertex`), drew `drawBlueSegment(heelP1, heelP2)`, and rendered `HW: ${heelWidthMm} mm` tag.
2. **Dimensions Report in PDF Export (`reportPdfService.ts`, `PodoLoadReport.tsx`)**: Added `appendDimensionsSummaryPage` (`includeDimensionsInPdf: true`) and `generateDimensionsReportPdf` so saving PDFs includes the Foot Dimensions Measurement Report page (and exports standalone 1-page Dimensions PDF when viewing the Dimensions tab).
3. **Process Window Height Match (`PodoLoadProcess.tsx`)**: Changed both Left and Right `.podoload-process-viewport-box` containers to `flex: 'none'` with identical `height: 'clamp(280px, calc(100vh - 330px), 410px)'` and matched card footer heights so both black viewports align pixel-for-pixel.
4. **Full Impression Crop & Uniform Bed Ratio (`impressionDetectionService.ts`, `PodoLoadCapture.tsx`)**: Replaced single global `bgLum` with per-row 85th-percentile local baseline (`rowBgLums`) and `8.5%` contrast delta (`min 16`) ignoring 6px scanner borders, and matched `preferredAspect` to the configured capture bed ratio (`wMm / hMm`).

#### 2. Verification
- Verified with `npm test` (`15/15` validation scenarios + `149/149` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.121] — 2026-12-08
#### 12-Point Clinical Capture, 3D Multi-View, White Report, Dimensions Report & Re-Process Fixes

#### 1. End-to-End Fixes Implemented
1. **Uniform Scanning Message (`PodoLoadCapture.tsx`)**: Set status message to `"Scan in progress"` on both Left and Right sides during acquisition.
2. **Last-Seen 3D Config + Left/Right/Bilateral 3D Report (`PodoLoad3DView.tsx`, `heatmap3DService.ts`, `PodoLoadReport.tsx`, `PodoLoadReportPages.tsx`, `reportPdfService.ts`)**: Propagates the user's last-seen 3D camera angle/height/wireframe/theme and renders **Left**, **Right**, and **Bilateral (Left & Right)** 3D views in Page 5 and PDF exports.
3. **Full Impression Crop & Uniform Ratio (`impressionDetectionService.ts`)**: Lowered row/col occupancy thresholds (`0.5%`), increased clinical padding (`3.5%`), and normalized both Left and Right crops onto a uniform `0.65` aspect-ratio bed.
4. **Stop Scanning Option (`PodoLoadCapture.tsx`, `hardwareScannerService.ts`)**: Added `AbortController` cancellation (`handleStopScanning`) and a `"Stop Scanning"` button on both Left and Right scanning overlays.
5. **Uniform Processed Window Ratio (`imageProcessingService.ts`)**: Normalized both Left and Right processed canvases to a uniform `0.80` (`4:5`) aspect ratio with centered framing.
6. **Heel Width in Report (`PodoLoadReportPages.tsx`, `reportPdfService.ts`)**: Added `HEEL WIDTH`, `FOOT LENGTH (HEIGHT)`, and `FOOT WIDTH` directly in the Page 1 summary strip and PDF metadata strip.
7. **Foot Outline First & Noise Exclusion (`imageProcessingService.ts`)**: Raised `cleanMaskBin` noise floor (`>= max(45, 0.8%)`) and rendered the traced foot outline (`tracedOutlines`) first before measurement lines.
8. **White Pressure Report Background (`PodoLoadReportPages.tsx`, `reportPdfService.ts`)**: Replaced `#0b1524` dark boxes on Report Pages 1 & 3 and PDF Page 1 with `#ffffff` white clinical backgrounds.
9. **Separate Foot Dimensions Report (`PodoLoadReport.tsx`, `PodoLoadReportPages.tsx`)**: Added a dedicated `Dimensions Report (L/W/Heel)` view summarizing Foot Height (Length), Foot Width, Heel Width, Midfoot Width, and Symmetry Variance.
10. **Saved Report Overlays (`PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `src/types/index.ts`)**: Persisted annotated overlay URLs on `AnalysisCase` and added automatic `processHarrisMatScan` overlay reconstruction for previously saved cases.
11. **Re-Process Cache Invalidation (`PodoLoadProcess.tsx`, `PodoLoadApp.tsx`)**: Cleared stale heatmaps on foot updates and added `lastProcessedRawRef` raw-scan change detection so re-processing always renders fresh results.
12. **Page 4 Report Preview Width (`PodoLoadReportPages.tsx`, `podoload.css`)**: Tightened table cell sizing, narrowed diagram column (`136px`), and enabled `overflow-x: auto` on `.podoload-report-page-body` so rightmost columns are never clipped.

#### 2. Verification
- Verified with `npm test` (`15/15` validation scenarios + `149/149` unit tests including Section 68), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.120] — 2026-12-08
#### Remove Footer `Admin Portal` Link (`PodoLoadFooter.tsx`, `PodoLoadApp.tsx`)

#### 1. Clinical & Operational Problem Statement
- The persistent bottom status footer displayed an `Admin Portal` link button on technician and clinical screens, even though Admin / SuperAdmin access already has dedicated login credentials and keyboard shortcut (`Ctrl+Shift+A`) entry.

#### 2. End-to-End Architectural Solution
- Removed the `Admin Portal` button and `onOpenAdmin` prop from `PodoLoadFooter.tsx` and `PodoLoadApp.tsx`.

#### 3. Modified Artifacts & Verification
- `src/components/podoload/PodoLoadFooter.tsx`, `src/components/podoload/PodoLoadApp.tsx`, `scripts/unit_tests.cjs` (Section 67 assertion).
- Verified with `npm test` (`15/15` validation scenarios + `148/148` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.119] — 2026-12-08
#### Role & Settings-Gated Supabase / Database Diagnostics (`PodoLoadCloudRecords.tsx`, `PodoLoadSettings.tsx`, `PodoLoadApp.tsx`)

#### 1. Clinical & Operational Problem Statement
- On the `Cloud Records` page, the `SUPABASE MAILBOX` diagnostic card (exposing project endpoint URL, publishable key prefix, `station_activations` table status, `Remote Stations`, and `SQL Setup` modals) was visible to all users, including `technician` logins.

#### 2. End-to-End Architectural Solution
- **Configuration Toggle (`src/types/index.ts`, `PodoLoadSettings.tsx`)**: Added `cloud.showSupabaseDiagnostics?: boolean` (default `false`) under `Settings -> Cloud sync` (`Show Supabase & database diagnostics panel in Cloud Records (Admin / SuperAdmin only)`).
- **Strict Role + Setting Gate (`PodoLoadApp.tsx`, `PodoLoadCloudRecords.tsx`)**: Passed `currentUserRole={currentUser.role}` and `showSupabaseDiagnostics={Boolean(systemSettings?.cloud?.showSupabaseDiagnostics)}` to `PodoLoadCloudRecords`, gating the `SUPABASE MAILBOX` card, `showStationsModal`, and `showSqlModal` behind `canViewSupabaseDetails = (currentUserRole === 'admin' || currentUserRole === 'superadmin') && Boolean(showSupabaseDiagnostics)`. Technicians see only the standard sync queue status with zero Supabase or database table details.

#### 3. Modified Artifacts & Verification
- `src/types/index.ts`, `src/components/podoload/PodoLoadSettings.tsx`, `src/components/podoload/PodoLoadApp.tsx`, `src/components/podoload/PodoLoadCloudRecords.tsx`.
- `scripts/unit_tests.cjs`: Added Section 67 verifying role & Settings gating.
- Verified with `npm test` (`15/15` validation scenarios + `148/148` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.118] — 2026-12-08
#### Capture Auto-Cropper Cavus Heel & Disconnected Toe Preservation (`impressionDetectionService.ts`)

#### 1. Clinical & Operational Problem Statement
- In `2 Capture` (`Impression` auto-crop mode), `detectAndCropImpression` used `findLongestActiveSpan(..., maxGap = 16)` and returned ONLY `spans[0]` (the single longest contiguous vertical/horizontal block). On high-arch (cavus) footprints where the midfoot gap is `80–150 px`, `ySpan` cropped off the entire disconnected heel before `3 Process` even ran, and `xSpan` could crop off splayed/disconnected toes.

#### 2. End-to-End Architectural Solution
- **Merged Anatomical Foot Span (`findMergedFootSpan`)** in `src/services/impressionDetectionService.ts`:
  - Merges all valid anatomical vertical blocks (`>= max(20, 3% of h)`) within `-45%` above and `+55%` below the primary span, preserving both the forefoot+toes and the disconnected cavus heel in the cropped `Impression`.
  - Uses a wider horizontal gap tolerance (`max(24, 6% of w)`) and `±25%` horizontal merge corridor so splayed Hallux or fifth-toe impressions are never clipped.

#### 3. Modified Artifacts & Verification
- `src/services/impressionDetectionService.ts`: Replaced `findLongestActiveSpan` with `findMergedFootSpan`.
- `scripts/unit_tests.cjs`: Added Section 58 assertion for `findMergedFootSpan`.
- Verified with `npm test` (`15/15` validation scenarios + `147/147` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.117] — 2026-12-08
#### Dilated Thin-Line Artifact Elimination & Uniform Bilateral Viewport Centering (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- Thin 1–2px horizontal paper/scanner edge lines at the top of a scan expanded to `9–12px` after `r=4` morphological dilation, bypassing the `compH <= 4` thin-line filter. This pulled `toeVertex` and the bounding box up to the top border, stretching the Length (`L`) line and shifting the foot downward relative to the opposite foot.
- Left and right processed canvases also rendered at inconsistent vertical fill and horizontal offsets inside the bilateral `3 Process` cards.

#### 2. End-to-End Architectural Solution
- **Dilated & Un-dilated Thin-Line Rejection**: Updated `segmentPlantarFootAndToes` Pass 2 to reject dilated linear artifacts (`compH <= 13` / `compW <= 13` with `>= 3.0×` aspect) and added `isThinLine` filtering (`(cW > 18 && cH <= 5) || (cH > 18 && cW <= 5)`) inside `cleanMaskBin`.
- **Clean-Foot Bounding Box & Uniform Bilateral Framing (`effMinX..effMaxY`)**: Computed the tight clean-foot bounding box exclusively from kept `cleanMaskBin` components and framed `croppedCanvas` (`padY = 8%`, `cropW = max(footBoxW + padY*2, round(cropH * 0.78))`) with horizontal centering so both Left and Right feet always render at identical vertical scale, level alignment, and centered position.

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Updated dilated thin-line filter, `isThinLine` / `effMinX..effMaxY` bounds, and uniform centered framing.
- `scripts/unit_tests.cjs`: Added Section 58 assertions for `isThinLine` and `effMinX`.
- Verified with `npm test` (`15/15` validation scenarios + `147/147` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.116] — 2026-12-08
#### Elongated Border-Artifact Rejection (`isEdgeStrip` Aspect Guard) (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- When a camera-captured scan included a partial table edge or adjacent-paper shadow strip touching the left or right border (`compW > 16px`, `compH < 85%` of image height), `isEdgeStrip` did not reject it if it fell inside `padX`.

#### 2. End-to-End Architectural Solution
- **Aspect-Ratio Border Guard (`imageProcessingService.ts`)**: Extended `isEdgeStrip` in both Pass 1 and Pass 2 of `segmentPlantarFootAndToes` to reject any border-touching strip whose along-edge span exceeds `3.5×` its thickness (`compH > compW * 3.5` on left/right edges, `compW > compH * 3.5` on top/bottom edges), ensuring table edges and border shadows are cleanly excluded while preserving compact cropped toes and disconnected cavus heels.

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Added `3.5×` aspect-ratio guard to `isEdgeStrip`.
- Verified with `npm test` (`15/15` validation scenarios + `147/147` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.115] — 2026-12-08
#### Local Paper-White Illumination Flattening (`separableMinFilter` + `paperCap`) (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- On camera-captured Harris Mat photos where the paper background is shaded (`darkNorm` ~ `0.30–0.45` due to a bright specular highlight setting `minDark ~ 0.01`), `flattenLighting` previously checked `if (darkNorm[i] < 0.20)` and skipped the entire paper background. As a result, a darker shadow/sliver along the right border bridged the Hallux to the right edge (`compH >= h * 0.85`), causing the edge-strip filter to reject the Hallux.

#### 2. End-to-End Architectural Solution
- **`O(w·h)` Sliding-Window Minimum Filter (`separableMinFilter`)**: Added a fast separable monotonic-deque min filter ignoring the 7px scanner-frame border.
- **Local Paper-White Baseline Subtraction (`paperCap`)**: When the 45th-percentile interior darkness (`p45`) exceeds `0.06`, `flattenLighting` blurs `darkNorm` (`σ = 2.5`), computes the local paper minimum (`r = max(20, 4% of min dim)`), caps it at `min(0.55, p45 + 0.08)`, smooths (`σ = 6.0`), and subtracts it from `darkNorm`. This normalizes uneven camera/scanner shadows across the paper to `< 0.08` while keeping the Hallux and plantar peaks cleanly separated from border shadows.

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Added `separableMinFilter` and local paper-white `flattenLighting`.
- `scripts/unit_tests.cjs`: Added Section 58 assertions for `separableMinFilter` and `paperCap`.
- Verified with `npm test` (`15/15` validation scenarios + `147/147` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.114] — 2026-12-08
#### Border-Touching Toe / Hallux Preservation & Grid-Line Safety (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- When a disconnected toe (such as the Hallux / big toe) was near the crop edge (`x <= 4`, `x >= w - 5`, `y <= 4`, `y >= h - 5`) or bridged by faint paper shadow to the border, `touchesBorder.has(root)` treated the entire toe component as a scanner frame line and deleted it.

#### 2. End-to-End Architectural Solution
- **Edge-Strip Discrimination (`isEdgeStrip`)**: Refined `touchesBorder` rejection in `segmentPlantarFootAndToes` to discard only thin scanner-frame strips (`<= 16px` thick along the border) or full-span border shadows (`>= 85%` width/height), preserving compact anatomical toes/pads inside `padX` / `padYTop` even when cropped tightly.
- **Coarse-Grid & Small-Toe Protection**: Raised the horizontal thin-line pre-filter run threshold from `15px` to `35px` so coarse Harris Mat toe grids are untouched, and lowered `cleanMaskBin` minimum component ratio from `2%` to `0.5%` (`min 25px`) so smaller or lighter toes are never dropped.

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Added `isEdgeStrip` border-toe preservation, `runLen >= 35` pre-filter guard, and `0.005` `cleanMaskBin` ratio.
- `scripts/unit_tests.cjs`: Added Section 58 assertion for `isEdgeStrip`.
- Verified with `npm test` (`15/15` validation scenarios + `147/147` unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (`25/25` checks).

---

### [v1.0.113] — 2026-12-08
#### High-Arch (Cavus) Disconnected Heel Preservation (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- On high-arch (cavus) footprints where the midfoot arch has zero contact (leaving a clean white gap between the forefoot and the heel), `removePaperNoise` selected the forefoot as `mainBodyRoot` and discarded every connected component inferior to `mainY1` (`if (cY0 > mainY1) return;`). As a result, only the upper forefoot+toes processed while the entire heel was dropped.

#### 2. End-to-End Architectural Solution
- **Two-Pass Anatomical Component Retention (`src/services/imageProcessingService.ts`)**:
  - **Pass 1 (`majorBlockMinArea` / `inCavusCorridorY`)**: Retains major plantar blocks (`area >= Math.max(100, Math.round(maxArea * 0.06))`) aligned within `padX` and within `padYBottomHeel` (`1.45 × mainH` below `mainY1`) or `padYTopForefoot` (`2.2 × mainH` above `mainY0`), preserving disconnected heels and forefeet in cavus/broken prints.
  - **Pass 2**: Retains toes and smaller plantar islands within the combined `(combinedY0, combinedY1)` foot envelope while continuing to filter border lines, linear scanner streaks, and dust specks.

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Replaced inferior-component rejection with two-pass `inCavusCorridorY` component retention.
- `scripts/unit_tests.cjs`: Added Section 58 assertions for `padYBottomHeel`, `majorBlockMinArea`, and `inCavusCorridorY`.
- Verified with `npm test` (15/15 validation scenarios + 147/147 unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (25/25 checks).

---

### [v1.0.112] — 2026-12-08
#### Connected-Component Speck Filtering & Upright-Clamped Longitudinal Axis Alignment (`imageProcessingService.ts`)

#### 1. Clinical & Operational Problem Statement
- In `3 Process` heatmap overlays, isolated 1–20px background scanner dust or ink specks outside the foot caused `toeVertex` or `heelVertex` to snap diagonally off the footprint.
- On wide or partial forefoot scans, unconstrained Principal Component Analysis (`computePCA`) rotated up to 45°–90°, flipping the blue Length (`L`) and Width (`W`) lines into a diagonal X or swapping `L` and `W` dimensions.

#### 2. End-to-End Architectural Solution
- **4-Connected Component Speck Filtering (`cleanMaskBin`)**: Added BFS connected-component area thresholding on `rawMaskBin` keeping only components with area `>= Math.max(25, Math.floor(largestCompLen * 0.02))`, eliminating background noise specks while preserving all five toes.
- **Upright-Clamped Longitudinal Axis (`clampUprightDir` / `maxSinTilt`)**: Clamped `heelAxisDir`, `footAxisDir`, and `upDir` within ±18° of vertical (`Math.sin(18°)` ≈ `0.309`), guaranteeing anatomical upright orientation and perpendicular transverse `ballP1`–`ballP2` ball-breadth slicing (expanded to `0.25..0.75` for wide/partial forefoot prints).

#### 3. Modified Artifacts & Verification
- `src/services/imageProcessingService.ts`: Added `cleanMaskBin` connected-component filtering, `clampUprightDir` (±18° vertical clamp), and expanded partial-forefoot transverse ball-breadth fallback.
- `scripts/unit_tests.cjs`: Added Section 58 assertions for `cleanMaskBin`, `maxSinTilt`, and `clampUprightDir`.
- Verified with `npm test` (15/15 validation scenarios + all unit tests), `npm run build`, and `node_modules/.bin/jiti scripts/e2e_functional_validation.ts` (25/25 checks).

---

### [v1.0.111] — 2026-12-08
#### Automated Supabase Free-Tier Keep-Alive GitHub Actions Workflow (`0 6 */3 * *`)

#### 1. Clinical & Operational Problem Statement
- **7-Day Free-Tier Auto-Pause Warning (`yqfbhxtvrpfyzygzuqts.supabase.co`)**: Supabase Free Tier schedules projects for automatic pausing after 7 consecutive days without database API activity.

#### 2. End-to-End Architectural Solution
1. **Scheduled Keep-Alive Workflow (`.github/workflows/supabase-keepalive.yml`)**: Added a GitHub Actions workflow running every 3 days (`cron: '0 6 */3 * *'`) plus `workflow_dispatch` that sends lightweight `GET` queries to `/rest/v1/station_activations?select=device_fingerprint&limit=1` and `/rest/v1/clinical_reports?select=id&limit=1` so the Supabase project stays active continuously.

#### 3. Verification & Test Battery
- Added Section 66 in `scripts/unit_tests.cjs` verifying `.github/workflows/supabase-keepalive.yml`.
- **147/147** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.110] — 2026-12-02
#### Settings Role Gate: Administrator Login Required for Any Settings Changes

#### 1. Clinical & Operational Problem Statement
- **Unrestricted Settings Access (`PodoLoadApp.tsx`)**: Technicians (`currentUser.role === 'technician'`) could navigate to `settings` (e.g., via `Configure in Settings` on the Report screen) and view or modify global clinical device settings, calibration parameters, and `Purge all stale data`.

#### 2. End-to-End Architectural Solution
1. **Admin-Only Settings Guard (`PodoLoadApp.tsx`)**: Restricted `currentSection === 'settings'` strictly to `currentUser.role === 'admin' || currentUser.role === 'superadmin'`. When a technician opens Settings, the view displays an **`Administrator Login Required`** card with direct **`Admin Login`** (`setIsRoleModalOpen(true)`) and **`Return to Registration`** actions.

#### 3. Verification & Test Battery
- Added Section 65 in `scripts/unit_tests.cjs` verifying the Settings role guard and `Administrator Login Required` prompt.
- **146/146** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.109] — 2026-12-02
#### Default Top-Down 3D Surface View (`yaw: 0.0, pitch: 1.48`) & Optimal Viewport Framing

#### 1. Clinical & Operational Problem Statement
- **Initial 3D Camera Angle (`PodoLoad3DView.tsx`, `heatmap3DService.ts`)**: Interactive 3D View and Report 3D snapshots opened at an oblique isometric angle (`yaw: -0.55, pitch: 0.78`) and distant zoom (`2.15 * height`), whereas the `Top-Down` view (`yaw: 0.0, pitch: 1.48`) gives clinicians clear, unobstructed visibility of the entire bilateral plantar surface.

#### 2. End-to-End Architectural Solution
1. **Default Top-Down Camera (`PodoLoad3DView.tsx`, `heatmap3DService.ts`)**: Set `HOME_CAM` (`yaw: 0.0, pitch: 1.48`) and `render3DSnapshotDataUrl` defaults (`yaw: 0.0, pitch: 1.48`) so both interactive 3D View (initial load + `Reset view`) and optional 3D report snapshots open in Top-Down view.
2. **Closer Optimal Framing (`PodoLoad3DView.tsx`)**: Tightened camera distance to `1.72 * height` (bilateral) and `1.55 * height` (single foot) so the feet fill the 3D viewport clearly without clipping.

#### 3. Verification & Test Battery
- Updated Section 60 in `scripts/unit_tests.cjs` to assert `HOME_CAM = { yaw: 0.0, pitch: 1.48, dist: 380 }` and `options.yaw ?? 0.0`.
- **145/145** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.108] — 2026-12-02
#### Real-Time Physical Printer/Scanner Connectivity Detection (Eliminating False "Connected" Status from Installed Drivers)

#### 1. Clinical & Operational Problem Statement
- **False "Connected" Status (`electron/main.cjs`, `hardwareScannerService.ts`, `PodoLoadApp.tsx`, `PodoLoadCapture.tsx`)**: The status bar and capture screen showed a green `Connected` badge whenever a printer driver or saved workstation preset existed, even when the physical printer/scanner was unplugged, powered off, or offline (`WorkOffline = true` / `PrinterStatus = 7`). Enumeration also ran only once on mount without real-time polling.

#### 2. End-to-End Architectural Solution
1. **OS-Level Physical Presence Verification (`electron/main.cjs`)**:
   - Windows `Win32_Printer`: Filters out virtual printers (`Microsoft Print to PDF`, `XPS`, `OneNote`, `Fax`) and sets `connected = false, status = "Offline"` whenever `WorkOffline` is true or `PrinterStatus === 7`.
   - Windows `Win32_PnPEntity`: Requires `Present -eq $true -and Status -eq 'OK'`.
   - macOS `SPPrintersDataType`: Marks `offline`/`stopped` printers as `connected: false, status: 'Offline'`.
2. **Saved Presets Marked Offline Until Live-Confirmed (`hardwareScannerService.ts`)**: Added `isPhysicalOnline?: boolean` to `DiscoveredScanner`; saved/configured presets (`getDefaultPrinterScanner()`) always report `status: 'Offline', isPhysicalOnline: false` unless confirmed online by Electron WIA/CUPS, WebUSB, or dedicated UVC hardware.
3. **Real-Time 5s Polling & Truthful Badges (`PodoLoadApp.tsx`, `PodoLoadCapture.tsx`)**: Added 5-second `scannerPollTimer` + `focus` and `devicechange` listeners, and switched footer `scannerConnected` and capture `isScannerAttached` to `some((s) => s.isPhysicalOnline === true)`.

#### 3. Verification & Test Battery
- Added Section 64 in `scripts/unit_tests.cjs` verifying `WorkOffline`, `isPhysicalOnline`, `scannerPollTimer`, and `some((s) => s.isPhysicalOnline === true)`.
- **145/145** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.107] — 2026-12-02
#### Independent `Length & Width` and `High Pressure` Overlay Toggles Synced Across Process & Report (UI, Print & PDF)

#### 1. Clinical & Operational Problem Statement
- **Coupled & Local-Only Overlay Toggle (`PodoLoadProcess.tsx`, `PodoLoadReport.tsx`)**: A single `Lines & Peak ON/OFF` button toggled both Length/Width lines and the `HIGH IMPRESSION` peak highlight together and only affected the Step 3 Process preview, without allowing independent selection or propagating those choices into the Report, Print, or PDF export.

#### 2. End-to-End Architectural Solution
1. **Pre-Rendered Overlay Variants (`imageProcessingService.ts`)**: Added `renderOverlayVariant(drawLines, drawPeak)` to generate `annotatedDataUrl` (both), `annotatedLinesOnlyDataUrl` (Length & Width only), and `annotatedPeakOnlyDataUrl` (High Pressure highlight only) alongside the clean `processedDataUrl`.
2. **Independent Toggles Synced to Report/Print/PDF (`PodoLoadApp.tsx`, `PodoLoadProcess.tsx`, `PodoLoadReport.tsx`)**:
   - Added `includeLengthWidthInReport` and `includePeakHighlightInReport` in `PodoLoadApp.tsx`.
   - Replaced the single toggle on Step 3 (`PodoLoadProcess`) with independent `✓ Length & Width` and `✓ High Pressure` buttons.
   - Added synced `Include Length & Width lines` and `Include High Pressure highlight` checkboxes in `PodoLoadReport` (`OUTPUT & ARCHIVE`) and resolved `leftHeatmap` / `rightHeatmap` via `resolveOverlayHeatmap(...)` for Report preview, `window.print()`, and PDF generation.

#### 3. Verification & Test Battery
- Updated Section 58 in `scripts/unit_tests.cjs` to verify `annotatedLinesOnlyDataUrl`, `annotatedPeakOnlyDataUrl`, `showLengthWidth`, `showPeakHighlight`, `Include Length & Width lines`, and `Include High Pressure highlight`.
- **144/144** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.106] — 2026-12-02
#### Manual Doctor Comments Editing, Explicit `Save Comments` Persistence & Saved-Only Report/PDF Printing

#### 1. Clinical & Operational Problem Statement
- **Unsaved/Unpropagated Doctor Comments (`PodoLoadReport.tsx`)**: Manual edits in the `DOCTOR COMMENTS` textarea lacked an explicit `Save Comments` action, `useEffect` could overwrite edits when `initialAutoComments` re-evaluated, `handleDownloadPdf()` omitted edited `signOff.comments`, and report preview/print rendered live unsaved draft text instead of strictly saved comments.

#### 2. End-to-End Architectural Solution
1. **Explicit `Save Comments` Workflow (`PodoLoadReport.tsx`)**: Added `savedComments`, `isManualCommentMode`, `isCommentsDirty`, and `handleSaveComments()` with a dedicated `Save Comments` button and status badge (`Auto-generated` / `Unsaved edit` / `Saved`).
2. **Print & Export Saved Data Only (`PodoLoadReport.tsx`)**: Bound `<PodoLoadReportPages comments={deduplicateSentences(savedComments)} />`, `handleDownloadPdf()` (`savedSignOff.comments`), and `handleShareReport()` strictly to `savedComments`, with a subtle reminder when unsaved edits exist.

#### 3. Verification & Test Battery
- Added Section 63 in `scripts/unit_tests.cjs` verifying `savedComments`, `handleSaveComments`, `Save Comments`, and saved-only report/PDF propagation.
- **144/144** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.105] — 2026-12-01
#### Clean Minimal Overlay (Only Max Height, Max Width & Peak Drop) with Flush Active-Pixel Endpoints

#### 1. Clinical & Operational Problem Statement
- **Visual Clutter & Dilated Endpoint Overhang (`imageProcessingService.ts`, `PodoLoadProcess.tsx`)**: Drawing the morphologically closed red outline, full-length green axis, and heel-width segment cluttered the processed heatmap, and intersecting `ballP1`–`ballP2` against the dilated `maskBin` outline caused the width line to extend past the actual colored foot pixels into white background space.

#### 2. End-to-End Architectural Solution
1. **Flush Active-Pixel Endpoints (`imageProcessingService.ts`)**: Collected `flushPts` directly from `rawMaskBin` (actual colored plantar pixels without dilation padding) to anchor `heelVertex`, `toeVertex`, and `ballP1`–`ballP2` (`52%–72%` transverse slices) flush against the true foot boundaries.
2. **Minimal Clean Overlay (`imageProcessingService.ts`, `PodoLoadProcess.tsx`)**: Removed the boxy red outline, green axis line, and extra heel-width segment from `annCanvas`, rendering only the single Maximum Height (`L:`) line, single Maximum Width (`W:`) line, and `HIGH IMPRESSION` peak drop callout, and updated the legend text to `Blue: Max Height & Width · Yellow: Max Peak Drop`.

#### 3. Verification & Test Battery
- Updated Section 58 in `scripts/unit_tests.cjs` to verify `flushPts` and removal of `drawBlueSegment(heelP1, heelP2)`.
- **143/143** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.104] — 2026-12-01
#### 3D Report Option Disabled by Default, Duplicate Sidebar Removed, High-Density Peak Boost & Dark-Mode Cased Lines

#### 1. Clinical & Operational Problem Statement
- **3D Report Default & Duplicate Sidebar Menu (`PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `PodoLoadSidebar.tsx`)**: `Include 3D image in Print / PDF` defaulted to `true`, and `3D Image View` remained duplicated in the left sidebar even after moving it into Step 4 of the top stepper.
- **High-Density Visibility & Line Contrast (`imageProcessingService.ts`)**: Outlier dark ink pixels at the 98th percentile compressed `C5`/`C6` red peak regions, and uncased thin lines lacked contrast across mixed light/dark heatmap backgrounds.

#### 2. End-to-End Architectural Solution
1. **3D Report Default Off & Sidebar Cleanup (`PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `PodoLoadSidebar.tsx`)**: Set `include3dInPrint` / `localInclude3d` default to `false` and removed the duplicate `3D Image View` item from `PodoLoadSidebar`.
2. **High-Density Peak Calibration & Dark-Mode Cased Geometry Lines (`imageProcessingService.ts`)**:
   - Adjusted normalization upper bound to the 94th percentile (`validValues.length * 0.94`) with `Math.pow(scaled, 0.72) * sensitivity` so high-density plantar pressure zones display clearly.
   - Validated `toeVertex` via maximum upward projection (`maxToeProj`) along `-heelAxisDir` from `heelVertex` and `ballP1`–`ballP2` across `52%–72%` transverse slices.
   - Rendered all measurement lines (red outline, green axis, cyan-blue `#38bdf8` length/width lines, and endpoint dots) with a dark-mode contrast casing (`rgba(2, 6, 23, 0.92)`).

#### 3. Verification & Test Battery
- Updated Sections 53 and 58 in `scripts/unit_tests.cjs`.
- **143/143** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.103] — 2026-12-01
#### 6-Step Examination Workflow Stepper (`3 Process` → `4 3D View` → `5 Results` → `6 Report`)

#### 1. Clinical & Operational Problem Statement
- **3D View Placement in Stepper (`PodoLoadHeader.tsx`, `PodoLoadApp.tsx`)**: `3D Image View` was only accessible from the left sidebar (`view3d`) while the top progress stepper jumped straight from `3 Process` to `4 Results` and `5 Report`, omitting `3D View` from the guided step-by-step clinical examination flow.

#### 2. End-to-End Architectural Solution
1. **6-Step Top Stepper (`PodoLoadHeader.tsx`)**: Expanded `currentStep` and `onStepChange` to `1 | 2 | 3 | 4 | 5 | 6` (`1 Registration`, `2 Capture`, `3 Process`, `4 3D View`, `5 Results`, `6 Report`) and added `'view3d'` to `isExamFlow` so the stepper remains visible on Step 4.
2. **Adjusted Screen Transitions (`PodoLoadApp.tsx`, `PodoLoadProcess.tsx`, `PodoLoadResults.tsx`, `PodoLoadRegistration.tsx`, `PodoLoadPatientSearch.tsx`, `PodoLoadAdmin.tsx`, `PodoLoadDatabaseViewer.tsx`)**:
   - `3 Process` → `Next: 3D view` (`handleStepClick(4)`).
   - `4 3D View` → `Back` (`3`), `Next: view results` (`5`), `Generate Report` (`6`).
   - `5 Results` → `Back to 3D view` (`4`), `Next: generate report` (`6`).
   - `6 Report` → `Back to results` (`5`), and `commitDraftExamToDatabase()` commits staged drafts at Step `6`.
   - Updated all `Open Report` (`6`) and `View Results` (`5`) callbacks across Registration, Patient Search, Admin, and Database Viewer.

#### 3. Verification & Test Battery
- Added Section 62 in `scripts/unit_tests.cjs` verifying the 6-step workflow (`4 3D View`, `5 Results`, `6 Report`, `'view3d'`, `Next: 3D view`, `Back to 3D view`).
- **143/143** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean `tsc -b && vite build`, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.102] — 2026-12-01
#### Cancel Examination Routes to Registration Menu & Button Labels Standardized (`Exam` → `Examination`)

#### 1. Clinical & Operational Problem Statement
- **Cancel Navigation (`PodoLoadApp.tsx`)**: Canceling an active examination routed technicians to `patient_search` instead of returning directly to the `registration` menu.
- **Button Terminology (`PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`, `PodoLoadResults.tsx`, `PodoLoadReport.tsx`, `PodoLoad3DView.tsx`, `PodoLoadPatientSearch.tsx`)**: Action buttons used abbreviated `Exam` wording (`Cancel Exam`, `Finish exam`, `Start new exam`) instead of `Examination`.

#### 2. End-to-End Architectural Solution
1. **Registration Redirect on Cancel (`PodoLoadApp.tsx`)**: Updated `handleCancelExamToHome` so technicians return directly to `setCurrentSection('registration')`, and updated `ConfirmDiscardModal` copy to reflect returning to the Registration menu.
2. **Standardized `Examination` Labels**: Renamed `Cancel Exam` → `Cancel Examination` across Capture, Process, 3D View, Results, and Report; renamed `Finish exam` → `Finish examination` on Report; renamed `Start new exam` → `Start new examination` in Patient Search.

#### 3. Verification & Test Battery
- Updated Section 54 in `scripts/unit_tests.cjs` to assert `Cancel Examination`, `Finish examination`, and `setCurrentSection('registration')`.
- **142/142** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean Vite build, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.101] — 2026-12-01
#### Toe-Sulcus Unified Foot Envelope, Anatomical 52%–72% Ball Width Slice & Non-Overlapping Peak Callout

#### 1. Clinical & Operational Problem Statement
- **Separated Toe Sulcus & Upper-Toe Width Placement (`imageProcessingService.ts`)**: When the metatarsal-to-toe sulcus exceeded `0.045 * min(w, h)` pixels, toes remained partially disconnected from the main contour and the transverse width slice (`50%–82%`) could land in the toe web space (`>73%`) instead of across the widest metatarsal/ball zone.
- **Label Overlap (`imageProcessingService.ts`)**: On left feet with a forefoot peak, the yellow `HIGH IMPRESSION` callout badge could overlap the blue `W:` width badge.

#### 2. End-to-End Architectural Solution
1. **Unified Outer Envelope (`imageProcessingService.ts`)**: Increased `morphologicalClose` radius to `Math.max(10, Math.round(Math.min(width, height) * 0.085))` on `smoothed[i] >= 0.04` active pixels and rendered the single unified `mainOutline` outer boundary (no fragmented interior toe loops).
2. **Anatomical Ball Width Zone (`imageProcessingService.ts`)**: Restricted transverse ball-width slicing (`footPerpDir`) strictly to `t = 0.52 .. 0.72` of foot length from `heelVertex` so the blue width segment always crosses the widest metatarsal ball.
3. **Non-Overlapping Peak Badge (`imageProcessingService.ts`)**: Automatically offsets `elbowY` away from `wTagY` when `Math.abs(elbowY - wTagY) < 22` so `HIGH IMPRESSION` and `W:` tags never collide.

#### 3. Verification & Test Battery
- Updated Section 58 in `scripts/unit_tests.cjs` to assert `for (let t = 0.52; t <= 0.72; t += 0.015)`.
- **142/142** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean Vite build, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.100] — 2026-12-01
#### Zero Stale Capture & Process State Across Patient Registration, Deletion & Switching

#### 1. Clinical & Operational Problem Statement
- **Stale Foot Scans Carried Into New Registration (`PodoLoadApp.tsx`)**: When a user deleted a patient, clicked "+ New patient", switched patients, or initiated a new registration (`handleSavePatient`), `leftFoot`, `rightFoot`, `leftHeatmapUrl`, `rightHeatmapUrl`, `leftAnalysis`, `rightAnalysis`, `selectedCaseId`, `activeLoadedCase`, and `draftCase` could remain populated in React state, causing old scans to appear on Step 2 (Capture) and Step 3 (Process) for the newly registered patient.

#### 2. End-to-End Architectural Solution
1. **Centralized `clearActiveExamState()` Helper (`PodoLoadApp.tsx`)**: Unified resetting of `draftCase`, `selectedCaseId`, `activeLoadedCase`, `leftFoot`, `rightFoot`, `leftHeatmapUrl`, `rightHeatmapUrl`, `leftAnalysis`, and `rightAnalysis`.
2. **Enforced State Purge on All Transitions (`PodoLoadApp.tsx`)**:
   - `handleSavePatient`: Calls `clearActiveExamState()` whenever registering a new patient ID (`previousPatientId !== fullPatient.id`) or if `activeLoadedCase` belongs to another patient.
   - `onAddNewPatient` & `onDeletePatient`: Clears all active exam scans/heatmaps/analyses immediately when adding a new patient or deleting the active/draft patient.
   - `onSelectPatient` (Registration, Patient Search, Database Viewer): Clears prior exam scans/heatmaps/analyses whenever switching to a different patient.

#### 3. Verification & Test Battery
- Added Section 61 in `scripts/unit_tests.cjs` verifying `clearActiveExamState` and cleanup across `handleSavePatient`, `onDeletePatient`, `onAddNewPatient`, and `onSelectPatient`.
- **142/142** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean Vite build, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.99] — 2026-12-01
#### Full-Box Report Diagram Fit, Uniform Page 4 Diagram Sizing & Smooth Plinth-Beveled 3D Surface Framing

#### 1. Clinical & Operational Problem Statement
- **Page 2 `B FOOT DIAGRAM` Gap (`PodoLoadReportPages.tsx`)**: The inner diagram container was pinned to `height: 215px` / `maxHeight: 210px` inside a full-height stretched card, leaving large empty whitespace above and below the foot diagram.
- **Page 4 `Length` vs `Width` Diagram Size Mismatch (`PodoLoadReportPages.tsx`)**: `Length` used `alignItems: 'center'` + `maxHeight: '285px'` while `Width` used `alignItems: 'stretch'` + `maxHeight: '190px'`, causing the two reference diagrams to render at noticeably different sizes.
- **Page 5 & Interactive 3D Surface Clipping & Jagged Edges (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**: Sharp mask-boundary height jumps created stair-stepped vertical stripes on side walls, single-directional lighting flattened contrast at side angles, and `dist = maxDim * 1.55` clipped the right foot at the right edge of the 3D snapshot card.

#### 2. End-to-End Architectural Solution
1. **Report Diagram Box Fit & Uniformity (`PodoLoadReportPages.tsx`)**: Converted Page 2 `B FOOT DIAGRAM` inner image wrapper to `flex: 1; minHeight: 260px` (`width: 100%; height: 100%; objectFit: contain`) so it fills the stretched card, and standardized both Page 4 `Length` and `Width` reference containers to identical `alignItems: 'stretch'` + `210px` height frames.
2. **Smooth 3D Surface & Bounding-Sphere Framing (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**: Added 2-pass 3×3 weighted interior smoothing + 2-ring boundary bevel taper (`ring1: 0.22`, `ring2: 0.62`), blended neutral-slate plinth side walls, added 3-point studio lighting (`HemisphereLight` + key/fill/rim `DirectionalLight`) with `roughness: 0.45, metalness: 0.05`, and computed snapshot camera distance from the 3D bounding-sphere radius against `min(fovY, fovX)` (`(radius / Math.sin(minFov / 2)) * 1.14`) so no angle clips.

#### 3. Verification & Test Battery
- Updated Section 60 in `scripts/unit_tests.cjs` to assert boundary bevel taper (`ring1`/`ring2`) and bounding-sphere camera fit (`radius / Math.sin(minFov / 2)`).
- **141/141** unit tests, **15/15** clinical scenarios, **25/25** E2E runtime checks, clean Vite build, and `npx cap sync` (Android & iOS) passed.

---

### [v1.0.98] — 2026-12-01
#### Unified Plantar Silhouette Outline (`morphologicalClose`) & True Transverse Forefoot/Ball Width Slicing

#### 1. Clinical & Operational Problem Statement
- **Separated Toe Island Outline Failure (`imageProcessingService.ts`)**: When a plantar footprint had separated toes (for example, an isolated 5th toe island on the left foot), `traceAllOutlines(maskBin, width, height)` produced disconnected contours and `mainOutline` could select only one small toe contour (e.g., `L: 46 mm`) or exclude lateral toes from the red boundary and length measurement.
- **Diagonal Toe-Margin Width Line (`imageProcessingService.ts`)**: `ballP1` and `ballP2` previously picked global min and max perpendicular projections across the entire outline at different longitudinal heights, producing a diagonal blue width line across the toe bases rather than a clean transverse cross-section across the widest metatarsal/ball zone.

#### 2. End-to-End Architectural Solution
1. **Morphological Silhouette Unification (`imageProcessingService.ts`)**: Built `rawMaskBin` from active plantar pixels (`mask[i] > 0.5 && smoothed[i] >= 0.05`) and applied `morphologicalClose(rawMaskBin, width, height, Math.max(6, Math.round(Math.min(width, height) * 0.045)))` prior to `traceAllOutlines` so separated toes bridge cleanly into one unified foot silhouette; also aggregated all significant outline polygons (`silhouettePts`) for `outlineMinY`, `outlineMaxY`, `toeVertex`, and `footAxisPca`, and stroked all significant polygons (`poly.length >= 15`) on `annCanvas`.
2. **Transverse Forefoot/Ball Width Slicing (`imageProcessingService.ts`)**: Replaced global extrema with longitudinal transverse slicing perpendicular to `footAxisDir` (`footPerpDir`) across `50%–82%` of foot length from `heelVertex`, selecting the cross-section with maximum `findPolygonIntersections(mainOutline, sliceOrigin, footPerpDir)` span.

#### 3. Verification & Test Battery
- Extended Section 58 of `scripts/unit_tests.cjs` to verify `morphologicalClose(rawMaskBin`, `silhouettePts`, and transverse slicing `for (let t = 0.50; t <= 0.82; t += 0.015)`.
- **141/141** unit tests, **15/15** clinical validation scenarios, and **25/25** E2E runtime checks passed (`0` failures); Vite production build and `npx cap sync` (Android & iOS) succeeded.

---

### [v1.0.97] — 2026-12-01
#### Sheet Calibration Accuracy (`mmPerPixel`), Smooth Toe-Preserving 3D Surface & Report Diagram Box Fit

#### 1. Clinical & Operational Problem Statement
- **Scale Calibration (`imageProcessingService.ts`)**: Images with `origHeight < 2400` whose aspect ratio fell outside `1.25–2.25` fell back to `(25.4 / 300)` DPI scaling, causing imported/cropped scans to report ~1/3 scale (`95 mm` length, `34 mm` width).
- **3D Surface Reconstruction (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**: 5×5 erosion clipped thin toes on transparent-background heatmaps, fixed `sigma = 3.0` produced stepped quantization cliffs, and `pitch = 0.52` showed too flat a side view.
- **Report Diagram Sizing (`PodoLoadReportPages.tsx`)**: Page 4 Length/Width diagram images (`maxHeight: 175px / 115px`) and Page 2 Diagram (`165px`) rendered small inside taller `100%`-height boxes.

#### 2. Why the Change Was Suggested
- **Accurate Real-World Scaling**: All non-flatbed-height (`origHeight < 2400`) scans must calibrate cleanly to `configuredPaperHeightMm / height`.
- **Smooth Complete 3D Relief & Crisp Report Diagrams**: Preserving toes, increasing Gaussian smoothing, tilting to a 45° top-isometric view, and fitting diagram images to their containers ensures clinical clarity.

#### 3. Technical Root Cause Analysis
- `imageProcessingService.ts` gated `configuredPaperHeightMm / height` behind `aspectRatio > 1.25 && aspectRatio < 2.25`.
- `heatmap3DService.ts` eroded alpha-masked heatmaps and used fixed `sigma = 3.0` + `pitch = 0.52`.
- `PodoLoadReportPages.tsx` constrained diagram `<img>` heights well below container height.

#### 4. End-to-End Architectural Solution
1. **Universal Non-Flatbed Sheet Calibration (`src/services/imageProcessingService.ts`)**:
   - Applied `mmPerPixel = configuredPaperHeightMm / height` whenever `origHeight < 2400`.
2. **Smooth, Complete 3D Surface (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**:
   - Disabled erosion when `hasAlphaBg` is true, scaled `sigma = Math.max(4.0, Math.min(w, h) * 0.022)`, set `baseHeight = 2`, `heightScale = 46`, and updated `yaw = -0.55`, `pitch = 0.78`.
3. **Full-Fit Report Diagrams (`PodoLoadReportPages.tsx`)**:
   - Expanded Page 2 (`215px`) and Page 4 (`285px` Length / `190px` Width) diagram images with `width: '100%', height: '100%', objectFit: 'contain'`.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/imageProcessingService.ts` — Fixed `origHeight < 2400` sheet `mmPerPixel` calibration.
- `src/services/heatmap3DService.ts` & `src/components/podoload/PodoLoad3DView.tsx` — Toe-preserving alpha mask, adaptive `sigma`, and `yaw = -0.55, pitch = 0.78` framing.
- `src/components/podoload/PodoLoadReportPages.tsx` — Full-fit diagram box sizing on Pages 2 and 4.
- `scripts/unit_tests.cjs` — Aligned Sections 51 and 60 with `origHeight < 2400` and updated 3D framing.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `141 / 141` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **E2E Runtime Suite**: `25 / 25` runtime checks passed (`e2e_functional_validation.ts`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Accuracy & Presentation**: Imported/scanned sheets report true physical mm dimensions, 3D surfaces show smooth complete toes and peaks, and all report diagram boxes fit cleanly.

---

### [v1.0.96] — 2026-12-01
#### Axis-Projected Widest Ball Width, Highest-Toe Length & "HIGH IMPRESSION" Line-Drop Highlight

#### 1. Clinical & Operational Problem Statement
- `imageProcessingService.ts` previously computed `ballBreadthSegment` using raw horizontal `pt.x - axisMean.x` within a fixed `55%–82%` Y band rather than projecting perpendicular to the **foot principal axis** (`footPerpDir`) across the widest foot margins, and labeled the peak callout `MAX` instead of `HIGH IMPRESSION`.

#### 2. Why the Change Was Suggested
- **True Podo I Mat Axis-Projected Width & Highest-Toe Length**: Length must always connect the heel vertex to whichever toe tip is highest/farthest (`toeVertex`), and width must always connect the leftmost and rightmost outline vertices perpendicular to the foot's principal axis (`footPerpDir`) where the foot is widest.
- **Explicit High Impression Line Drop**: Clinicians reviewing processed scans need a clear leader drop line from the highest-pressure pixel to a `HIGH IMPRESSION (C<n> · <pct>%)` callout alongside inline `L: ... mm` and `W: ... mm` tags.

#### 3. Technical Root Cause Analysis
- `ballP1` / `ballP2` in `imageProcessingService.ts` used unrotated `pt.x` offsets instead of `(pt - axisMean) · footPerpDir`.

#### 4. End-to-End Architectural Solution
1. **Axis-Projected Widest Breadth (`src/services/imageProcessingService.ts`)**:
   - Computed `footAxisDir` via `computePCA(mainOutline)` and `footPerpDir = { x: -footAxisDir.y, y: footAxisDir.x }`, selecting `ballP1` and `ballP2` as the extreme minimum and maximum projections across `mainOutline`.
2. **Inline Dimension Tags & `HIGH IMPRESSION` Line Drop**:
   - Added inline `L: {footLengthMm} mm` and `W: {forefootWidthMm} mm` tags beside the blue measurement lines and updated the yellow peak target + leader drop-line callout to `HIGH IMPRESSION ({peakCat} · {pct}%)`.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/imageProcessingService.ts` — Axis-projected `footPerpDir` widest ball breadth, highest-toe length, inline `L:` / `W:` tags, and `HIGH IMPRESSION` line-drop callout.
- `scripts/unit_tests.cjs` — Updated Section 58 verifying `footPerpDir` and `HIGH IMPRESSION`.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `141 / 141` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **E2E Runtime Suite**: `25 / 25` runtime checks passed.
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Process & Results**: Tilted footprints now report exact axis-orthogonal ball width and display crystal-clear `L:`, `W:`, and `HIGH IMPRESSION` callouts.

---

### [v1.0.95] — 2026-12-01
#### Capture Card Vertical Alignment & Expanded Proportional Capture Bed Sizing

#### 1. Clinical & Operational Problem Statement
- When Left Foot was switched to `Import` mode while Right Foot was in `Scanner` mode, the scanner info strip only rendered on the `Scanner` card, pushing the Right Foot bed and `Scan Right Foot` button ~68px lower than the Left Foot card.
- Inside the viewport container (`380px`), the `150 × 297 mm` capture bed still appeared relatively narrow (`~180px` wide) with excess grey margin around it.

#### 2. Why the Change Was Suggested
- **Symmetrical Side-by-Side Alignment**: Both Left and Right capture beds and bottom action buttons must align cleanly on the same horizontal baseline regardless of which acquisition mode (`Scanner`, `Import`, `Camera`) is selected per foot.
- **Larger Dimension-Scaled Bed**: Expanding the viewport container and scaling dynamically by both `width >= height` and `height > width` makes the bed noticeably larger and immediately responsive to Settings changes.

#### 3. Technical Root Cause Analysis
- `.podoload-capture-grid` lacked `align-items: stretch`, `.podoload-foot-card` lacked `height: 100%`, and the mode-info strip had no `min-height` placeholder in `Import`/`Camera` mode.
- `.podoload-viewport-container` height (`380px`) constrained portrait sheet widths (`height * (150/297)`).

#### 4. End-to-End Architectural Solution
1. **Equal-Height Aligned Cards (`podoload.css`, `PodoLoadCapture.tsx`)**:
   - Set `.podoload-capture-grid { align-items: stretch; }` and `.podoload-foot-card { height: 100%; }`, and rendered a consistent `minHeight: '64px'` mode-info strip on both cards across `Scanner`, `Import`, and `Camera` modes.
2. **Expanded Orientation-Aware Bed (`podoload.css`, `PodoLoadCapture.tsx`)**:
   - Expanded `.podoload-viewport-container` to `clamp(440px, 58vh, 640px)` and `.podoload-sheet-preview` to `96%` (`min-width: 180px`), dynamically switching `width: 96%` vs `height: 96%` with `aspectRatio: wMm / hMm` so portrait and landscape sheet dimensions fill the bed cleanly.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/podoload.css` — Stretch-aligned capture grid, `100%` card height, expanded viewport container, and `96%` sheet preview.
- `src/components/podoload/PodoLoadCapture.tsx` — Equal-height `minHeight: '64px'` mode-info strips and orientation-aware dynamic `aspectRatio` sizing.
- `scripts/unit_tests.cjs` — Updated Section 55 verifying stretch alignment, `64px` mode strips, and `96%` proportional bed sizing.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `141 / 141` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **E2E Runtime Suite**: `25 / 25` runtime checks passed.
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Capture UX**: Left and Right capture cards remain aligned across all mode combinations and screen resolutions.

---

### [v1.0.94] — 2026-11-30
#### Zero Synthetic Report Fallbacks (Genuine Captured Images & Metrics) & Centered 3D Foot Geometry

#### 1. Clinical & Operational Problem Statement
- `PodoLoadReport.tsx` and `PodoLoadApp.tsx` previously fell back to `generateSyntheticFootprintHeatmap()` and `generateSyntheticHarrisMatScan()` (and `254 / 95 / 66` sample measurements) when loading archived cases or when one side had not been scanned, displaying synthetic sample footprints instead of genuine captured scans.
- `heatmap3DService.ts` and `PodoLoad3DView.tsx` positioned the 3D foot geometry at `(W/2, H/2)` of the raw image canvas rather than the actual foot bounding-box center, and used aggressive `5x5` erosion (`radius = 2`) that could erode thin toe/arch pixels on cropped scans.

#### 2. Why the Change Was Suggested
- **100% Authentic Patient Data**: Reports and 3D views must strictly display the patient's actual captured and processed scan images and pixel-derived measurements—never synthetic placeholders or stale snapshots.
- **Accurate 3D Positioning**: Centering the 3D mesh on its actual bounding box and using an upright isometric camera (`yaw = -0.62`, `pitch = 0.52`) ensures the 3D foot renders crisply in the center of both the interactive 3D viewer and report snapshots.

#### 3. Technical Root Cause Analysis
- `PodoLoadApp.tsx` had a startup `sanitizedCases` repair loop and `handleSelectReport` fallback calling `generateSynthetic*` and overwriting measurements; `PodoLoadReport.tsx` also called `generateSynthetic*` when a side URL was missing.
- `buildThreeJSFootGeometry()` in `heatmap3DService.ts` did not translate the mesh by its bounding-box center `(-center.x, 0, -center.z)`.

#### 4. End-to-End Architectural Solution
1. **Eliminated Synthetic Fallbacks (`PodoLoadReport.tsx`, `PodoLoadApp.tsx`)**:
   - Removed all `generateSyntheticFootprintHeatmap` and `generateSyntheticHarrisMatScan` calls and `254/95/66` overrides from `PodoLoadApp` startup, `handleSelectReport`, and `PodoLoadReport`; cleared stale 3D snapshots when a side has no heatmap.
2. **Centered & Framed 3D Foot Mesh (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**:
   - Added bounding-box centering `geometry.translate(-center.x, 0, -center.z)`, adaptive mask erosion (`radius = Math.min(w, h) >= 260 ? 1 : 0`), bounding-box-fitted `dist`, and unified upright isometric camera (`yaw = -0.62, pitch = 0.52`) across `render3DSnapshotDataUrl` and `PodoLoad3DView`.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadReport.tsx` — Strict genuine-scan resolution and stale 3D snapshot clearing.
- `src/components/podoload/PodoLoadApp.tsx` — Removed startup/load synthetic overwrites so stored scans & metrics remain intact.
- `src/services/heatmap3DService.ts` — Adaptive erosion, mesh bounding-box centering, and upright isometric snapshot framing.
- `src/components/podoload/PodoLoad3DView.tsx` — Updated `HOME_CAM` to `{ yaw: -0.62, pitch: 0.52, dist: 380 }`.
- `scripts/unit_tests.cjs` — Added Section 60 verifying zero synthetic fallbacks and centered 3D geometry.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `141 / 141` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Reports, Print, PDF & 3D**: Every report and 3D view strictly reflects actual captured pixels and measurements.

---

### [v1.0.93] — 2026-11-30
#### Single-Line Cloud Archive Table & Search Bar Alignment

#### 1. Clinical & Operational Problem Statement
- On **Clinical records · Reports and cloud archive** (`PodoLoadCloudRecords.tsx`), the reports table inherited `.podoload-metrics-table` (`table-layout: fixed`), which forced equal column widths across all 8 columns (including the 28px checkbox column), causing `REPORT NO.` (`PPA-2026-6536`) and `DATE` (`30-11-2026`) to wrap across 2–3 lines per row.
- Additionally, the `SEARCH REPORTS` filter bar wrapped `Reset` onto a second row on standard viewports.

#### 2. Why the Change Was Suggested
- **Crisp One-Line Readability**: Each archived report row must display `REPORT NO.`, `PATIENT`, `ID`, `TECHNICIAN`, `DATE`, `CLOUD`, and `ACTIONS` cleanly on a single horizontal line without multi-line cell wrapping.

#### 3. Technical Root Cause Analysis
- `.podoload-metrics-table` in `podoload.css` set `table-layout: fixed`, squeezing text columns into equal fractions of the table width.

#### 4. End-to-End Architectural Solution
1. **Dedicated Single-Line Archive Table (`src/components/podoload/podoload.css`, `PodoLoadCloudRecords.tsx`)**:
   - Added `.podoload-archive-table` with `table-layout: auto;` and `white-space: nowrap;` on `th` and `td`, added an explicit `ACTIONS` column header, and tuned `.podoload-cloud-reports-grid` (`minmax(0, 1fr) 275px`).
2. **Compact Search Bar Alignment**:
   - Tightened `.podoload-search-reports-row` gaps and field widths (`112px`/`112px`/`105px`/`130px`) so all filter fields and `Search` / `Reset` buttons align on one horizontal row.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/podoload.css` — Added `.podoload-archive-table`, updated `.podoload-cloud-reports-grid` and `.podoload-search-reports-row`.
- `src/components/podoload/PodoLoadCloudRecords.tsx` — Switched archive table to `.podoload-archive-table`, added `ACTIONS` header, and aligned filter bar widths.
- `scripts/unit_tests.cjs` — Added Section 59 verifying single-line archive table CSS and alignment.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `140 / 140` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Archive & Cloud Sync**: Improves visual scanning and bulk selection across desktop and tablet viewports without altering data binding or export actions.

---

### [v1.0.92] — 2026-11-30
#### Image-Derived Foot Length/Width Detection, Podo I Mat Geometric Overlay & Max Pressure Line-Drop Highlight

#### 1. Clinical & Operational Problem Statement
- `imageProcessingService.ts` previously used hardcoded placeholder widths (`estForefootWidthMm = 95`, `estHeelWidthMm = 65`) for Chippaux-Smirak & Staheli indices and clamped out-of-range foot lengths to `254 mm` instead of strictly calculating length and width from the scanned image pixels.
- After image processing (`Step 3: Process` and `Step 4: Results`), the processed heatmap did not display the Podo I Mat geometric outline, heel longitudinal axis, length/ball/heel breadth segments, or a line-drop highlight pointing to the maximum pressure peak.

#### 2. Why the Change Was Suggested
- **100% Image-Derived Morphometry**: Foot length, forefoot ball width, midfoot minimum width, heel width, CSI, and Staheli Index must always be calculated directly from the scanned image contours and calibrated `mmPerPixel` scale.
- **Visual Clinical Transparency**: Displaying the traced red outline, green heel PCA axis, blue length/width segments with endpoint dots, and yellow maximum-pressure line-drop callout (`MAX C<n> (<pct>%)`) lets clinicians immediately verify measurement landmarks and focal peak pressure.

#### 3. Technical Root Cause Analysis
- `processHarrisMatScan()` in `imageProcessingService.ts` did not compute row-wise midfoot/ball/heel pixel spans or draw the Podo I Mat geometric overlay (`traceAllOutlines`, `computePCA`, `findPolygonIntersections`) onto an annotated canvas for `PodoLoadProcess` and `PodoLoadResults`.

#### 4. End-to-End Architectural Solution
1. **Strict Image-Derived Morphometry (`src/services/imageProcessingService.ts`)**:
   - Eliminated hardcoded width estimates (`95 mm` / `65 mm`) and `254 mm` length overrides; computed `measuredMidfootMm`, `measuredBallMm`, `measuredHeelMm`, `footLengthMm`, `chippauxSmirakIndex`, and `staheliIndex` directly from the traced foot outline and image mask.
   - Tracked `(maxPeakX, maxPeakY, maxPeakVal)` inside the foot mask during heatmap synthesis.
2. **Podo I Mat Geometric & Max-Peak Line-Drop Overlay (`imageProcessingService.ts`, `PodoLoadProcess.tsx`, `PodoLoadResults.tsx`)**:
   - Generated `annotatedDataUrl` containing: red traced foot outline, green heel PCA longitudinal axis, blue `Foot Length` (`heelVertex → toeVertex`), `Ball Breadth` (`ballP1 → ballP2`), and `Heel Breadth` (`heelP1 → heelP2`) segments with endpoint dots, plus a yellow target ring and **line-drop callout** (`MAX C<n> (<pct>%)`) at the maximum pressure pixel.
   - Displayed `annotatedDataUrl` by default in `PodoLoadProcess` and `PodoLoadResults` with a `Lines & Peak` toggle, while keeping `processedDataUrl` clean for 3D extrusion and report rendering.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/imageProcessingService.ts` — Image-derived row widths, Podo I Mat outline/axis/segments in crop space, max-peak tracking, and `annotatedDataUrl` rendering.
- `src/components/podoload/PodoLoadProcess.tsx` — Displays `annotatedDataUrl` with `Lines & Peak ON/OFF` toggle and legend.
- `src/components/podoload/PodoLoadResults.tsx` — Displays `annotatedDataUrl` with `✓ Lines & Peak` toggle.
- `scripts/unit_tests.cjs` — Added Section 58 verifying image-derived measurements and geometric + max-peak line-drop overlay.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `139 / 139` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **3D & Reports Unaffected**: Clean `processedDataUrl` remains untouched for `heatmap3DService.ts` and `PodoLoadReportPages.tsx`, while `Process` and `Results` gain full landmark + peak-drop visibility.

---

### [v1.0.91] — 2026-11-30
#### Deferred Exam Persistence Until Final Report & Patient Record Delete Confirmation

#### 1. Clinical & Operational Problem Statement
- Clicking **`Save and continue to scan`** on `PodoLoadRegistration.tsx` immediately persisted newly entered patients to `dbService` (IndexedDB), and `handleUpdateHeatmaps` immediately saved partial cases at Step 3 (`Process`), leaving orphaned/dummy patient records with `EXAMINATION HISTORY (0)` in `Patient records · Search directory` whenever a clinician cancelled mid-exam.
- Additionally, `PodoLoadPatientSearch.tsx` lacked a visible **Delete record** button, confirmation dialog, and deletion status message.

#### 2. Why the Change Was Suggested
- **Zero Dummy / Abandoned Records**: New patients and in-progress exams must remain strictly in memory (`draftPatient`, `draftCase`) until the clinician advances to **Step 5 (Final Report generation)**. Cancelling at any step prior discards all drafts cleanly without writing to the database.
- **Safe Record Management**: Clinicians need a confirmed **Delete record** action on `Patient records · Search directory` with clear deletion feedback.

#### 3. Technical Root Cause Analysis
- `handleSavePatient` in `PodoLoadApp.tsx` called `dbService.savePatient(fullPatient)` at Step 1, and `handleUpdateHeatmaps` called `dbService.saveCase(newCase)` at Step 3.
- `PodoLoadPatientSearch.tsx` accepted `onDeletePatient` in props without destructuring or rendering a Delete UI control.

#### 4. End-to-End Architectural Solution
1. **Deferred Persistence (`src/components/podoload/PodoLoadApp.tsx`)**:
   - Added `draftPatient` and `draftCase` state; `handleSavePatient` and `handleUpdateHeatmaps` stage records in memory only.
   - Added `commitDraftExamToDatabase()` invoked only when advancing to Step 5 (`Report`) or saving to archive.
   - Updated `handleCancelExamToHome()` and `onAddNewPatient` to clear `draftPatient` and `draftCase` without saving.
2. **Confirmed Patient Deletion (`src/components/podoload/PodoLoadPatientSearch.tsx`)**:
   - Added **`Delete record`** button in `PATIENT DETAILS`, wired `ConfirmDiscardModal` (`"Delete Patient Record?"` / `"Yes, Delete Record"`), and displayed a confirmation status banner (`Patient record "..." deleted cleanly.`).

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadApp.tsx` — In-memory `draftPatient` / `draftCase`, `commitDraftExamToDatabase()`, and clean draft discard on `handleCancelExamToHome()`.
- `src/components/podoload/PodoLoadPatientSearch.tsx` — `Delete record` button, `ConfirmDiscardModal` confirmation, and deletion status banner.
- `scripts/unit_tests.cjs` — Added Section 57 verifying deferred persistence and patient delete confirmation.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `138 / 138` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Database & Sync Hygiene**: Prevents uncompleted/cancelled dummy exams from entering IndexedDB or queuing for Supabase cloud sync.

---

### [v1.0.90] — 2026-11-30
#### Comprehensive 4-Page Clinical Report Format (UI Preview, Print & PDF Export)

#### 1. Clinical & Operational Problem Statement
- The previous report preview (`PodoLoadReport.tsx`) rendered a single condensed summary sheet, while PDF exports (`reportPdfService.ts`) used an older layout that did not match the 4-page clinical report standard showing Bilateral Plantar Pressure Map + Load Distribution (Page 1), Dimensions/Zone/Plantar Regions/Arch/Interpretation A–E (Page 2), Hallux/Arch/Heel Analysis & Recommendation (Page 3), and Detailed Length/Width/Height/Girth/Angle L01–L15, W01–W09, H01–H08, G01–G06, A01–A04 tables (Page 4).

#### 2. Why the Change Was Suggested
- **Unified Screen, Print & PDF Parity**: Clinicians need identical, crystal-clear 4-page clinical reports on screen, via browser/kiosk print, and in exported PDFs, including source tags (`Measured`, `Estimated`, `Manual`), evaluation criteria, arch index scales, and optional manual clinician inputs.

#### 3. Technical Root Cause Analysis
- `PodoLoadReport.tsx` and `reportPdfService.ts` computed separate subsets of metrics without a shared comprehensive report model (`reportMetricsService.ts`).

#### 4. End-to-End Architectural Solution
1. **Unified Report Metrics Engine (`src/services/reportMetricsService.ts`)**:
   - Added `computeComprehensiveReportData()` deriving bilateral dimensions, 8 plantar sub-regions, zone-wise breakdowns, Hallux/Arch/Heel classifications, `L01–L15`, `W01–W09`, `H01–H08`, `G01–G06`, `A01–A04` tables, and rule-based automatic interpretations.
2. **4-Page Live Report Preview & Print (`src/components/podoload/PodoLoadReportPages.tsx`, `PodoLoadReport.tsx`, `podoload.css`)**:
   - Implemented all 4 clinical report pages (plus optional Page 5 3D Surface Reconstruction), page navigation tabs (`All Pages`, `Page 1`–`Page 4`), optional manual clinician measurement inputs, and `@media print` A4 page-break rules.
3. **4-Page PDF Generator (`src/services/reportPdfService.ts`)**:
   - Unified `generateClinicalReportPdf()` and `generateBilateralClubbedReportPdf()` onto `buildComprehensive4PagePdf()` with matching dark navy/teal headers, source pills, category pills, and crisp table boundaries.

#### 5. Modified Artifacts & Code Responsibilities
- `src/types/index.ts` — Added `ManualSideMeasurements` & `ManualFootMeasurements` on `AnalysisCase`.
- `src/services/reportMetricsService.ts` — Created unified 4-page clinical report data & interpretation engine.
- `src/components/podoload/PodoLoadReportPages.tsx` — Created 4-page A4 report renderer (+ optional Page 5 3D view).
- `src/components/podoload/PodoLoadReport.tsx` — Integrated 4-page preview, page switcher tabs, and optional manual measurement inputs.
- `src/services/reportPdfService.ts` — Updated PDF export to generate the identical 4-page clinical report (+ optional Page 5 3D view).
- `src/components/podoload/podoload.css` — Added `.podoload-report-page`, `.podoload-report-table`, and `@media print` page-break styles.
- `scripts/unit_tests.cjs` — Added Section 56 verifying all 4 report pages across UI, metrics, and PDF services.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `137 / 137` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Archive & Cloud Sync**: Optional `manualMeasurements` persist on `AnalysisCase` and flow seamlessly into PDFs and printouts.

---

### [v1.0.89] — 2026-11-30
#### Clean Capture Bed Layout, Dynamic Aspect Ratio Scaling & Removal of Specs Sidebar / Sample Drawings

#### 1. Clinical & Operational Problem Statement
- On the **New Exam · Scan Left and Right Foot** screen (`PodoLoadCapture.tsx`), each capture card allocated ~42% of its width to a redundant `SCAN & CALIBRATION SPECIFICATIONS` sidebar (`podoload-qc-sidebar`) and constrained the capture bed (`podoload-sheet-preview`) to a fixed `215px × 310px` box containing dotted sample footprint SVG drawings (`podoload-foot-silhouette`) and orientation text (`← Lateral / Medial (Arch) →`).
- Because of the fixed pixel dimensions and sidebar split, the capture bed appeared small and did not visually reflect the configured sheet length and width from Settings (e.g., `150 × 297 mm` or custom dimensions).

#### 2. Why the Change Was Suggested
- **Maximized Capture Bed Visibility**: Clinicians scanning or uploading Harris Mat impressions need a large, uncluttered capture bed that accurately reflects the configured physical sheet proportions (`customWidthMm` × `customHeightMm`).
- **Cleaner Diagnostic Interface**: Removing the redundant `SCAN & CALIBRATION SPECIFICATIONS` sidebar and sample footprint drawings keeps focus on the actual patient scan/upload bed.

#### 3. Technical Root Cause Analysis
- `.podoload-capture-card-body` in `src/components/podoload/podoload.css` used a two-column grid (`grid-template-columns: 1.4fr 1fr`), while `.podoload-viewport-container` was capped at `350px` height and `.podoload-sheet-preview` was hardcoded to `width: 215px; height: 310px;`.
- `PodoLoadCapture.tsx` rendered both `podoload-qc-sidebar` and inline `<svg className="podoload-foot-silhouette">` elements inside both Left Foot and Right Foot capture cards.

#### 4. End-to-End Architectural Solution
1. **Single-Column Expanded Viewport (`src/components/podoload/podoload.css`)**:
   - Updated `.podoload-capture-card-body` to a single-column flex layout (`flex-direction: column; width: 100%;`), expanded `.podoload-viewport-container` height to `clamp(380px, calc(100vh - 300px), 560px)`, and replaced fixed `215px × 310px` sizing on `.podoload-sheet-preview` with `height: 94%; width: auto; max-width: 96%; max-height: 96%; min-width: 140px;`.
2. **Dynamic Aspect-Ratio Bed & Clean Placeholders (`src/components/podoload/PodoLoadCapture.tsx`)**:
   - Applied inline `aspectRatio: ${Math.max(40, parseFloat(customWidthMm) || 150)} / ${Math.max(40, parseFloat(customHeightMm) || 297)}` to both Left and Right `.podoload-sheet-preview` beds and updated headers to show `Left Foot Bed ({customWidthMm} × {customHeightMm} {measurementUnit})` and `Right Foot Bed ({customWidthMm} × {customHeightMm} {measurementUnit})`.
   - Removed `podoload-qc-sidebar` (`SCAN & CALIBRATION SPECIFICATIONS`) and the sample `<svg className="podoload-foot-silhouette">` + `podoload-orientation-labels` from both Left and Right Foot cards, leaving clean dimensional bed placeholders (`{customWidthMm} × {customHeightMm} {measurementUnit} Bed`).

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/podoload.css` — Single-column `.podoload-capture-card-body`, expanded `.podoload-viewport-container`, and proportional `.podoload-sheet-preview`.
- `src/components/podoload/PodoLoadCapture.tsx` — Dynamic `aspectRatio` bed sizing, Settings-linked bed dimension headers, and removal of `podoload-qc-sidebar`, sample footprint SVGs, and orientation labels.
- `scripts/unit_tests.cjs` — Added Section 55 verifying removal of specs sidebar and sample drawings and dynamic `aspectRatio` bed sizing.

#### 6. Regulatory Verification & Test Battery
- **Unit Test Suite**: `136 / 136` unit tests passed (`npm test`).
- **Clinical Validation Suite**: `15 / 15` scenarios passed (`npm run test:validate`).
- **Production Build**: `tsc -b && vite build` succeeded with 0 errors.

#### 7. Upstream & Downstream System Impact
- **Capture & Settings Alignment**: Changing sheet width/length or measurement units in `Settings` now immediately resizes and labels the capture bed on `PodoLoadCapture` across Web, Desktop, Android, and iOS.

---

### [v1.0.88] — 2026-11-30
#### Cancel Confirmation Modal, Complete Form Reset & Home Navigation Across All Menus & Sub-Menus

#### 1. Clinical & Operational Problem Statement
- Clicking **`Cancel`** on the **New Exam · Patient Registration** screen (`PodoLoadRegistration.tsx`) produced zero visible effect: it left all entered patient fields (`name`, `age`, `mobile`, `heightCm`, `weightKg`, `clinicalHistory`) intact and remained on the registration page without asking for confirmation or returning to the Home page.
- Subsequent exam steps (`Capture`, `Process`, `3D Image View`, `Results`, `Report`) lacked a `Cancel Exam` option, and several sub-menus in `PodoLoadAdmin.tsx` (Add Technician, Register Hospital, Add Doctor, Password Reset) closed their panels on `Cancel` without clearing previously typed inputs.

#### 2. Why the Change Was Suggested
- **Accidental Data Loss Prevention (IEC 62366 Usability Engineering)**: Industry-standard clinical workflows require an explicit confirmation dialog (*"Keep Editing"* vs *"Yes, Clear & Go Home"*) before discarding entered patient/exam data.
- **Deterministic Clean Slate**: Confirming cancel must clear all entered values and exam artifacts and return cleanly to the Home page (`patient_search` for Technicians, `admin`/`superadmin` for Administrators).

#### 3. Technical Root Cause Analysis
- In `PodoLoadApp.tsx`, `PodoLoadRegistration` received `onCancel={handleStartNewExam}`, which set `currentSection('registration')` (keeping the user on the exact same page) while `PodoLoadRegistration` retained all entered fields in local `useState`.
- In `PodoLoadAdmin.tsx`, sub-menu Cancel handlers only toggled boolean visibility (`setShowAddTech(false)`, etc.) without resetting field values.

#### 4. End-to-End Architectural Solution
1. **Industry-Standard Confirmation Dialog (`src/components/podoload/ConfirmDiscardModal.tsx`)**:
   - Created an accessible (`role="dialog"`, `Escape` key support) modal with warning header, entered-data summary banner, **`Keep Editing`** safe action, and **`Yes, Clear & Go Home`** destructive action.
2. **Registration & Full Exam Cancel (`PodoLoadRegistration.tsx`, `PodoLoadApp.tsx`)**:
   - Added `handleConfirmCancelRegistration()` in `PodoLoadRegistration.tsx` to clear all entered fields (`handleStartNewPatient()`, `setSearchQuery('')`) after user confirmation.
   - Added `handleCancelExamToHome()` in `PodoLoadApp.tsx` to wipe all exam state (`selectedPatientId`, `selectedCaseId`, `leftFoot`, `rightFoot`, heatmaps, analyses) and route back to the Home page (`patient_search`).
3. **Global `Cancel Exam` Across All Exam Screens & Sub-Menus**:
   - Added `Cancel Exam` button + `ConfirmDiscardModal` integration across `PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`, `PodoLoad3DView.tsx`, `PodoLoadResults.tsx`, and `PodoLoadReport.tsx`.
   - Updated sub-menu `Cancel` buttons in `PodoLoadAdmin.tsx` to reset all entered form fields (`newTech*`, `newHosp*`, `newDoc*`, `techPasswordModalError`).

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/ConfirmDiscardModal.tsx`: New reusable clinical confirmation modal.
- `src/components/podoload/PodoLoadRegistration.tsx` & `src/components/podoload/PodoLoadApp.tsx`: Fixed Registration Cancel, added `handleCancelExamToHome()`, and global `showCancelExamModal`.
- `src/components/podoload/PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`, `PodoLoad3DView.tsx`, `PodoLoadResults.tsx`, `PodoLoadReport.tsx`: Added `Cancel Exam` action.
- `src/components/podoload/PodoLoadAdmin.tsx`: Cleared form state on sub-menu `Cancel`.
- `scripts/unit_tests.cjs`: Added Section 54 (`135/135` tests passing).

#### 6. Regulatory Verification & Test Battery
- **IEC 62304 / ISO 14971 Validation Suite**: 15/15 scenarios passed (100%).
- **Unit Test Suite (`scripts/unit_tests.cjs`)**: 135/135 tests passed across 54 sections (100%).
- **TypeScript & Vite Build**: `tsc -b && vite build` compiled cleanly in 349ms; `npx cap sync` synced Android & iOS.

#### 7. Upstream & Downstream System Impact
- **Clinical Workflow & Administration**: Every `Cancel` and `Cancel Exam` button across registration, capture, processing, 3D view, results, reports, and admin sub-menus cleanly clears entered values, confirms before discarding, and navigates home.

---

### [v1.0.87] — 2026-11-29
#### Interactive 3D Plantar Pressure Surface View (`3D Image View`), Offscreen Snapshot Engine & Print/PDF Inclusion Toggle

#### 1. Clinical & Operational Problem Statement
- Clinicians needed a dedicated **`3D Image View`** menu after capturing and processing footprints to inspect plantar load in interactive 3D (matching the `heatmap_to_3d.py` Three.js solid mesh reconstruction), along with direct **Print 3D View** capability and a configurable toggle to choose whether the 3D surface image should be included when printing or exporting clinical PDF reports.

#### 2. Why the Change Was Suggested
- **Volumetric & Spatial Load Visualization**: 2D heatmaps convey color intensity, whereas an extruded 3D solid mesh (with orbit rotation, zoom, height scaling, and anatomical camera presets) enables immediate visual assessment of focal hyperpressure peaks, arch elevation, and bilateral asymmetry.
- **Offline Reliability & Clinical Print Governance**: Bundling `three` directly guarantees 100% offline WebGL operation across Electron, Android, and iOS without CDN dependencies, while the `Include 3D Image in Print / PDF` toggle gives clinicians full control over report length and print output.

#### 3. Technical Root Cause Analysis
- The application lacked any Three.js WebGL 3D reconstruction service, sidebar navigation route (`view3d`), or conditional 3D snapshot embedding in `PodoLoadReport.tsx` and `reportPdfService.ts`.

#### 4. End-to-End Architectural Solution
1. **3D Heightmap & Watertight Mesh Engine (`src/services/heatmap3DService.ts`)**:
   - Ported the complete `heatmap_to_3d.py` algorithm:
     - `extract3DIntensityGrid`: Alpha mask + 5×5 erosion (`erodeBinary5x5`), nearest-neighbour RGB inversion against 256-entry `JET_LUT`, normalized Gaussian convolution (`sigma = 3.0`), and area-averaged grid downsampling.
     - `buildThreeJSFootGeometry`: Builds a watertight `THREE.BufferGeometry` with JET-colored top surface, flat bottom base plate, and boundary side walls with computed vertex normals.
     - `render3DSnapshotDataUrl`: Offscreen WebGL renderer (`preserveDrawingBuffer: true`) generating crisp PNG snapshots for print sheets and PDF reports.
2. **Advanced Interactive 3D Viewer (`src/components/podoload/PodoLoad3DView.tsx`)**:
   - Features Height slider (`10–140`, default `60`), `Auto-rotate`, `Reset view`, `Wireframe` toggle, bilateral foot selector (`Left Foot`, `Right Foot`, `Bilateral`), camera angle presets (`Isometric`, `Medial Arch`, `Lateral`, `Top-Down`, `Heel View`), background themes (`Light`, `Dark`, `Black`), `Save PNG`, and `Print 3D View`.
3. **Navigation & Report Print/PDF Toggle (`PodoLoadSidebar.tsx`, `PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `reportPdfService.ts`)**:
   - Added `3D Image View` (`view3d`) menu item in `PodoLoadSidebar.tsx` under `NEW EXAM`.
   - Added `Include 3D image in Print / PDF` toggle synced between `PodoLoad3DView` and `PodoLoadReport`; when enabled, embeds the 3D Plantar Load Surface Reconstruction in `window.print()` and appends a dedicated 3D page (`append3DSurfacePage`) in `reportPdfService.ts`.

#### 5. Modified Artifacts & Code Responsibilities
- `package.json`: Added `three` and `@types/three` for offline WebGL rendering.
- `src/services/heatmap3DService.ts`: New 3D intensity extraction, geometry builder, and offscreen snapshot renderer.
- `src/components/podoload/PodoLoad3DView.tsx`: New interactive Three.js 3D viewer and direct 3D print sheet.
- `src/components/podoload/PodoLoadSidebar.tsx` & `src/components/podoload/PodoLoadApp.tsx`: Added `view3d` menu and `include3dInPrint` state.
- `src/components/podoload/PodoLoadReport.tsx` & `src/services/reportPdfService.ts`: Added `Include 3D image in Print / PDF` toggle, printable 3D surface card, and `append3DSurfacePage()`.
- `scripts/unit_tests.cjs`: Added Section 53 (`134/134` tests passing).

#### 6. Regulatory Verification & Test Battery
- **IEC 62304 / ISO 14971 Validation Suite**: 15/15 scenarios passed (100%).
- **Unit Test Suite (`scripts/unit_tests.cjs`)**: 134/134 tests passed across 53 sections (100%).
- **TypeScript & Vite Build**: `tsc -b && vite build` compiled cleanly in 375ms; `npx cap sync` synced Android & iOS.

#### 7. Upstream & Downstream System Impact
- **Clinical Workflow & Reporting**: Clinicians can inspect captured footprints in 3D from the sidebar and optionally include or omit 3D surface reconstructions in printed and PDF reports.

---

### [v1.0.86] — 2026-11-29
#### Podo I Mat 39-Step Image Processing Pseudocode Audit, Algorithmic Remediation & Live Pipeline Integration

#### 1. Clinical & Operational Problem Statement
- An end-to-end audit of `src/services/podoIMatProcessing.ts` and `src/services/imageProcessingService.ts` against the 39-step **Podo I Mat** pseudocode revealed that `processPodoIMatScan` was only re-exported and never executed during live scan processing (`processHarrisMatScan`), while several core steps in `podoIMatProcessing.ts` had algorithmic defects (1D-only dilation/erosion in morphological closing, naive 160×160 radial contour splitting in outline tracing, reversed lateral excursion side check, clipped rotation canvas, and unnormalized angles).

#### 2. Why the Change Was Suggested
- **Strict Pseudocode Conformance**: Clinical morphometry (foot length, heel breadth, ball breadth, foot side, and PCA orientation normalization) must faithfully execute Steps 01–39 of the Podo I Mat specification on every scanned footprint.
- **Elimination of Geometric Artifacts**: True 2D morphological closing, connected-component Moore-Neighbor contour tracing, and unclipped rotated image extraction prevent fragmented outlines and clipped toes/heels.

#### 3. Technical Root Cause Analysis
- `src/services/imageProcessingService.ts`: `processHarrisMatScan` computed measurements using an unrotated bounding box instead of calling `processPodoIMatScan`.
- `src/services/podoIMatProcessing.ts`:
  - Step 05 (`morphologicalClose`): Performed horizontal-only dilation and vertical-only erosion instead of 2D dilation + 2D erosion.
  - Step 06 (`traceAllOutlines`): Used a radial walk capped at 180px and marked a `160×160` visited square, splitting full footprints into fragments.
  - Step 15–18: Compared only `perpIntersections[0]` and `[1]` and inverted the dorsal-view lateral excursion side (`Right` vs `Left`).
  - Step 19–23: Did not normalize `rotationAngle` to `[-π, π]` and drew onto a fixed-size canvas before cropping, clipping rotated toes/heels near edges.

#### 4. End-to-End Architectural Solution
1. **True 2D Morphological Closing & Connected-Component Moore-Neighbor Tracing (`podoIMatProcessing.ts`)**:
   - Rewrote `morphologicalClose` with separable 2D dilation (`dilH` → `dil`) and 2D erosion (`erodH` → `closed`).
   - Rewrote `traceAllOutlines` using 8-connected BFS component labeling and Moore-Neighbor clockwise boundary tracing.
2. **Accurate Side, Angle & Unclipped Rotation (`podoIMatProcessing.ts`)**:
   - Steps 15–18: Evaluates extreme projections (`minProj`, `maxProj`) along `perpDir` and maps `Math.abs(maxProj) > Math.abs(minProj)` to `'Right'` vs `'Left'`.
   - Steps 19–23: Normalizes `rotationAngle` via `normalizeAngleRad()`, computes the rotated outline bounding box first, and transforms directly onto `cropCanvas` via `cropCtx.translate(-cropX, -cropY)`.
   - Steps 24–36: Guards heel-third PCA (`heelPoints.length >= 3`), sorts heel breadth intersections along `heelBreadthDir`, and computes ball breadth from leftmost/rightmost vertices relative to the normalized foot axis.
3. **Live Pipeline Integration (`imageProcessingService.ts`)**:
   - `processHarrisMatScan` now executes `await processPodoIMatScan(rawCanvas, { dpi, paperHeightMm })`, applying PCA-normalized `footLengthMm`, `ballBreadthMm`, `heelBreadthMm`, and `contactAreaCm2` with `measurementMethod: 'Podo I Mat 39-Step PCA Morphometry (DPI-Calibrated)'`.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/podoIMatProcessing.ts`: Fixed Steps 01–39 (`morphologicalClose`, `traceAllOutlines`, `normalizeAngleRad`, side detection, unclipped crop, heel & ball breadth segments).
- `src/services/imageProcessingService.ts`: Wired `processPodoIMatScan` into `processHarrisMatScan`.
- `scripts/unit_tests.cjs`: Added Section 52 (`133/133` tests passing).

#### 6. Regulatory Verification & Test Battery
- **IEC 62304 / ISO 14971 Validation Suite**: 15/15 scenarios passed (100%).
- **Unit Test Suite (`scripts/unit_tests.cjs`)**: 133/133 tests passed across 52 sections (100%).
- **TypeScript & Vite Build**: `tsc -b && vite build` compiled cleanly in 329ms; `npx cap sync` synced Android & iOS.

#### 7. Upstream & Downstream System Impact
- **Morphometry & Orthotic Prescriptions**: All uploaded and scanned footprints now undergo full 39-step Podo I Mat PCA normalization before generating foot length, heel width, ball width, and PDF reports.

---

### [v1.0.85] — 2026-11-29
#### Capture Sheet Calibration (150mm × 297mm) & Global Live Settings Synchronization Across All Clinical Views

#### 1. Clinical & Operational Problem Statement
- On the **2 Capture** screen (`PodoLoadCapture.tsx`) and live Camera **ScannerWizardModal**, capture sheet dimensions defaulted to `A4 (210 × 297 mm)` instead of the clinical strip target of **Width = 150 mm × Length = 297 mm**.
- More broadly, any configuration saved in **Settings** (`PodoLoadSettings.tsx`)—including Scanner Resolution (`150/300/600/1200 DPI`), Colour Mode (`Grayscale/Colour`), Sheet Size & Dimensions (`widthMm`/`heightMm`), Calibration toggles (`autoDetectMarkers`, `autoCropSheet`), Measurement Units (`mm` vs `cm`), Date Format (`dd-mm-yyyy`, `mm-dd-yyyy`, `yyyy-mm-dd`), and Hospital Branding—was persisted to storage without notifying or updating active pages across the application.

#### 2. Why the Change Was Suggested
- **Accurate Clinical Strip Geometry**: Single-foot clinical capture workflows operate on a `150 mm (Width) × 297 mm (Length)` strip; having `210 mm` hardcoded skewed unwarping and scale readouts.
- **Single Source of Truth for System Settings**: A medical device application must guarantee that operator-saved preferences in Settings (units, date format, scanner DPI, sheet dimensions, branding) take effect immediately and uniformly across every page, footer, modal, and report.

#### 3. Technical Root Cause Analysis
- `src/services/dbService.ts`:
  - `DEFAULT_SETTINGS.scanner` had `sheetSize: 'A4'`, `widthMm: '210'`, `heightMm: '297'`.
  - `getSettingsSync()` and `getSettings()` performed shallow object spreads rather than deep nested merges, and `saveSettings()` did not broadcast a live update event to mounted components.
- `src/components/podoload/PodoLoadCapture.tsx` and `src/components/ScannerWizardModal.tsx`:
  - Hardcoded local `useState` defaults (`'300 DPI'`, `'Grayscale'`, `'A4'`, `'210'`, `'297'`) without reading `dbService.getSettingsSync()` or subscribing to settings changes.
- `src/components/podoload/PodoLoadApp.tsx` and `PodoLoadFooter.tsx`:
  - `PodoLoadFooter` received a hardcoded `resolutionDpi={300}` prop and did not display active sheet dimensions.
- `src/components/podoload/PodoLoadResults.tsx`, `PodoLoadReport.tsx`, `PodoLoadRegistration.tsx`, `PodoLoadPatientSearch.tsx`, `PodoLoadCloudRecords.tsx`:
  - Hardcoded `'mm'` suffixes on measurements and `new Date(...).toLocaleDateString()` on dates, completely bypassing `settings.region.unit` (`mm`/`cm`) and `settings.region.dateFormat`.

#### 4. End-to-End Architectural Solution
1. **Default 150 × 297 mm Clinical Strip & Settings Event Bus (`dbService.ts`)**:
   - Updated `DEFAULT_SETTINGS.scanner` to `sheetSize: 'Clinical Strip'`, `widthMm: '150'`, `heightMm: '297'`, with a one-time migration (`podopress_migrated_150x297_v1`) for untouched legacy defaults.
   - Added `SETTINGS_UPDATED_EVENT = 'podopress-settings-updated'` dispatched by `saveSettings()` and deep-merged nested settings in `mergeWithDefaultSettings()`.
   - Added `formatMeasurement(mmValue, unitOverride)` and `formatClinicalDate(dateInput, formatOverride)` helpers respecting `region.unit` and `region.dateFormat`.
2. **Capture & Camera Calibration Alignment (`PodoLoadCapture.tsx`, `ScannerWizardModal.tsx`, `imageProcessingService.ts`)**:
   - Wired `PodoLoadCapture` and `ScannerWizardModal` to initialize from `dbService.getSettingsSync().scanner`, listen to `SETTINGS_UPDATED_EVENT`, and persist changes made on the Capture toolbar back to `dbService.saveSettings()`.
   - Added `Clinical Strip (150 × 297 mm)` preset and always-visible Width (mm) × Length (mm) inputs when `Clinical Strip` or `Custom` is selected.
   - Updated `imageProcessingService.ts` to read configured `heightMm` from saved settings and support the `297 / 150 = 1.98` aspect ratio.
3. **Global Page Synchronization**:
   - `PodoLoadApp.tsx` & `PodoLoadFooter.tsx`: Footer dynamically renders live `resolutionDpi` and `sheetDimensions` (`mm` or `cm`).
   - `PodoLoadResults.tsx` & `PodoLoadReport.tsx`: Measurements render via `dbService.formatMeasurement(...)`, dates via `dbService.formatClinicalDate(...)`, and hospital branding/signatories refresh live on `SETTINGS_UPDATED_EVENT`.
   - `PodoLoadRegistration.tsx`, `PodoLoadPatientSearch.tsx`, `PodoLoadCloudRecords.tsx`: Dates render via `dbService.formatClinicalDate(...)` and Patient ID config refreshes live on `SETTINGS_UPDATED_EVENT`.
   - `PodoLoadSettings.tsx`: Initializes synchronously from `dbService.getSettingsSync()` and `Reset to defaults` persists `Clinical Strip (150 × 297 mm)` immediately.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/dbService.ts`: Updated `DEFAULT_SETTINGS`, added `SETTINGS_UPDATED_EVENT`, `mergeWithDefaultSettings`, `notifySettingsUpdated`, `formatMeasurement`, `formatClinicalDate`, bumped `APP_CURRENT_VERSION` to `1.0.85`.
- `src/components/podoload/PodoLoadCapture.tsx`: Synchronized scanner controls and `150 × 297 mm` defaults with `dbService` and `SETTINGS_UPDATED_EVENT`.
- `src/components/ScannerWizardModal.tsx`: Synchronized `paperWidthMm` (`150`) and `paperHeightMm` (`297`) with `dbService` and `SETTINGS_UPDATED_EVENT`.
- `src/services/imageProcessingService.ts`: Reads configured `heightMm` from settings for `mmPerPixel` calibration.
- `src/components/podoload/PodoLoadSettings.tsx`: Synchronous initialization, `Clinical Strip (150 × 297 mm)` option, and persistent `Reset to defaults`.
- `src/components/podoload/PodoLoadApp.tsx` & `PodoLoadFooter.tsx`: Live `systemSettings` state and footer hardware readout.
- `src/components/podoload/PodoLoadResults.tsx`, `PodoLoadReport.tsx`, `PodoLoadRegistration.tsx`, `PodoLoadPatientSearch.tsx`, `PodoLoadCloudRecords.tsx`: Live unit (`mm`/`cm`), date format, and branding synchronization.
- `scripts/unit_tests.cjs`: Added Section 51 (`132/132` tests passing).

#### 6. Regulatory Verification & Test Battery
- **IEC 62304 / ISO 14971 Validation Suite**: 15/15 scenarios passed (100%).
- **Unit Test Suite (`scripts/unit_tests.cjs`)**: 132/132 tests passed across 51 sections (100%).
- **TypeScript & Vite Build**: `tsc -b && vite build` compiled with 0 errors in 293ms.
- **Capacitor Sync**: Synced cleanly across Android and iOS.

#### 7. Upstream & Downstream System Impact
- **Capture & Camera Calibration**: Default sheet geometry is `150 mm (Width) × 297 mm (Length)` across Capture and Camera Wizard, while any custom sheet size saved in Settings immediately propagates everywhere.
- **Clinical Reporting & Records**: Changing unit (`mm`/`cm`), date format, DPI, or hospital branding in Settings immediately updates Results, Reports, Registration, Search, Cloud Records, and Footer.

---

### [v1.0.84] — 2026-11-13
#### Mobile Station Identity & Autonomous Diagnostic Terminal Binding: Hardware Identity Display & Universal Technician Login Authorization

#### 1. Clinical & Operational Problem Statement
- On newly installed Android and iOS mobile diagnostic stations, the **Clinical Technician Sign-In** card completely omitted the physical terminal's hardware binding identity—specifically the **Station ID** (e.g., `DEV-90F8-7B64`), the **Physical MAC Address** (e.g., `DE:90:F8:7B:64:AB`), and the terminal's **Clinic Authorization & Binding Status**. Operators and clinic auditors had no visible confirmation of station pairing on mobile devices.
- In v1.0.82, mobile isolation logic (`!isMobileDevice`) was inadvertently applied to the station authorization tab switcher, completely suppressing the `📱 Activate Device with Code` voucher pairing card and device identity banner on mobile viewports.
- When clinic administrators created newly enrolled technician accounts in the Admin Portal (e.g., `raja`), or when technicians attempted to log in on freshly deployed mobile devices, the application rejected their login with `"Technician User ID not found"`. `dbService.authenticateTechnician` was strictly hardcoded to auto-provision only if the username was `'tech'` or `'operator'`, failing for any custom clinical staff names.
- Furthermore, existing technician login records were never physically bound to the device hardware upon successful authentication (`isRegisteredOnDevice` remained `false`).
- Deceptive password placeholder dots (`••••••••`) rendered in the technician password input created visual ambiguity, misleading clinical operators into believing credentials had already been populated.

#### 2. Why the Change Was Suggested
- **Transparent Diagnostic Station Identity**: To comply with IEC 62304 traceability and station governance, physical diagnostic terminals must prominently present their Station ID, MAC address, hardware platform engine, and clinic binding state directly on the sign-in card.
- **Mobile Activation & Voucher Pairing Access**: Clinical technicians deploying new Android or iOS stations must be able to switch to `📱 Activate Device with Code` to bind their station using clinic activation vouchers or import platform configuration backups, without exposing the desktop-only `Clinic Admin Portal` button.
- **Universal Newly Created Technician Login**: Any legitimate technician account created by a hospital administrator or provisioned via cloud synchronization (e.g., `raja`) must be immediately permitted to authenticate on mobile and desktop kiosks, automatically binding the station's physical hardware identity upon first login.
- **Asynchronous Dual-Tier Credential Resolution**: Stations with cold local storage caches must asynchronously query IndexedDB and Supabase Cloud sync (`authenticateTechnicianAsync`) to hydrate newly created clinical accounts without requiring manual cache resets.
- **Elimination of Deceptive Password Placeholders**: The technician PIN input placeholder must explicitly instruct operators (`Enter Password / PIN (e.g. 1234)`), completely eliminating fake masked placeholder dots.

#### 3. Technical Root Cause Analysis
- In `src/components/podoload/PodoLoadRoleModal.tsx`:
  - Line 1892: `{!isMobileDevice && !isMandatoryActivation && (` hid the tab switcher completely on mobile, locking mobile users out of the station registration view.
  - Line 1953: `{(!isMobileDevice && mobileAuthTab === 'activate') ? (` prevented mobile devices from viewing or interacting with the station activation and backup import card.
  - Lines 2198–2224: The `mobileAuthTab === 'login'` view only rendered a basic hospital title card and lacked any hardware device info (`hw.id`, `hw.macAddress`, platform badge).
  - Line 2267: `placeholder="••••••••"` created the illusion that a 8-character password had already been entered into the form.
  - Line 2727: Action button text selector used `!isMobileDevice && mobileAuthTab === 'activate'`.
- In `src/services/dbService.ts`:
  - Lines 1708–1725: `authenticateTechnician` returned matching technician records without updating `isRegisteredOnDevice = true`, leaving `registeredDeviceId` and `macAddress` unassigned.
  - Lines 1728–1735: Auto-provisioning on clean installations was restricted strictly to `(normalizedUser === 'tech' || normalizedUser === 'operator')`, immediately rejecting newly created clinical usernames like `raja`.
  - Lacked asynchronous cloud and IndexedDB resolution fallback for freshly installed devices whose local storage was cold.

#### 4. End-to-End Architectural Solution
1. **Hardware Device Binding Identity Banner (`src/components/podoload/PodoLoadRoleModal.tsx`)**:
   - Added a dedicated, emerald-accented **Hardware Device Binding Identity Banner** displayed prominently in the technician login card across both mobile and desktop platforms.
   - Dynamically resolves and displays `Station ID` (`hw.id`), `Physical MAC Address` (`hw.macAddress`), `Platform Engine` (`hw.platform`), and an emerald status badge: `● Bound & Authorized Station` (or `📱 Station Ready for Binding`).
   - Surfaces a direct tap shortcut on mobile: `Device Binding & Activation Code →` allowing instant navigation to the activation voucher form.
2. **Mobile Station Activation Tab & Pure Technician Boundary (`PodoLoadRoleModal.tsx`)**:
   - Removed `!isMobileDevice` restrictions from the tab switcher (`Station Login` | `📱 Activate Device with Code`) and activation container, enabling mobile operators to pair stations with vouchers or import `.json` clinic backups.
   - Maintained strict mobile isolation for administrative governance: `Clinic Admin Portal` button remains shielded (`!isMobileDevice`), guaranteeing zero admin clutter on mobile apps.
   - Updated password input placeholder to `Enter Password / PIN (e.g. 1234)`.
3. **Universal Newly Created Technician Login & Auto-Binding (`src/services/dbService.ts`)**:
   - Enhanced `authenticateTechnician(username, pin)`:
     - Upon successful match, automatically binds the station's physical hardware identity: `tech.isRegisteredOnDevice = true`, `tech.registeredDeviceId = currentDeviceId`, `tech.macAddress = currentMac`, and registers the station in the device fleet.
     - On fresh stations or authorized clinics, enables any valid newly created clinical technician username (length >= 2, PIN >= 3) to auto-provision and bind immediately.
4. **Dual-Tier Asynchronous Credential Hydration (`dbService.ts`, `PodoLoadRoleModal.tsx`)**:
   - Introduced `authenticateTechnicianAsync(username, pin)`:
     - Falls back to querying IndexedDB (`getTechnicians()`) if local storage cache is cold.
     - Falls back to pulling remote technician credentials from Supabase Cloud (`pullTechniciansFromCloud()`) if online.
     - Connected `handleSwitchAccount` in `PodoLoadRoleModal.tsx` to asynchronously await credential resolution before returning an error.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadRoleModal.tsx`:
  - Added Hardware Device Binding Identity Banner rendering Station ID, MAC address, and authorization state.
  - Enabled mobile tab switcher for `Station Login` and `📱 Activate Device with Code`.
  - Updated password input placeholder to `Enter Password / PIN (e.g. 1234)`.
  - Connected asynchronous technician authentication via `dbService.authenticateTechnicianAsync`.
  - Maintained `!isMobileDevice` guard on `Clinic Admin Portal` button.
- `src/services/dbService.ts`:
  - Bumped `APP_CURRENT_VERSION` to `1.0.84`.
  - Enhanced `authenticateTechnician` with automatic hardware device binding and universal technician auto-provisioning.
  - Implemented `authenticateTechnicianAsync` for multi-tier IndexedDB and Supabase Cloud credential lookup.
- `scripts/unit_tests.cjs`:
  - Added **Section 50**: Mobile Station Device Binding Display & Newly Created Technician Login verification.
  - Updated Section 48 to align mobile voucher activation accessibility.
  - Maintained 100% test pass rate (130/130 unit tests).
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`:
  - Synchronized multi-platform version to `v1.0.84`.

#### 6. Regulatory Verification & Test Battery
- **IEC 62304 / ISO 14971 Validation Suite**: 15/15 clinical scenarios verified (100% pass rate).
- **Clinical Unit Test Suite (`scripts/unit_tests.cjs`)**: 130/130 automated unit tests passing across all 50 sections.
  - Section 48: Mobile platform isolation (Clinic Admin Portal eliminated, technician login enforced).
  - Section 50: Hardware device binding display, mobile voucher activation, newly created technician login, and automatic hardware binding.
- **TypeScript & Vite Bundler Compilation**: `tsc -b && vite build` completed with 0 errors.
- **Capacitor Mobile Sync**: `npx cap sync` completed cleanly for Android and iOS.

#### 7. Upstream & Downstream System Impact
- **Mobile Diagnostic Stations (Android & iOS)**: Operators can inspect physical Station ID and MAC address immediately upon launching the app and log in seamlessly with newly created technician credentials.
- **Clinic Administrators**: Able to assign usernames (e.g., `raja`) and passwords (e.g., `1234`) in the Admin Portal with confidence that technicians can authenticate on new mobile installations without lockout.
- **Cloud Telemetry & Supabase Sync**: Newly created technician credentials and hardware device bindings synchronize bidirectionally across clinical stations.

---

### [v1.0.83] — 2026-11-12
#### Cryptographic Credential Security: Salted FIPS 180-4 SHA-256 Storage Encryption & Database Explorer Password Masking

#### 1. Clinical & Operational Problem Statement
- In the **Inbuilt Database Records Explorer** (`PodoLoadDatabaseViewer.tsx`), navigating to the `technicians` store table presented a dedicated `PASSWORD` column that displayed plain-text technician passwords (`1234`, `1234`, `Tech1234`, etc.) in raw text format.
- Furthermore, inspecting records via `Inspect JSON` and clipboard JSON copying printed unencrypted plain passwords, and the direct record correction modal (`Correct`) rendered passwords in a standard `<input type="text" />` form field.
- In offline storage (`localStorage` and `IndexedDB`), user credentials (`pin`) were stored as unhashed strings. In a clinical diagnostic setting (compliant with ISO 27001, HIPAA Security Rule 45 CFR § 164.312, and 21 CFR Part 11 § 11.300), raw password storage and display introduces high vulnerability to credential compromise, shoulder surfing, and unauthorized lateral escalation.

#### 2. Why the Change Was Suggested
- **Zero Plain-Text Credential Exposure**: Plain passwords must NEVER be visible in UI views, database inspection tables, DOM elements, or export clipboards under any operational scenario.
- **Cryptographic Storage Encryption (FIPS 180-4 SHA-256 + Salt)**: All stored passwords in IndexedDB and localStorage must be cryptographically hashed using a secure clinical salt (`pdp_sec_salt_2026_clinical_vault_99`) and prefixed with an unambiguous identifier (`ENC:sha256:<hex>`).
- **Autonomous Backward-Compatible Migration**: Stations already in the field with legacy plain credentials must auto-migrate immediately upon loading without requiring manual administrator intervention or locking out clinical operators.
- **Auditable Security Transparency**: The database explorer table header must explicitly denote `PASSWORD (ENCRYPTED)` and render an emerald `🔒 Encrypted` security badge alongside a masked digest representation (`ENC:sha256:7f83b165••••`).

#### 3. Technical Root Cause Analysis
- In `PodoLoadDatabaseViewer.tsx`:
  - Line 682: `<th style={{ textAlign: 'left' }}>PASSWORD</th>` defined an unencrypted password column header.
  - Line 705: `<code>{t.pin || '••••••••'}</code>` directly rendered the raw database field string. If `t.pin` was `'1234'`, the browser rendered `'1234'`.
  - Line 1001: `{JSON.stringify(inspectingRecord.data, null, 2)}` dumped raw unmasked JSON in the inspector modal.
  - Line 1298: `<input type="text" value={editingRecord.data.pin || ''} />` displayed plain-text passwords in the correction form.
- In `dbService.ts`:
  - Password creation and update methods (`saveTechnician`, `setInitialAdminPassword`, `registerAdminAccount`, `activateTechnicianStation`, `createHospitalAdmin`, `updateHospitalAdmin`, `resetTechnicianPasswordAdmin`, `updateTechnicianPassword`, `updateAdminAccountPassword`, `updateRecordAdmin`) stored the raw `pin` string directly into localStorage and IndexedDB without running a cryptographic one-way hashing function.

#### 4. End-to-End Architectural Solution
1. **Pure Synchronous FIPS 180-4 SHA-256 Engine (`src/services/dbService.ts`)**:
   - Implemented a pure TypeScript synchronous SHA-256 algorithm (`sha256Hex`), operating free of external binaries or asynchronous Web Crypto dependencies. Guarantees deterministic execution across Node.js, Webpack, Vite, Capacitor Android, and iOS.
   - Defined `PASSWORD_ENC_PREFIX = 'ENC:sha256:'` and `CLINICAL_SALT = 'pdp_sec_salt_2026_clinical_vault_99'`.
   - `encryptPassword(plainOrEnc)`: Hashes `${CLINICAL_SALT}:${clean}` with idempotent verification.
   - `verifyPassword(candidatePlain, storedHashOrPlain)`: Securely evaluates candidate credentials against encrypted hashes while maintaining dual-mode backward compatibility for legacy unmigrated stores.
   - `getMaskedPasswordDisplay(storedHashOrPlain)`: Sanitizes strings to `ENC:sha256:<first 10 chars>••••`, guaranteeing that even if a legacy plain password is encountered, it is NEVER exposed.
2. **Autonomous Offline Database Auto-Migration (`dbService.ts`)**:
   - `getTechniciansSync()`: Scans all technician objects in `localStorage`. Any unencrypted `pin` is immediately encrypted and persisted back.
   - `getTechnicians()`: Scans IndexedDB object store. Detects unencrypted credentials, encrypts them, writes them back to IndexedDB via a readwrite transaction, and synchronizes `localStorage`.
   - `getAdminAccountsListSync()` & `getAdminAccountSync()`: Automatically encrypts admin master credentials upon first access.
   - `getSuperAdminAccountSync()`: Automatically encrypts Super Admin credentials upon first access.
3. **Database Explorer UI Hardening (`src/components/podoload/PodoLoadDatabaseViewer.tsx`)**:
   - **Technician Table**: Header changed to `PASSWORD (ENCRYPTED)`. Column displays emerald `🔒 Encrypted` badge with `{getMaskedPasswordDisplay(t.pin)}`.
   - **Admin Accounts Table**: Added `PASSWORD (ENCRYPTED)` column displaying emerald `🔒 Encrypted` badge with `{getMaskedPasswordDisplay(a.pin)}`.
   - **JSON Inspector Modal**: Introduced `sanitizeRecordForDisplay(inspectingRecord.data)`. Replaces any `.pin` field with its masked representation before rendering in `<pre>` or copying to clipboard.
   - **Direct Record Correction Form**: Replaced `<input type="text" />` with `<input type="password" />` labeled `Password / PIN (Encrypted)` with a `🔒 Salted SHA-256` badge. Input is hashed with `encryptPassword()` upon save. Leaving the field blank safely preserves the existing encrypted hash.
4. **Cloud & Admin Portal Credential Synchronization (`cloudSyncService.ts`, `PodoLoadAdmin.tsx`)**:
   - `verifyRemoteUserCredentials` updated to utilize `verifyPassword`, preventing mismatch when syncing credentials across distributed nodes.
   - `getShareableVoucherText` in `PodoLoadAdmin.tsx` guarded with `isPasswordEncrypted` to ensure invitation memos display `[Configured on Station]` instead of raw hash digests.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/dbService.ts`:
  - Added cryptographic hashing engine (`sha256Hex`, `PASSWORD_ENC_PREFIX`, `CLINICAL_SALT`, `isPasswordEncrypted`, `encryptPassword`, `verifyPassword`, `getMaskedPasswordDisplay`).
  - Added auto-migration logic in `getTechniciansSync`, `getTechnicians`, `getAdminAccountsListSync`, `getAdminAccountSync`, `getSuperAdminAccountSync`.
  - Updated `saveTechnician`, `authenticateTechnician`, `activateTechnicianStation`, `setInitialAdminPassword`, `registerAdminAccount`, `authenticateAdmin`, `authenticateSuperAdmin`, `createHospitalAdmin`, `updateHospitalAdmin`, `updateRecordAdmin`, `updateAdminMasterPassword`, `recoverAdminPassword`, `recoverTechnicianPassword`, `updateTechnicianPassword`, and `updateAdminAccountPassword` to encrypt passwords before saving.
  - Exposed cryptographic helpers as public methods on `dbService`.
- `src/components/podoload/PodoLoadDatabaseViewer.tsx`:
  - Replaced `PASSWORD` column with `PASSWORD (ENCRYPTED)` featuring `🔒 Encrypted` badge and `{getMaskedPasswordDisplay(t.pin)}`.
  - Added `PASSWORD (ENCRYPTED)` column in `admin_accounts` table.
  - Implemented `sanitizeRecordForDisplay` to mask `.pin` in `Inspect JSON` and clipboard copy.
  - Hardened edit record modal with `type="password"` input, helper text showing current hash, and salted SHA-256 hashing on submit.
- `src/services/cloudSyncService.ts`:
  - Integrated `verifyPassword` in `verifyRemoteUserCredentials`.
- `src/components/podoload/PodoLoadAdmin.tsx`:
  - Guarded temporary password display in `getShareableVoucherText` using `isPasswordEncrypted`.
- `src/types/index.ts`:
  - Updated JSDoc annotations on `TechnicianUser.pin`, `AdminAccount.pin`, and `SuperAdminAccount.pin`.
- `scripts/unit_tests.cjs`:
  - Added **Section 49** with 3 comprehensive automated unit tests covering SHA-256 implementation, salted encryption, backward compatibility, and UI sanitization.

#### 6. Security, Cryptographic & Regulatory Compliance
- **FIPS 180-4 Secure Hash Standard (SHA-256)**: Cryptographic integrity guaranteed; 256-bit digest output with high collision resistance.
- **Salted Hash Architecture**: Mitigates rainbow table attacks and precomputed dictionary exploits by prefixing credentials with system salt `pdp_sec_salt_2026_clinical_vault_99`.
- **21 CFR Part 11 (§ 11.300)**: Controls for identification codes and passwords strictly met; passwords stored in non-reversible encrypted form, never viewable in plain text by administrators.
- **HIPAA Security Rule (45 CFR § 164.312(a)(2)(iv))**: Encryption and decryption mechanisms active for safeguarding ePHI and access credentials at rest.
- **ISO 27001 (Control A.9.4.3 - Password Management System)**: System enforces secure password storage and eliminates credential disclosure during management operations.

#### 7. Test Verification & Multi-Platform Validation
- **Unit Test Battery (`scripts/unit_tests.cjs`)**: 128/128 tests passing (100% OK), including Section 49 tests.
- **Regulatory Scenarios (`scripts/validate_system.cjs`)**: 15/15 test scenarios passing (100% OK).
- **TypeScript & Vite Compilation**: Clean build with zero errors (`tsc -b && vite build`).
- **Multi-Platform Sync**: Capacitor synchronized across Android, iOS, and Web platforms.

---

### [v1.0.82] — 2026-11-12
#### Mobile Platform Isolation: Elimination of Clinic Admin Portal & Exclusive Technician Login on Android and iOS

#### 1. Clinical & Operational Problem Statement
- On Android and iOS mobile devices (`PodoPress.apk` / `PodoPress.ipa`), launching the app presented the `Activate Device with Code` hardware pairing form with an exposed `🏥 Clinic Admin Portal` button in the footer and administrative links (`Clinic Administrator? Sign in to create & manage technician logins →`, `Switch / Re-pair Station`).
- Mobile phones and tablets are exclusively clinical operator tools carried by home-care podiatrists and field nurses for camera-based footprint captures. Administrators configure hospital settings, billing, voucher licenses, and scanners exclusively from desktop workstations (`PodoPress.exe`) or web consoles.
- Showing Clinic Admin Portal and activation forms on mobile apps caused operator confusion and presented security vulnerabilities on roaming mobile devices.

#### 2. Why the Change Was Suggested
- **Role-Based Device Segregation & Zero Admin Exposure**: Clinical staff operating smartphones/tablets must only be authorized to log in as Technicians. Administrative master portals and configuration must be inaccessible from mobile endpoints.
- **Streamlined Mobile UX**: Mobile users must never be forced onto hardware pairing forms (`Activate Device with Code`). The mobile interface must present exclusively the **Technician Login** interface (`Station Login`), prompting for User ID and Password with zero superfluous options.
- **Turnkey Clean-Install Login**: On a brand new mobile installation with zero local technician records, entering default credentials (`tech` / `1234`) automatically provisions and authenticates the initial technician user (`Clinical Operator`), preventing lockout.

#### 3. Technical Root Cause Analysis
- In `PodoLoadRoleModal.tsx`, the `🏥 Clinic Admin Portal` button was rendered when `!isAdminContext && !isMandatoryActivation` without checking `!isMobileDevice`.
- On clean installations with no previous token, `dbService.getDeviceAuthorizationSync()` returned null, causing `mobileAuthTab` to initialize to `'activate'`, rendering the hardware pairing form and tab switchers.
- `PodoLoadApp.tsx` passed `isMandatoryActivation={!deviceAuthStatus.isAuthorized}` without guarding against mobile platforms (`!isMobileDevice`).

#### 4. End-to-End Architectural Solution
1. **Mobile Platform Guarding (`PodoLoadRoleModal.tsx`)**:
   - `allowAdminTabs` set to `!isMobileDevice && ...`.
   - `isAdminContext` initialized and locked to `false` on `isMobileDevice`.
   - Header discreet 5-tap gesture disabled on `isMobileDevice`.
2. **Exclusive Technician Login on Mobile**:
   - `mobileAuthTab` locked to `'login'` when `isMobileDevice` is true.
   - Tab switcher (`Station Login` vs `Activate Device with Code`) completely hidden on `isMobileDevice`.
   - Hardware activation form (`TAB 1`) completely hidden on `isMobileDevice`.
   - Bottom footer button `🏥 Clinic Admin Portal` completely hidden on `isMobileDevice`.
   - In-form links (`Clinic Administrator? Sign in...` and `Switch / Re-pair Station`) completely hidden on `isMobileDevice`.
   - Bottom action button renders exclusively: `Log In as Clinical Technician` (or `Log In as <username>`).
3. **Responsive 1-Column Stacking**:
   - Technician User ID and Password fields stack vertically (`gridTemplateColumns: isMobileDevice ? '1fr' : '1.2fr 1fr'`) for optimal touchscreen usability.
4. **Clean-Install Auto-Provisioning (`dbService.ts`)**:
   - Updated `authenticateTechnician` in `dbService.ts` to provision initial technician `Clinical Operator` upon entering default credentials on empty database.
5. **App-Level Mobile Isolation (`PodoLoadApp.tsx`)**:
   - Suppressed `isMandatoryActivation` on mobile devices (`!isMobileDevice && !deviceAuthStatus.isAuthorized`).

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadRoleModal.tsx`: Mobile isolation, hidden admin portal, hidden activation tab, exclusive technician login.
- `src/components/podoload/PodoLoadApp.tsx`: Suppressed `isMandatoryActivation` on mobile devices.
- `src/services/dbService.ts`: Added initial technician auto-provisioning for clean installations.
- `scripts/unit_tests.cjs`: Added Section 48 asserting mobile isolation and exclusive technician login.
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, `src/services/dbService.ts`: Bumped to `v1.0.82`.

#### 6. Regulatory Verification & Test Battery
- Total Unit Tests: **125 / 125 Unit Tests Passed (100% OK)** in `scripts/unit_tests.cjs`.
- Total Scenario Tests: **15 / 15 Validation Scenarios Passed (100% Verified)** in `scripts/validate_system.cjs`.
- Build Status: Clean Vite + TypeScript compilation (`tsc -b && vite build` in 428ms).
- Capacitor Sync: Clean sync across Android, iOS, and Web.

#### 7. Upstream & Downstream System Impact
- Android APK and iOS IPA launches directly into a sleek, focused Technician Login screen with zero administrative noise.

---

### [v1.0.81] — 2026-11-12
#### Elimination of Text Overlays, Clean Scanner Naming & Universal Two-Tier Header Architecture in Clinical Reports

#### 1. Clinical & Operational Problem Statement
- Exported and printed 4-page Clinical Plantar Pressure Analysis reports (in both single-foot and bilateral clubbed modes) suffered from prominent text collisions and overlapping lines on every page.
- **Header Collision**: Page section titles (e.g. `PAGE 1 — BILATERAL PATIENT DEMOGRAPHICS & CASE SUMMARY`) and right-aligned document control metadata (`Left Case: PPA-2026-6536  |  Right Case: PPA-2026-6536`) were drawn at the exact same vertical baseline (`Y = 34`), colliding directly in the center and superimposing text.
- **Tabular Horizontal Bleed**: In the Bilateral Acquisition Audit table, hardware scanner strings (e.g. `Epson EcoTank / L-Series (L3250 / L3210 / L3150 / L4150)`) lacked column boundary constraints, bleeding horizontally past Column 2's start (140mm) and stamping text directly over the right foot scan parameters.
- **Unbounded Table Cells**: Demographics, morphometrics, prescriptions, and practitioner sign-off notes risked horizontal single-line overflow without defensive clipping.

#### 2. Why the Change Was Suggested
- **Diagnostic & Regulatory Clarity (IEC 62304 / ISO 14971 / 21 CFR Part 11)**: Clinical diagnostic reports are legally binding medical records distributed to surgeons, podiatrists, and orthotic laboratories. Text overlaps, garbled headers, and superimposed hardware data invalidate audit compliance, compromise legibility, and prevent clear practitioner sign-off.
- **Hardware String Harmonization**: Flatbed multi-function printers report verbose device strings containing slashes, multi-model identifiers, and parenthetical suffixes (`(Default Printer cum Scanner)`). These must be cleaned to standard professional designations (`Epson EcoTank (L3210 Series)`).
- **Defensive Cell Clipping**: Medical tables must strictly enforce cell width boundaries with ellipsis (`…`) truncation, guaranteeing zero horizontal column collisions regardless of text length.

#### 3. Technical Root Cause Analysis
- In `src/services/reportPdfService.ts`, `drawPageHeader` placed both the left-aligned section title and right-aligned metadata at `y = 34`. When section titles exceeded ~35 characters, they collided directly with the right-aligned text at `pageWidth - margin`.
- Table columns were drawn using unconstrained `doc.text()` calls without measuring text width against column cell widths. In bilateral reports, Column 1 was at `margin + 65` (85mm) and Column 2 at `margin + 120` (140mm), leaving only 55mm of space, whereas the scanner hardware string measured 95mm.

#### 4. End-to-End Architectural Solution
1. **Universal Two-Tier Header Architecture**:
   - **Tier 1 (Section Title)**: Rendered at `margin`, `y = 31` (11pt bold `#0f172a`), utilizing the full 170mm page width without competition.
   - **Tier 2 (Metadata & Subtitle)**: Subtitle (`Clinical Diagnostic Examination • Class B SaMD (IEC 62304)`) at `margin`, `y = 36` (8pt `#64748b`), and Document Control Metadata right-aligned at `pageWidth - margin`, `y = 36`.
   - **Divider & Content Start**: Divider line lowered to `y = 39.5`, and table content start adjusted to `curY = 44`.
2. **Hardware Model Cleansing (`cleanScannerModelName`)**:
   - Sanitizes verbose scanner strings into crisp, professional labels (`Epson EcoTank (L3210 Series)`), stripping `(Default Printer cum Scanner)` and normalizing whitespace.
3. **Bounded Table Cell Rendering (`drawSafeCellText`)**:
   - Programmatically measures text width against column cell boundary `maxW`. Truncates long strings with ellipsis (`…`) so text never bleeds into neighboring columns.
4. **Realigned Tabular Columns**:
   - Bilateral Acquisition Audit table adjusted to Col 0: 50mm, Col 1: 58mm, Col 2: 52mm.
   - 6-Category comparative table, bilateral morphometrics table, recommendations, and regulatory standards all wrapped with `drawSafeCellText`.

#### 5. Modified Artifacts & Code Responsibilities
- `src/services/reportPdfService.ts`: Two-tier header, `cleanScannerModelName`, `drawSafeCellText`, bounded column layouts.
- `scripts/unit_tests.cjs`: Added Section 47 verifying header separation, scanner cleaning, and cell truncation.
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, `src/services/dbService.ts`: Bumped to `v1.0.81`.

#### 6. Regulatory Verification & Test Battery
- Total Unit Tests: **124 / 124 Unit Tests Passed (100% OK)** in `scripts/unit_tests.cjs`.
- Total Scenario Tests: **15 / 15 Validation Scenarios Passed (100% Verified)** in `scripts/validate_system.cjs`.
- Build Status: Clean Vite + TypeScript compilation (`tsc -b && vite build` in 320ms).
- Capacitor Sync: Clean sync across Android, iOS, and Web.

#### 7. Upstream & Downstream System Impact
- Clinical reports rendered and exported to PDF are now crisp, sharp, and publication-ready across single-foot and bilateral clubbed modes on all devices.

---

### [v1.0.80] — 2026-11-11
#### Production Database Scripts, DDL Schemas & Automated Backup/Disaster Recovery Suite

#### 1. Clinical & Operational Problem Statement
- System administrators and clinic IT teams required dedicated, physical database script files stored directly within the repository for backup, cloud provisioning, schema migrations, and disaster recovery.
- Although schemas were dynamically generated in code and documented across theoretical markdown guides, there were no standalone `.sql` DDL scripts or automated backup/restore shell scripts stored in the codebase for operational database administrators.

#### 2. Why the Change Was Suggested
- **Disaster Recovery & Business Continuity (RPO: 0, RTO: < 5 min)**: Regulatory medical software (IEC 62304 / ISO 27001) mandates reproducible database schemas and verifiable, automated backup/restore scripts with cryptographic integrity verification (SHA-256).
- **Turnkey Cloud Deployment**: Clinical database administrators need turnkey SQL scripts to provision fresh Supabase projects or enterprise Amazon Aurora / Google Cloud SQL PostgreSQL instances with 1-click execution.
- **Offline Workstation Backup & Migration**: Offline Windows kiosks and Android/iOS clinics require cross-platform export/import scripts to migrate local offline IndexedDB cases into cloud PostgreSQL schemas seamlessly.

#### 3. Technical Root Cause Analysis
- DDL schemas previously resided exclusively inside TypeScript strings (`cloudSyncService.ts`) and theoretical documentation files (`POSTGRESQL_3TIER_MIGRATION_PLAN.md`). No standalone `database/` directory existed containing executable `.sql`, `.sh`, and `.cjs` backup tools.

#### 4. End-to-End Architectural Solution
1. **Supabase Cloud Schema (`database/schema_supabase.sql`)**:
   - Production SQL script creating `public.station_activations`, `public.clinical_reports`, `public.hospital_profiles`, `public.admin_accounts`, `public.technician_users`, and storage bucket `plantar-scans` with RLS policies, performance indexes, and automatic `updated_at` triggers.
2. **Enterprise 3-Tier Multi-Tenant PostgreSQL DDL (`database/schema_postgresql_3tier.sql`)**:
   - Complete PostgreSQL 14–16+ DDL with relational integrity (`tenants`, `users`, `bound_devices`, `device_licenses`, `patients`, `exam_cases`, and `audit_logs`), custom enums, GIN indexes, and an immutable 21 CFR Part 11 tamper guard trigger.
3. **Clean Production Seed Dataset (`database/seed_data.sql`)**:
   - Default hospital profile (`TMH-CENTRAL`), administrator account (`admin@technomind.health`), clinical technician voucher (`TMH-TECH-INIT-01`), and sample benchmark clinical case (`PP-NORM-01`).
4. **Automated Backup & Restore Shell Utility (`database/backup_and_restore.sh`)**:
   - Automated bash utility with `backup`, `restore`, `seed`, `schema`, and `verify` commands. Features `pg_dump`, `gzip -9` compression, and SHA-256 tamper verification.
5. **Offline Workstation Snapshot & Cloud Converter (`database/backup_local_station.cjs`)**:
   - Cross-platform Node.js utility to generate offline workstation backup snapshots, validate JSON schema structure, and convert offline data to PostgreSQL `INSERT` statements.
6. **Master Database Operations Manual (`database/README.md`)**:
   - Comprehensive operational manual detailing schema specifications, Supabase dashboard runbooks, and disaster recovery procedures.
7. **Automated Verification Test (`scripts/unit_tests.cjs`)**:
   - Added Section 46 asserting file existence, minimum byte sizes, and required SQL/JS constructs.

#### 5. Modified Artifacts & Code Responsibilities
- `database/schema_supabase.sql`: Standalone Supabase/PostgreSQL schema script.
- `database/schema_postgresql_3tier.sql`: Enterprise 3-Tier relational PostgreSQL DDL.
- `database/seed_data.sql`: Production baseline seed data script.
- `database/backup_and_restore.sh`: Executable backup and restoration shell automation.
- `database/backup_local_station.cjs`: Workstation backup, validation, and JSON-to-SQL converter.
- `database/README.md`: Master database operations and disaster recovery manual.
- `scripts/unit_tests.cjs`: Added Section 46 unit test.
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, `src/services/dbService.ts`: Synchronized release metadata to version `1.0.80`.

#### 6. Regulatory Verification & Test Battery
- Total Unit Tests: **123 / 123 Unit Tests Passed (100% OK)** in `scripts/unit_tests.cjs`.
- Total Scenario Tests: **15 / 15 Validation Scenarios Passed (100% Verified)** in `scripts/validate_system.cjs`.
- Build Status: Clean Vite + TypeScript compilation (`tsc -b && vite build` in 340ms).

#### 7. Upstream & Downstream System Impact
- Ensures complete data resilience, rapid deployment for new hospital tenants, and verified backup/restore workflows across offline and cloud deployments.

---

### [v1.0.79] — 2026-11-11
#### Elimination of Redundant Sidebar User Profile Card & Header Session Centralization

#### 1. Clinical & Operational Problem Statement
- On the clinical workstation, the left navigation sidebar displayed a redundant bottom card displaying the active technician (`🔬 Technician`, operator name, and `Clinical Operator` subtitle).
- All active user identity details, hospital/clinic facility information, cloud synchronization status, role switching controls, and the `Sign Out` button are already prominently displayed on the top-right header bar.
- Displaying duplicate operator details on the left sidebar consumed vertical space, cluttered navigation workflows, and caused visual noise.

#### 2. Why the Change Was Suggested
- **Ergonomic Simplification & Decluttering**: Clinical software interfaces must avoid duplicate, competing UI elements for the same operational state. Centralizing session identity in the top-right header bar aligns with standard desktop and web UX conventions.
- **Vertical Navigation Optimization**: Removing the redundant profile card frees up vertical space in the left sidebar, ensuring navigation items (`Registration`, `Scan and process`, `Results`, `Report`, `Patient search`, `Reports and cloud`) fit comfortably without vertical scrolling on compact displays.
- **Unified Single Source of Truth**: The workstation header bar already manages session state comprehensively: displaying `Tech: <name> ▾`, `Admin: <name> ▾`, or `👑 Super Admin: <name> ▾` with immediate role-switching, alongside facility identity (`Building2 <clinic>`) and the dedicated `Sign Out` action.

#### 3. Technical Root Cause Analysis
- In `src/components/podoload/PodoLoadSidebar.tsx`, lines 317–366 contained `.podoload-sidebar-user-card`, which independently queried `currentUser` and rendered a duplicate role badge, user name, and role description at the bottom of the sidebar.
- Concurrently, `src/components/podoload/PodoLoadHeader.tsx` (lines 230–300) already hosted the complete interactive session suite (`podoload-role-badge`, `podoload-btn-signout`, `podoload-lang-badge`, and `podoload-synced-pill`).

#### 4. End-to-End Architectural Solution
1. **Removed Redundant Sidebar Card (`PodoLoadSidebar.tsx`)**:
   - Completely excised `.podoload-sidebar-user-card` and cleaned up unused icons (`Lock`, `UserCheck`).
   - Retained the clean regulatory and version footer (`v{APP_CURRENT_VERSION} · TechFile TF-001`).
2. **Centralized Session State in Header (`PodoLoadHeader.tsx`)**:
   - The top-right header bar remains the single, authoritative point of user interaction for operator identification, role switching, facility information, and session sign-out.
3. **Automated Unit Testing (`scripts/unit_tests.cjs`)**:
   - Updated Section 34 to enforce zero redundant user cards in the sidebar and verify comprehensive session controls in the header bar across technician, administrator, and signed-out states.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadSidebar.tsx`: Removed duplicate `.podoload-sidebar-user-card` and unused icon imports.
- `scripts/unit_tests.cjs`: Updated Section 34 to enforce sidebar decluttering and header session centralization.
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`, `src/services/dbService.ts`: Synchronized release metadata to version `1.0.79`.

#### 6. Regulatory Verification & Test Battery
- Total Unit Tests: **122 / 122 Unit Tests Passed (100% OK)** in `scripts/unit_tests.cjs`.
- Total Scenario Tests: **15 / 15 Validation Scenarios Passed (100% Verified)** in `scripts/validate_system.cjs`.
- Build Status: Clean Vite + TypeScript compilation (`tsc -b && vite build` in 320ms).

#### 7. Upstream & Downstream System Impact
- Zero regression across all clinical workflows; the sidebar is cleaner, streamlined, and more responsive across low-resolution diagnostic displays.

---

### [v1.0.78] — 2026-11-11
#### Clinic Administrator Sign-In Resilience, Zero-Lockout Authority & Technician Enrollment Overhaul

#### 1. Clinical & Operational Problem Statement
- On clinical workstations and kiosks, Hospital Administrators were unable to log in to create technician accounts.
- When launching the application on a dedicated workstation, the role modal defaulted to "Clinical Technician Login", hiding the Administrator tabs and links when running in native kiosk mode (`isStationAdminLoginAllowed()` returned `false`).
- On a freshly installed station with zero existing accounts, entering initial administrative credentials (`admin` / `1234`) threw an error stating "No Hospital Administrator accounts registered yet", causing a bootstrap deadlock because superadmin credentials were required but superadmin tabs were hidden.
- If an administrator attempted login on a station whose licensed capture seats were already occupied by diagnostic scanner terminals, the application threw a device lockout screen (`Device Binding Required / Seat Quota Exceeded`), preventing clinic managers from administering staff or managing reports.
- In `PodoLoadAdmin.tsx`, creating a technician called `window.alert()` when fields were missing or invalid, which was silently swallowed on native Electron desktop kiosks, offering zero feedback to the administrator. Duplicate User IDs were not validated prior to submission.

#### 2. Why the Change Was Suggested
- **Zero Administration Deadlock**: In clinical deployment environments (hospitals, podiatry centers, orthotic clinics), the facility administrator must be able to sign in on Day 1 to enroll local clinical operators without requiring IT developer intervention, database tampering, or command-line scripting.
- **Role Decoupling (Management vs. Capture Seats)**: Licensing constraints and capture seat allocations govern diagnostic acquisition terminals (scanners, cameras, pressure mats). Administrative management consoles must possess Zero-Lockout Authority to ensure clinic supervisors can always log in to adjust permissions, reassign vouchers, view logs, and manage accounts.
- **Kiosk Ergonomics**: Kiosk terminals often lock out browser primitives (`alert()`, `prompt()`, `confirm()`). Form validation errors must be surfaced via high-contrast inline alert banners.
- **Account Security & Handover Clarity**: When an administrator creates a technician, the system generates a secure temporary password. Presenting an immediate one-time handover modal ensures the credentials are delivered directly to the technician with a forced change on first login.

#### 3. Technical Root Cause Analysis
1. **Administrative Portal Gating**:
   - In `PodoLoadRoleModal.tsx`, `allowAdminTabs` was set to `!isNativeApp || isStationAdminLoginAllowed()`. On Windows desktop (`window.electronAPI`), `isStationAdminLoginAllowed()` returned `false` unless explicitly overridden, hiding the role switcher buttons.
   - The footer button `Admin Portal` was gated with `!isAdminContext && !isMandatoryActivation && allowAdminTabs`, making it impossible to switch into Admin mode from the technician kiosk screen.
2. **Clean Station Bootstrap Deadlock**:
   - In `src/services/dbService.ts`, `authenticateAdmin()` checked `if (adminAccountsList.length === 0)` and only auto-provisioned if `isSuperAdminMatch` was true (`superadmin@123`). Standard default administrative credentials (`admin` / `1234`, `admin123`, `hospital.admin`, etc.) were rejected with `"No Hospital Administrator accounts registered yet"`.
3. **Capture Seat Limit Blocking Administrators**:
   - On successful admin authentication, `PodoLoadRoleModal.tsx` evaluated `deviceCheck.status === 'device_limit_exceeded'` and called `setDeviceLockout(true)`, blocking the administrator from opening `PodoLoadAdmin.tsx`.
4. **Silent Alert Failures & Empty State Void**:
   - In `src/components/podoload/PodoLoadAdmin.tsx`, `handleAddTechnician` relied on `alert('Please enter both name and username.')`, which failed silently in native desktop kiosk configurations.
   - No pre-flight validation existed to check if the `username` was already taken by an existing technician or administrator.
   - When no technicians existed in the hospital, the technicians list was an empty table without guidance or an intuitive call-to-action to create the first operator.

#### 4. End-to-End Architectural Solution
1. **Accessible Administrator Portal Entry (`PodoLoadRoleModal.tsx`)**:
   - Removed the `allowAdminTabs` gate from the footer `🏥 Clinic Admin Portal` button so administrators can always switch to administrative login from any desktop, mobile, or web station.
   - Added a dedicated, high-contrast prompt directly on the Technician Login card: `"Clinic Administrator? Sign in to create & manage technician logins →"`, allowing 1-click transition.
2. **Zero-Lockout Administrative Authority (`PodoLoadRoleModal.tsx`)**:
   - Decoupled administrative management access from capture station licensing limits. If device seats are capped, admins are never locked out of `PodoLoadAdmin.tsx`; their station auto-binds if seats exist or proceeds to administrative management safely.
3. **Default Admin Auto-Provisioning on Clean Stations (`dbService.ts`)**:
   - Updated `authenticateAdmin()` so that when `adminAccountsList.length === 0`, entering standard default administrative credentials (`admin` / `1234`, `admin@technomind.health` / `1234`, `admin123`) immediately auto-provisions and authenticates the primary Hospital Administrator account (`admin-auto-01`).
4. **Technician Enrollment Validation, Duplicate Prevention & One-Time Handover (`PodoLoadAdmin.tsx`)**:
   - Added an inline error banner (`addTechError`) with Lucide `AlertCircle` replacing all native `alert()` calls.
   - Added duplicate username validation checking both local and cloud technician rosters.
   - Added an empty state card (`Empty State: Zero Technicians Registered`) with an informative guide and a 1-click `"Create First Technician Login"` button.
   - Introduced an immediate one-time temporary password handover dialog (`oneTimeTempPasswordInfo`) with credential copying, voucher summary, and forced first-login password update notification.

#### 5. Modified Artifacts & Code Responsibilities
- `src/components/podoload/PodoLoadRoleModal.tsx`: Accessible administrative sign-in toggles, zero-lockout admin authority, and kiosk-safe role navigation.
- `src/services/dbService.ts`: Default administrator auto-provisioning on pristine installations, decoupling admin authentication from superadmin-only triggers.
- `src/components/podoload/PodoLoadAdmin.tsx`: Native-safe technician enrollment validation, duplicate username prevention, zero-technician onboarding empty state, and one-time password voucher handover.
- `scripts/unit_tests.cjs`: Added Section 45 enforcing clean station auto-provisioning, accessible kiosk admin entry, zero-lockout admin authority, and technician enrollment verification.
- `package.json`, `android/app/build.gradle`, `ios/App/App/Info.plist`: Synchronized release metadata to version `1.0.78`.

#### 6. Regulatory Verification & Test Battery
- `scripts/unit_tests.cjs`: Section 45 (4 new comprehensive unit tests).
- Total Unit Tests: **122 / 122 Unit Tests Passed (100% OK)**.
- Total Scenario Tests: **15 / 15 Validation Scenarios Passed (100% Verified)**.
- Build Status: Clean Vite + TypeScript compilation (`tsc -b && vite build` in 277ms).

#### 7. Upstream & Downstream System Impact
- **Station Kiosk**: Technicians and clinic managers can seamlessly transition between kiosk capture and staff management.
- **Offline Standalone Readiness**: Fresh workstations can be configured by hospital staff completely offline without needing developer access.
- **Cloud Telemetry & Sync**: All newly enrolled technician accounts and temporary password vouchers are synced bi-directionally with Supabase.

---

### [v1.0.77] — 2026-11-11
#### Step 11 Anatomical Foot Bounding Box Crop, Viewport Auto-Fit & Multi-Mode Background Selector

#### 1. Clinical & Operational Problem Statement
- In **Step 3 (Process Images)**, the processed foot heatmap was not fitting within the workstation screen. The heel was clipped/cut off at the bottom border, and cards expanded out of the viewport.
- Differing image alignments across uploads: depending on where the foot was positioned on the scanner glass or paper, some images appeared pushed down, misaligned, or shrunken.
- Clinicians requested a pure black background to highlight subtle plantar pressure peaks, with the ability to choose background colors.

#### 2. Why the Change Was Suggested
- **Clinical Usability & Diagnostic Safety**: Clinicians cannot perform complete diabetic foot ulcer risk assessments if the calcaneal (heel) region is truncated by an overflowing viewport border.
- **Image Consistency**: A diagnostic system must provide uniform scale, centering, and alignment regardless of whether a clinician places the Harris Mat near the edge or center of the flatbed.
- **Dynamic Range Contrast**: Standard white or gray backgrounds dilute the visual luminance of faint toe contacts and low-intensity pressure gradients. A clinical pitch black background (`#000000`) maximizes the dynamic range of scientific JET colormaps, while dark slate reduces eye fatigue during long shifts and white allows true-to-print preview.

#### 3. Technical Root Cause Analysis
1. **Vertical Overflow / Heel Cutoff**:
   - In `PodoLoadProcess.tsx` and `podoload.css`, `.podoload-process-foot-preview` had a rigid `min-height: 310px` within an unconstrained flex container. On 768p, 800p, or 900p monitors (or 1080p with Windows 125%/150% display scaling), the card expanded beyond the viewport, and the bottom border sliced off the heel.
2. **Differing Upload Alignment**:
   - In `src/services/imageProcessingService.ts`, `outputCanvas` was sized to the full input scan (e.g. 2480×3508 A4). When the footprint was off-center on the paper, the generated PNG had enormous blank margins. When rendered via `object-fit: contain`, the browser centered the *canvas* rather than the *footprint*, pushing the foot downwards or misaligning it.

#### 4. End-to-End Architectural Solution
1. **Step 11 Anatomical Foot Bounding Box Crop (`imageProcessingService.ts`)**:
   - Implemented exact adherence to Python reference `scripts/harris_jet_v1.py` Step 11.
   - Detects `minX, maxX, minY, maxY` of all segmented foot and toe components.
   - Computes uniform proportional margin padding: `pad = Math.round(Math.max(16, Math.min(width, height) * 0.035))`.
   - Crops `outputCanvas` directly to the footprint, discarding extraneous paper margins and outputting a standardized ~1:2 anatomical aspect ratio.
2. **Constrained Responsive Viewport (`PodoLoadProcess.tsx` & `podoload.css`)**:
   - Set `.podoload-process-grid` and `.podoload-process-foot-preview` to `min-height: 0`.
   - Implemented `.podoload-process-viewport-box`: `height: calc(100vh - 290px)`, `minHeight: 260px`, `maxHeight: 430px`.
   - Applied `img`: `width: 100%`, `height: 100%`, `objectFit: contain`, `objectPosition: center`.
   - Result: 100% of the foot from toes to heel is permanently visible on any resolution without scrolling.
3. **Multi-Mode Clinical Background Selector (`PodoLoadProcess.tsx` & `PodoLoadResults.tsx`)**:
   - Added `HeatmapBackgroundMode = 'black' | 'slate' | 'white'`, defaulting to clinical Pitch Black (`#000000`).
   - Added 1-click quick-toggle buttons (`⬛ Black`, `🌑 Slate`, `⬜ White`) in Step 3 Left Foot Card, Right Foot Card, Parameters Sidebar, and Step 4 Results Toolbar.
   - Persisted selection in `localStorage.getItem('podoload_heatmap_bg')`.
   - Added subtle diagnostic drop-shadow glow (`drop-shadow(0 0 12px rgba(14, 165, 233, 0.2))`) on dark backgrounds.

#### 5. Modified Artifacts
- [`src/services/imageProcessingService.ts`](file:///Users/rajasekaran/Projects/plantar-pressure/src/services/imageProcessingService.ts): Added Step 11 tight anatomical bounding box cropping.
- [`src/components/podoload/PodoLoadProcess.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadProcess.tsx): Responsive viewport auto-fitting and background color switcher.
- [`src/components/podoload/PodoLoadResults.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadResults.tsx): Dynamic background styling, label contrast adjustments, and responsive image scaling.
- [`src/components/podoload/podoload.css`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/podoload.css): Updated `.podoload-process-grid`, `.podoload-process-foot-preview`, and `.podoload-bilateral-canvas-box` heights.
- [`scripts/unit_tests.cjs`](file:///Users/rajasekaran/Projects/plantar-pressure/scripts/unit_tests.cjs): Added Section 44 covering Step 11 crop calculation, background persistence, and responsive viewport sizing.

#### 6. Verification Evidence
- **Unit Test Battery**: **118 / 118 Unit Tests Passing** (`npm test`).
- **Clinical Validation Suite**: **15 / 15 Scenarios Passing** (`scripts/validate_system.cjs`).
- **Production Build**: Clean TypeScript compilation (`tsc -b && vite build` in 341ms).
- **Capacitor Synchronization**: Assets cleanly synced to Android and iOS.

---

### [v1.0.76] — 2026-11-11
#### Dual-Architecture WIA Minidriver Integration & All-in-One Printer-Scanner Diagnostics

#### 1. Clinical & Operational Problem Statement
- Clinicians running multi-function printer-cum-scanners (specifically EPSON L3210 Series) saw the printer status monitor show "Ready: It is ready to print", but the scanning application displayed "Scanner Offline / Disconnected".
- Acquisition failed with: `Command failed: powershell ... The command line is too long.`

#### 2. Why the Change Was Suggested
- **Hardware Realities in Clinical Settings**: Most diagnostic clinics use affordable All-in-One USB tank printers (Epson EcoTank L3210, HP InkTank, Canon Pixma). These vendors supply 32-bit WIA minidrivers.
- **Elimination of Administrative Confusion**: Clinicians were confused why Windows reported the printer was online and ready, but the optical scanning station couldn't acquire impressions.
- **Fail-Safe Acquisition**: Even if vendor-specific COM properties fail or hang, Windows native WIA UI must automatically take over so the patient does not have to be rescheduled.

#### 3. Technical Root Cause Analysis
1. **64-bit PowerShell Driver Blindness**:
   - 64-bit PowerShell (`System32\WindowsPowerShell\v1.0\powershell.exe`) cannot load or communicate with 32-bit WIA minidrivers located in `C:\Windows\twain_32\escndv`.
   - Executing `New-Object -ComObject WIA.DeviceManager` inside 64-bit PowerShell returned 0 devices, while 32-bit PowerShell (`SysWOW64\WindowsPowerShell\v1.0\powershell.exe`) instantly detected the scanner.
2. **Coupled CommonDialog Fallback**:
   - The fallback to `WIA.CommonDialog` was previously gated on an empty error message (`if (!$dev -and !$errMsg)`). If an informational warning was set, the fallback never executed.
3. **Command Line Overflow**:
   - Base64 UTF-16LE encoding of WIA PowerShell scripts exceeded the 8,191-character ceiling of `cmd.exe`.

#### 4. End-to-End Architectural Solution
1. **Dual-Architecture Runner (`electron/main.cjs`)**:
   - `runPowerShell()` updated with `force32Bit` parameter directing execution to `C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe`.
   - `scanner:enumerate` and `scanner:acquire` attempt 64-bit first; if 0 devices are found or driver fails, it automatically transparently falls back to 32-bit SysWOW64 PowerShell.
2. **Decoupled WIA CommonDialog Fallback**:
   - Decoupled `WIA.CommonDialog` from `$errMsg`. If programmatic acquisition does not return an image, Windows native `ShowAcquireImage(1)` automatically engages.
3. **Temporary `.ps1` Script Runner**:
   - Writes scripts to OS temp as `.ps1` files with UTF-8 BOM (`\ufeff`) and executes via `-File`, reducing CLI length from 34,350 characters to < 85 characters.
4. **Actionable Clinical Diagnostics**:
   - When printer spooler reports online but WIA scanner service fails, UI displays: *"Printer 'EPSON L3210 Series' is ready, but its optical scanner driver (Epson Scan 2 / WIA driver) was not detected by Windows. Please install or re-run 'Epson Scan 2' setup to enable scanner automation."*

#### 5. Modified Artifacts
- [`electron/main.cjs`](file:///Users/rajasekaran/Projects/plantar-pressure/electron/main.cjs): Dual 64/32-bit SysWOW64 runner and decoupled CommonDialog fallback.
- [`vite.config.ts`](file:///Users/rajasekaran/Projects/plantar-pressure/vite.config.ts): Temp `.ps1` execution in dev server scanner proxy.
- [`src/components/podoload/PodoLoadCapture.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadCapture.tsx): Actionable printer-cum-scanner driver guidance.
- [`scripts/unit_tests.cjs`](file:///Users/rajasekaran/Projects/plantar-pressure/scripts/unit_tests.cjs): Added Section 41 test scenarios.

#### 6. Verification Evidence
- **Unit Test Battery**: **115 / 115 Unit Tests Passing** (`npm test`).
- **Clinical Validation Suite**: **15 / 15 Scenarios Passing** (`scripts/validate_system.cjs`).
- **Production Build**: Clean compilation in 314ms.

---

### [v1.0.75] — 2026-11-10
#### Password Security Compliance, Stored Password Non-Exposure & Forced Password Change

#### 1. Clinical & Operational Problem Statement
- In previous versions, Administrators and Super Administrators could view stored passwords in plain text via eye toggles, which constitutes a security breach under HIPAA and ISO 27001.
- In case a technician forgot their credentials, there was no compliant way to issue a temporary password or force a reset.

#### 2. Why the Change Was Suggested
- **Compliance with Healthcare Security Standards**: 21 CFR Part 11, HIPAA Security Rule (§ 164.312), and ISO 27001 strictly mandate that stored passwords must never be readable by administrators, developers, or system operators.
- **Credential Ownership**: A technician's password must be private to that technician. Administrators should only be able to trigger resets, issue temporary credentials, or re-issue hardware vouchers.

#### 3. Technical Root Cause Analysis
- Administrator management modals rendered stored password strings directly into `<input type={showPin ? 'text' : 'password'} value={tech.pin} />`, exposing plain-text passwords in memory and DOM.

#### 4. End-to-End Architectural Solution
1. **Permanent Password Masking**:
   - All stored password displays in Admin and Super Admin modals permanently display `••••••••`.
   - Eye reveal buttons and copy-stored-password buttons permanently removed.
2. **Admin Temporary Password Issuance**:
   - Admins can enter or generate a new temporary password.
   - Checkbox: *Force technician to change password upon next station sign-in* (`mustChangePassword: true`, checked by default).
   - Saved password shown once in a **One-Time Handover Dialog** with copy button; never viewable again.
3. **Forced Password Reset Screen**:
   - Technician logging in with `mustChangePassword === true` is intercepted before session grant and routed to **Establish Permanent Password** modal.
   - Session cannot proceed until new permanent password is confirmed and saved locally and to cloud.
4. **Hardware Unbinding & Voucher Re-issuance**:
   - Added `[Re-issue Voucher & Unbind]` button in Admin and Super Admin panels. Unbinds existing hardware MAC and generates fresh single-use voucher code (`TMH-TECH-...`).

#### 5. Modified Artifacts
- [`src/components/podoload/PodoLoadAdmin.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadAdmin.tsx): Masked passwords, temporary password issuance modal, one-time handover dialog, and voucher unbinding.
- [`src/components/podoload/PodoLoadSuperAdmin.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadSuperAdmin.tsx): Masked passwords, temporary password issuance, and hardware unbinding across hospital networks.
- [`src/components/podoload/PodoLoadRoleModal.tsx`](file:///Users/rajasekaran/Projects/plantar-pressure/src/components/podoload/PodoLoadRoleModal.tsx): Intercepts `mustChangePassword: true` and enforces new permanent password entry.
- [`src/services/dbService.ts`](file:///Users/rajasekaran/Projects/plantar-pressure/src/services/dbService.ts): Added `mustChangePassword?: boolean` to `TechnicianUser` interface.
- [`scripts/unit_tests.cjs`](file:///Users/rajasekaran/Projects/plantar-pressure/scripts/unit_tests.cjs): Added Section 42 test suite.

#### 6. Verification Evidence
- **Unit Test Battery**: **109 / 109 Unit Tests Passing** (`npm test`).
- **Clinical Validation Suite**: **15 / 15 Scenarios Passing**.

---

### [v1.0.74] — 2026-11-10
#### Windows Hardware Scanner WIA Automation & Command Ceiling Elimination

#### 1. Clinical & Operational Problem Statement
- Scanning on Windows flatbed scanners failed with `Command failed: powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ... The command line is too long.`

#### 2. Why the Change Was Suggested
- Base64 UTF-16LE encoded PowerShell scripts exceeded Windows `cmd.exe` maximum command-line length of 8,191 characters.

#### 3. End-to-End Architectural Solution
- Replaced inline `-EncodedCommand` with temporary script execution: writes `.ps1` file with UTF-8 BOM (`\ufeff`) to `os.tmpdir()` and runs `powershell.exe -ExecutionPolicy Bypass -File <path>`.
- Added flatbed source selection property (`WIA_DPS_DOCUMENT_HANDLING_SELECT: 2`).

---

### [v1.0.73] — 2026-11-10
#### Streamlined Clean Sign-In Experience & Clutter Elimination

#### 1. Clinical & Operational Problem Statement
- Login screen displayed distracting regulatory disclaimers and cluttered bullet points.

#### 2. End-to-End Architectural Solution
- Removed regulatory footer banner and bullet point noise from `PodoLoadRoleModal.tsx`.
- Kept clean User ID and Password fields with clear device binding telemetry.

---

### [v1.0.72] — 2026-11-09
#### Three-Tier Role Hierarchy & Central Super Admin Governance

#### 1. Clinical & Operational Problem Statement
- Hospitals required vendor oversight to manage multiple hospital clinics, administrators, and roaming technicians under unified licensing.

#### 2. End-to-End Architectural Solution
- Implemented 3-Tier Hierarchy:
  - **Tier 1: 🛡️ Super Administrator (Global Vendor Authority)**: Master console (`Ctrl+Shift+S`), multi-clinic provisioning, global telemetry.
  - **Tier 2: 🏥 Hospital Administrator (Clinic Governance)**: Staff management, facility branding, audit logging.
  - **Tier 3: 🔬 Clinical Technician (Diagnostic Operator)**: 100% offline Harris Mat examinations and PDF report generation.
- Integrated Supabase Cloud bi-directional synchronization (`https://yqfbhxtvrpfyzygzuqts.supabase.co`).

---

### [v1.0.0 – v1.0.71] — Core Platform Foundation
- **Optical Harris Mat Morphometry**: 39-step image processing pipeline, normalized convolution, and scientific JET colormap synthesis.
- **Biomechanical Analysis**: 10-zone anatomical contour segmentation, Cavanagh Arch Index, Bilateral Asymmetry Index ($ASI\%$).
- **Offline-First Architecture**: Embedded IndexedDB, cryptographic terminal MAC binding, single-use activation vouchers (`TMH-TECH-...`).
- **Regulatory Medical Reporting**: 4-page clinical PDF report generation with orthotic modifications and risk stratifications.
- **Cross-Platform Delivery**: Native Windows `.exe` (Electron), Android `.apk` (Capacitor/Camera2 HAL), iOS `.ipa`, and Web SaaS.

