# PodoPress — 12-Point Clinical Audit, Root-Cause Analysis & Fix Documentation (`v1.0.121`)

**Release Tag:** `v1.0.121` (`7e77331`)  
**Verification Status:** `15/15` Clinical Validation Scenarios · `149/149` Unit Tests · `25/25` E2E Runtime Checks · `tsc -b && vite build` Clean

---

## Detailed Question-by-Question Audit & Resolution

### 1. Question
> *Change the message " Scan in progress" while scanning the images in both sides..*

- **What was happening:** `PodoLoadCapture.tsx` displayed verbose, inconsistent multi-step status strings (`Connecting to ...`, `Streaming optical frame...`, `Scanning Left Foot document...`, `Querying hardware scanner connection...`).
- **How it was fixed:** Standardized `setPhase('Scan in progress')` across optical and hardware acquisition paths for both Left and Right sides in `src/components/podoload/PodoLoadCapture.tsx` (`L394–L452`, `L1179`, `L1617`).

---

### 2. Question
> *Last seen or set 3D images should come in the report.. Also, if you add all the like left view, right view and both left and right view in the 3D image report..*

- **What was happening:** `PodoLoadReport.tsx` regenerated default 3D snapshots from scratch using hardcoded defaults and only displayed Left and Right single-foot 3D boxes, ignoring the user's last-seen 3D angle/zoom/height/wireframe/theme and omitting the Bilateral (both feet) 3D view.
- **How it was fixed:**
  - Added `onUpdate3DConfig` and `emit3DState` in `src/components/podoload/PodoLoad3DView.tsx` (`L321–L358`, `L786–L820`) to persist the user's last-seen `yaw`, `pitch`, `heightScale`, `wireframe`, and `bgTheme` when navigating.
  - Added `renderBilateral3DSnapshotDataUrl` in `src/services/heatmap3DService.ts` (`L570–L598`).
  - Updated `src/components/podoload/PodoLoadReport.tsx`, `src/components/podoload/PodoLoadReportPages.tsx` (`L1189–L1211`), and `src/services/reportPdfService.ts` (`L161–L198`) to render **Left Foot · 3D View**, **Right Foot · 3D View**, and **Bilateral (Left & Right) · 3D View** in both Report Preview (Page 5) and PDF export.

---

### 3. Question
> *After the impression scanned, one side either right or left side the full cropped image is not coming and there is a ratio mismatch for both left and right scanned images.. (Important to check)*

- **What was happening:** In `src/services/impressionDetectionService.ts`, `minRowPixels` / `minColPixels` (`1.5%` of dimension) could clip narrow toe tips or heel bases, and `cropCanvas` used raw bounding-box aspect ratios (`maxX - minX` vs `maxY - minY`), causing Left and Right cropped impressions to have different aspect ratios.
- **How it was fixed:** Lowered `minRowPixels` and `minColPixels` to `0.5%` (`Math.max(4, Math.floor(dim * 0.005))`), increased clinical padding (`3.5%`, min `18px`), and framed both Left and Right cropped impressions onto a uniform `0.65` aspect-ratio bed centered on the foot (`targetAspect = 0.65`) in `src/services/impressionDetectionService.ts` (`L165–L275`).

---

### 4. Question
> *Need Option for stop scanning while scanning the image*

- **What was happening:** Once a hardware scan started (`isScanningLeft` / `isScanningRight`), there was no UI button or `AbortController` to stop/cancel the in-flight scan.
- **How it was fixed:** Added `scanAbortLeftRef` / `scanAbortRightRef` (`AbortController`), `handleStopScanning(side)`, and a **Stop Scanning** button inside the scanning overlay for both Left and Right cards in `src/components/podoload/PodoLoadCapture.tsx` (`L163–L179`, `L1176–L1196`, `L1614–L1634`), with `signal?: AbortSignal` support in `src/services/hardwareScannerService.ts` (`L187–L246`).

---

### 5. Question
> *Check the both left and right window height and width in the processed image..*

- **What was happening:** Each processed foot canvas used its own bounding-box aspect ratio, causing Left and Right processed heatmap windows to display at different visual proportions in `3 Process`.
- **How it was fixed:** Enforced a uniform `0.80` (`4:5`) output aspect ratio (`targetRatio = 0.80`) with centered foot placement on both Left and Right processed canvases in `src/services/imageProcessingService.ts` (`L1807–L1817`), matching the symmetric viewport containers in `src/components/podoload/PodoLoadProcess.tsx`.

---

### 6. Question
> *Heel width is missing in the report..*

- **What was happening:** Heel width appeared in internal tables (Pages 2–4) but was missing from the primary Page 1 bilateral summary strip and PDF Page 1 metadata strip.
- **How it was fixed:** Added **HEEL WIDTH** (`L ... · R ... mm`) alongside **FOOT LENGTH (HEIGHT)** and **FOOT WIDTH (BALL)** directly on Report Page 1 in `src/components/podoload/PodoLoadReportPages.tsx` (`L557–L569`), PDF Page 1 in `src/services/reportPdfService.ts` (`L425–L435`), and in the dedicated Dimensions Report.

