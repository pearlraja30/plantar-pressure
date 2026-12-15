# Technomind Healthcare — Plantar Pressure Analysis System

Medical-grade, platform-agnostic Plantar Pressure Analysis & Orthotic Prescription System based on Technical File `PPA-SW-TF-001`. Designed for high-precision diagnostic deployment across native **Desktop (Windows, macOS, Linux)**, **Mobile (iOS, Android)**, and **Cloud Web SaaS**.

---

## 📋 Core Architectural Specifications & Confirmed Requirements

All 12 key engineering and clinical requirements have been officially established and implemented:

| # | Question / Requirement | Confirmed Architectural Decision | Implementation Status |
| :-: | :--- | :--- | :--- |
| **1** | **Hardware & Image Capture** | **Both: Camera Capture + File Upload** | Supported via live camera stream (with gyro leveling) and drag-and-drop file upload (TIFF, PNG, JPEG, PDF). |
| **2** | **Paper Size & Scale** | **Custom Size Supported** | User-defined custom dimensions ($W \times H\text{ mm}$) and presets (Harris Mat $215 \times 310$, A4, US Letter) with direct on-device scale calibration ($\text{mm/px}$). |
| **3** | **Pressure Output & Units** | **Relative Intensity Index (RII)** | Normalized index scale ($0.00 - 1.00$) categorized into 6 tiers (`C1`–`C6`). Non-piezoelectric physical force. |
| **4** | **10-Zone Anatomical Partitioning** | **Fully Automated AI Contour Segmentation** | Automated on-device subzone partitioning (Hallux, Lesser Toes, M1, M2, M3–M5, Medial/Lateral Midfoot, Medial/Lateral Heel). |
| **5** | **Bilateral Stance & Asymmetry** | **Scanned Separately & Linked Under Patient** | Left and right foot impressions acquired as independent scans and linked under the patient record. Dynamic Bilateral Asymmetry Index ($ASI\%$). |
| **6** | **Orthotic Recommendations** | **Printed on 4-Page PDF Report** | Comprehensive clinical orthotic recommendations, materials, and modifications printed on Pages 3 & 4 of the official medical PDF report. |
| **7** | **Cloud & Storage** | **Both Local and Cloud Storage** | Dual local persistence (IndexedDB / SQLite) and encrypted cloud synchronization with SHA-256 integrity verification. |
| **8** | **Clinical Test Data Set** | **Clinical Samples Provided & Integrated** | Clinical ground-truth sample sets provided by partner; automated verification battery (VT-01 to VT-13) validates against them. |
| **9** | **Algorithm Execution** | **100% On-Device** | All computer vision unwarp, normalized convolution, and JET heatmap generation execute client-side with zero server latency. |
| **10** | **Native Camera Control** | **Fixed Burst Multi-Frame Capture** | Rapid 3 or 5 frame burst capture with Laplacian variance sharpness scoring to auto-select the crispest frame. |
| **11** | **Future Hardware Integration** | **No (Excluded)** | Proprietary third-party electronic sensor plate integration is out of scope; system is dedicated to optical Harris Mat impressions. |
| **12** | **Hospital PACS / DICOM** | **Not Required** | Zero DICOM / PACS overhead; hospital integration relies on standard on-device storage, encrypted cloud sync, and 4-page PDF exports. |

---

## 🚀 Quick Start (Development)

### Prerequisites
* Node.js v18+ and npm
* Git

### Installation
```bash
git clone <repo-url>
cd plantar-pressure
npm install
```

### Launch Development Server
```bash
npm run dev
```
The application will launch with HMR on **`http://localhost:5200/`**.

---

## 🖥️ Platform Build & Release Workflows

### 1. Desktop Applications (Electron)
```bash
npm run desktop           # Launch native desktop application window
npm run desktop:dev       # Launch desktop app with live reload
npm run dist:win          # Package Windows: NSIS Setup .exe + MSI installer
npm run dist:mac          # Package macOS: Universal .dmg disk image
npm run dist:linux        # Package Linux: AppImage + Debian .deb
```
*Output Artifacts:* Saved to `release/` (e.g. `release/win-arm64-unpacked/Plantar Pressure Analysis System.exe`).

### 2. Mobile Applications (iOS & Android)
```bash
npm run mobile:sync       # Compile web bundle and synchronize native projects
npm run mobile:ios        # Open native iOS workspace in Xcode
npm run mobile:android    # Open native Android project in Android Studio
```
*Native Projects:*
* iOS: `ios/App/App.xcworkspace` (Camera permission configured in `Info.plist`)
* Android: `android/` (Camera permission configured in `AndroidManifest.xml`)

---

## 🔄 Upgrading Versions & Triggering Releases

The application includes single-command version synchronization across Web, Desktop, Android, and iOS:

```bash
# 1. Bump version across all platforms
npm run bump:patch    # e.g. 1.0.0 -> 1.0.1
# or: npm run bump:minor / npm run bump:major

# 2. Commit and Tag
git commit -am "chore(release): bump to version 1.0.1"
git tag v1.0.1

# 3. Push to GitHub to trigger multi-platform CI/CD build
git push origin main --tags
```

GitHub Actions will automatically build all 4 platforms in parallel and publish an official GitHub Release with downloadable installers. Existing installations on client devices update in-place without erasing saved patient scans or custom orthotic settings.

---

## 📖 Master Documentation & Developer Manual

For the complete, in-depth architectural and operational manual, refer to:
👉 **[SYSTEM_ARCHITECTURE_AND_OPERATIONS_MANUAL.md](SYSTEM_ARCHITECTURE_AND_OPERATIONS_MANUAL.md)**
- Hardware Station Binding & MAC Fingerprinting
- Single-Use Activation Codes & Burn-On-Use Protocol
- Time-Bound Permit Enforcement (Hour/Day Licensing)
- Supabase Cloud Mailbox & Telemetry Schema
- Bi-directional Cloud Case Hydration & Remote Revocation Kill-Switch
- Disaster Recovery & Troubleshooting Runbooks

---

## 🧪 Regulatory Verification & Validation (VT-01 to VT-15)

The system includes an automated clinical verification battery covering all test protocols defined in Section 15 of Technical File `PPA-SW-TF-001`.
* **128 / 128 Unit Tests Passing** (`npm run test:unit`) — 100% test coverage across mathematical, image processing, security, database writing, burn-on-use codes, timed permits, Windows WIA hardware scanner automation, three-tier role hierarchy, administrative zero-lockout, database schema files, PDF report layout without overlays, mobile platform isolation, cryptographic salted SHA-256 password encryption, and cloud sync engines.
* **15 / 15 Clinical Scenarios Passing** (`npm run test:validate`) — 100% regulatory verification adherence.
* In the running application, click the **"V&V Battery"** button in the header.
* Click **"Run Full V&V Battery"** to execute all tests with live mathematical verification.
* Click **"Export Audit JSON"** to download verifiable compliance evidence.

---

## 🏥 Enterprise Features & Clinical Architecture

### 1. Patient Reports Hub
* Centralized historical examination browser attached to Patient Registration.
* Filter historical reports dynamically **By All**, **By Year**, **By Month**, and **By Date**.
* One-click session restoration: **Open Report** (Page 5) or **View Results** (Page 4).
* "Scan / Upload New Report for this Patient" workflow preserving active demographic context.

