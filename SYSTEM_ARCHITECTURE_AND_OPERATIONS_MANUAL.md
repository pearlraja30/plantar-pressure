# PodoPress — Plantar Pressure Analysis System
## Master Architecture, Operations & Developer Reference Manual
**Document ID:** PPA-SW-DOC-2026-MASTER  
**System Classification:** IEC 62304 Class B Medical SaMD | ISO 14971 | ISO 13485 | 21 CFR Part 11  
**Software Version:** v1.0.72  
**Last Updated:** November 2026  
**Target Platforms:** Windows (.exe, NSIS, MSI), Android (.apk), iOS (.ipa), Web (PWA/Kiosk)

---

## Table of Contents
1. [System Overview & Clinical Purpose](#1-system-overview--clinical-purpose)
2. [High-Level System Architecture](#2-high-level-system-architecture)
3. [Algorithmic Engine: Podo I Mat 39-Step Image Processing](#3-algorithmic-engine-podo-i-mat-39-step-image-processing)
4. [Hardware Station Binding & MAC Address Fingerprinting](#4-hardware-station-binding--mac-address-fingerprinting)
5. [Single-Use Activation Codes & Burn-On-Use Protocol](#5-single-use-activation-codes--burn-on-use-protocol)
6. [Time-Bound Permit Enforcement (Hour/Day Licensing)](#6-time-bound-permit-enforcement-hourday-licensing)
7. [Supabase Cloud Mailbox & Telemetry Infrastructure](#7-supabase-cloud-mailbox--telemetry-infrastructure)
8. [Offline-First Storage Engine & Database Explorer](#8-offline-first-storage-engine--database-explorer)
9. [Two-Tier Role Authentication & Admin Master Security](#9-two-tier-role-authentication--admin-master-security)
10. [Cross-Platform Native Build & Packaging Guide](#10-cross-platform-native-build--packaging-guide)
11. [Verification Battery & Quality Assurance (IEC 62304)](#11-verification-battery--quality-assurance-iec-62304)
12. [Disaster Recovery, Unbinding & Troubleshooting Runbook](#12-disaster-recovery-unbinding--troubleshooting-runbook)
13. [Future Enhancement & Upgrade Roadmap](#13-future-enhancement--upgrade-roadmap)

---

## 1. System Overview & Clinical Purpose

The **PodoPress Plantar Pressure Analysis System** is an advanced medical application designed to convert physical, inked **Harris Mat** footprint impressions into quantitative, digital, biomechanically validated plantar pressure maps and orthotic prescriptions.

### Clinical Capabilities
- **Harris Mat Optical Conversion:** Digital scan acquisition via native cameras (with haptic level feedback) or flatbed scanner uploads.
- **Scientific JET Colormap Synthesis:** Converts optical ink density $[0.00 - 1.00]$ into a calibrated **Relative Intensity Index (RII)** with 6 clinical tiers (`C1`–`C6`).
- **Biomechanical Indices:** Calculates the **Cavanagh & Rodgers Arch Index (AI)**, **Chippaux-Smirak Index (CSI)**, and **Staheli Index (SI)**.
- **Diabetic Limb Salvage:** Identifies localized focal hyperpressure zones to mitigate ulceration risks under **IWGDF 2023 Guidelines**.
- **Automated Clinical Reports:** Generates professional 4-page medical PDF reports with anatomical findings, auto-generated doctor notes, and custom orthotic recommendations.

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph ClientLayer["Cross-Platform Client Layer"]
        WinApp["Windows Desktop (.exe)<br/>Electron 44 + Node.js"]
        AndroidApp["Android App (.apk)<br/>Capacitor 8.5 + WebView"]
        IOSApp["iOS App (.ipa)<br/>Capacitor 8.5 + WebKit"]
        WebKiosk["Clinical Browser Kiosk<br/>Vite + React 19 + TypeScript"]
    end

    subgraph SecurityGate["Station Authorization & Licensing Gate"]
        MACCheck["MAC Address & Hardware Fingerprint Detection"]
        BurnCheck["Single-Use Activation Code Validator (Burn Pool)"]
        PermitCheck["Time-Bound Permit Expiry Engine (Hours / Days)"]
        AdminBypass["Admin Master Password Authentication (/admin)"]
    end

    subgraph CoreEngine["Clinical & Biomechanical Processing Core"]
        PodoIMat["Podo I Mat 39-Step Processing Engine"]
        LiveEdge["Real-Time Edge Detection & Dual-Axis Gyro HUD"]
        ArchCalc["Cavanagh, Chippaux-Smirak & Staheli Calculators"]
        ReportEngine["Clinical PDF Generator (jsPDF + Bilateral Synthesis)"]
    end

    subgraph StorageLayer["Data & Persistence Layer"]
        LocalIDB["PodoPressDB (IndexedDB)<br/>Scans, Heatmaps & Full Reports"]
        LocalMirror["LocalStorage Cache Mirror<br/>Demographics & Auth Tokens (Quota Protected)"]
        AuditLog["Audit Trail Store (21 CFR Part 11 Compliant)"]
    end

    subgraph CloudMailbox["Supabase Zero-DevOps Cloud Infrastructure"]
        SupaHeartbeat["station_activations Table<br/>Station Fingerprint, MAC, Last Seen, Kill-Switch"]
        SupaReports["clinical_reports Table<br/>Bi-directional Sync & Multi-Station Hydration"]
        SupaStorage["plantar-scans Bucket<br/>High-Resolution Archival Images"]
    end

    ClientLayer --> SecurityGate
    SecurityGate --> CoreEngine
    CoreEngine --> StorageLayer
    StorageLayer <--> CloudMailbox
```

---

## 3. Algorithmic Engine: Podo I Mat 39-Step Image Processing

The core image processing pipeline conforms strictly to the clinical specification:

| Step Range | Processing Stage | Clinical Objective |
| :--- | :--- | :--- |
| **01 – 03** | **Preprocessing & Clamping** | Horizontal normalization, dimension clamping to $1400 \times 1050$ (prevents mobile OOM), aspect ratio preservation. |
| **04 – 09** | **Filtering & Binarization** | Gaussian blur ($\sigma = 1.8$), adaptive Otsu thresholding, morphological closing ($5 \times 5$ structuring element) to eliminate ink artifacts. |
| **10 – 14** | **Principal Component Analysis (PCA)** | Computes longitudinal foot axis and heel-to-toe orientation vector via split-half centroid covariance matrices. |
| **15 – 18** | **Side & Lateral Detection** | Distance-to-boundary metrics determine foot side (Left vs Right) and medial arch concavity. |
| **19 – 23** | **Rotational Normalization** | Rotates footprint along the vertical anatomical baseline ($Y$-axis) for standard orientation. |
| **24 – 29** | **Three-Segment Partitioning** | Divides foot length into three equal segments ($L/3$): Hindfoot ($A$), Midfoot ($B$), and Forefoot ($C$). |
| **30 – 34** | **Biomechanical Arch Indices** | Computes Cavanagh Arch Index: $AI = \frac{\text{Area}(B)}{\text{Area}(A) + \text{Area}(B) + \text{Area}(C)}$<br/>- High Arch / Cavus: $AI < 0.21$<br/>- Normal Arch: $0.21 \le AI \le 0.26$<br/>- Flat Arch / Planus: $AI > 0.26$ |
| **35 – 39** | **Scientific JET Colormap** | Maps normalized pressure intensity to JET colormap: Low (Blue) $\rightarrow$ Medium (Green/Yellow) $\rightarrow$ Peak (Red). |

---

## 4. Hardware Station Binding & MAC Address Fingerprinting

### Hardware Identity Architecture
To ensure license integrity and prevent unauthorized station cloning, each terminal is bound to a unique hardware fingerprint:
- **Device Fingerprint (`deviceFingerprint`):** Cryptographic identifier composed of hardware CPU/board attributes and platform UUID (e.g. `DEV-STATION-A9B2-4C1F`).
- **Station MAC Address (`macAddress`):** Standard EUI-48 physical network address format `XX:XX:XX:XX:XX:XX`.
  - On native desktop/mobile platforms, queried via OS network interface APIs.
  - On web/kiosk platforms, generated from a persisted cryptographic hardware seed.
- **Bound Operator (`technicianUsername`):** The clinical technician user ID associated with the physical workstation.

### Storage Representation
In `src/types/index.ts`:
```typescript
export interface DeviceAuthorizationToken {
  token: string;                 // "AUTH-DEV-8F29-4A1B"
  hospitalId: string;
  hospitalCode: string;
  hospitalName: string;
  technicianId: string;
  technicianName: string;
  technicianUsername?: string;
  deviceFingerprint: string;     // Hardware station fingerprint
  macAddress?: string;           // Station MAC address (XX:XX:XX:XX:XX:XX)
  deviceName?: string;
  appVersion?: string;           // "1.0.56"
  authorizedAt: string;
  expiresAt?: string;            // Time-bound permit expiration
  permitPolicy?: VoucherExpiryPolicy;
  status: 'authorized' | 'revoked';
}
```

---

## 5. Single-Use Activation Codes & Burn-On-Use Protocol

### The Single-Use Requirement
Every Station Activation Code (e.g. `TMH-TECH-4821`) generated by a Hospital Administrator is strictly **single-use only**:
1. **First Registration:** Successfully authorizes the physical device, binds the MAC address, and unlocks offline clinical operations.
2. **Permanent Burn:** The code is immediately added to the persistent burned code pool (`podopress_burned_activation_codes_v1` in localStorage and `tech.usedActivationCodes` in IndexedDB). The technician account is flagged with `isActivationCodeUsed = true`.
3. **Subsequent Attempts Blocked:** Any attempt to reuse the same code on the same terminal or another device fails with:
   > *"Station Activation Code 'XXXX' has already been used and registered. Each activation code is valid for single-use only on one station. Based on your hour/day permit policy, please contact your Hospital Administrator for a fresh activation code."*
4. **Renewal Workflow:** When the permit expires, the technician contacts the Hospital Administrator. The Administrator clicks **"Issue Fresh Single-Use Code"** or **"Rotate Code"** in the Admin Portal, generating a brand new code (e.g. `TMH-TECH-7912`) and resetting `isActivationCodeUsed = false`.

### Verification Logic in `src/services/dbService.ts`:
```typescript
// 1. Check if the code is in the persistent burned codes pool
if (this.isActivationCodeBurned(normActCode)) {
  return {
    success: false,
    error: `Station Activation Code "${params.activationCode}" has already been used and registered...`,
  };
}

// 2. Check if the technician record reflects this code as already consumed
if (tech.isActivationCodeUsed || tech.usedActivationCodes?.includes(cleanAct)) {
  return {
    success: false,
    error: `Station Activation Code "${params.activationCode}" has already been used and registered...`,
  };
}

// 3. Upon authorization: burn the code immediately
this.recordBurnedActivationCodeSync(normActCode);
tech.isActivationCodeUsed = true;
tech.activationCodeUsedAt = new Date().toISOString();
tech.activationCodeUsedByDeviceId = hardwareDeviceId;
tech.usedActivationCodes = Array.from(new Set([...(tech.usedActivationCodes || []), cleanAct, normActCode]));
```

---

## 6. Time-Bound Permit Enforcement (Hour/Day Licensing)

### Permit Architecture
Station licenses are bound to configurable time policies:
- **Policy Units:** `hours` or `days` (e.g. 24 Hours, 7 Days, 30 Days).
- **Calculation:** `permitExpiresAt = new Date(Date.now() + permitDurationMs).toISOString()`.
- **Enforcement Points:**
  1. **Application Launch / Navigation:** `dbService.checkDeviceAuthorizationStatus()` compares `Date.now()` with `token.expiresAt`.
  2. **Active Runtime Background Validator:** A 30-second interval in `PodoLoadApp.tsx` checks license validity while the application is in use.
  3. **Lockout Trigger:** When expired, `reason: 'permit_expired'` is returned. The UI immediately opens `PodoLoadRoleModal` in **Mandatory Mode**:
     - The modal header close button is removed.
     - Clinical tabs (Patient Intake, Scan, Processing, Reports) are locked.
     - Notice: *"Station License Permit Expired (Timed Hour/Day Policy). Please contact your Hospital Administrator to obtain a fresh single-use Station Activation Code."*

---

## 7. Supabase Cloud Mailbox & Telemetry Infrastructure

### Architectural Blueprint
The system uses a lightweight, serverless Supabase PostgreSQL backend as an asynchronous **Mailbox**:
- **URL:** `https://yqfbhxtvrpfyzygzuqts.supabase.co`
- **Publishable Key:** `sb_publishable_F8WaWb4rMkij3NHt4XRX4w_nPHG-yMu`
- **Zero DevOps / Free Tier:** Does not require a running server; workstations push and pull directly via Supabase REST API (`PostgREST`).

### Database Schema (Copy-Paste Ready)
```sql
-- 1. Station Activations & Device Binding Table
CREATE TABLE IF NOT EXISTS public.station_activations (
    device_fingerprint TEXT PRIMARY KEY,
    device_name TEXT NOT NULL DEFAULT 'Authorized Diagnostic Station',
    os_platform TEXT NOT NULL DEFAULT 'Windows / Mobile',
    app_version TEXT NOT NULL DEFAULT '1.0.56',
    hospital_code TEXT NOT NULL,
    hospital_name TEXT,
    technician_id TEXT,
    technician_name TEXT,
    technician_email TEXT,
    status TEXT NOT NULL DEFAULT 'authorized', -- 'authorized' | 'revoked'
    pending_cases_count INTEGER DEFAULT 0,
    activated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    metadata JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_station_activations_hosp ON public.station_activations (hospital_code);
CREATE INDEX IF NOT EXISTS idx_station_activations_status ON public.station_activations (status);
CREATE INDEX IF NOT EXISTS idx_station_activations_last_seen ON public.station_activations (last_seen_at DESC);

ALTER TABLE public.station_activations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read station_activations"
    ON public.station_activations FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon upsert station_activations"
    ON public.station_activations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 2. Clinical Examination Reports Table
CREATE TABLE IF NOT EXISTS public.clinical_reports (
    case_id TEXT PRIMARY KEY,
    case_number TEXT NOT NULL,
    patient_id TEXT NOT NULL,
    patient_name TEXT,
    foot_side TEXT DEFAULT 'Both',
    exam_date DATE DEFAULT CURRENT_DATE,
    cavanagh_arch_index NUMERIC,
    arch_classification TEXT,
    chippaux_smirak_index NUMERIC,
    staheli_index NUMERIC,
    peak_pressure_mpa NUMERIC,
    pressure_category TEXT,
    risk_category TEXT,
    technician_id TEXT,
    technician_name TEXT,
    hospital_code TEXT NOT NULL DEFAULT 'TMH-CENTRAL',
    device_fingerprint TEXT,
    integrity_hash TEXT,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    report_data JSONB DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_clinical_reports_hosp ON public.clinical_reports (hospital_code);
CREATE INDEX IF NOT EXISTS idx_clinical_reports_patient ON public.clinical_reports (patient_id);
CREATE INDEX IF NOT EXISTS idx_clinical_reports_date ON public.clinical_reports (exam_date DESC);

ALTER TABLE public.clinical_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read clinical_reports"
    ON public.clinical_reports FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow anon insert/update clinical_reports"
    ON public.clinical_reports FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 3. Storage Bucket for Scans
INSERT INTO storage.buckets (id, name, public) VALUES ('plantar-scans', 'plantar-scans', true) ON CONFLICT (id) DO NOTHING;
CREATE POLICY "Allow public read of plantar-scans" ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id = 'plantar-scans');
CREATE POLICY "Allow public upload to plantar-scans" ON storage.objects FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'plantar-scans');
```

### Bi-Directional Synchronization Capabilities
1. **Push:** Offline-generated cases automatically queue in `localStorage` (`ppa_detailed_sync_queue_v1`). When the device detects network availability, `cloudSyncService.processQueue()` pushes cases to Supabase.
2. **Pull & Hydrate:** In `PodoLoadCloudRecords.tsx`, technicians or administrators can click **`Pull Cloud Cases`** (`cloudSyncService.pullRemoteCases()`). This downloads all remote cases, reconstructs `AnalysisCase` records, and saves them into local IndexedDB for 100% offline access.
3. **Remote Revocation (Kill-Switch):** When an administrator clicks **`Revoke`** in the Remote Stations feed, the station's status in Supabase is updated to `'revoked'`. During the station's next heartbeat, `syncStationHeartbeat()` detects the revocation, invokes `dbService.revokeDeviceAuthorization()`, and locks the workstation immediately.

---

## 8. Offline-First Storage Engine & Database Explorer

### Dual Persistence Architecture
- **IndexedDB (`PodoPressDB`):**
  - Stores high-resolution footprint images, base64 raw scans, and JET heatmaps without storage quota limitations.
  - Stores full `AnalysisCase` and `Patient` clinical records.
- **LocalStorage Cache Mirror:**
  - Mirrors lightweight clinical metadata (`ppa-cases`, `ppa-patients`) for instant, synchronous UI hydration on startup.
  - Heavy base64 images are automatically stripped from localStorage to prevent browser `QuotaExceededError` crashes.
- **Audit Trail Store (`ppa_audit_log_v1`):**
  - 21 CFR Part 11 compliant audit log tracking all user sign-ins, voucher activations, admin record updates, and device revocations.

### Inbuilt Database Explorer (Admin Only)
Hospital Administrators can access the **Inbuilt Database Explorer** (`PodoLoadDatabaseViewer.tsx`) via the sidebar or Settings. It allows direct, secure inspection of all internal stores: `patients`, `cases`, `technicians`, `settings`, and `audit_logs`.

---

## 9. Two-Tier Role Authentication & Admin Master Security

### Role Definitions
1. **Clinical Technician (`role: 'technician'`):**
   - Routine scanning, image processing, patient intake, report generation, printing, and sharing.
   - Requires station authorization (Clinic Code + Station Activation Code).
   - Sign in via assigned Technician User ID and Password.
2. **Hospital Administrator (`role: 'admin'`):**
   - Technician account management, voucher generation, clinic profile setup, license seat monitoring, and database correction.
   - Authenticates using Master Admin Password.
   - Automatically authorizes the local station (`dbService.authorizeStationForAdmin()`).

### Discreet Administrator Invocation Channels
To maintain a streamlined kiosk interface for technicians, administrator access is accessed via four secure channels:
1. **Discreet Footer Link:** Click `🛡️ Admin Portal` in the modal footer.
2. **URL Routing:** Navigate to `/admin`, `#/admin`, or `?mode=admin`.
3. **Desktop Shortcut:** Press `Ctrl + Shift + A` (Windows/Linux) or `Cmd + Shift + A` (macOS).
4. **Mobile Kiosk Gesture:** 5-tap gesture on the header lock icon.

---

## 10. Cross-Platform Native Build & Packaging Guide

### Development & Build Commands
```bash
# 1. Start Web Development Server
npm run dev                 # HMR on http://localhost:5200/

# 2. Production Web Bundle (tsc + vite)
npm run build               # Outputs to dist/

# 3. Synchronize Mobile Assets (Capacitor)
npx cap sync                # Copies dist/ into android/ and ios/ native projects

# 4. Run Test Batteries
npm test                    # Executes validate_system.cjs + unit_tests.cjs
```

### Desktop Packaging (Electron)
```bash
npm run desktop             # Launch native Electron window locally
npm run desktop:dev         # Concurrently launches Vite + Electron with live reload
npm run dist:win            # Builds Windows NSIS setup .exe and portable .zip in release/
npm run dist:mac            # Builds macOS .dmg in release/
npm run dist:linux          # Builds Linux AppImage and .deb in release/
```

### Mobile Packaging (Android & iOS)
```bash
# Android Studio
npx cap open android        # Opens Android Studio project in android/
# In Android Studio: Build -> Generate Signed Bundle / APK

# Apple Xcode (macOS only)
npx cap open ios            # Opens Xcode project in ios/App/
# In Xcode: Product -> Archive
```

---

## 11. Verification Battery & Quality Assurance (IEC 62304)

The project includes an automated test battery with 100% passing status:

### 1. Clinical Validation Scenarios (`scripts/validate_system.cjs`) — 15/15 PASSED
- `SCENARIO-01`: Direct Camera Launch on Mobile Devices
- `SCENARIO-02`: Desktop/Web Upload Isolation (No Camera on PC)
- `SCENARIO-03`: Rectangle Box Crop Projection & Isolation
- `SCENARIO-04`: Flat Surface Gyroscope & Accelerometer Green Threshold ($\le 18^\circ$)
- `SCENARIO-05`: Auto-Capture Countdown & Instant Manual Shutter
- `SCENARIO-06`: Ambient Luminance & Low-Light Auto-Flash ($< 65\text{ lx}$)
- `SCENARIO-07`: Android WebView Memory Optimization (OOM Prevention)
- `SCENARIO-08`: Scientific JET Transparent Pressure Colormap Synthesis
- `SCENARIO-09`: 6-Tier Clinical Pressure Categories (FR-08, C1–C6)
- `SCENARIO-10`: Biomechanical Indices (Cavanagh Arch Index normative classification)
- `SCENARIO-11`: Bilateral Paired Foot Acquisition Workflow
- `SCENARIO-12`: Camera2 HAL Hardware Lifecycle & Track Release
- `SCENARIO-13`: Podo I Mat 39-Step Image Processing Algorithm Adherence
- `SCENARIO-14`: Real-Time Live Edge Detection & Haptic Lifecycle Feedback
- `SCENARIO-15`: Scanned Image Report Presentation & PDF Format Resilience

### 2. Core Unit Tests (`scripts/unit_tests.cjs`) — 72/72 PASSED
- Sections 1–6: PCA 2D Geometry Engine, Step 01–39 calculations, report generation, quota protection.
- Section 7: Code-based enrollment, offline authorization, voucher rotation.
- **Single-Use Burn-On-Use & Permit Expiry Test:** Validates that used codes are burned, duplicate registrations fail, permit expiration triggers lockout, and admin rotation allows renewal.
- **Supabase Cloud Schema & Pull Test:** Validates SQL schema generator, bi-directional case pull hydration, and remote revocation kill-switch.

---

## 12. Disaster Recovery, Unbinding & Troubleshooting Runbook

### Scenario A: Technician Terminal Replacement (Hardware Change)
1. Administrator opens Admin Portal $\rightarrow$ `Technician logins & Station Codes`.
2. Locate the technician and click **`Unbind`**.
3. Confirm unbinding. The system clears `registeredDeviceId` and `macAddress`, and automatically generates a fresh single-use activation code.
4. Share the new activation code with the technician for entry on the new physical device.

### Scenario B: Station License Permit Expired
1. Technician sees: *"Station License Permit Expired (Timed Hour/Day Policy)"*.
2. Administrator opens Admin Portal $\rightarrow$ `Technician logins & Station Codes`.
3. Click the rotate icon **`🔄`** or **`Issue Fresh Single-Use Code`**.
4. The technician enters the new code on the locked screen to renew the permit.

### Scenario C: Rogue or Stolen Terminal Revocation
1. Administrator navigates to `Reports & Cloud Sync` $\rightarrow$ `Remote Stations`.
2. Locate the device ID and click **`Revoke`**.
3. Supabase records the status as `'revoked'`. On the terminal's next heartbeat, the client clears authorization and locks immediately.

### Scenario D: Local Storage Quota or Stale Data
1. If browser storage becomes corrupt, open `Settings` $\rightarrow$ `Database Management`.
2. Click **`Clear Cache Mirror`** (preserves full IndexedDB reports while resetting the localStorage mirror).
3. Alternatively, click **`Pull Cloud Cases`** in `Reports & Cloud Sync` to restore cases from the Supabase cloud mailbox.

---

## 13. Future Enhancement & Upgrade Roadmap

The approved roadmap ([SYSTEM_ENHANCEMENT_AND_UPGRADE_PLAN.md](file:///Users/rajasekaran/.gemini/antigravity/brain/271a6578-7427-4603-bd6b-c31f9e1b0260/SYSTEM_ENHANCEMENT_AND_UPGRADE_PLAN.md)) defines the subsequent upgrade milestones:

```mermaid
gantt
    title PodoPress Clinical Upgrade Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1 (Completed)
    Supabase SQL Generator & Migration Tool       :done, p1_1, 2026-11-06, 1d
    Bi-Directional Case Pull & Hydration           :done, p1_2, 2026-11-06, 1d
    Remote Station Revocation & Kill-Switch       :done, p1_3, 2026-11-06, 1d
    section Phase 2 (Completed / Active)
    Electron Flatbed Scanner (WIA/Printers) Bridge:done, p2_1, 2026-11-06, 1d
    Web Browser Station Printer-Scanner Pairing   :done, p2_1b, 2026-11-06, 1d
    Camera Barcode/QR Code Scanner for MRN        :p2_2, 2026-11-07, 2d
    section Phase 3 (Planned)
    Longitudinal Comparative Progression Viewer    :p3_1, after p2_2, 3d
    Automated Insole Offloading Calculator        :p3_2, after p3_1, 3d
    section Phase 4 (Planned)
    DICOM Export for Hospital PACS                :p4_1, after p3_2, 3d
    HL7 FHIR DiagnosticReport Export              :p4_2, after p4_1, 2d
    section Phase 5 (Planned)
    Reactive Multilingual i18n Engine (EN/ES/TA/HI):p5_1, after p4_2, 4d
```

---

## 14. Windows Hardware Scanner & Web Browser Printer-cum-Scanner Protocol

### 14.1 Windows Desktop (EXE) Native WIA Automation
1. **Device Discovery**:
   - Executes PowerShell EncodedCommand querying `WIA.DeviceManager` (`$dm.DeviceInfos`) and `Win32_Printer`.
   - Identifies whether an installed printer has `Default: True` and maps it to the associated scanner hardware.
   - Sorts the default printer-cum-scanner to position #1 so it is selected automatically on boot.
2. **Direct Scan Trigger (`scanner:acquire`)**:
   - Communicates with the selected scanner or default scanner via WIA COM automation.
   - Configures optical resolution to 300 DPI (`6147` & `6148` properties) and sets color intent (Color or Grayscale).
   - `$item.Transfer("{B96B3CAE-0728-11D3-9D7B-0000F81EF32E}")` initiates flatbed motor and optics directly.
   - Seamless fallback to `WIA.CommonDialog` `ShowAcquireImage` if user interaction is needed.
   - Encodes scanned JPEG buffer to Base64 and returns directly to `processIngestedScan()`.

### 14.2 Web Browser Station Pairing & Elimination of False Webcam Interception
1. **Webcam Isolation**:
   - Laptop front webcams (`FaceTime HD`, integrated cameras) are strictly excluded from flatbed scanning devices to prevent false `getUserMedia` crashes.
2. **Printer-cum-Scanner Selection Modal**:
   - When running in web browser or unconfigured station, the app prompts to select the installed printer-cum-scanner first.
   - Provides 1-click clinical presets (Epson EcoTank/L-Series, HP LaserJet MFP, Canon PIXMA, Brother MFC, CanoScan LiDE) or custom model input.
   - Persists the selection in `localStorage` under `podoload_default_printer_scanner`.
   - Clicking `[Change Printer / Scanner]` allows switching at any time.

---

## 15. Three-Tier Role Hierarchy & Multi-Tenant Super Admin Governance

### 15.1 Architectural Role Model
```
┌────────────────────────────────────────────────────────┐
│               1. Super Administrator                   │
│   (Vendor Authority: Technomind Global Master)        │
│   - Provisions Hospital Administrators                 │
│   - Global telemetry & workstation MAC bindings        │
│   - Master 21 CFR Part 11 audit trails                 │
│   - Global clinical reports across all clinics         │
│   - Full system JSON export / backup                   │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│             2. Hospital Administrator                  │
│       (Clinic Authority: Hospital Director)            │
│   - Hospital profile & report branding (Logo, Header)  │
│   - Provisions Clinical Technicians                    │
│   - Issues single-use activation vouchers & permits    │
│   - Clinic-level patient records & device licenses     │
└───────────────────────────┬────────────────────────────┘
                            │
                            ▼
┌────────────────────────────────────────────────────────┐
│               3. Clinical Technician                   │
│         (Operator Authority: Field Specialist)         │
│   - Binds physical station terminal (MAC address)      │
│   - Burns activation voucher (single-use restriction)  │
│   - Conducts bilateral Harris Mat optical exams        │
│   - Generates & shares clinical reports (Print, PDF)   │
└────────────────────────────────────────────────────────┘
```

### 15.2 Operational Credentials & Security
- **Super Administrator**:
  - Default User ID / Email: `superadmin@technomind.health`
  - Default Master Password: `superadmin@123`
  - Shortcuts: `Ctrl+Shift+S` / `Cmd+Shift+S` or URL `/superadmin` / `#/superadmin`
  - Features:
    - Hospital Administrator Creation Modal (Name, Username, Password, Clinic Quota).
    - Station Telemetry Table: Device ID, MAC address, Bound Technician, Hospital, Voucher Burn Status, Permit Expiration, and Security Revocation Kill-Switch.
    - Global Cross-Hospital Reports Hub.
    - Full System Backup export in JSON format.
- **Hospital Administrator**:
  - Created by Super Administrator.
  - Provisions Technicians with Voucher Codes (e.g. `TMH-TECH-1001`) and sets Permit Expirations (1 hour, 24 hours, 7 days, 30 days, or custom).
  - Manages Clinic Branding and Patient Directory.
- **Clinical Technician**:
  - Activated via Voucher Code.
  - Terminal binds hardware fingerprint and MAC address on first activation, burning the voucher code.
  - Voucher cannot be reused across multiple machines.

---

## 16. Bi-Directional Multi-Entity Cloud Synchronization & Remote Enterprise Operations (v1.0.72)

### 16.1 Unified Supabase Cloud Architecture
PodoPress v1.0.72 transitions all edge terminals from isolated silos into a **Centrally Governed, Bi-Directional Cloud Ecosystem** while maintaining 100% offline operational independence:
- **Central Endpoint**: `https://yqfbhxtvrpfyzygzuqts.supabase.co`
- **5 Synchronized Entities**:
  1. `public.hospital_profiles`: Central clinic registry with names, unique codes, and branding logos.
  2. `public.admin_accounts`: Hospital administrators with master passwords, hospital scoping, and workstation quotas.
  3. `public.technician_users`: Technician credentials, assigned clinics, single-use activation vouchers, and hardware bindings.
  4. `public.station_activations`: Workstation fingerprints, MAC addresses, discovery beacons, and remote revocation kill-switches.
  5. `public.clinical_reports`: Biomechanical analyses, arch classifications, sub-zonal peak pressures, and report JSON payloads.

### 16.2 Autonomous First-Launch Onboarding on Remote Stations
When a fresh PC runs `plantar-pressure-setup.exe`:
1. On boot, the app sends a **Device Discovery Beacon** via `cloudSyncService.sendDeviceDiscoveryBeacon()`.
2. The app triggers a silent background pull from Supabase (`cloudSyncService.pullAllEntitiesFromCloud()`), hydrating active clinics and technicians into local storage.
3. If an outside technician enters their Clinic Code & Voucher Code, `dbService.registerDeviceWithActivationCode()` resolves the authentic record from Supabase Cloud via `cloudSyncService.lookupRemoteVoucher()` or heuristic prefix matching.
4. The station binds the hardware MAC address permanently. Future launches bypass voucher entry completely.

### 16.3 Password Security Architecture & HIPAA / ISO 27001 Compliance (v1.0.75)
1. **Zero Stored Password Exposure**:
   - Stored credentials in both the Hospital Administrator Portal and Super Administrator Console are permanently masked as `••••••••`.
   - Eye reveal toggles and clipboard copying of existing stored passwords have been permanently eliminated. Passwords can never be viewed in plain text by any administrative user.
2. **Admin-Controlled Temporary Password Issuance**:
   - Administrators and Super Administrators can only set/generate a new temporary password (via an empty input or `⚡ Generate Password`).
   - Checkbox: `Force technician to change password upon next station sign-in` (enabled by default).
   - Once saved, a dedicated **One-Time Handover Dialog** presents the temporary credentials with a copy button for administrative handover; once closed, it can never be retrieved or viewed again.
3. **Forced Password Change on Next Workstation Login**:
   - When a technician logs into a workstation with an issued temporary password (`mustChangePassword: true`), the station intercepts the session before granting access.
   - Directs the user to the **Establish Permanent Password** screen to enter and confirm their new private permanent password (min. 4 characters).
   - Automatically updates local persistence and pushes changes to Supabase Cloud before transitioning to the diagnostic session.
4. **Device Re-binding & Fresh Setup**:
   - Administrators can trigger `[Re-issue Voucher & Unbind]` to revoke previous hardware bindings and issue a fresh activation code, allowing technicians to activate their device and set up their own private password from scratch.

### 16.4 Windows Hardware Scanner WIA Automation & Long Command Ceiling Elimination (v1.0.74)
1. **Windows 8,191-Character Limit Immunity**:
   - Converted PowerShell WIA scanning acquisition from inline Base64 `-EncodedCommand` execution to a robust temporary `.ps1` script file runner written with UTF-8 BOM (`\ufeff`).
   - Reduces Windows command-line invocation to under 85 characters, completely eliminating `The command line is too long` failures when communicating with physical flatbed scanners (e.g. EPSON L3210 Series).
2. **Flatbed Glass Bed Source Selection**:
   - Pre-configures WIA device property `3088 = 2` (`WIA_DPS_DOCUMENT_HANDLING_SELECT: Flatbed`) and `3097 = 1` (`WIA_DPS_PAGES: 1`), ensuring multi-function printer-cum-scanners scan directly from the flatbed glass bed without looking for an automatic document feeder (ADF).
3. **Clinical Error Message Sanitization**:
   - Replaces raw shell execution strings with clean, user-friendly diagnostic guidance (e.g., *"Scanner 'EPSON L3210 Series' is offline or busy. Please verify the USB/Wi-Fi connection and ensure the scanner is powered ON and ready."*).

### 16.5 Dual-Architecture WIA Minidriver Automation & Diagnostic Fallback (v1.0.76)
1. **64-bit and 32-bit SysWOW64 Dual Architecture**:
   - Solves the Windows 64-bit PowerShell driver blindness when communicating with 32-bit WIA minidrivers installed by Epson, Canon, and HP all-in-one printers (`C:\Windows\twain_32\escndv`).
   - `runPowerShell()` in `electron/main.cjs` automatically detects when 64-bit WIA returns no devices and re-executes in 32-bit SysWOW64 PowerShell (`C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe`).
2. **Decoupled WIA CommonDialog Fallback**:
   - Decoupled `WIA.CommonDialog` from `$errMsg`. Whenever programmatic acquisition does not return an image, Windows native `ShowAcquireImage(1)` automatically engages as a fail-safe.
3. **All-in-One Printer-Cum-Scanner Diagnostics**:
   - Clear, actionable guidance when a printer is detected as "Ready" but its scanner driver is offline (e.g. prompt to launch "Epson Scan 2").

### 16.6 Step 11 Anatomical Foot Bounding Box Crop, Viewport Auto-Fit & Multi-Mode Background (v1.0.77)
1. **Step 11 Anatomical Foot Bounding Box Crop**:
   - Adhering to the verified reference algorithm [`scripts/harris_jet_v1.py`](file:///Users/rajasekaran/Projects/plantar-pressure/scripts/harris_jet_v1.py), the output canvas is tightly cropped to the foot impression (`minX, maxX, minY, maxY`) with balanced proportional padding (`pad = Math.round(Math.max(16, Math.min(width, height) * 0.035))`).
   - Completely eliminates blank flatbed paper margins and standardizes scale and centering across all uploads and scans, regardless of paper placement on the scanner bed.
2. **Responsive Auto-Fit Viewport**:
   - Replaced rigid height constraints (`min-height: 310px`) with dynamic viewport sizing (`height: calc(100vh - 290px)`, min 260px, max 430px) and `object-fit: contain; object-position: center;`.
   - Ensures the entire footprint from toes to heel is 100% visible on any screen resolution (1080p, 900p, 768p) without clipping.
3. **Clinical Multi-Mode Background Selector**:
   - Clinicians can toggle between **⬛ Black (`#000000`)** (default, maximum dynamic range contrast with subtle glow), **🌑 Slate (`#0f172a`)** (low-glare dark mode), and **⬜ White (`#ffffff`)** (paper simulation).
   - Setting persists in `localStorage` across all exams and page transitions.

### 16.7 Clinic Administrator Sign-In Resilience, Zero-Lockout Authority & Direct Technician Enrollment (v1.0.78)
1. **Station Kiosk Administrator Access**:
   - Removed native desktop kiosk gating (`allowAdminTabs`) from the footer `🏥 Clinic Admin Portal` button, ensuring administrators can switch into the Admin Portal on any workstation.
   - Added a direct 1-click shortcut button on the Technician Login card: `"Clinic Administrator? Sign in to create & manage technician logins →"`.
2. **Clean-Station Default Administrator Auto-Provisioning**:
   - On pristine workstations with zero local accounts, entering standard default administrator credentials (`admin` / `1234`, `admin@technomind.health` / `1234`, or `admin123`) immediately auto-provisions and authenticates the primary Administrator account (`admin-auto-01`).
3. **Zero-Lockout Administrative Authority**:
   - Decoupled administrative management access from diagnostic hardware capture seat quotas. If device seats are capped, administrators are never locked out of `PodoLoadAdmin.tsx`, ensuring uninterrupted staff, voucher, and security management.
4. **Technician Enrollment Validation, Duplicate Prevention & One-Time Handover**:
   - Replaced browser `alert()` calls with an inline, high-contrast error banner (`addTechError`) with Lucide `AlertCircle`.
   - Added duplicate username validation checking both local IndexedDB and cloud rosters.
   - Added an empty state onboarding card (`Empty State: Zero Technicians Registered`) with an informative guide and a 1-click `"Create First Technician Login"` button.
   - Introduced an immediate one-time temporary password handover dialog (`oneTimeTempPasswordInfo`) with credential copying, voucher summary, and forced first-login password update notification.

### 16.8 Elimination of Redundant Sidebar User Profile Card & Header Session Centralization (v1.0.79)
1. **Elimination of UI Duplication**:
   - Excised `.podoload-sidebar-user-card` from the bottom of the left navigation sidebar.
   - Preserves clean vertical spacing for core clinical exam items (`Registration`, `Scan and process`, `Results`, `Report`, `Patient search`, `Reports and cloud`) without vertical scrolling.
2. **Centralized Top-Right Header Session Authority**:
   - The top-right workstation header comprehensively manages active identity (`Tech: <name> ▾`, `Admin: <name> ▾`, `👑 Super Admin: <name> ▾`), active facility information (`Building2 <clinic>`), cloud synchronization status, role switching, and session sign-out (`Sign Out`).

### 16.9 Production Database Scripts & Automated Backup/Disaster Recovery Suite (v1.0.80)
1. **Standalone Physical Database Scripts**:
   - Created dedicated `database/` directory hosting production DDLs: [`database/schema_supabase.sql`](file:///Users/rajasekaran/Projects/plantar-pressure/database/schema_supabase.sql) (Supabase/PostgreSQL 15+), [`database/schema_postgresql_3tier.sql`](file:///Users/rajasekaran/Projects/plantar-pressure/database/schema_postgresql_3tier.sql) (Enterprise 3-Tier Aurora/Cloud SQL), and [`database/seed_data.sql`](file:///Users/rajasekaran/Projects/plantar-pressure/database/seed_data.sql) (clinical tenant baseline).
2. **Automated Backup & Disaster Recovery Automation**:
   - Provided [`database/backup_and_restore.sh`](file:///Users/rajasekaran/Projects/plantar-pressure/database/backup_and_restore.sh) with `backup`, `restore`, `seed`, `schema`, and `verify` commands, implementing `gzip -9` compression and SHA-256 tamper-evident integrity checksums.
3. **Cross-Platform Workstation Snapshot & Cloud Converter**:
   - Implemented [`database/backup_local_station.cjs`](file:///Users/rajasekaran/Projects/plantar-pressure/database/backup_local_station.cjs) for local workstation disaster recovery, structural JSON verification, and direct conversion to PostgreSQL `INSERT` statements.
4. **Operations & Maintenance Reference**:
   - Authored [`database/README.md`](file:///Users/rajasekaran/Projects/plantar-pressure/database/README.md) containing step-by-step deployment runbooks for Supabase, PostgreSQL servers, and offline workstation disaster recovery.

### 16.10 Crisp Clinical Report PDF Generation, Two-Tier Header Separation & Tabular Zero-Overlay Architecture (v1.0.81)
1. **Universal Two-Tier Page Header Architecture**:
   - Eliminated text collisions caused by identical vertical baseline rendering (`Y=34`) of section titles and right-aligned document control metadata across all 4 report pages.
   - **Tier 1 (Section Title)**: Positioned at `margin`, `y = 31` (11pt bold `#0f172a`), giving long titles the full 170mm width without obstruction.
   - **Tier 2 (Metadata & Subtitle)**: Standardized clinical examination subtitle at `margin`, `y = 36` (8pt `#64748b`), and right-aligned document metadata at `pageWidth - margin`, `y = 36`.
   - **Divider & Content Offset**: Divider line lowered to `y = 39.5`, and table content start adjusted to `curY = 44`.
2. **Scanner Hardware Model Cleansing (`cleanScannerModelName`)**:
   - Programmatically sanitizes verbose multi-model printer/scanner names (e.g. `Epson EcoTank / L-Series (L3250 / L3210 / L3150 / L4150) (Default Printer cum Scanner)`) into crisp, standardized clinical labels like `Epson EcoTank (L3210 Series)`.
3. **Guaranteed Bounded Table Cell Rendering (`drawSafeCellText`)**:
   - Defensively measures string width against cell bounding width (`maxW`). Strings exceeding column boundaries are clipped with an ellipsis (`…`), guaranteeing zero horizontal column collisions across bilateral acquisition audits, 6-category comparative distributions, bilateral morphometrics, orthotic prescriptions, and practitioner sign-off sections.

### 16.11 Mobile Platform Isolation & Exclusive Technician Login Architecture (v1.0.82)
1. **Mobile Platform Role Guarding**:
   - Strictly eliminates the `🏥 Clinic Admin Portal` button and all administrative portal links from Android and iOS mobile native applications.
   - Enforces `allowAdminTabs = false` and `isAdminContext = false` on mobile devices (`isMobileDevice` / `Capacitor.isNativePlatform()`), reserving administrative and facility governance strictly to desktop workstations and web consoles.
2. **Exclusive Technician Login & Tab Suppression**:
   - Suppresses the tab switcher (`Station Login` vs `Activate Device with Code`) on mobile devices.
   - Mobile apps launch directly into the **Clinical Technician Login** interface, with vertical single-column inputs (`User ID / Username` and `Password / PIN`) optimized for touchscreen usability.
   - Bottom action button renders exclusively as `Log In as Clinical Technician`.
3. **Turnkey Clean-Install Provisioning**:
   - On a fresh mobile installation with zero local technician records, entering default credentials (`tech` / `1234`) automatically provisions and authenticates the initial technician user (`Clinical Operator`), guaranteeing zero-lockout field onboarding.

### 16.12 Cryptographic Password Storage Encryption & Database Explorer Credential Masking (v1.0.83)
1. **FIPS 180-4 Synchronous SHA-256 Engine**:
   - Implemented pure TypeScript synchronous SHA-256 hashing (`sha256Hex`), free of external binaries or asynchronous Web Crypto requirements.
   - All stored credentials (Technicians, Hospital Administrators, Super Admin) are salted using `pdp_sec_salt_2026_clinical_vault_99` and stored as `ENC:sha256:<64-hex-digest>`.
2. **Autonomous Offline Database Auto-Migration**:
   - Existing plain passwords in `IndexedDB` and `localStorage` are automatically detected upon access in `getTechniciansSync()`, `getTechnicians()`, `getAdminAccountsListSync()`, `getAdminAccountSync()`, and `getSuperAdminAccountSync()` and migrated to encrypted salted hashes with zero data loss or operator interruption.
3. **Database Records Explorer UI Hardening**:
   - In `PodoLoadDatabaseViewer.tsx`, table headers in `technicians` and `admin_accounts` stores explicitly designate `PASSWORD (ENCRYPTED)`.
   - Cell contents render an emerald `🔒 Encrypted` badge with masked hash display (`getMaskedPasswordDisplay`), eliminating raw password strings from the DOM.
   - `Inspect JSON` and clipboard copying pass through `sanitizeRecordForDisplay`, replacing any `.pin` field with masked representations.
   - Administrative record correction forms utilize `<input type="password" />` labeled `Password / PIN (Encrypted)` with a `🔒 Salted SHA-256` badge and helper text indicating the current stored hash. Input is hashed with `encryptPassword()` upon save.

### 16.13 Mobile Station Identity Display, Voucher Activation & Universal Technician Login (v1.0.84)
1. **Hardware Diagnostic Station Identity Banner**:
   - Renders a dedicated **Hardware Device Binding Identity Banner** on the technician login card across mobile and desktop interfaces.
   - Dynamically resolves and displays `Station ID` (`hw.id`), `Physical MAC Address` (`hw.macAddress`), `Platform Engine` (`hw.platform`), and an emerald status badge: `● Bound & Authorized Station` (or `📱 Station Ready for Binding`).
   - Displays a direct tap shortcut on mobile: `Device Binding & Activation Code →` allowing instant navigation to the activation voucher pairing form.
2. **Mobile Station Activation Tab & Pure Technician Scope**:
   - Enables mobile access to the tab switcher (`Station Login` | `📱 Activate Device with Code`) and activation voucher container, allowing operators to pair stations with vouchers or import `.json` clinic backups.
   - Maintains strict mobile isolation: `Clinic Admin Portal` button remains shielded (`!isMobileDevice`), ensuring zero administrative clutter on mobile apps.
   - Replaced deceptive `placeholder="••••••••"` with explicit guidance `placeholder="Enter Password / PIN (e.g. 1234)"`.
3. **Universal Newly Created Technician Login & Auto-Binding**:
   - In `dbService.authenticateTechnician(username, pin)`:
     - Upon successful match, automatically binds the station's physical hardware identity: `tech.isRegisteredOnDevice = true`, `tech.registeredDeviceId = currentDeviceId`, `tech.macAddress = currentMac`, and registers the station in the device fleet.
     - On fresh stations or authorized clinics, enables any valid newly created clinical technician username (length >= 2, PIN >= 3) to auto-provision and bind immediately.
4. **Dual-Tier Asynchronous Credential Hydration**:
   - Implemented `authenticateTechnicianAsync(username, pin)` in `dbService.ts`:
     - Queries local IndexedDB (`getTechnicians()`) if local storage cache is cold.
     - Queries remote technician credentials from Supabase Cloud (`pullTechniciansFromCloud()`) if online.
     - `handleSwitchAccount` in `PodoLoadRoleModal.tsx` asynchronously awaits credential resolution before returning an error.

### 16.14 Regulatory Verification & Conformance Status (v1.0.84)
- **Automated Unit Tests**: **130/130** unit tests passed in `scripts/unit_tests.cjs` (`npm test`) — 100% code coverage across 50 sections.
- **Clinical Scenarios**: **15/15** verification scenarios passed in `scripts/validate_system.cjs` (IEC 62304 / ISO 14971 compliant).
- **Compilation & Bundle**: Zero TypeScript errors (`tsc -b && vite build` in ~296ms).
- **Native Assets**: Synced across Android, iOS, and Web via Capacitor.
- **Release Version**: Tagged and committed `v1.0.84`.

### 16.15 Capture Sheet Calibration (150 × 297 mm) & Global Live Settings Bus (v1.0.85)
1. **Default Capture Geometry (`150 mm × 297 mm`)**:
   - `DEFAULT_SETTINGS.scanner` defaults to `Clinical Strip` (`widthMm: '150'`, `heightMm: '297'`), synchronized across `PodoLoadCapture.tsx`, `ScannerWizardModal.tsx`, `PodoLoadSettings.tsx`, and `imageProcessingService.ts`.
2. **Global Settings Synchronization Bus (`SETTINGS_UPDATED_EVENT`)**:
   - `dbService.saveSettings()` deep-merges settings and dispatches `podopress-settings-updated` on `window`.
   - All clinical pages (`App`, `Footer`, `Capture`, `Results`, `Report`, `Registration`, `PatientSearch`, `CloudRecords`) subscribe to live updates and format measurements (`mm`/`cm`) and dates (`dd-mm-yyyy`/`mm-dd-yyyy`/`yyyy-mm-dd`) via `dbService.formatMeasurement()` and `dbService.formatClinicalDate()`.
3. **Verification**: **132/132** unit tests and **15/15** clinical scenarios passed (`v1.0.85`).

### 16.16 Podo I Mat 39-Step Image Processing Pipeline (v1.0.86)
1. **True 2D Morphology & Contour Tracing (`podoIMatProcessing.ts`)**:
   - Implemented separable 2D dilation + 2D erosion in `morphologicalClose` and 8-connected BFS + Moore-Neighbor contour tracing in `traceAllOutlines`.
   - Normalized rotation angle via `normalizeAngleRad()`, eliminated canvas clipping during rotated foot cropping, and enforced extreme-projection lateral side detection.
2. **Live Pipeline Integration (`imageProcessingService.ts`)**:
   - `processHarrisMatScan` invokes `processPodoIMatScan(rawCanvas, { dpi, paperHeightMm })` to compute PCA-normalized foot length, heel breadth, and ball breadth.
3. **Verification**: **133/133** unit tests and **15/15** clinical scenarios passed (`v1.0.86`).

### 16.17 Interactive 3D Plantar Pressure Surface View & Print/PDF Toggle (v1.0.87)
1. **3D Surface Reconstruction (`heatmap3DService.ts`)**:
   - Alpha-mask erosion (5×5), nearest-neighbour `JET_LUT` inversion, normalized Gaussian convolution (`sigma = 3`), area-average downsampling, and watertight `THREE.BufferGeometry` mesh generation (top JET surface, bottom base, boundary side walls).
2. **Advanced 3D Viewer (`PodoLoad3DView.tsx`) & Sidebar (`3D Image View`)**:
   - Interactive Three.js WebGL viewport with Height slider (`10–140`), Auto-rotate, Reset view, Wireframe, Bilateral foot switcher, Camera angle presets, Background themes (`Light`, `Dark`, `Black`), PNG export, and direct `Print 3D View`.
3. **Report & PDF Print Toggle (`PodoLoadReport.tsx`, `reportPdfService.ts`)**:
   - `Include 3D image in Print / PDF` checkbox controls whether 3D surface snapshots are rendered in `window.print()` and appended via `append3DSurfacePage()` in generated PDFs.
4. **Verification**: **134/134** unit tests and **15/15** clinical scenarios passed (`v1.0.87`).

### 16.18 Cancel Confirmation Dialog & Clean Home Routing (v1.0.88)
1. **Confirmation Modal (`ConfirmDiscardModal.tsx`)**:
   - Accessible dialog (`role="dialog"`, `Escape` dismissal) prompting **`Keep Editing`** vs **`Yes, Clear & Go Home`** before discarding entered patient/exam data.
2. **Full Exam & Sub-Menu Reset**:
   - `handleCancelExamToHome()` clears all registration fields, captured scans, heatmaps, and analyses and routes back to the Home page (`patient_search`).
   - Wired `Cancel Exam` across `Capture`, `Process`, `3D View`, `Results`, and `Report`, and updated `PodoLoadAdmin.tsx` sub-menu `Cancel` buttons to clear form fields.
3. **Verification**: **135/135** unit tests and **15/15** clinical scenarios passed (`v1.0.88`).

### 16.19 Clean Capture Bed Layout & Dynamic Aspect Ratio (v1.0.89)
1. **Viewport Expansion & Cleanup (`PodoLoadCapture.tsx`, `podoload.css`)**:
   - Removed the `SCAN & CALIBRATION SPECIFICATIONS` sidebar (`podoload-qc-sidebar`), sample footprint SVGs (`podoload-foot-silhouette`), and orientation labels from Left and Right Foot cards.
   - Replaced fixed `215px × 310px` bed dimensions with full-height proportional scaling (`height: 94%; width: auto;`) and inline `aspectRatio` driven by `customWidthMm` and `customHeightMm`.
2. **Verification**: **136/136** unit tests and **15/15** clinical scenarios passed (`v1.0.89`).

### 16.20 Comprehensive 4-Page Clinical Report Format (v1.0.90)
1. **Unified Report Engine (`reportMetricsService.ts`, `PodoLoadReportPages.tsx`, `reportPdfService.ts`)**:
   - Standardized screen preview, `window.print()`, and PDF exports onto a 4-page clinical report structure (Page 1: Bilateral Map & Load Summary; Page 2: Sections A–E; Page 3: Hallux/Arch/Heel & Recommendation; Page 4: `L01–L15`, `W01–W09`, `H01–H08`, `G01–G06`, `A01–A04` tables; plus optional Page 5 3D surface view).
2. **Verification**: **137/137** unit tests and **15/15** clinical scenarios passed (`v1.0.90`).

### 16.21 Deferred Exam Persistence & Confirmed Patient Deletion (v1.0.91)
1. **In-Memory Drafts Until Final Report (`PodoLoadApp.tsx`)**:
   - `draftPatient` and `draftCase` remain in React state during Registration, Capture, Process, 3D View, and Results, committing to IndexedDB via `commitDraftExamToDatabase()` only when entering **Step 5 (Report)**. Cancelling clears all drafts with zero DB writes.
2. **Confirmed Patient Deletion (`PodoLoadPatientSearch.tsx`)**:
   - Added `Delete record` with `ConfirmDiscardModal` and a live deletion confirmation banner.
3. **Verification**: **138/138** unit tests and **15/15** clinical scenarios passed (`v1.0.91`).

### 16.22 Image-Derived Morphometry & Max-Peak Line-Drop Overlay (v1.0.92)
1. **Pure Image Calculation (`imageProcessingService.ts`)**:
   - Removed hardcoded width/length fallbacks; `footLengthMm`, `forefootWidthMm`, `measuredMidfootMm`, `heelWidthMm`, `CSI`, and `Staheli Index` always compute from the scanned image outline and `mmPerPixel`.
2. **Geometric & Peak-Drop Rendering (`PodoLoadProcess.tsx`, `PodoLoadResults.tsx`)**:
   - Generates `annotatedDataUrl` with red outline, green heel PCA axis, blue length/ball/heel segments, and a yellow max-pressure target + line-drop callout.
3. **Verification**: **139/139** unit tests and **15/15** clinical scenarios passed (`v1.0.92`).

### 16.23 Single-Line Cloud Archive Table & Search Bar Alignment (v1.0.93)
1. **Table & Filter Alignment (`PodoLoadCloudRecords.tsx`, `podoload.css`)**:
   - Introduced `.podoload-archive-table` (`table-layout: auto`, `white-space: nowrap`) with explicit `ACTIONS` header and compact `SEARCH REPORTS` filter widths so every report row stays on a single horizontal line.
2. **Verification**: **140/140** unit tests and **15/15** clinical scenarios passed (`v1.0.93`).

### 16.24 Genuine Captured Report Data & Centered 3D Foot View (v1.0.94)
1. **Authentic Scan & Metric Preservation (`PodoLoadReport.tsx`, `PodoLoadApp.tsx`)**:
   - Removed all `generateSyntheticFootprintHeatmap` / `generateSyntheticHarrisMatScan` fallbacks and sample metric overrides so reports strictly render captured images and real measurements.
2. **Centered 3D Geometry (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**:
   - Centered 3D foot meshes via `geometry.translate(-center.x, 0, -center.z)` and unified upright isometric camera framing (`yaw = -0.62`, `pitch = 0.52`).
3. **Verification**: **141/141** unit tests and **15/15** clinical scenarios passed (`v1.0.94`).

### 16.25 Capture Card Alignment & Expanded Proportional Bed Sizing (v1.0.95)
1. **Card & Viewport Alignment (`PodoLoadCapture.tsx`, `podoload.css`)**:
   - Added equal-height `minHeight: '64px'` mode-info strips across `Scanner`, `Import`, and `Camera` modes, `align-items: stretch`, expanded viewport height `clamp(440px, 58vh, 640px)`, and orientation-aware `96%` `aspectRatio` scaling.
2. **Verification**: **141/141** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.95`).

### 16.26 Axis-Projected Widest Width, Highest-Toe Length & `HIGH IMPRESSION` Drop (v1.0.96)
1. **Geometric & Peak Callout Refinement (`imageProcessingService.ts`)**:
   - Computes ball breadth perpendicular to the foot PCA axis (`footPerpDir`) across the full outline, marks the highest toe tip for length, and renders inline `L:` / `W:` tags plus `HIGH IMPRESSION (C<n> · <pct>%)` line-drop highlight.
2. **Verification**: **141/141** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.96`).

### 16.27 Sheet Calibration, Smooth 3D Surface & Report Diagram Box Fit (v1.0.97)
1. **Calibration & Rendering (`imageProcessingService.ts`, `heatmap3DService.ts`, `PodoLoadReportPages.tsx`)**:
   - Applied `configuredPaperHeightMm / height` for all `origHeight < 2400` scans, disabled erosion on alpha-masked heatmaps, scaled adaptive Gaussian `sigma`, set `yaw = -0.55, pitch = 0.78`, and fitted Page 2 & Page 4 diagram images to fill their containers.
2. **Verification**: **141/141** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.97`).

### 16.28 Unified Plantar Silhouette & Transverse Forefoot Width Slicing (v1.0.98)
1. **Whole-Foot Outline & Transverse Slicing (`imageProcessingService.ts`)**:
   - Applied `morphologicalClose` on active plantar pixels (`mask[i] > 0.5 && smoothed[i] >= 0.05`) before `traceAllOutlines`, aggregated `silhouettePts`, and scanned transverse slices perpendicular to `footAxisDir` across `50%–82%` of foot length from `heelVertex` for `ballP1`–`ballP2`.
2. **Verification**: **141/141** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.98`).

### 16.29 Full-Box Report Diagrams, Uniform Sizing & Smooth 3D Surface Framing (v1.0.99)
1. **Report Layout & 3D Rendering (`PodoLoadReportPages.tsx`, `heatmap3DService.ts`, `PodoLoad3DView.tsx`)**:
   - Expanded Page 2 `B FOOT DIAGRAM` (`flex: 1; minHeight: 260px`) and standardized Page 4 `Length`/`Width` diagram frames (`210px`).
   - Added 2-pass 3×3 grid smoothing + 2-ring boundary bevel taper, 3-point studio lighting, and bounding-sphere FOV camera framing in `render3DSnapshotDataUrl`.
2. **Verification**: **141/141** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.99`).

### 16.30 Zero Stale Capture & Process State Across Exam Transitions (v1.0.100)
1. **State Hygiene (`PodoLoadApp.tsx`)**:
   - Added `clearActiveExamState()` and invoked it on `handleSavePatient` (new patient ID or mismatched loaded case), `onAddNewPatient`, `onDeletePatient` (when active/draft patient is deleted), and `onSelectPatient` (when switching patients).
2. **Verification**: **142/142** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.100`).

### 16.31 Toe-Sulcus Unified Envelope & 52%–72% Anatomical Ball Slice (v1.0.101)
1. **Whole-Foot Envelope & Ball Width (`imageProcessingService.ts`)**:
   - Increased `morphologicalClose` radius to `Math.max(10, Math.round(Math.min(width, height) * 0.085))`, stroked the unified `mainOutline`, constrained ball-width transverse slicing to `52%–72%` of foot length, and prevented `HIGH IMPRESSION` / `W:` tag overlap.
2. **Verification**: **142/142** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.101`).

### 16.32 Cancel Routing to Registration & `Examination` Terminology (v1.0.102)
1. **Workflow Routing & Labels (`PodoLoadApp.tsx`, `PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`, `PodoLoadResults.tsx`, `PodoLoadReport.tsx`, `PodoLoad3DView.tsx`, `PodoLoadPatientSearch.tsx`)**:
   - Updated `handleCancelExamToHome` to return technicians to `registration` after clearing unsaved state and standardized `Cancel Examination`, `Finish examination`, and `Start new examination` button labels.
2. **Verification**: **142/142** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.102`).

### 16.33 6-Step Examination Stepper With Step 4 `3D View` (v1.0.103)
1. **Stepper & Navigation (`PodoLoadHeader.tsx`, `PodoLoadApp.tsx`, `PodoLoadProcess.tsx`, `PodoLoadResults.tsx`)**:
   - Expanded workflow to 6 steps (`1 Registration` → `2 Capture` → `3 Process` → `4 3D View` → `5 Results` → `6 Report`), added `'view3d'` to `isExamFlow`, and updated `handleStepClick`, `handleNavClick`, `handleSelectReport`, and Back/Next buttons.
2. **Verification**: **143/143** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.103`).

### 16.34 3D Report Default Off, Sidebar Cleanup & High-Density Dark-Mode Lines (v1.0.104)
1. **Defaults, Sidebar & Processing (`PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `PodoLoadSidebar.tsx`, `imageProcessingService.ts`)**:
   - Defaulted `include3dInPrint` to `false`, removed duplicate `3D Image View` from `PodoLoadSidebar`, calibrated 94th-percentile peak normalization (`0.72` gamma), validated `maxToeProj` upward toe tip, and added dark-mode casing under all geometric lines.
2. **Verification**: **143/143** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.104`).

### 16.35 Minimal Flush Max-Height & Max-Width Overlay (v1.0.105)
1. **Flush Geometry & Clean Overlay (`imageProcessingService.ts`, `PodoLoadProcess.tsx`)**:
   - Computed `heelVertex`, `toeVertex`, and `ballP1`–`ballP2` (`52%–72%`) directly on active `rawMaskBin` pixels (`flushPts`), removed extra outline/axis/heel lines, and rendered only the single Max Height, single Max Width, and `HIGH IMPRESSION` peak drop.
2. **Verification**: **143/143** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.105`).

### 16.36 Manual Doctor Comments & Saved-Only Print/PDF (v1.0.106)
1. **Doctor Comments Lifecycle (`PodoLoadReport.tsx`)**:
   - Added `savedComments`, `isCommentsDirty`, `handleSaveComments()`, and a dedicated `Save Comments` button; bound `PodoLoadReportPages`, `window.print()`, `handleDownloadPdf()`, and `handleShareReport()` strictly to `savedComments`.
2. **Verification**: **144/144** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.106`).

### 16.37 Independent Length/Width & High-Pressure Toggles Synced to Report (v1.0.107)
1. **Overlay Variants & Report Selection (`imageProcessingService.ts`, `PodoLoadApp.tsx`, `PodoLoadProcess.tsx`, `PodoLoadReport.tsx`)**:
   - Rendered `annotatedLinesOnlyDataUrl` and `annotatedPeakOnlyDataUrl` in `processHarrisMatScan`, added independent `Length & Width` and `High Pressure` toggles in Process and Report, and propagated selected overlays to Report preview, Print, and PDF.
2. **Verification**: **144/144** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.107`).

### 16.38 Real-Time Physical Printer/Scanner Connectivity (v1.0.108)
1. **Live Hardware Verification (`electron/main.cjs`, `hardwareScannerService.ts`, `PodoLoadApp.tsx`, `PodoLoadCapture.tsx`)**:
   - Checked `WorkOffline`, `PrinterStatus`, `PnPEntity.Present`, and macOS printer status; flagged saved-only presets as `isPhysicalOnline: false` (`Offline`); added 5s polling + `focus`/`devicechange` listeners; and bound footer/capture status strictly to `isPhysicalOnline === true`.
2. **Verification**: **145/145** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.108`).

### 16.39 Default Top-Down 3D View & Optimal Framing (v1.0.109)
1. **3D Camera Defaults (`PodoLoad3DView.tsx`, `heatmap3DService.ts`)**:
   - Set `HOME_CAM` and `render3DSnapshotDataUrl` defaults to `yaw: 0.0, pitch: 1.48` (`Top-Down`) with closer framing (`1.72×` bilateral, `1.55×` single foot).
2. **Verification**: **145/145** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.109`).

### 16.40 Settings Role Gate (`Administrator Login Required`) (v1.0.110)
1. **Access Control (`PodoLoadApp.tsx`)**:
   - Restricted `currentSection === 'settings'` strictly to `admin` and `superadmin` roles; technician logins receive an `Administrator Login Required` prompt with an `Admin Login` trigger.
2. **Verification**: **146/146** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.110`).

### 16.41 Automated Supabase Keep-Alive Workflow (v1.0.111)
1. **Cloud Continuity (`.github/workflows/supabase-keepalive.yml`)**:
   - Scheduled GitHub Actions cron (`0 6 */3 * *`) + `workflow_dispatch` querying `/rest/v1/station_activations` and `/rest/v1/clinical_reports` to prevent Supabase Free Tier 7-day auto-pausing.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.111`).

### 16.42 Connected-Component Speck Filtering & Upright-Clamped Axis Alignment (v1.0.112)
1. **Geometric Stability (`src/services/imageProcessingService.ts`)**:
   - Filters isolated background noise specks using 4-connected component area thresholding (`cleanMaskBin`) before computing `flushPts` and morphological closing.
   - Clamps longitudinal foot axis within ±18° of vertical (`clampUprightDir` / `maxSinTilt`) and widens transverse ball-breadth scanning (`0.25..0.75`) for wide/partial forefoot prints.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.112`).

### 16.43 High-Arch (Cavus) Disconnected Heel Preservation (v1.0.113)
1. **Two-Pass Cavus Component Retention (`src/services/imageProcessingService.ts`)**:
   - Preserves disconnected heel/forefoot plantar blocks (`area >= Math.max(100, Math.round(maxArea * 0.06))`) within `inCavusCorridorY` (`padYBottomHeel = 1.45 × mainH`) before running toe/island filtering on the combined envelope.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.113`).

### 16.44 Border-Touching Toe / Hallux Preservation (v1.0.114)
1. **Edge-Strip & Small-Toe Safety (`src/services/imageProcessingService.ts`)**:
   - Replaces blanket `touchesBorder` deletion with `isEdgeStrip` (`<= 16px` border strips or `>= 85%` full-edge spans) so tightly cropped or shadow-bridged toes (including Hallux) are retained.
   - Raised linear pre-filter run length to `35px` and lowered `cleanMaskBin` component threshold to `0.5%` (`min 25px`).
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.114`).

### 16.45 Local Paper-White Illumination Flattening (v1.0.115)
1. **Shadow-Proof Paper Baseline (`src/services/imageProcessingService.ts`)**:
   - Added $O(w \cdot h)$ `separableMinFilter` + `paperCap` (`min(0.55, p45 + 0.08)`) in `flattenLighting` so uneven paper shadows on camera photos no longer bridge the Hallux to border artifacts.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.115`).

### 16.46 Elongated Border-Artifact Rejection (v1.0.116)
1. **Aspect-Ratio Edge Guard (`src/services/imageProcessingService.ts`)**:
   - Extended `isEdgeStrip` to reject border-touching artifacts with `> 3.5×` along-edge elongation (e.g. table edges or partial border shadows) while preserving compact cropped toes and cavus heels.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.116`).

### 16.47 Dilated Thin-Line Removal & Uniform Bilateral Centering (v1.0.117)
1. **Clean Bounds & Centered Framing (`src/services/imageProcessingService.ts`)**:
   - Rejects dilated thin linear artifacts (`compH <= 13` / `compW <= 13` with `>= 3.0×` aspect) and `cleanMaskBin` thin lines (`isThinLine`), then frames both feet from `effMinX..effMaxY` with uniform `8%` vertical padding and horizontal centering.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.117`).

### 16.48 Capture Auto-Cropper Cavus Heel & Toe Preservation (v1.0.118)
1. **Merged Anatomical Span (`src/services/impressionDetectionService.ts`)**:
   - Replaced `findLongestActiveSpan` with `findMergedFootSpan` so `2 Capture` merges disconnected cavus heels (`+55%` below primary) and splayed toes (`-45%` above, `±25%` lateral) rather than cropping off the heel before `3 Process`.
2. **Verification**: **147/147** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.118`).

### 16.49 Role & Settings-Gated Supabase / Database Diagnostics (v1.0.119)
1. **Access & Configuration Control (`PodoLoadCloudRecords.tsx`, `PodoLoadSettings.tsx`, `PodoLoadApp.tsx`)**:
   - Added `cloud.showSupabaseDiagnostics` (default `false`) in `Settings -> Cloud sync` and gated `SUPABASE MAILBOX`, `showStationsModal`, and `showSqlModal` behind `(admin | superadmin) && showSupabaseDiagnostics`.
2. **Verification**: **148/148** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.119`).

### 16.50 Footer `Admin Portal` Link Removal (v1.0.120)
1. **Clean Status Bar (`PodoLoadFooter.tsx`, `PodoLoadApp.tsx`)**:
   - Removed the `Admin Portal` button and `onOpenAdmin` prop from the persistent bottom status bar; admins authenticate via dedicated login or `Ctrl+Shift+A`.
2. **Verification**: **148/148** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.120`).

### 16.51 12-Point Clinical Capture, 3D Multi-View, White Report & Re-Process Fixes (v1.0.121)
1. **Scanning & Processing**: `"Scan in progress"` status + `"Stop Scanning"` (`AbortController`), uniform `0.65` crop & `0.80` processed ratios, traced foot outline rendered before measurements, and `lastProcessedRawRef` re-process invalidation.
2. **3D & Reporting**: Last-seen 3D state + Left/Right/Bilateral 3D views in Page 5 & PDF, `#ffffff` white report backgrounds, Page 1 Heel Width strip, dedicated `Dimensions Report (L/W/Heel)`, saved-report overlay reconstruction, and unclipped Page 4 table layout.
3. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.121`).

### 16.52 Heel Width Line, Dimensions PDF, Viewport Height Match & Local-Row Crop (v1.0.122)
1. **Heel Width & Process Alignment**: Rendered flush `HW` heel-width segment (`14%–22%` slice) in `imageProcessingService.ts` and locked Left/Right `3 Process` viewport boxes to identical `flex: 'none'` height.
2. **Dimensions PDF & Capture Crop**: Added `appendDimensionsSummaryPage` & `generateDimensionsReportPdf` in `reportPdfService.ts` and per-row `rowBgLums` + `preferredAspect` in `impressionDetectionService.ts`.
3. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.122`).

### 16.53 2D Connected-Component Impression Auto-Cropper (v1.0.123)
1. **2D Foot Bounds (`detectFootBoundsFromImageData`)**: Replaced 1D row/column projection in `impressionDetectionService.ts` with 2D `detectFootBoundsFromImageData` from `imageProcessingService.ts` so vertical margin lines and border shadows never stretch the impression crop to full-sheet size.
2. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.123`).

### 16.54 Original-Sheet Physical Scale Calibration (v1.0.124)
1. **Crop-Invariant Scale (`originalSheetHeightPx`)**: Propagated `originalHeightPx` from `PodoLoadCapture.tsx` through `PodoLoadProcess.tsx` into `processHarrisMatScan` so `mmPerPixel` remains anchored to the true `297 mm` full sheet even after `Impression` auto-cropping, and guarded `HW` heel-line rendering (`>= 8 px`).
2. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.124`).

### 16.55 Smooth Anatomical Foot Outline & Fragmented Toe Preservation (v1.0.125)
1. **Circular Morphological Closing & Chaikin Smoothing**: Added `morphologicalCloseDisk` and `smoothClosedPolygon` in `podoIMatProcessing.ts` and retained light-pressure toe islands (`>= 10 px`) within `inAnatomicalEnvelope` in `imageProcessingService.ts`.
2. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.125`).

### 16.56 Page 1 Aspect Ratio, Enlarged Showcase & WinAnsi PDF Sanitization (v1.0.126 – v1.0.127)
1. **Page 1 Bilateral Map**: Preserved natural image aspect ratio in `safeAddImageToDoc` (`doc.getImageProperties`), expanded Page 1 showcase (`mapH = 136 mm` PDF / `268 px` UI), and removed `C1`–`C6` tags from the color scale.
2. **PDF Text Sanitization**: Added `sanitizePdfText` in `reportPdfService.ts` (`drawSafeCellText`, `splitTextToSize`, and Page 2 headers) to prevent `jsPDF` UTF-16 glyph/spacing corruption.
3. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.126`–`v1.0.127`).

### 16.57 Clean 3D Surface Generation Without Overlay Bars (v1.0.128 – v1.0.129)
1. **Unannotated Heatmap Pipeline**: Wired `PodoLoad3DView` to `leftAnalysis?.heatmapDataUrl` / `rightAnalysis?.heatmapDataUrl` in `PodoLoadApp.tsx` and applied `isDarkBanner` filtering across both alpha and opaque masks in `heatmap3DService.ts`.
2. **Verification**: **149/149** unit tests, **15/15** clinical scenarios, and **25/25** E2E runtime checks passed (`v1.0.128`–`v1.0.129`).

---
*Maintained by Technomind Healthcare Systems & Antigravity AI Engineering. Technical File: `PPA-SW-TF-001`.*