---

### 7. Question
> *Draw a foot outline first and measure everything.. We need to identify the foot firts, because even small noise outside the foot also taking in to account for measurement of foot height and width..*

- **What was happening:** Small noise specks outside the main foot could enter `cleanMaskBin` and pull Height/Width endpoints, and the traced foot outline was not drawn prior to measurement overlays.
- **How it was fixed:** Raised `cleanMaskBin` minimum component area to `Math.max(45, Math.floor(largestCompLen * 0.008))` to exclude isolated external noise before tracing/measuring, and rendered the traced foot outline (`tracedOutlines`) first before drawing the Height (`L`) and Width (`W`) lines in `src/services/imageProcessingService.ts` (`L1583–L1605`, `L1836–L1850`).

---

### 8. Question
> *The pressure report background should be in white not in black in the report..*

- **What was happening:** Report Pages 1 and 3 and PDF Page 1 rendered bilateral/zone pressure maps inside dark `#0b1524` (`rgb(11, 21, 36)`) boxes.
- **How it was fixed:** Changed all pressure-map containers on Report Pages 1 & 3 (`src/components/podoload/PodoLoadReportPages.tsx` `L468–L515`, `L870–L965`) and PDF Page 1 (`src/services/reportPdfService.ts` `L376–L435`) to clean clinical white (`#ffffff` / `rgb(255, 255, 255)`) with `#cbd5e1` borders and `#0f172a` dark slate typography.

---

### 9. Question
> *If possible provide the foot width, height and heel width dimension as a separate report..*

- **What was happening:** Foot dimensions were spread across the 4-page clinical report without a dedicated single-page Dimensions Summary view.
- **How it was fixed:** Added a **Dimensions Report (L/W/Heel)** tab in `src/components/podoload/PodoLoadReport.tsx` (`L854`) and a dedicated `FOOT DIMENSIONS MEASUREMENT REPORT` page in `src/components/podoload/PodoLoadReportPages.tsx` (`L1216–L1306`) showing Left, Right, and $\Delta$ Variance for Foot Height (Length), Foot Width, Heel Width, Midfoot Minimum Width, and High Pressure Peak alongside both foot outline diagrams.

---

### 10. Question
> *Not able to view the foot height, width and high pressure in the saved report view..*

- **What was happening:** Saved `AnalysisCase` records stored only the plain `processedHeatMapDataUrl` without `annotatedDataUrl` / `rightAnnotatedDataUrl`, so opening a saved report fell back to unannotated heatmaps without Length, Width, or High Pressure overlays.
- **How it was fixed:** Added annotated overlay fields (`annotatedHeatMapDataUrl`, `rightAnnotatedHeatMapDataUrl`, lines-only and peak-only variants) to `AnalysisCase` in `src/types/index.ts` (`L155–L162`) and `src/components/podoload/PodoLoadApp.tsx` (`L838–L855`, `L1003–L1009`), plus added automatic `processHarrisMatScan` overlay reconstruction (`reconstructedLeftAnalysis` / `reconstructedRightAnalysis`) in `src/components/podoload/PodoLoadReport.tsx` (`L316–L368`) so even previously saved reports display all overlays.

---

### 11. Question
> *Sometimes when we go back for the re processing image for the same patient, the old processed image is showing instead of new processed image (Important to check)*

- **What was happening:** `PodoLoadProcess.tsx` only checked `!leftHeatmapUrl` / `!rightHeatmapUrl` on mount, so returning to `2 Capture`, re-scanning/uploading for the same patient, and navigating back to `3 Process` kept displaying the old `leftHeatmapUrl` / `rightHeatmapUrl`.
- **How it was fixed:** Cleared `leftHeatmapUrl`, `rightHeatmapUrl`, analyses, and 3D snapshots inside `onUpdateLeftFoot` / `onUpdateRightFoot` in `src/components/podoload/PodoLoadApp.tsx` (`L1429–L1443`), and added `lastProcessedRawRef` raw-scan change detection in `src/components/podoload/PodoLoadProcess.tsx` (`L229–L244`) so updated scans always trigger fresh processing.

---

### 12. Question
> *The report preview 4th page report width need to be increased.. because the text is not visible in the right most side..*

- **What was happening:** Page 4 (`L01–L15` and `W01–W09` tables alongside `165px` diagram cards) overflowed `.podoload-report-page` (`overflow: hidden`), clipping the rightmost `SOURCE` column and labels.
- **How it was fixed:** Updated Page 4 grid tracks to `minmax(0, 1fr) 136px` and `minmax(0, 1fr) minmax(0, 1fr)` in `src/components/podoload/PodoLoadReportPages.tsx` (`L1047–L1105`) and tightened `.podoload-report-table` font/padding (`0.61rem`, `0.2rem 0.28rem`) with `overflow-x: auto` on `.podoload-report-page-body` in `src/components/podoload/podoload.css` (`L2327–L2345`).