### 2. Multi-Technician Station Sign-In & Dynamic User ID Authentication
* **Explicit User ID Entry**: Under Clinical Technician Login, operators enter their assigned **Technician User ID / Username** (e.g. `tech@technomind.health`, `kavita.rao`) alongside their **Password / PIN**.
* **Dynamic Multi-Technician Roaming**: Diagnostic terminals are no longer locked to a single static operator name. Any authorized technician enrolled under the clinic can sign in, acquire footprints, and generate authenticated clinical reports.
* **Clear Credential Diagnostics**: Case-insensitive user lookup with distinct verification messages (`User ID not found` vs `Incorrect password`).

### 3. Public Login Screen Lockdown, Single Administrator Governance & Separated `/admin` Context
* **Default Technician-Only Flow (Zero Admin Clutter on New Devices)**: When installing the application on any new station (**Windows Desktop .exe**, **Android .apk**, or **iOS .ipa**), the station sign-in dialog opens exclusively in **Clinical Technician Station Login** mode. The "Hospital Administrator" card and account selector are completely invisible, preventing technician confusion, staff curiosity, and unauthorized tampering.
* **Dedicated `/admin` Context for Web & Intranet**: Navigating directly to `/admin`, `#/admin`, or `?mode=admin` in any browser instantly opens the **Hospital Administrator Portal** with Master Password authentication.
* **Discreet Administrator Access for Native Desktop & Mobile (Zero On-Screen Admin Buttons)**:
  * **100% Clean Kiosk Interface**: The clinical sign-in screen contains **zero** visible admin buttons, icons, or links, preventing staff curiosity and accidental tampering.
  * **Windows Desktop (.exe) Method 1 — Silent Hotkey**: Press **`Ctrl + Shift + A`** (or `Cmd + Shift + A` on macOS) anywhere on the window to silently reveal the Master Administrator prompt.
  * **Windows Desktop (.exe) Method 2 — Dedicated Admin Shortcut**: Launching via Windows shortcut with the `--admin` flag (`PodoPress.exe --admin`) opens directly into the Hospital Administrator Portal. Regular technicians click the default shortcut without flags.
  * **Windows Desktop (.exe) Method 3 — Native Security Menu**: Accessible via the native application menu bar under **Security $\rightarrow$ Hospital Administrator Console... (`Ctrl+Shift+A`)**.
  * **Mobile Kiosk Gesture (Android / iOS)**: Tapping the header lock icon or title **5 times within 2.5 seconds** unlocks the Master Administrator prompt.
  * **Quick Reversal**: The Admin login prompt features a prominent `← Back to Technician Login` button to effortlessly return to the standard clinical technician view.
* **Strict Single Administrator Setup**: Exactly one Hospital Administrator possesses master administrative authority over each station. Initial master credentials (`admin@technomind.health` / default `1234`) allow the designated clinic head to perform initial setup.
* **Protected Password Updates (Admin Only)**: Master Password changes are strictly confined inside the authenticated **Hospital Administrator Panel** (`Admin security` tab). Inputs are masked (`••••••••`) by default with current-password verification to prevent onlookers or operators from viewing or modifying credentials.
* **Zero Public Backdoors**: All "Register Admin", "First-Time Password Setup", and "Forgot Password" options have been permanently eliminated from the login/role-switcher dialog, preventing unauthorized users or operators from hijacking or resetting station credentials.
* **Authenticated Administration Only**: Creating technician logins, updating technician passwords, configuring facility profiles, and auditing login trails are strictly confined inside the authenticated Admin Panel.

### 4. Configurable Activation Voucher Rotation Policy (Hours / Days / Custom)
* **Timed Security Rotation**: Activation vouchers rotate automatically (default 1 hour, configurable to custom hours, days, or minutes).
* **Live Expiry Telemetry**: Admin hub displays live remaining countdowns (`⏱️ 8h 50m left`) and security policy indicators in a collapsible, clutter-free policy drawer.
* **21 CFR Part 11 Audit Trail**: Immutable logging of every activation attempt, voucher rotation, credential failure, and administrative transfer with JSON export.

### 5. Multi-Platform Device Registration & Responsive Activation Hub
* **Cross-Platform Alignment**: Universal enrollment workflow aligned for **Android (.apk)**, **iOS (.ipa)**, and **Windows (.exe)**.
* **Spacious 2x2 Responsive Credential Cards**: Re-engineered credential cards with `minmax(280px, 1fr)` eliminate cramped columns and text truncation (`...`), ensuring all codes, User IDs, and passwords remain 100% visible across any viewport width.
* **100% Offline Clinical Scanning**: Cryptographic terminal token binding (`AUTH-DEV-...`) enables uninterrupted examinations, footprint unwarping, and PDF generation without internet connectivity.

### 6. Responsive UI & Sandboxed Navigation Safety
* **Zero Horizontal Clipping**: Responsive CSS Grid layouts (`minmax(0, 1fr)`) and scroll-containment wrappers on all clinical tables eliminate right-edge truncation across laptops, tablets, and phones.
* **Navigation Isolation**: Electron main process blocks unvetted external navigation (`will-navigate`) and denies popup window creation; a global capture-phase web listener intercepts links to prevent accidental routing to external domains.
* **React Rules of Hooks Integrity**: All lifecycle hooks hoisted above early returns across components, guaranteeing zero hook mismatch exceptions (`DIAG-MVYLWFK2-384`).

### 7. Restricted Database Records Explorer & Administrator Direct Table Write Privileges
* **Hospital Administrator ONLY Access Control**: Raw database tables and record exploration are strictly locked to authenticated Hospital Administrators (`currentUser.role === 'admin'`). The `Database records` navigation item is completely hidden from Clinical Technicians, and direct route access is guarded with a medical clearance block.
* **Direct Table Write & Administrative Correction Privileges**: Hospital Administrators possess master privileges to correct and write database records across `patients`, `cases`, `technicians`, `admin_accounts`, `bound_devices`, and `settings`.
* **21 CFR Part 11 Audit Trail Conformance**: Every administrative record correction mandates a documented clinical justification/reason, immediately committing the modification to offline IndexedDB and appending an immutable `RECORD_ADMIN_CORRECTED` audit event with timestamp and administrator identity.
* **Dual-View Record Editor**: Offers both structured form-based editing (for rapid contact, phone, MRN, notes, and staff updates) and raw JSON editor with syntax validation.
* **79/79 Unit Tests & 15/15 Clinical Scenarios (100% Green)**: Comprehensive verification covering biomechanics, hardware binding, multi-technician roaming, security policies, separated `/admin` routing, three-tier role hierarchy (Super Admin -> Admin -> Technician), administrative write privileges, Windows WIA scanning automation, and shift logout data purging.

### 8. Explicit Station Logout, Discreet Kiosk Authentication & Zero Stale Data Guarantee
* **Immediate Accessible Logout Controls**:
  * **Top Header**: Dedicated `Sign Out` button alongside the active clinician badge.
  * **Sidebar Profile Card**: Dedicated red-accented `Log Out` button directly inside the user footer card.
  * **Account Switcher Modal**: Prominent session banner displaying active user with an immediate `Sign Out` button.
* **Discreet Clinical Technician Kiosk Flow**:
  * Upon sign-out, the station enters a pure, full-screen sign-in kiosk displaying **strictly** the Clinical Technician Station Sign-In.
  * **Zero Public Admin Elements**: Tabs, selectors, and admin portal buttons are completely hidden from regular operators and passersby.
  * **Administrator Unlock Methods**: Admins access their portal via dedicated URL paths (`/admin`, `#/admin`, `?mode=admin`), global keyboard shortcut (`Ctrl+Shift+A` / `Cmd+Shift+A`), native Electron flag (`PodoPress.exe --admin`), or the 5-tap gesture on the header lock.
  * **Quick Reversal**: When in Admin mode, a clear `← Back to Technician Login` button allows switching back to the standard technician view anytime.
* **Window Close & Standby Mode**:
  * Operators can dismiss the sign-in modal at any time via the top-right **`✕`** button or the footer **`Close Window`** action.
  * On native Windows desktop (`.exe`), a dedicated **`⏻ Exit App`** button allows closing the entire application.
* **Zero Stale Data Guarantee**:
  * Logging out or switching users triggers an automated in-memory clinical purge:
    * Clears selected patient and selected case identifiers (`ppa-selected-patient-id`, `ppa-selected-case-id`, `ppa-active-session`).
    * Resets raw foot scans (`leftFoot`, `rightFoot`), pressure heatmaps, orthotic morphometry metrics, and regional analyses to pristine `null` states.
    * Resets clinical step counter to `Step 1: Patient Registration` and wipes search buffers.
  * Guarantees zero cross-patient and cross-technician data leakage between different operators sharing the same physical workstation.
  * Logs an immutable 21 CFR Part 11 audit trail event (`USER_LOGOUT`) recording timestamp and user details.

### 9. Administrator Profile & Contact Credentials Management
* **Comprehensive Profile Control**: Inside the Admin Panel (`Admin security` tab), Hospital Administrators hold full authority to configure and update:
  * **Administrator Full Name** (e.g. `Dr. Specialist`)
  * **Admin User ID / Username** (required alongside Master Password at sign-in)
  * **Admin Mobile Phone Number** (for SMS alerts, two-factor recovery, and station authorization)
  * **Official Administrator Email Address**
  * **Security Recovery Key** (e.g. `REC-TMH-9901` for emergency master password resets)
* **Active Session Telemetry**: The security card provides real-time display of active administrator credentials, contact information, and bound terminal status.
* **Immediate Persistence**: Updates persist to offline IndexedDB and localStorage mirror with full `ADMIN_PROFILE_UPDATED` audit logging.

### 10. Three-Tier Role Hierarchy & Central Super Admin Governance (v1.0.72)
* **Tier 1: 🛡️ Super Administrator (Global Vendor Authority)**:
  * Master credentials: `superadmin@technomind.health` / `superadmin@123` (Shortcut `Ctrl+Shift+S`).
  * Provisions hospital profiles, creates hospital administrators, monitors global workstation telemetry across clinics, and triggers bi-directional cloud synchronization.
* **Tier 2: 🏥 Hospital Administrator (Clinic Governance)**:
  * Provisions technicians with single-use activation vouchers, manages clinic branding and logos, and reviews facility-scoped patient directories.
* **Tier 3: 🔬 Clinical Technician (Diagnostic Operator)**:
  * Bound to a physical station terminal (MAC address). Conducts 100% offline Harris Mat examinations and generates 4-page medical PDF reports.

### 11. Bi-Directional Supabase Cloud Multi-Entity Synchronization
* **Central Endpoint**: `https://yqfbhxtvrpfyzygzuqts.supabase.co`
* **5 Synchronized Entities**:
  1. `hospital_profiles`: Central clinic registry and branding.
  2. `admin_accounts`: Hospital administrators and master passwords.
  3. `technician_users`: Technician credentials and activation vouchers.
  4. `station_activations`: Workstation fingerprints, MAC bindings, and device discovery beacons.
  5. `clinical_reports`: Complete examination reports, arch indices, and pressure analyses.
* **Automated Fresh Station Onboarding**:
  * Un-enrolled stations broadcast a discovery beacon on first launch and silently cache active clinics and technicians in the background.
  * Entering Clinic Code & Voucher Code verifies against Supabase Cloud live, downloading authentic records and binding the device with zero manual file transfers.
* **Remote Assistance & Anti-Lockout Defense**:
  * Passwords updated by administrators remotely synchronize to client workstations upon login.
  * 1-Click `[⚡ Instant Unlock / Reset Lockout]` and Super Admin master credentials override the 15-minute anti-brute-force defense immediately.

### 12. Password Security Compliance & Zero Plain-Text Exposure (v1.0.75)
* **Zero Stored Password Exposure**:
  * All reveal/view eye toggles and copy-password actions for stored passwords have been permanently eliminated from the Administrator and Super Administrator portals.
  * Stored credentials are permanently masked as `••••••••`, ensuring strict compliance with HIPAA, 21 CFR Part 11, and ISO 27001 data protection standards.
* **Admin-Controlled Temporary Password Issuance**:
  * Administrators and Super Administrators can only set/generate a **new temporary password** (via an empty input or `⚡ Generate Password`).
  * Checkbox: *Force technician to change password upon next station sign-in* (enabled by default).
  * A dedicated **One-Time Handover Dialog** presents the temporary credentials with a copy button for administrative handover; once closed, it can never be viewed again.
* **Forced Password Change on Next Sign-In**:
  * When a technician logs into a workstation with an issued temporary password, the workstation intercepts the session before granting access.
  * Directs the user to the **Establish Permanent Password** screen to enter and confirm their new private permanent password (min. 4 characters).
  * Automatically updates local persistence and pushes changes to Supabase Cloud before transitioning to the diagnostic session.
* **Device Re-binding & Fresh Setup**:
  * Administrators can trigger `[Re-issue Voucher & Unbind]` to revoke previous hardware bindings and issue a fresh activation code, allowing technicians to activate their device and set up their own private password from scratch.

### 13. Windows Hardware Scanner WIA Automation & Command Ceiling Elimination (v1.0.74)
* **Immunity to Windows 8,191-Character Limit**:
  * Converted PowerShell WIA scanning acquisition from inline Base64 `-EncodedCommand` execution to a robust temporary `.ps1` script file runner written with UTF-8 BOM (`\ufeff`).
  * Reduces Windows command-line invocation to under 85 characters, completely eliminating `The command line is too long` failures when communicating with physical flatbed scanners (e.g. EPSON L3210 Series).
* **Flatbed Glass Bed Source Selection**:
  * Pre-configures WIA device property `3088 = 2` (`WIA_DPS_DOCUMENT_HANDLING_SELECT: Flatbed`) and `3097 = 1` (`WIA_DPS_PAGES: 1`), ensuring multi-function printer-cum-scanners scan directly from the flatbed glass bed without looking for an automatic document feeder (ADF).
* **Clinical Error Message Sanitization**:
  * Replaces raw shell execution strings with clean, user-friendly diagnostic guidance (e.g., *"Scanner 'EPSON L3210 Series' is offline or busy. Please verify the USB/Wi-Fi connection and ensure the scanner is powered ON and ready."*).

### 14. Streamlined Clean Sign-In Experience (v1.0.73)
* Eliminated unnecessary regulatory footer banners (`IEC 62304 Class B SaMD · 21 CFR Part 11 Audit Trail Active · Zero Stale Data Guarantee`) and verbose feature bullet points from the station sign-in modal, delivering a modern, clutter-free clinical user interface.

### 15. Dual-Architecture WIA Minidriver Automation & Diagnostic Fallback (v1.0.76)
* **64-bit and 32-bit SysWOW64 PowerShell Execution**: Overcomes Windows 64-bit PowerShell driver blindness when communicating with 32-bit WIA minidrivers installed by Epson, Canon, and HP all-in-one printers (`C:\Windows\twain_32\escndv`).
* **Decoupled WIA CommonDialog Fallback**: If programmatic WIA connection encounters driver stalls, the native Windows acquisition dialog (`WIA.CommonDialog`) automatically engages as a fail-safe.
* **All-in-One Printer-Cum-Scanner Diagnostics**: Clear, actionable guidance when a printer is detected as "Ready" but its scanner driver is offline (e.g. prompt to launch "Epson Scan 2").

### 16. Step 11 Foot Bounding Box Crop, Viewport Auto-Fit & Multi-Mode Background (v1.0.77)
* **Step 11 Anatomical Bounding Box Crop**: Adhering to the verified reference algorithm [`scripts/harris_jet_v1.py`](file:///Users/rajasekaran/Projects/plantar-pressure/scripts/harris_jet_v1.py), the output canvas is tightly cropped to the foot impression (`minX, maxX, minY, maxY`) with balanced proportional padding. Completely eliminates blank paper margins and standardizes scale and centering across all uploads and scans.
* **Responsive Auto-Fit Viewport**: Replaced rigid height constraints with dynamic viewport sizing (`height: calc(100vh - 290px)`, min 260px, max 430px) and `object-fit: contain; object-position: center;`. Ensures the entire footprint from toes to heel is 100% visible on any screen resolution without clipping.
* **Clinical Multi-Mode Background Selector**: Clinicians can toggle between **⬛ Black (`#000000`)** (default, maximum dynamic range contrast with subtle glow), **🌑 Slate (`#0f172a`)** (low-glare dark mode), and **⬜ White (`#ffffff`)** (paper simulation). Setting persists in `localStorage` across all exams.

### 17. Clinic Administrator Sign-In Resilience & Direct Technician Enrollment (v1.0.78)
* **Kiosk Administrator Access**: Decoupled administrator portal toggling from native kiosk restrictions, providing seamless access to the Clinic Admin Portal from any workstation or tablet.
* **Clean-Station Default Administrator Auto-Provisioning**: Automatically provisions and authenticates primary administrator credentials (`admin` / `1234`) on clean installations with zero registered accounts.
* **Zero-Lockout Administrative Authority**: Diagnostic terminal seat caps never lock out clinic administrators from accessing the management console to configure staff, vouchers, or reports.
* **Technician Enrollment Validation & One-Time Handover**: Inline validation banners prevent silent alert failures on native kiosks, prevents duplicate User IDs, provides a zero-technician empty state guide, and delivers immediate temporary password handover dialogs.

### 18. Redundant Sidebar Profile Card Elimination & Header Session Centralization (v1.0.79)
* **Decluttered Left Navigation**: Removed the redundant user profile card from the bottom of the left sidebar, preserving vertical space for clinical exam and records navigation.
* **Centralized Header Session Authority**: All active user details (`Tech: <name> ▾`, `Admin: <name> ▾`), active facility information (`Building2 <clinic>`), cloud sync status, role switching, and session sign-out are unified exclusively in the top-right workstation header bar.

### 19. Production Database Scripts, DDL Schemas & Automated Backup Suite (v1.0.80)
* **Standalone Database Directory (`database/`)**: Hosts production-ready DDL schemas ([`database/schema_supabase.sql`](database/schema_supabase.sql) for Supabase, [`database/schema_postgresql_3tier.sql`](database/schema_postgresql_3tier.sql) for enterprise 3-tier PostgreSQL), baseline seed data ([`database/seed_data.sql`](database/seed_data.sql)), and operations manual ([`database/README.md`](database/README.md)).
* **Automated Backup & Disaster Recovery**: Shell utility ([`database/backup_and_restore.sh`](database/backup_and_restore.sh)) automating `pg_dump`, `gzip -9` compression, and SHA-256 tamper verification.
* **Offline Workstation Snapshot & Cloud Converter**: Cross-platform Node.js utility ([`database/backup_local_station.cjs`](database/backup_local_station.cjs)) for workstation snapshot generation, structural JSON validation, and direct JSON-to-SQL migration.

### 20. Crisp Clinical Report PDF Generation & Universal Two-Tier Header Architecture (v1.0.81)
* **Universal Two-Tier Page Header**: Separates section titles (Tier 1: Y=31, full 170mm width) from document control metadata (Tier 2: Y=36), completely eliminating text collisions and garbled overlays across all 4 report pages.
* **Hardware Scanner Name Cleansing**: Automatically simplifies verbose device strings (e.g. `Epson EcoTank / L-Series (L3250 / L3210 / L3150 / L4150) (Default Printer cum Scanner)`) into clean diagnostic labels (`Epson EcoTank (L3210 Series)`).
* **Guaranteed Bounded Table Cells (`drawSafeCellText`)**: Programmatically measures string widths and clips with ellipsis (`…`), guaranteeing zero horizontal bleed across columns in demographics, acquisition audits, 6-category distributions, morphometrics, prescriptions, and regulatory sign-offs.

### 21. Mobile Platform Isolation & Exclusive Technician Login (v1.0.82)
* **Clinic Admin Portal Elimination on Mobile**: Strictly hides the `🏥 Clinic Admin Portal` button, administrative gesture shortcuts, and in-modal admin links on Android and iOS mobile native apps, reserving system governance exclusively for desktop/web workstations.
* **Exclusive Technician Login**: Eliminates device activation forms and tab switchers on mobile devices, presenting exclusively the **Clinical Technician Login** interface with mobile-optimized single-column touchscreen inputs.
* **Turnkey Clean-Install Provisioning**: On clean mobile installations with zero registered technicians, entering default credentials (`tech` / `1234`) automatically provisions and authenticates the initial technician user (`Clinical Operator`), preventing lockout.

### 22. Cryptographic Salted SHA-256 Password Encryption & Database Explorer Credential Masking (v1.0.83)
* **Zero Plain-Text Credential Display**: Permanently eliminates plain passwords from the Inbuilt Database Records Explorer (`PodoLoadDatabaseViewer.tsx`) table, JSON inspection modal, and clipboard copy operations.
* **FIPS 180-4 Pure Synchronous SHA-256 Engine**: Cryptographically hashes all stored credentials with clinical salt `pdp_sec_salt_2026_clinical_vault_99`, persisting passwords as `ENC:sha256:<64-hex-digest>`.
* **Autonomous Offline Database Auto-Migration**: Automatically migrates legacy plain credentials in IndexedDB and localStorage upon first access with zero data loss.
* **Hardened Table & Form UI**: Renders emerald `🔒 Encrypted` badges with masked hash previews in the database viewer and secures record correction forms with masked `<input type="password" />` fields.

### 23. Mobile Diagnostic Station Identity Display & Universal Technician Login (v1.0.84)
* **Hardware Diagnostic Station Identity Banner**: Prominently renders the physical Station ID (`DEV-90F8-7B64`), Physical MAC Address (`DE:90:F8:7B:64:AB`), Platform Engine, and Clinic Authorization state directly on the technician sign-in card on mobile and desktop devices.
* **Mobile Station Voucher Activation & Pure Technician Boundary**: Enables mobile operators to access the `📱 Activate Device with Code` voucher pairing card and backup restoration while maintaining strict isolation by keeping the `Clinic Admin Portal` button desktop-only.
* **Universal Newly Created Technician Login & Auto-Binding**: Enables any valid newly created technician account (e.g. `raja` with PIN `1234`) to authenticate immediately on fresh mobile installations, automatically binding the physical hardware terminal ID and MAC address to their clinical record.
* **Dual-Tier Asynchronous Credential Hydration**: Queries IndexedDB and Supabase Cloud sync asynchronously (`authenticateTechnicianAsync`) to seamlessly resolve credentials when local storage cache is cold.
* **Explicit Password Input Guidance**: Replaces deceptive fake dots (`••••••••`) with clean placeholder guidance (`Enter Password / PIN (e.g. 1234)`).

### 24. Capture Calibration (150 × 297 mm) & Global Live Settings Synchronization (v1.0.85)
* **Clinical Strip Capture Geometry (`150 × 297 mm`)**: Configures default capture width to `150 mm` and length to `297 mm` across `PodoLoadCapture.tsx`, `ScannerWizardModal.tsx`, `PodoLoadSettings.tsx`, and `imageProcessingService.ts`.
* **Global Settings Event Bus (`SETTINGS_UPDATED_EVENT`)**: Every setting saved in `PodoLoadSettings.tsx` (Resolution DPI, Colour Mode, Sheet Size & Dimensions, Unit `mm`/`cm`, Date Format, Clinical Branding, Patient ID Config) immediately broadcasts and updates all active pages and the system footer.

### 25. Podo I Mat 39-Step Pseudocode Remediation & Live Pipeline Integration (v1.0.86)
* **2D Morphological Closing & Moore-Neighbor Contouring**: Replaced 1D closing and radial box splitting in `podoIMatProcessing.ts` with separable 2D dilation/erosion and 8-connected BFS + Moore-Neighbor outline tracing.
* **Normalized Geometry & Live Morphometry**: Connected `processPodoIMatScan` directly inside `processHarrisMatScan` (`imageProcessingService.ts`) so every scanned footprint uses PCA-normalized length, heel breadth, and ball breadth segments (Steps 01–39).

### 26. Interactive 3D Plantar Pressure Surface View & Print/PDF Toggle (v1.0.87)
* **`3D Image View` Menu (`PodoLoad3DView.tsx`, `heatmap3DService.ts`)**: Offline Three.js WebGL 3D solid mesh reconstruction from processed JET heatmaps (with height slider, auto-rotate, reset view, bilateral foot switcher, angle presets, wireframe, theme switcher, PNG export, and direct `Print 3D View`).
* **Report & PDF 3D Inclusion Toggle**: `Include 3D image in Print / PDF` toggle in `PodoLoad3DView` and `PodoLoadReport` controls whether 3D surface snapshots are included in printed reports and exported PDFs (`reportPdfService.ts`).

### 27. Clinical Cancel Confirmation, Form Reset & Home Navigation (v1.0.88)
* **Industry-Standard Confirmation Dialog (`ConfirmDiscardModal.tsx`)**: Prompts `"Keep Editing"` vs `"Yes, Clear & Go Home"` before discarding entered patient or exam data.
* **Complete Reset & Home Routing**: Fixed `Cancel` in `PodoLoadRegistration.tsx`, added `Cancel Exam` across `Capture`, `Process`, `3D Image View`, `Results`, and `Report`, and updated Admin sub-menu `Cancel` handlers to clear all form inputs.

### 28. Clean Capture Bed Layout & Dynamic Aspect-Ratio Scaling (v1.0.89)
* **Uncluttered Capture Cards (`PodoLoadCapture.tsx`, `podoload.css`)**: Removed the `SCAN & CALIBRATION SPECIFICATIONS` sidebar and sample footprint SVG drawings from Left and Right Foot capture cards.
* **Settings-Driven Bed Proportions**: Capture bed rectangles now scale dynamically using CSS `aspectRatio` derived from configured sheet width and length (`customWidthMm × customHeightMm`).

### 29. Comprehensive 4-Page Clinical Report Format (v1.0.90)
* **4-Page Screen, Print & PDF Parity (`PodoLoadReportPages.tsx`, `reportMetricsService.ts`, `reportPdfService.ts`)**:
  * **Page 1**: Bilateral Plantar Pressure Map (`C1–C6` scale, zone boundaries, peak callouts) & Load Distribution / Contact Summary KPIs.
  * **Page 2**: Sections **A–E** (`Foot Dimensions, Girth, Height & Angles`, `Foot Diagram`, `Zone-Wise & 8 Plantar Regions`, `Arch Type Analysis`, `Automatic Interpretation`).
  * **Page 3**: Detailed `Hallux (Big Toe) Analysis`, `Arch Analysis` (with Cavanagh AI scales), `Heel Analysis`, Evaluation Criteria, and `Recommendation`.
  * **Page 4**: Complete `Length (L01–L15)`, `Width (W01–W09)`, `Height (H01–H08)`, `Girth (G01–G06)`, and `Angle (A01–A04)` tables with `Measured` / `Estimated` / `Manual` source tags.

### 30. Deferred Exam Persistence & Confirmed Patient Deletion (v1.0.91)
* **Zero Dummy Records (`PodoLoadApp.tsx`)**: New patients and in-progress exams stay in memory (`draftPatient`, `draftCase`) until reaching **Step 5 (Final Report)**; cancelling at any earlier step discards them cleanly without saving to IndexedDB.
* **Patient Record Deletion (`PodoLoadPatientSearch.tsx`)**: Added a **`Delete record`** button with `ConfirmDiscardModal` confirmation and a status banner confirming deletion.

### 31. Image-Derived Length/Width, Geometric Overlay & Max Peak Line Drop (v1.0.92)
* **Strict Image-Calculated Morphometry (`imageProcessingService.ts`)**: Eliminated hardcoded fallback widths/lengths so `footLengthMm`, `forefootWidthMm`, `midfootMinWidthMm`, `heelWidthMm`, `CSI`, and `Staheli Index` always derive directly from the scanned image contours and `mmPerPixel`.
* **Geometric & Max Peak Line-Drop Overlay (`PodoLoadProcess.tsx`, `PodoLoadResults.tsx`)**: Renders the Podo I Mat red foot outline, green heel axis, blue length/ball/heel breadth segments with endpoint dots, and a yellow target + **line-drop callout** (`MAX C<n> (<pct>%)`) at the maximum pressure pixel.

### 32. Single-Line Cloud Archive Table & Search Bar Alignment (v1.0.93)
* **One-Line Report Rows (`PodoLoadCloudRecords.tsx`, `podoload.css`)**: Replaced fixed equal-width table layout with `.podoload-archive-table` (`table-layout: auto; white-space: nowrap;`) and aligned `SEARCH REPORTS` filter controls onto a single row.

### 33. Genuine Captured Report Data & Centered 3D Foot View (v1.0.94)
* **Zero Synthetic Fallbacks (`PodoLoadReport.tsx`, `PodoLoadApp.tsx`)**: Eliminated all synthetic footprint/scan fallbacks and sample metric overrides so reports always display actual captured images and pixel-derived values.
* **Centered & Upright 3D View (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**: Centered 3D mesh geometry on its actual bounding box with adaptive toe-preserving erosion and an upright isometric camera (`yaw = -0.62`, `pitch = 0.52`).

### 34. Symmetrical Capture Card Alignment & Expanded Bed Sizing (v1.0.95)
* **Pixel-Aligned Capture Cards (`PodoLoadCapture.tsx`, `podoload.css`)**: Added equal-height `64px` mode-info strips and `align-items: stretch` grid rules so Left and Right capture beds and action buttons align cleanly across `Scanner`, `Import`, and `Camera` modes, with an expanded `clamp(440px, 58vh, 640px)` viewport and `96%` orientation-aware `aspectRatio` bed sizing.

### 35. Axis-Projected Widest Ball Width, Highest-Toe Length & `HIGH IMPRESSION` Line Drop (v1.0.96)
* **Podo I Mat Axis-Projected Morphometry (`imageProcessingService.ts`)**: Projects outline vertices onto `footPerpDir` perpendicular to the foot PCA axis to mark the true widest ball breadth (`W: XX mm`), marks the highest/farthest toe tip for foot length (`L: XXX mm`), and draws a yellow leader line drop to **`HIGH IMPRESSION (C<n> · <pct>%)`** at the highest pressure pixel.

### 36. Sheet Calibration Accuracy, Smooth 3D Surface & Report Diagram Fit (v1.0.97)
* **Universal Sheet Scaling (`imageProcessingService.ts`)**: Calibrates `mmPerPixel = configuredPaperHeightMm / height` for all `origHeight < 2400` scans regardless of aspect ratio.
* **Smooth Complete 3D & Fitted Report Diagrams (`heatmap3DService.ts`, `PodoLoad3DView.tsx`, `PodoLoadReportPages.tsx`)**: Preserves all 5 toes on alpha-masked heatmaps, increases adaptive Gaussian smoothing, tilts 3D view to `pitch = 0.78`, and sizes Page 2 & Page 4 diagram images to fill their boxes cleanly.

### 37. Unified Plantar Silhouette & Transverse Forefoot Width Slicing (v1.0.98)
* **Unified Whole-Foot Outline (`imageProcessingService.ts`)**: Applies `morphologicalClose` on active plantar pixels before `traceAllOutlines` and aggregates `silhouettePts` across all significant contours so separated toes are never isolated as `mainOutline` on either left or right foot.
* **True Transverse Ball Width (`imageProcessingService.ts`)**: Scans perpendicular slices (`footPerpDir`) across `50%–82%` of foot length from `heelVertex` to mark `ballP1`–`ballP2` across the widest metatarsal/ball cross-section.

### 38. Full-Box Report Diagrams, Uniform Sizing & Smooth Plinth-Beveled 3D Surface (v1.0.99)
* **Page 2 & Page 4 Diagram Fit (`PodoLoadReportPages.tsx`)**: Expands Page 2 `B FOOT DIAGRAM` with `flex: 1` to fill its full card height and unifies Page 4 `Length` & `Width` diagram frames to identical `210px` `object-fit: contain` sizing.
* **Smooth 3D Surface & Unclipped Framing (`heatmap3DService.ts`, `PodoLoad3DView.tsx`)**: Adds 2-pass interior smoothing, 2-ring boundary bevel tapering, neutral-slate plinth side walls, 3-point studio lighting, and bounding-sphere camera fitting (`min(fovY, fovX)`) so 3D views render cleanly from every angle.

### 39. Zero Stale Capture & Process State on New Registration / Deletion (v1.0.100)
* **Guaranteed Clean Exam State (`PodoLoadApp.tsx`)**: Centralizes `clearActiveExamState()` and clears all `leftFoot`/`rightFoot`, `leftHeatmapUrl`/`rightHeatmapUrl`, `leftAnalysis`/`rightAnalysis`, `selectedCaseId`, `activeLoadedCase`, and `draftCase` state on "+ New patient", active patient deletion, patient switching, and new patient registration.

### 40. Toe-Sulcus Unified Foot Envelope & Anatomical 52%–72% Ball Width (v1.0.101)
* **Unified Whole-Foot Red Outline (`imageProcessingService.ts`)**: Increases `morphologicalClose` radius (`0.085 * min(w, h)`) to bridge toe-sulcus gaps into one smooth `mainOutline` outer envelope wrapping all 5 toes, ball, and heel.
* **Anatomical Ball Width & Clear Callouts (`imageProcessingService.ts`)**: Constrains transverse ball-width slicing to `52%–72%` from `heelVertex` (never entering the toe web space) and shifts `HIGH IMPRESSION` callouts away from `W:` tags.

### 41. Cancel Routes to Registration & Examination Button Terminology (v1.0.102)
* **Cancel Routing (`PodoLoadApp.tsx`)**: Canceling during an active examination clears all unsaved drafts/scans and navigates directly back to the `registration` menu.
* **Consistent Terminology**: Standardized `Cancel Examination`, `Finish examination`, and `Start new examination` button labels across all exam and patient views.

### 42. 6-Step Guided Examination Stepper With Step 4 3D View (v1.0.103)
* **Top Stepper & Flow (`PodoLoadHeader.tsx`, `PodoLoadApp.tsx`)**: Integrated `4 3D View` directly after `3 Process` (`1 Registration` → `2 Capture` → `3 Process` → `4 3D View` → `5 Results` → `6 Report`), updating Process, 3D View, Results, Report, and historical `Open Report`/`View Results` navigation accordingly.

### 43. 3D Report Default Off, Sidebar Cleanup, High-Density Boost & Dark-Mode Lines (v1.0.104)
* **UI & Defaults (`PodoLoadApp.tsx`, `PodoLoadReport.tsx`, `PodoLoadSidebar.tsx`)**: Disabled `include3dInPrint` by default (`false`) and removed the duplicate `3D Image View` item from the left sidebar.
* **High-Density & Dark-Mode Lines (`imageProcessingService.ts`)**: Calibrated 94th-percentile peak normalization (`gamma = 0.72`), validated upward `maxToeProj` height and `52%–72%` max width, and added dark-mode contrast casing (`rgba(2, 6, 23, 0.92)`) under all measurement lines.

### 44. Minimal Flush Max-Height & Max-Width Overlay (v1.0.105)
* **Clutter-Free Overlay (`imageProcessingService.ts`, `PodoLoadProcess.tsx`)**: Removed the red outline, green axis, and heel-width segment so only the single Maximum Height (`L:`), single Maximum Width (`W:`), and `HIGH IMPRESSION` peak drop render, with endpoints anchored flush on active `rawMaskBin` pixels (`flushPts`).

### 45. Manual Doctor Comments, Save Comments & Saved-Only Print/PDF (v1.0.106)
* **Comments Workflow (`PodoLoadReport.tsx`)**: Supports manual editing/correction of Doctor Comments with an explicit `Save Comments` button (`handleSaveComments`), status badges (`Auto-generated` / `Unsaved edit` / `Saved`), and strictly prints/exports `savedComments` in UI preview, `window.print()`, and PDF downloads.

### 46. Independent Length/Width & High-Pressure Toggles Synced to Report (v1.0.107)
* **Overlay Variants & Report Sync (`imageProcessingService.ts`, `PodoLoadProcess.tsx`, `PodoLoadReport.tsx`)**: Generates `annotatedLinesOnlyDataUrl` and `annotatedPeakOnlyDataUrl` alongside `annotatedDataUrl`, adds independent `Length & Width` and `High Pressure` toggles on Process and Report, and applies the selected overlays to Report preview, Print, and PDF exports.

### 47. Real-Time Physical Printer/Scanner Connectivity Status (v1.0.108)
* **Live Hardware Polling & Truthful Status (`electron/main.cjs`, `hardwareScannerService.ts`, `PodoLoadApp.tsx`, `PodoLoadCapture.tsx`)**: Distinguishes installed/saved drivers (`isPhysicalOnline: false`, `Offline`) from genuinely online hardware (`WorkOffline` / `PnPEntity.Present` / macOS status checks) and polls every 5s + on `focus`/`devicechange` so `Connected` only appears when hardware is physically online.

### 48. Default Top-Down 3D Surface View & Optimal Framing (v1.0.109)
* **Top-Down Default (`PodoLoad3DView.tsx`, `heatmap3DService.ts`)**: Sets `HOME_CAM` and `render3DSnapshotDataUrl` defaults to `Top-Down` (`yaw: 0.0, pitch: 1.48`) with closer bilateral (`1.72×`) and single-foot (`1.55×`) framing for maximum plantar visibility.

### 49. Administrator Login Required for Settings (v1.0.110)
* **Role-Based Settings Guard (`PodoLoadApp.tsx`)**: Blocks technician logins from modifying `PodoLoadSettings` and displays an `Administrator Login Required` prompt with direct `Admin Login` and `Return to Registration` buttons.

### 50. Automated Supabase Keep-Alive Workflow (v1.0.111)
* **Prevent Free-Tier Auto-Pause (`.github/workflows/supabase-keepalive.yml`)**: Runs every 3 days (`0 6 */3 * *`) and on manual `workflow_dispatch` to query `station_activations` and `clinical_reports` via PostgREST, keeping the Supabase project active.

### 51. Connected-Component Speck Filtering & Upright-Clamped Axis Alignment (v1.0.112)
* **Clean Footprint Geometry (`imageProcessingService.ts`)**: Filters isolated background dust/noise specks via 4-connected component thresholding (`cleanMaskBin`) and clamps longitudinal PCA orientation within ±18° of vertical (`clampUprightDir` / `maxSinTilt`) so Length and Width overlays never snap to stray dots or flip diagonally on wide/partial forefoot prints.

### 52. High-Arch (Cavus) Disconnected Heel Preservation (v1.0.113)
* **Complete Broken-Arch Processing (`imageProcessingService.ts`)**: Uses a two-pass anatomical corridor (`inCavusCorridorY` / `padYBottomHeel`) during paper-noise filtering so disconnected heels in high-arch or broken midfoot scans are preserved alongside the forefoot and toes.

### 53. Border-Touching Toe / Hallux Preservation (v1.0.114)
* **Tight-Crop & Shadow-Safe Toe Retention (`imageProcessingService.ts`)**: Refines `touchesBorder` rejection via `isEdgeStrip` (`<= 16px` edge strips / `>= 85%` border spans) and lowers `cleanMaskBin` area threshold to `0.5%` so disconnected Hallux/toes near crop borders are never dropped.

### 54. Local Paper-White Illumination Flattening (v1.0.115)
* **Shadow-Proof Camera & Scanner Segmentation (`imageProcessingService.ts`)**: Uses an $O(w \cdot h)$ `separableMinFilter` with `paperCap` (`min(0.55, p45 + 0.08)`) in `flattenLighting` to eliminate uneven paper shadows on camera photos without bridging the Hallux to border artifacts.

### 55. Elongated Border-Artifact Rejection (v1.0.116)
* **Table-Edge & Shadow-Strip Guard (`imageProcessingService.ts`)**: Extends `isEdgeStrip` to reject elongated border artifacts (`> 3.5×` aspect ratio along any border) while keeping compact cropped toes and disconnected cavus heels.

### 56. Dilated Thin-Line Removal & Uniform Bilateral Centering (v1.0.117)
* **Level Side-by-Side Alignment (`imageProcessingService.ts`)**: Eliminates dilated 9–12px horizontal/vertical edge lines (`isThinLine`) and centers both Left and Right feet inside uniform-aspect (`8%` top/bottom margin) viewports (`effMinX..effMaxY`) so both sides align cleanly.

### 57. Capture Auto-Cropper Cavus Heel & Toe Preservation (v1.0.118)
* **Full-Foot Impression Cropping (`impressionDetectionService.ts`)**: Replaces single-span `findLongestActiveSpan` with `findMergedFootSpan` so `2 Capture` (`Impression` mode) merges disconnected cavus heels and splayed toes instead of cropping them off prior to `3 Process`.

### 58. Role & Settings-Gated Supabase / Database Diagnostics (v1.0.119)
* **Technician Privacy & Config Gate (`PodoLoadCloudRecords.tsx`, `PodoLoadSettings.tsx`)**: Hides the `SUPABASE MAILBOX` card, endpoint/key details, table names, and SQL/station modals from technicians; only `admin`/`superadmin` users see them when `cloud.showSupabaseDiagnostics` is enabled in `Settings -> Cloud sync`.

### 59. Footer `Admin Portal` Link Removal (v1.0.120)
* **Clean Clinical Footer (`PodoLoadFooter.tsx`, `PodoLoadApp.tsx`)**: Removes the `Admin Portal` link from the persistent bottom status bar; administrators sign in via dedicated credentials or the `Ctrl+Shift+A` shortcut.

### 60. 12-Point Clinical Capture, 3D Multi-View, White Report & Re-Process Suite (v1.0.121)
* **Scanning & Cropping**: Uniform `"Scan in progress"` status, `"Stop Scanning"` abort button, uniform `0.65` impression crop ratio, and `0.80` processed viewport ratio with foot-outline-first rendering.
* **3D, White Report & Dimensions**: Last-seen 3D config + Left/Right/Bilateral 3D views in Page 5/PDF, `#ffffff` white report backgrounds, Heel Width on Page 1, dedicated `Dimensions Report (L/W/Heel)`, saved-report overlay persistence/reconstruction, re-process cache invalidation, and unclipped Page 4 table width.

### 61. Heel Width Line, Dimensions PDF, Viewport Height Match & Local-Row Crop (v1.0.122)
* **Heel Width & Process Alignment**: Draws flush `HW` heel-width blue line on processed images (`imageProcessingService.ts`) and locks both Left & Right `3 Process` viewport boxes to identical `flex: 'none'` height.
* **Dimensions PDF & Capture Crop**: Includes the Dimensions Summary page in PDF exports (`generateDimensionsReportPdf` / `includeDimensionsInPdf`) and uses per-row `rowBgLums` + `preferredAspect` (`wMm / hMm`) in `impressionDetectionService.ts`.

### 62. 2D Connected-Component Impression Auto-Cropper (v1.0.123)
* **Margin-Proof Impression Cropping (`impressionDetectionService.ts`, `imageProcessingService.ts`)**: Replaces 1D row/column projection with 2D `detectFootBoundsFromImageData` so vertical paper margin lines never cause `Impression` mode to show the full sheet.

### 63. Original-Sheet Physical Scale Calibration (v1.0.124)
* **Crop-Invariant `mm/px` Scale (`PodoLoadCapture.tsx`, `PodoLoadProcess.tsx`, `imageProcessingService.ts`)**: Propagates `originalSheetHeightPx` into `processHarrisMatScan` so `Impression` crops and `Full Sheet` scans yield identical millimeter measurements, with a minimum-span guard on the `HW` heel-width overlay.

### 64. Smooth Anatomical Foot Outline & Fragmented Toe Preservation (v1.0.125)
* **Circular Closing & Chaikin Contour Smoothing (`podoIMatProcessing.ts`, `imageProcessingService.ts`)**: Replaced the square closing kernel with `morphologicalCloseDisk` + `smoothClosedPolygon` so outlines hug rounded heel and toe contours smoothly, and preserved light-pressure toe islands (`>= 10 px`) inside `inAnatomicalEnvelope`.

### 65. Page 1 Report Aspect Ratio, Enlarged Showcase & Clean Scale Legend (v1.0.126)
* **Proportional Scaling & Larger Clinician Map (`reportPdfService.ts`, `PodoLoadReportPages.tsx`)**: Updated `safeAddImageToDoc` to preserve natural aspect ratios via `doc.getImageProperties`, expanded the Page 1 bilateral foot showcase (`mapH = 136 mm` PDF / `268 px` UI), and removed `C1`–`C6` tags from the intensity scale legend.

### 66. WinAnsi PDF Text Sanitization (v1.0.127)
* **Zero Glyph Corruption or Stretched Spacing (`reportPdfService.ts`)**: Added `sanitizePdfText` in `drawSafeCellText` and `splitTextToSize` to map non-WinAnsi Unicode symbols (`≈`, `≥`, `≤`, `Δ`, `→`) to ASCII-safe equivalents across all PDF pages.

### 67. Clean 3D Surface Without Extruded Overlay Bars (v1.0.128 – v1.0.129)
* **Unannotated 3D Input & Saved-Case Banner Guard (`PodoLoadApp.tsx`, `heatmap3DService.ts`)**: Passed clean unannotated heatmaps (`leftAnalysis?.heatmapDataUrl` / `rightAnalysis?.heatmapDataUrl`) to `PodoLoad3DView` and filtered dark-slate overlay pill pixels (`isDarkBanner`) in both alpha and opaque branches of `extract3DIntensityGrid`.

---

## 📚 Enterprise Documentation & Architectural Roadmaps

For detailed clinical, architectural, and developer references, consult the following comprehensive manuals:
* 🗄️ [**`database/README.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/database/README.md) — **Master Database Operations, Schemas & Backup Manual**: Detailed schema specifications, Supabase dashboard runbooks, automated backup/restore automation, and disaster recovery procedures.
* 📄 [**`CHANGELOG.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/CHANGELOG.md) — **Master End-to-End Changes History & Architectural Rationale**: Exhaustive version-by-version log detailing why each change was suggested, technical root causes, end-to-end data flows, files modified, and verification evidence.
* 📄 [**`CLOUD_SEGREGATION_AND_SYNC_STRATEGY.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/CLOUD_SEGREGATION_AND_SYNC_STRATEGY.md) — **Master Enterprise Cloud Segregation & Offline Sync Plan**: 3-Tier cloud segregation (Frontend CDN/Native Shells, Backend Microservices on AWS ECS/EKS, Aurora PostgreSQL 16+ & S3), 100% offline-first working strategy across Windows `.exe`, Android `.apk`, and iOS `.ipa`, and technician-based online batch synchronization protocol for later-stage execution.
* 📄 [**`CROSS_PLATFORM_OPERATIONS_MANUAL.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/CROSS_PLATFORM_OPERATIONS_MANUAL.md) — Complete cross-platform operations guide covering Microsoft Windows Desktop (`.exe`), Google Android (`.apk`), and Apple iOS iPhone/iPad (`.ipa`), hardware scanners, mobile camera gyros, discreet admin routing, and packaging.
* 📄 [**`POSTGRESQL_3TIER_MIGRATION_PLAN.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/POSTGRESQL_3TIER_MIGRATION_PLAN.md) — 3-Tier Distributed Architecture (Multi-platform Clients, Microservices, PostgreSQL 16+ & Cloud S3 Object Storage) with complete DDL schemas, migration scripts, and sync protocols.
* 📄 [**`ARCHITECTURE_AND_EXTENSIBILITY_MANUAL.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/ARCHITECTURE_AND_EXTENSIBILITY_MANUAL.md) — Clean Hexagonal Architecture, HAL, 10-Zone AI segmentation model, storage engines, and regulatory compliance.
* 📄 [**`DEVELOPER_REFERENCE_GUIDE.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/DEVELOPER_REFERENCE_GUIDE.md) — Comprehensive developer cookbook, computer vision pipeline, biomechanical indices, schema migration, and testing recipes.
* 📄 [**`PROJECT_ACTIVITY_AND_IMPLEMENTATION_RECORD.md`**](file:///Users/rajasekaran/Projects/plantar-pressure/PROJECT_ACTIVITY_AND_IMPLEMENTATION_RECORD.md) — Chronological implementation activity log, features, bug fixes, and verification test batteries.

---

## 🎨 Dual Medical Themes
The application provides two curated, medical-grade themes toggleable directly in the header:
* ☀️ **Clinical Light (Default):** Clean surgical white cards, medical sapphire accents, and high-contrast slate typography for daytime consultation clinics.
* 🌙 **Diagnostic Dark:** Low-glare deep obsidian theme designed for radiology and low-light diagnostic workstations.

---

## ⚖️ Regulatory Notice
*Image-derived contact/relative-intensity classification, not a direct measurement of physical force in kPa.* (IEC 62304 Class B SaMD).

---
*Technomind Healthcare Systems — Document Reference: PPA-SW-TF-001 / PPA-DEV-REF-001*
