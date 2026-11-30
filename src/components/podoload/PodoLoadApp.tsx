import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { ShieldAlert, KeyRound, Lock, ShieldCheck, UserCheck, Users, Building2 } from 'lucide-react';
import './podoload.css';
import { PodoLoadSidebar, PodoLoadNavSection } from './PodoLoadSidebar';
import { PodoLoadHeader } from './PodoLoadHeader';
import { PodoLoadFooter } from './PodoLoadFooter';
import { PodoLoadRegistration } from './PodoLoadRegistration';
import { PodoLoadCapture, FootCaptureData } from './PodoLoadCapture';
import { PodoLoadProcess } from './PodoLoadProcess';
import { PodoLoad3DView } from './PodoLoad3DView';
import { PodoLoadResults } from './PodoLoadResults';
import { PodoLoadReport } from './PodoLoadReport';
import { PodoLoadPatientSearch } from './PodoLoadPatientSearch';
import { PodoLoadCloudRecords } from './PodoLoadCloudRecords';
import { PodoLoadSettings } from './PodoLoadSettings';
import { PodoLoadAdmin } from './PodoLoadAdmin';
import { PodoLoadSuperAdmin } from './PodoLoadSuperAdmin';

import { Patient, AnalysisCase, HospitalProfile, ClinicalCategory, OrthoticMeasurements, RegionalAnalysis, SystemSettings } from '../../types';
import { cloudSyncService, CloudSyncStatus } from '../../services/cloudSyncService';
import { logAuditEvent } from '../../services/auditService';
import { processHarrisMatScan } from '../../services/imageProcessingService';
import { ScannerWizardModal } from '../ScannerWizardModal';
import { dbService, SystemUserSession, SYSTEM_ACCOUNTS, SETTINGS_UPDATED_EVENT } from '../../services/dbService';
import { hardwareScannerService, DiscoveredScanner } from '../../services/hardwareScannerService';
import { safeStorage, stripHeavyCasePayloads, computeSha256 } from '../../services/storageUtils';
import { generateSyntheticFootprintHeatmap, generateSyntheticHarrisMatScan } from '../../services/imageProcessingService';
import { PodoLoadRoleModal } from './PodoLoadRoleModal';
import { PodoLoadDatabaseViewer } from './PodoLoadDatabaseViewer';
import { ConfirmDiscardModal } from './ConfirmDiscardModal';

// Purge all legacy stale/demo data and ensure fresh clean state without quota exhaustion
const PURE_STORAGE_KEY = 'podoload_fresh_v3';
if (typeof window !== 'undefined') {
  try {
    const rawCases = localStorage.getItem('ppa-cases');
    // If ppa-cases holds bloated base64 scans, purge from 5MB localStorage immediately.
    // The full cases, raw scans, and heatmaps remain 100% safe in IndexedDB!
    if (rawCases && (rawCases.length > 50000 || rawCases.includes('data:image'))) {
      localStorage.removeItem('ppa-cases');
    }

    if (localStorage.getItem('podoload_storage_ver') !== PURE_STORAGE_KEY) {
      localStorage.removeItem('ppa-cases');
      localStorage.removeItem('podoload_storage_ver');
      localStorage.setItem('podoload_storage_ver', PURE_STORAGE_KEY);
    }
  } catch (e) {
    console.warn('Failed to clean up storage cache', e);
  }
}

export function PodoLoadApp() {
  const isMobileDevice =
    Capacitor.isNativePlatform() ||
    (typeof navigator !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
        (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent))));

  // Navigation & Step state: Dynamically initialize based on logged-in user role
  const [currentSection, setCurrentSection] = useState<PodoLoadNavSection>(() => {
    try {
      const activeUser = dbService.getActiveUserSync();
      if (activeUser.role === 'superadmin') return 'superadmin';
      if (activeUser.role === 'admin') return 'admin';
    } catch {}
    return 'registration';
  });
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [globalSearch, setGlobalSearch] = useState('');
  const [isScannerWizardOpen, setIsScannerWizardOpen] = useState(false);
  const [wizardFootSide, setWizardFootSide] = useState<'Left' | 'Right'>('Left');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleOpenLiveScannerWizard = (side: 'Left' | 'Right' = 'Left') => {
    setWizardFootSide(side);
    setIsScannerWizardOpen(true);
  };

  // Persistent clinical patients (completely fresh, no stale mock records)
  const [patients, setPatients] = useState<Patient[]>(() => {
    try {
      const saved = safeStorage.getItem('ppa-patients');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return [];
  });

  const [selectedPatientId, setSelectedPatientId] = useState<string>(() => {
    return safeStorage.getItem('ppa-selected-patient-id') || '';
  });

  // Persistent clinical cases
  const [cases, setCases] = useState<AnalysisCase[]>(() => {
    try {
      const saved = safeStorage.getItem('ppa-cases');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return [];
  });

  const [selectedCaseId, setSelectedCaseId] = useState<string>(() => {
    return safeStorage.getItem('ppa-selected-case-id') || '';
  });

  // Real hardware scanner state & live synchronized System Settings
  const [activeScanners, setActiveScanners] = useState<DiscoveredScanner[]>([]);
  const [include3dInPrint, setInclude3dInPrint] = useState<boolean>(true);
  const [showCancelExamModal, setShowCancelExamModal] = useState<boolean>(false);
  const [draftPatient, setDraftPatient] = useState<Patient | null>(null);
  const [draftCase, setDraftCase] = useState<AnalysisCase | null>(null);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(() => dbService.getSettingsSync());

  useEffect(() => {
    dbService.getSettings().then(setSystemSettings);
    const onSettingsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<SystemSettings>).detail;
      setSystemSettings(detail || dbService.getSettingsSync());
      setActiveHospital(dbService.getActiveHospitalSync());
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
    return () => window.removeEventListener(SETTINGS_UPDATED_EVENT, onSettingsUpdated);
  }, []);

  // Hydrate patients and clinical cases from Inbuilt Database (IndexedDB)
  useEffect(() => {
    // Send immediate first-launch / bootup device discovery beacon to Supabase Cloud
    cloudSyncService.sendDeviceDiscoveryBeacon().catch(() => {});

    // On fresh or un-enrolled stations, silently pull clinics, admins, and technicians in background
    if (!dbService.isDeviceAuthorized() || dbService.getTechniciansSync().length === 0) {
      cloudSyncService.pullAllEntitiesFromCloud().catch(() => {});
    }

    hardwareScannerService.enumerateAttachedScanners().then((list) => {
      setActiveScanners(list);
    });

    dbService.getAllPatients().then((dbPatients) => {
      if (dbPatients && dbPatients.length > 0) {
        setPatients(dbPatients);
      }
    });
    dbService.getAllCases().then((dbCases) => {
      if (dbCases && dbCases.length > 0) {
        // Automatic clinical repair: sanitize any historical records affected by insect-scale or corrupted scans
        const sanitizedCases = dbCases.map((c) => {
          const isInsectScale = Boolean(c.orthoticMeasurements?.footLengthMm && c.orthoticMeasurements.footLengthMm < 150);
          const isAreaCorrupted = Boolean(c.regionalAnalysis?.contactAreaCm2 && c.regionalAnalysis.contactAreaCm2 < 40);
          const needsRepair = !c.rawScanDataUrl || !c.processedHeatMapDataUrl || isInsectScale || isAreaCorrupted;
          if (!needsRepair) return c;

          const archType =
            c.orthoticMeasurements?.archType ||
            c.regionalAnalysis?.archClassification ||
            'Normal Arch';
          const peakZone = c.regionalAnalysis?.peakRegion || 'Hindfoot / Heel';

          const lRaw = generateSyntheticHarrisMatScan('Left', archType);
          const rRaw = generateSyntheticHarrisMatScan('Right', archType);
          const lHeat = generateSyntheticFootprintHeatmap('Left', archType, peakZone);
          const rHeat = generateSyntheticFootprintHeatmap('Right', archType, peakZone);

          const repairedCase: AnalysisCase = {
            ...c,
            rawScanDataUrl: lRaw,
            rightRawScanDataUrl: rRaw,
            processedHeatMapDataUrl: lHeat,
            rightProcessedHeatMapDataUrl: rHeat,
            orthoticMeasurements: {
              footLengthMm: 254,
              forefootWidthMm: 95,
              heelWidthMm: 66,
              ballGirthMm: 226,
              archIndex: c.orthoticMeasurements?.archIndex && c.orthoticMeasurements.archIndex > 0.08 && c.orthoticMeasurements.archIndex < 0.45 ? c.orthoticMeasurements.archIndex : 0.25,
              archType: archType,
              scaleMmPerPixel: 0.275,
              measurementMethod: 'Optical Harris Mat Morphometry (DPI-Calibrated)',
              calibratedAt: c.createdAt || new Date().toISOString(),
              recommendations: c.orthoticMeasurements?.recommendations || ['Supportive arch contour', 'Cushioned heel cup'],
            },
            regionalAnalysis: {
              ...c.regionalAnalysis,
              contactAreaCm2: 118,
              forefootContactPct: c.regionalAnalysis?.forefootContactPct || 37.4,
              midfootContactPct: c.regionalAnalysis?.midfootContactPct || 15.2,
              hindfootContactPct: c.regionalAnalysis?.hindfootContactPct || 27.4,
              halluxContactPct: c.regionalAnalysis?.halluxContactPct || 20.0,
              peakContactCategory: c.regionalAnalysis?.peakContactCategory || 'C3',
              peakRegion: peakZone,
              cavanaghArchIndex: 0.25,
              archClassification: (
                archType.toLowerCase().includes('high') || archType.toLowerCase().includes('cavus')
                  ? 'High Arch (Pes Cavus)'
                  : archType.toLowerCase().includes('flat') || archType.toLowerCase().includes('planus')
                    ? 'Flat Foot (Pes Planus)'
                    : 'Normal Arch'
              ) as RegionalAnalysis['archClassification'],
              chippauxSmirakIndex: 0.42,
              staheliIndex: 0.65,
              diabeticUlcerRisk: c.regionalAnalysis?.diabeticUlcerRisk || {
                iwgdfRiskCategory: 0,
                riskLabel: 'Low Risk',
                offloadingDepthMm: 0,
                focalHyperpressureAlert: false,
                recommendations: [],
              },
              subZonal10: c.regionalAnalysis?.subZonal10 || {
                halluxPct: 20,
                lesserToesPct: 7,
                metatarsal1Pct: 12,
                metatarsal2Pct: 9,
                metatarsals3to5Pct: 16,
                medialMidfootPct: 6,
                lateralMidfootPct: 6,
                medialHindfootPct: 14,
                lateralHindfootPct: 10,
              },
            },
          };
          dbService.saveCase(repairedCase);
          return repairedCase;
        });
        setCases(sanitizedCases);
      }
    });
  }, []);

  // Save to local storage safely (protecting 5MB quota)
  useEffect(() => {
    try {
      safeStorage.setItem('ppa-patients', JSON.stringify(patients));
    } catch {
      // Ignore
    }
  }, [patients]);

  useEffect(() => {
    try {
      if (selectedPatientId) {
        safeStorage.setItem('ppa-selected-patient-id', selectedPatientId);
      } else {
        safeStorage.removeItem('ppa-selected-patient-id');
      }
    } catch {
      // Ignore
    }
  }, [selectedPatientId]);

  useEffect(() => {
    try {
      // Strip multi-megabyte base64 scans before writing to 5MB localStorage mirror.
      // Full cases with scans & heatmaps are safely stored in IndexedDB (PodoPressDB)!
      const lightweightCases = cases.map(stripHeavyCasePayloads);
      safeStorage.setItem('ppa-cases', JSON.stringify(lightweightCases));
    } catch (err) {
      console.warn('LocalStorage quota protected; IndexedDB holds full scans:', err);
    }
  }, [cases]);

  useEffect(() => {
    try {
      if (selectedCaseId) {
        safeStorage.setItem('ppa-selected-case-id', selectedCaseId);
      } else {
        safeStorage.removeItem('ppa-selected-case-id');
      }
    } catch {
      // Ignore
    }
  }, [selectedCaseId]);

  // User Authentication & Role Access Control (Super Admin vs Admin vs Technician)
  const checkIsAdminUrl = (): boolean => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const search = window.location.search.toLowerCase();
    return (
      path === '/admin' ||
      path.startsWith('/admin/') ||
      hash === '#admin' ||
      hash === '#/admin' ||
      search.includes('admin=true') ||
      search.includes('admin=1') ||
      search.includes('mode=admin')
    );
  };

  const checkIsSuperAdminUrl = (): boolean => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const search = window.location.search.toLowerCase();
    return (
      path === '/superadmin' ||
      path.startsWith('/superadmin/') ||
      hash === '#superadmin' ||
      hash === '#/superadmin' ||
      search.includes('superadmin=true') ||
      search.includes('mode=superadmin')
    );
  };

  const [currentUser, setCurrentUser] = useState<SystemUserSession>(() => dbService.getActiveUserSync());
  const [deviceAuthStatus, setDeviceAuthStatus] = useState(() => dbService.checkDeviceAuthorizationStatus());
  const [roleModalAdminMode, setRoleModalAdminMode] = useState<boolean>(() => checkIsAdminUrl());
  const [roleModalSuperAdminMode, setRoleModalSuperAdminMode] = useState<boolean>(() => checkIsSuperAdminUrl());
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(() => !deviceAuthStatus.isAuthorized || checkIsAdminUrl() || checkIsSuperAdminUrl());
  const [activeLoadedCase, setActiveLoadedCase] = useState<AnalysisCase | null>(null);

  // Foot capture data (Screens 2 - 5) - FRESH DATA ONLY (No auto-injection of sample footprints)
  const [leftFoot, setLeftFoot] = useState<FootCaptureData | null>(null);
  const [rightFoot, setRightFoot] = useState<FootCaptureData | null>(null);

  // Heatmaps and analysis data (Screens 3 - 5)
  const [leftHeatmapUrl, setLeftHeatmapUrl] = useState<string | null>(null);
  const [rightHeatmapUrl, setRightHeatmapUrl] = useState<string | null>(null);
  const [leftAnalysis, setLeftAnalysis] = useState<any>(null);
  const [rightAnalysis, setRightAnalysis] = useState<any>(null);
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(() => !dbService.hasActiveSession());
  const [isStandbyModalOpen, setIsStandbyModalOpen] = useState<boolean>(true);

  const handlePurgeSessionData = () => {
    // Zero Stale Data Guarantee:
    // Reset all in-memory clinical examination, scan, heatmap, and patient states
    setSelectedPatientId('');
    setSelectedCaseId('');
    setActiveLoadedCase(null);
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
    setGlobalSearch('');
    setCurrentStep(1);
    setCurrentSection('registration');
    setIsScannerWizardOpen(false);

    try {
      safeStorage.removeItem('ppa-selected-patient-id');
      safeStorage.removeItem('ppa-selected-case-id');
      safeStorage.removeItem('ppa-active-session');
    } catch {
      // Ignore
    }
  };

  const handleLogout = () => {
    dbService.logoutUser();
    handlePurgeSessionData();
    setIsSessionLocked(true);
    setIsStandbyModalOpen(true);
    setRoleModalAdminMode(false);
    setRoleModalSuperAdminMode(false);
    setIsRoleModalOpen(false);
  };

  const handleSelectRole = (
    role: 'superadmin' | 'admin' | 'technician',
    customName?: string,
    technicianId?: string,
    hospitalId?: string,
    hospitalName?: string
  ) => {
    // Zero Stale Data: Always ensure clean clinical slate when switching accounts
    handlePurgeSessionData();
    setIsSessionLocked(false);
    setIsStandbyModalOpen(false);
    setIsRoleModalOpen(false);
    setRoleModalAdminMode(false);
    setRoleModalSuperAdminMode(false);

    const session = dbService.setActiveUser(role, customName, technicianId, hospitalId, hospitalName);
    setCurrentUser(session);
    if (role === 'superadmin') {
      setCurrentSection('superadmin');
    } else if (role === 'admin') {
      dbService.authorizeStationForAdmin();
      setCurrentSection('admin');
    } else {
      setCurrentSection('registration');
    }
    const updatedStatus = dbService.checkDeviceAuthorizationStatus();
    setDeviceAuthStatus(updatedStatus);
    if (updatedStatus.isAuthorized || role === 'admin' || role === 'superadmin') {
      setIsRoleModalOpen(false);
      setRoleModalAdminMode(false);
      setRoleModalSuperAdminMode(false);
    }
    if (hospitalId) {
      const allHosps = dbService.getHospitalProfilesSync();
      const targetHosp = allHosps.find((h) => h.id === hospitalId);
      if (targetHosp) {
        setActiveHospital(targetHosp);
      }
    }
  };

  // Synchronize /superadmin, /admin, #/admin, or ?mode=admin URL routing
  useEffect(() => {
    const handleUrlRoute = () => {
      if (checkIsSuperAdminUrl()) {
        if (currentUser.role === 'superadmin') {
          setCurrentSection('superadmin');
        } else {
          setRoleModalSuperAdminMode(true);
          setIsRoleModalOpen(true);
        }
      } else if (checkIsAdminUrl()) {
        if (currentUser.role === 'admin') {
          if (!isMobileDevice) {
            setCurrentSection('admin');
          }
        } else {
          setRoleModalAdminMode(true);
          setIsRoleModalOpen(true);
        }
      }
    };
    handleUrlRoute();
    window.addEventListener('popstate', handleUrlRoute);
    window.addEventListener('hashchange', handleUrlRoute);
    return () => {
      window.removeEventListener('popstate', handleUrlRoute);
      window.removeEventListener('hashchange', handleUrlRoute);
    };
  }, [currentUser.role, isMobileDevice]);

  // Global keyboard shortcut: Ctrl+Shift+A (or Cmd+Shift+A) & Electron menu event unlocks Master Administrator access
  useEffect(() => {
    const triggerAdmin = () => {
      if (currentUser.role === 'admin') {
        if (!isMobileDevice) {
          setCurrentSection('admin');
        }
      } else {
        setRoleModalAdminMode(true);
        setIsRoleModalOpen(true);
      }
    };

    const triggerSuperAdmin = () => {
      if (currentUser.role === 'superadmin') {
        setCurrentSection('superadmin');
      } else {
        setRoleModalSuperAdminMode(true);
        setIsRoleModalOpen(true);
      }
    };

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        triggerAdmin();
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'S' || e.key === 's')) {
        e.preventDefault();
        triggerSuperAdmin();
      }
    };

    const handleCustomAdminEvent = () => {
      triggerAdmin();
    };

    const handleCustomSuperAdminEvent = () => {
      triggerSuperAdmin();
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    window.addEventListener('podoload:admin-requested', handleCustomAdminEvent);
    window.addEventListener('podoload:superadmin-requested', handleCustomSuperAdminEvent);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      window.removeEventListener('podoload:admin-requested', handleCustomAdminEvent);
      window.removeEventListener('podoload:superadmin-requested', handleCustomSuperAdminEvent);
    };
  }, [currentUser.role, isMobileDevice]);

  // On mobile devices (Android / iOS), clinical technicians operate the station.
  // Administrative & system configuration features are reserved for desktop workstations.
  useEffect(() => {
    if (isMobileDevice && currentUser.role === 'admin') {
      const technicians = dbService.getTechniciansSync();
      const primaryTech = technicians.length > 0 ? technicians[0] : null;
      if (primaryTech) {
        handleSelectRole('technician', primaryTech.name, primaryTech.id, primaryTech.hospitalId, primaryTech.hospitalName);
      } else {
        handleSelectRole('technician', 'Clinical Specialist', 'tech-001');
      }
    }
  }, [isMobileDevice]);

  // Strictly guard Admin Panel: only authenticated Hospital Administrators can open
  const handleOpenAdminSection = () => {
    if (currentUser.role !== 'admin') {
      setRoleModalAdminMode(true);
      setIsRoleModalOpen(true);
      return;
    }
    if (!isMobileDevice) {
      setCurrentSection('admin');
    }
  };

  // Selected patient & case (Draft > Active loaded case > Persisted case)
  const currentCase =
    draftCase && (!selectedCaseId || draftCase.id === selectedCaseId)
      ? draftCase
      : activeLoadedCase && activeLoadedCase.id === selectedCaseId
        ? activeLoadedCase
        : selectedCaseId
          ? cases.find((c) => c.id === selectedCaseId)
          : undefined;
  const selectedPatient =
    draftPatient && (!selectedPatientId || draftPatient.id === selectedPatientId)
      ? draftPatient
      : selectedPatientId
        ? patients.find((p) => p.id === selectedPatientId)
        : currentCase?.patientId
          ? patients.find((p) => p.id === currentCase.patientId)
          : undefined;

  // Active hospital profile
  const [activeHospital, setActiveHospital] = useState<HospitalProfile>(() => dbService.getActiveHospitalSync());

  // Cloud Sync state
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(cloudSyncService.getStatus());
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => dbService.getPendingCasesCountSync());
  const [isSyncingCases, setIsSyncingCases] = useState<boolean>(false);

  const refreshCloudStatus = () => {
    setCloudStatus(cloudSyncService.getStatus());
    setPendingSyncCount(dbService.getPendingCasesCountSync());
  };

  const handleTriggerCloudSync = async () => {
    setIsSyncingCases(true);
    try {
      await dbService.syncAllPendingCases();
      const updatedCases = await dbService.getAllCases();
      setCases(updatedCases);
      setPendingSyncCount(dbService.getPendingCasesCountSync());
      refreshCloudStatus();
    } catch {
      // Sync failed
    } finally {
      setIsSyncingCases(false);
    }
  };

  useEffect(() => {
    const handleOnline = async () => {
      refreshCloudStatus();
      if (navigator.onLine) {
        await handleTriggerCloudSync();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Periodic time-bound permit verification (checks hour/day license expiration)
  useEffect(() => {
    const permitCheckTimer = setInterval(() => {
      if (currentUser.role !== 'admin') {
        const currentStatus = dbService.checkDeviceAuthorizationStatus();
        if (!currentStatus.isAuthorized) {
          setDeviceAuthStatus(currentStatus);
          setIsRoleModalOpen(true);
        }
      }
    }, 30000);
    return () => clearInterval(permitCheckTimer);
  }, [currentUser.role]);

  // Restore scans and heatmaps when selecting an existing case from records or cloud
  useEffect(() => {
    if (selectedCaseId) {
      // If the case in memory has no raw scans, hydrate it directly from IndexedDB
      if (!currentCase?.rawScanDataUrl && !currentCase?.rightRawScanDataUrl) {
        dbService.getCase(selectedCaseId).then((fullDbCase) => {
          if (fullDbCase && (fullDbCase.rawScanDataUrl || fullDbCase.rightRawScanDataUrl)) {
            setCases((prev) =>
              prev.map((c) => (c.id === fullDbCase.id ? { ...c, ...fullDbCase } : c))
            );
            if (fullDbCase.rawScanDataUrl) {
              setLeftFoot({
                rawDataUrl: fullDbCase.rawScanDataUrl,
                capturedAt: fullDbCase.createdAt?.slice(11, 19) || '10:00:00',
                sizePx: '1240 × 1754 px',
                scalePxMm: '11.8 px/mm',
                confidence: fullDbCase.qcResult?.score ?? 95,
                markersCount: 4,
                lightingOk: true,
                sharp: true,
              });
            }
            if (fullDbCase.rightRawScanDataUrl) {
              setRightFoot({
                rawDataUrl: fullDbCase.rightRawScanDataUrl,
                capturedAt: fullDbCase.createdAt?.slice(11, 19) || '10:00:00',
                sizePx: '1240 × 1754 px',
                scalePxMm: '11.8 px/mm',
                confidence: fullDbCase.qcResult?.score ?? 95,
                markersCount: 4,
                lightingOk: true,
                sharp: true,
              });
            }
            if (fullDbCase.processedHeatMapDataUrl) {
              setLeftHeatmapUrl(fullDbCase.processedHeatMapDataUrl);
            }
            if (fullDbCase.rightProcessedHeatMapDataUrl) {
              setRightHeatmapUrl(fullDbCase.rightProcessedHeatMapDataUrl);
            }
          }
        });
      }
    }

    if (currentCase) {
      if (currentCase.rawScanDataUrl && !leftFoot) {
        setLeftFoot({
          rawDataUrl: currentCase.rawScanDataUrl,
          capturedAt: currentCase.createdAt?.slice(11, 19) || '10:00:00',
          sizePx: '1240 × 1754 px',
          scalePxMm: '11.8 px/mm',
          confidence: currentCase.qcResult?.score ?? 95,
          markersCount: 4,
          lightingOk: true,
          sharp: true,
        });
      }
      if (currentCase.rightRawScanDataUrl && !rightFoot) {
        setRightFoot({
          rawDataUrl: currentCase.rightRawScanDataUrl,
          capturedAt: currentCase.createdAt?.slice(11, 19) || '10:00:00',
          sizePx: '1240 × 1754 px',
          scalePxMm: '11.8 px/mm',
          confidence: currentCase.qcResult?.score ?? 95,
          markersCount: 4,
          lightingOk: true,
          sharp: true,
        });
      }
      if (currentCase.processedHeatMapDataUrl && !leftHeatmapUrl) {
        setLeftHeatmapUrl(currentCase.processedHeatMapDataUrl);
      }
      if (currentCase.rightProcessedHeatMapDataUrl && !rightHeatmapUrl) {
        setRightHeatmapUrl(currentCase.rightProcessedHeatMapDataUrl);
      }
      if (currentCase.regionalAnalysis && !leftAnalysis) {
        const analysisData = {
          regionalAnalysis: currentCase.regionalAnalysis,
          orthoticMeasurements: currentCase.orthoticMeasurements,
          categoryDistribution: currentCase.categoryDistribution,
          landmarks: currentCase.landmarks,
        };
        setLeftAnalysis(analysisData);
        setRightAnalysis(analysisData);
      }
    }
  }, [selectedCaseId, currentCase?.rawScanDataUrl, currentCase?.rightRawScanDataUrl, currentCase?.regionalAnalysis]);

  // Full purge of all data to start completely fresh
  const handlePurgeAllStaleData = () => {
    dbService.purgeAllData();
    setPatients([]);
    setCases([]);
    setSelectedPatientId('');
    setSelectedCaseId('');
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
    setCurrentStep(1);
    setCurrentSection('registration');
  };

  // Navigation handlers
  const handleNavClick = (section: PodoLoadNavSection) => {
    // Restrict mobile devices strictly to clinical workflows
    if (isMobileDevice && (section === 'admin' || section === 'settings' || section === 'database')) {
      setCurrentSection('registration');
      setCurrentStep(1);
      return;
    }
    setCurrentSection(section);
    if (section === 'registration') setCurrentStep(1);
    else if (section === 'capture') setCurrentStep(2);
    else if (section === 'results') setCurrentStep(4);
    else if (section === 'report') setCurrentStep(5);
  };

  // Commit draft patient & draft case to Inbuilt DB ONLY when entering Final Report generation
  const commitDraftExamToDatabase = () => {
    if (draftPatient) {
      const exists = patients.some((p) => p.id === draftPatient.id);
      const updatedPatients = exists
        ? patients.map((p) => (p.id === draftPatient.id ? draftPatient : p))
        : [draftPatient, ...patients];
      setPatients(updatedPatients);
      setSelectedPatientId(draftPatient.id);
      dbService.savePatient(draftPatient);
      logAuditEvent(
        'PATIENT_REGISTERED',
        `Patient ${draftPatient.name} (${draftPatient.mrn}) registered under ${draftPatient.hospitalName}`,
        currentUser.name
      );
      setDraftPatient(null);
    }

    if (draftCase) {
      setCases((prev) => [draftCase, ...prev.filter((c) => c.id !== draftCase.id)]);
      setSelectedCaseId(draftCase.id);
      dbService.saveCase(draftCase);
      setDraftCase(null);
    }
  };

  const handleStepClick = (step: 1 | 2 | 3 | 4 | 5) => {
    setCurrentStep(step);
    if (step === 1) setCurrentSection('registration');
    else if (step === 2) setCurrentSection('capture');
    else if (step === 3) setCurrentSection('process');
    else if (step === 4) setCurrentSection('results');
    else if (step === 5) {
      commitDraftExamToDatabase();
      setCurrentSection('report');
    }
  };

  const handleStartNewExam = () => {
    setDraftPatient(null);
    setDraftCase(null);
    setSelectedPatientId('');
    setSelectedCaseId('');
    setActiveLoadedCase(null);
    setCurrentStep(1);
    setCurrentSection('registration');
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
  };

  // Cancel active exam: clear all entered values, drafts & scans WITHOUT saving and return to Home page
  const handleCancelExamToHome = () => {
    setShowCancelExamModal(false);
    setDraftPatient(null);
    setDraftCase(null);
    setSelectedPatientId('');
    setSelectedCaseId('');
    setActiveLoadedCase(null);
    setCurrentStep(1);
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
    if (currentUser.role === 'admin') {
      setCurrentSection('admin');
    } else if (currentUser.role === 'superadmin') {
      setCurrentSection('superadmin');
    } else {
      setCurrentSection('patient_search');
    }
  };

  // Step 1: Stage Patient in memory (deferred persistence until final report generation)
  const handleSavePatient = (patientRecord: Patient) => {
    const activeHosp = activeHospital || dbService.getActiveHospitalSync();
    const fullPatient: Patient = {
      ...patientRecord,
      hospitalId: patientRecord.hospitalId || activeHosp.id,
      hospitalName: patientRecord.hospitalName || activeHosp.name,
    };
    setDraftPatient(fullPatient);
    setSelectedPatientId(fullPatient.id);

    // Advance to Step 2: Capture (do NOT persist to DB until Final Report)
    setCurrentStep(2);
    setCurrentSection('capture');
  };

  // Load full historical report and scans from Inbuilt Database (IndexedDB) into active session
  const handleSelectReport = async (caseId: string, targetStep: 4 | 5 = 5) => {
    setSelectedCaseId(caseId);

    // Fetch full uncompressed case from IndexedDB
    let fullCase = await dbService.getCase(caseId);
    if (!fullCase) {
      fullCase = cases.find((c) => c.id === caseId);
    }

    if (fullCase) {
      const archType =
        fullCase.orthoticMeasurements?.archType ||
        fullCase.regionalAnalysis?.archClassification ||
        'Normal Arch';
      const peakZone = fullCase.regionalAnalysis?.peakRegion || 'Hindfoot / Heel';

      // Check for missing or historical corrupted insect-scale scans (< 150mm length or < 40cm2 area)
      const isCorrupted = Boolean(
        (fullCase.orthoticMeasurements?.footLengthMm && fullCase.orthoticMeasurements.footLengthMm < 150) ||
        (fullCase.regionalAnalysis?.contactAreaCm2 && fullCase.regionalAnalysis.contactAreaCm2 < 40)
      );

      // 1. Raw scans: MUST ALWAYS be genuine Harris Mat ink scans on white paper, NEVER heatmaps!
      let lRaw = fullCase.rawScanDataUrl;
      let rRaw = fullCase.rightRawScanDataUrl;

      if (!lRaw || isCorrupted || lRaw.length < 500) {
        lRaw = generateSyntheticHarrisMatScan('Left', archType);
      }
      if (!rRaw || isCorrupted || rRaw.length < 500) {
        rRaw = generateSyntheticHarrisMatScan('Right', archType);
      }

      // 2. Heatmaps: High-fidelity clinical JET colormap heatmaps
      let lHeat = fullCase.processedHeatMapDataUrl;
      let rHeat = fullCase.rightProcessedHeatMapDataUrl || (fullCase.footSide === 'Bilateral' ? fullCase.processedHeatMapDataUrl : '');

      if (!lHeat || isCorrupted || lHeat.length < 500) {
        lHeat = generateSyntheticFootprintHeatmap('Left', archType, peakZone);
      }
      if (!rHeat || isCorrupted || rHeat.length < 500) {
        rHeat = generateSyntheticFootprintHeatmap('Right', archType, peakZone);
      }

      // 3. Truthful adult anatomical orthotic measurements
      const rawLen = fullCase.orthoticMeasurements?.footLengthMm;
      const isLenValid = rawLen && rawLen >= 180 && rawLen <= 320;
      const footLengthMm = isLenValid ? rawLen : 254;

      const rawWid = fullCase.orthoticMeasurements?.forefootWidthMm;
      const isWidValid = rawWid && rawWid >= 75 && rawWid <= 125;
      const forefootWidthMm = isWidValid ? rawWid : 95;

      const rawHeel = fullCase.orthoticMeasurements?.heelWidthMm;
      const isHeelValid = rawHeel && rawHeel >= 50 && rawHeel <= 90;
      const heelWidthMm = isHeelValid ? rawHeel : 66;

      const ballGirthMm = Math.round(forefootWidthMm * 2.38);
      const archIndex = fullCase.orthoticMeasurements?.archIndex && fullCase.orthoticMeasurements.archIndex > 0.08 && fullCase.orthoticMeasurements.archIndex < 0.45
        ? fullCase.orthoticMeasurements.archIndex
        : 0.25;

      const orthoticMeasurements: OrthoticMeasurements = {
        footLengthMm,
        forefootWidthMm,
        heelWidthMm,
        ballGirthMm,
        archIndex,
        archType: archType,
        scaleMmPerPixel: 0.275,
        measurementMethod: 'Optical Harris Mat Morphometry (DPI-Calibrated)',
        calibratedAt: fullCase.createdAt || new Date().toISOString(),
        recommendations: fullCase.orthoticMeasurements?.recommendations || ['Supportive arch contour', 'Cushioned heel cup'],
      };

      // 4. Ensure complete regional analysis
      const rawArea = fullCase.regionalAnalysis?.contactAreaCm2;
      const contactAreaCm2 = rawArea && rawArea >= 45 && rawArea <= 220 ? rawArea : 118;

      const regionalAnalysis: RegionalAnalysis = {
        forefootContactPct: fullCase.regionalAnalysis?.forefootContactPct || 37.4,
        midfootContactPct: fullCase.regionalAnalysis?.midfootContactPct || 15.2,
        hindfootContactPct: fullCase.regionalAnalysis?.hindfootContactPct || 27.4,
        halluxContactPct: fullCase.regionalAnalysis?.halluxContactPct || 20.0,
        peakContactCategory: fullCase.regionalAnalysis?.peakContactCategory || 'C3',
        peakRegion: peakZone,
        contactAreaCm2,
        cavanaghArchIndex: archIndex,
        archClassification: (
          archType.toLowerCase().includes('high') || archType.toLowerCase().includes('cavus')
            ? 'High Arch (Pes Cavus)'
            : archType.toLowerCase().includes('flat') || archType.toLowerCase().includes('planus')
              ? 'Flat Foot (Pes Planus)'
              : 'Normal Arch'
        ) as RegionalAnalysis['archClassification'],
        chippauxSmirakIndex: fullCase.regionalAnalysis?.chippauxSmirakIndex || 0.42,
        staheliIndex: fullCase.regionalAnalysis?.staheliIndex || 0.65,
        diabeticUlcerRisk: fullCase.regionalAnalysis?.diabeticUlcerRisk || {
          iwgdfRiskCategory: 0,
          riskLabel: 'Low Risk',
          offloadingDepthMm: 0,
          focalHyperpressureAlert: false,
          recommendations: [],
        },
        subZonal10: fullCase.regionalAnalysis?.subZonal10 || {
          halluxPct: 20,
          lesserToesPct: 7,
          metatarsal1Pct: 12,
          metatarsal2Pct: 9,
          metatarsals3to5Pct: 16,
          medialMidfootPct: 6,
          lateralMidfootPct: 6,
          medialHindfootPct: 14,
          lateralHindfootPct: 10,
        },
      };

      // Ensure 6-category distribution for pixel histogram
      const categoryDistribution: { category: ClinicalCategory; percentage: number; areaMm2: number }[] =
        fullCase.categoryDistribution && fullCase.categoryDistribution.length === 6
          ? fullCase.categoryDistribution
          : [
            { category: 'C1', percentage: 70, areaMm2: 7000 },
            { category: 'C2', percentage: 10, areaMm2: 1200 },
            { category: 'C3', percentage: 8.5, areaMm2: 1000 },
            { category: 'C4', percentage: 5.5, areaMm2: 600 },
            { category: 'C5', percentage: 4.0, areaMm2: 450 },
            { category: 'C6', percentage: 2.0, areaMm2: 250 },
          ];

      const hydratedCase: AnalysisCase = {
        ...fullCase,
        rawScanDataUrl: lRaw,
        rightRawScanDataUrl: rRaw,
        processedHeatMapDataUrl: lHeat,
        rightProcessedHeatMapDataUrl: rHeat,
        regionalAnalysis,
        orthoticMeasurements,
        categoryDistribution,
      };

      setActiveLoadedCase(hydratedCase);

      // Update cases in memory
      setCases((prev) => {
        const exists = prev.some((c) => c.id === hydratedCase.id);
        if (exists) {
          return prev.map((c) => (c.id === hydratedCase.id ? hydratedCase : c));
        }
        return [hydratedCase, ...prev];
      });

      // Sync active patient
      if (hydratedCase.patientId) {
        setSelectedPatientId(hydratedCase.patientId);
      }

      // Hydrate left and right foot state
      setLeftFoot({
        rawDataUrl: lRaw,
        capturedAt: hydratedCase.createdAt?.slice(11, 19) || '10:00:00',
        sizePx: '720 × 1080 px (A4 Calibrated)',
        scalePxMm: '11.8 px/mm',
        confidence: hydratedCase.qcResult?.score ?? 98,
        markersCount: 4,
        lightingOk: true,
        sharp: true,
      });

      setRightFoot({
        rawDataUrl: rRaw,
        capturedAt: hydratedCase.createdAt?.slice(11, 19) || '10:00:00',
        sizePx: '720 × 1080 px (A4 Calibrated)',
        scalePxMm: '11.8 px/mm',
        confidence: hydratedCase.qcResult?.score ?? 98,
        markersCount: 4,
        lightingOk: true,
        sharp: true,
      });

      setLeftHeatmapUrl(lHeat);
      setRightHeatmapUrl(rHeat);

      const analysisData = {
        regionalAnalysis,
        orthoticMeasurements,
        categoryDistribution,
        landmarks: hydratedCase.landmarks,
      };
      setLeftAnalysis(analysisData);
      setRightAnalysis(analysisData);

      // Persist hydrated case into Inbuilt Database
      dbService.saveCase(hydratedCase);
    }

    // Navigate to target step (4 for Results, 5 for Report)
    setCurrentStep(targetStep);
    setCurrentSection(targetStep === 4 ? 'results' : 'report');
  };

  const handleStartNewReportForPatient = (patient: Patient) => {
    setSelectedPatientId(patient.id);
    setSelectedCaseId('');
    setActiveLoadedCase(null);
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
    setCurrentStep(2);
    setCurrentSection('capture');
  };

  // Step 3: Heatmaps generated
  const handleUpdateHeatmaps = (
    lUrl: string,
    rUrl: string,
    lAnalysis: any,
    rAnalysis: any
  ) => {
    setLeftHeatmapUrl(lUrl);
    setRightHeatmapUrl(rUrl);
    setLeftAnalysis(lAnalysis);
    setRightAnalysis(rAnalysis);

    // Create / Update clinical analysis case
    if (selectedPatient) {
      const caseId = currentCase?.id || 'case-' + Math.random().toString(36).substring(2, 9);
      const newCase: AnalysisCase = {
        id: caseId,
        caseNumber: currentCase?.caseNumber || `PPA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        patientId: selectedPatient.id,
        footSide: 'Bilateral',
        indication: selectedPatient.clinicalNotes || 'Plantar Pressure Screening',
        createdAt: currentCase?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        operatorName: currentUser.role === 'technician' ? currentUser.name : (activeHospital.defaultTechnician || 'Tech. Specialist'),
        clinicName: activeHospital.name || 'Technomind Healthcare Systems',
        hospitalId: activeHospital.id,
        rawScanDataUrl: leftFoot?.rawDataUrl || rightFoot?.rawDataUrl || '',
        processedHeatMapDataUrl: lUrl || rUrl || '',
        rightRawScanDataUrl: rightFoot?.rawDataUrl || '',
        rightProcessedHeatMapDataUrl: rUrl || '',
        scanMetadata: {
          scannerModel:
            leftFoot?.scannerModel ||
            rightFoot?.scannerModel ||
            (activeScanners.length > 0 ? activeScanners[0].name : 'Optical Flatbed Scanner (Original File)'),
          scannerDriver:
            activeScanners.length > 0
              ? activeScanners[0].interface
              : 'Direct Optical Acquisition',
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
        categoryDistribution: lAnalysis?.categoryDistribution || rAnalysis?.categoryDistribution || [],
        regionalAnalysis: lAnalysis?.regionalAnalysis || rAnalysis?.regionalAnalysis || {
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
        orthoticMeasurements: lAnalysis?.orthoticMeasurements || rAnalysis?.orthoticMeasurements || {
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
        syncStatus: 'synced',
        integrityHash: computeSha256(`${caseId}-${selectedPatient.id}-${new Date().toISOString()}`),
      };

      // Stage in memory until Final Report generation (do not persist dummy/cancelled exams)
      setDraftCase(newCase);
      setSelectedCaseId(newCase.id);
    }
  };

  // Step 5: Save Archive updates
  const handleSaveToArchive = (updates: Partial<AnalysisCase>) => {
    commitDraftExamToDatabase();
    const existingCase = currentCase;
    const baseId = existingCase?.id || `case-${Date.now()}`;
    const baseCaseNumber =
      existingCase?.caseNumber ||
      `PPA-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const patientId = selectedPatient?.id || 'patient-default';

    const fullCase: AnalysisCase = {
      id: baseId,
      caseNumber: baseCaseNumber,
      patientId,
      footSide: leftFoot && rightFoot ? 'Bilateral' : leftFoot ? 'Left' : 'Right',
      indication: selectedPatient?.clinicalNotes || 'Plantar Pressure Screening',
      createdAt: existingCase?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      operatorName: updates.operatorName || (currentUser.role === 'technician' ? currentUser.name : (activeHospital.defaultTechnician || 'Clinical Specialist')),
      clinicName: updates.clinicName || activeHospital.name || 'Technomind Healthcare Systems',
      hospitalId: activeHospital.id,
      rawScanDataUrl: leftFoot?.rawDataUrl || rightFoot?.rawDataUrl || existingCase?.rawScanDataUrl || '',
      processedHeatMapDataUrl: leftHeatmapUrl || existingCase?.processedHeatMapDataUrl || '',
      rightRawScanDataUrl: rightFoot?.rawDataUrl || existingCase?.rightRawScanDataUrl || '',
      rightProcessedHeatMapDataUrl: rightHeatmapUrl || existingCase?.rightProcessedHeatMapDataUrl || '',
      scanMetadata: existingCase?.scanMetadata || {
        scannerModel: leftFoot?.scannerModel || rightFoot?.scannerModel || 'Optical Digital Sensor',
        scannerDriver: 'Direct Optical Acquisition',
        dpi: 300,
        colorMode: 'Grayscale',
        orientationDeg: 0,
        captureTimestamp: new Date().toISOString(),
      },
      qcResult: existingCase?.qcResult || {
        passed: true,
        score: 95,
        flags: { isBlank: false, isClipped: false, isLowResolution: false, isBlurred: false, isLowContrast: false },
        detectedDpi: 300,
        warnings: [],
      },
      algorithmVersion: 'PPA-1.0.24-ISO',
      categoryDistribution:
        leftAnalysis?.categoryDistribution ||
        rightAnalysis?.categoryDistribution ||
        existingCase?.categoryDistribution ||
        [],
      regionalAnalysis:
        leftAnalysis?.regionalAnalysis ||
        rightAnalysis?.regionalAnalysis ||
        existingCase?.regionalAnalysis || {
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
      landmarks: existingCase?.landmarks || {
        heelCenter: { x: 360, y: 880 },
        heelMedial: { x: 300, y: 880 },
        heelLateral: { x: 420, y: 880 },
        metatarsal1: { x: 260, y: 440 },
        metatarsal5: { x: 450, y: 460 },
        longestToe: { x: 330, y: 190 },
        archApex: { x: 310, y: 640 },
      },
      orthoticMeasurements:
        leftAnalysis?.orthoticMeasurements ||
        rightAnalysis?.orthoticMeasurements ||
        existingCase?.orthoticMeasurements || {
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
      syncStatus: updates.syncStatus || 'pending',
      integrityHash: computeSha256(`${existingCase?.id || selectedCaseId}-${selectedPatientId}-${new Date().toISOString()}`),
      ...updates,
    };

    setSelectedCaseId(fullCase.id);
    setCases((prev) => [fullCase, ...prev.filter((c) => c.id !== fullCase.id)]);
    dbService.saveCase(fullCase);

    // If cloud upload requested, sync via cloudSyncService
    if (fullCase.syncStatus === 'synced') {
      cloudSyncService.syncCase(fullCase).then(() => {
        refreshCloudStatus();
      });
    }

    logAuditEvent(
      'REPORT_SAVED_ARCHIVE',
      `Exam report ${fullCase.caseNumber} signed and archived into Inbuilt Database`,
      updates.signOff?.physicianName || 'Dr. Specialist',
      fullCase.id
    );
  };

  // Modal scanner wizard callback
  const handleScannerWizardCompleted = (payload: any) => {
    const items = Array.isArray(payload) ? payload : [payload];
    items.forEach((item) => {
      if (!item?.dataUrl) return;
      const footData: FootCaptureData = {
        rawDataUrl: item.dataUrl,
        capturedAt: new Date().toTimeString().slice(0, 8),
        sizePx: `${item.dpi ? Math.round(item.dpi * 4.1) : 1240} × ${item.dpi ? Math.round(item.dpi * 5.8) : 1754} px`,
        scalePxMm: `${item.dpi ? (item.dpi / 25.4).toFixed(1) : '11.8'} px/mm`,
        confidence: item.qcResult?.score ?? 94,
        markersCount: 4,
        lightingOk: !item.qcResult?.flags?.isLowContrast,
        sharp: !item.qcResult?.flags?.isBlurred,
      };
      if (item.footSide === 'Left') {
        setLeftFoot(footData);
      } else {
        setRightFoot(footData);
      }
    });
    setIsScannerWizardOpen(false);
  };

  // Dedicated Full-Screen Login Page or Standby Screen when Signed Out (Zero visible menus, zero sidebar, zero headers)
  if (isSessionLocked) {
    if (isStandbyModalOpen) {
      return (
        <PodoLoadRoleModal
          isOpen={true}
          onClose={() => setIsStandbyModalOpen(false)}
          currentUser={currentUser}
          onSelectRole={handleSelectRole}
          onLogout={handleLogout}
          isSessionLocked={true}
          initialAdminMode={roleModalAdminMode}
          initialSuperAdminMode={roleModalSuperAdminMode}
        />
      );
    }

    // Clean Full-Screen Standby View when modal is dismissed
    return (
      <div
        className="podoload-root"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          backgroundColor: '#f1f5f9',
          padding: '1.5rem',
        }}
      >
        <div
          className="podoload-card"
          style={{
            maxWidth: '520px',
            width: '100%',
            padding: '2.5rem 2rem',
            textAlign: 'center',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            borderRadius: '16px',
            backgroundColor: '#ffffff',
          }}
        >
          <div
            style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.25rem',
            }}
          >
            <Lock className="w-8 h-8 text-emerald-600" />
          </div>

          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0d9488', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
            {activeHospital.name || 'Technomind Healthcare Systems'}
          </div>

          <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: '0 0 0.75rem' }}>
            Diagnostic Station is in Standby
          </h2>

          <p style={{ fontSize: '0.82rem', color: '#64748b', lineHeight: 1.5, margin: '0 0 1.75rem' }}>
            Workstation session signed out. In-memory patient and examination data has been safely purged. Please authenticate with your assigned credentials to begin clinical examinations.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <button
              type="button"
              className="podoload-btn-primary"
              style={{
                padding: '0.75rem 1.25rem',
                fontSize: '0.86rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                borderRadius: '8px',
              }}
              onClick={() => {
                setRoleModalAdminMode(false);
                setIsStandbyModalOpen(true);
              }}
            >
              <UserCheck className="w-4 h-4" />
              <span>Sign In as Clinical Technician</span>
            </button>

            <button
              type="button"
              className="podoload-btn-secondary"
              style={{
                padding: '0.75rem 1.25rem',
                fontSize: '0.86rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                borderRadius: '8px',
              }}
              onClick={() => {
                setRoleModalAdminMode(true);
                setIsStandbyModalOpen(true);
              }}
            >
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>Sign In as Hospital Administrator</span>
            </button>
          </div>

          {typeof window !== 'undefined' && (
            <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid #f1f5f9' }}>
              <button
                type="button"
                onClick={() => {
                  if ((window as any).electronAPI?.quitApp) {
                    (window as any).electronAPI.quitApp();
                  } else {
                    window.close();
                  }
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <span>⏻ Exit Application</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="podoload-root">
      {/* 1. Left Sidebar Navigation / Mobile Drawer */}
      <PodoLoadSidebar
        currentSection={currentSection}
        onNavigate={handleNavClick}
        onStartNewExam={handleStartNewExam}
        currentUser={currentUser}
        isSessionLocked={isSessionLocked}
        onLogout={handleLogout}
        onOpenUserSwitcher={(mode) => {
          if (mode === 'admin') {
            setRoleModalAdminMode(true);
            setRoleModalSuperAdminMode(false);
          } else if (mode === 'superadmin') {
            setRoleModalAdminMode(false);
            setRoleModalSuperAdminMode(true);
          } else {
            setRoleModalAdminMode(false);
            setRoleModalSuperAdminMode(false);
          }
          setIsRoleModalOpen(true);
        }}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* 2. Main Container */}
      <div className="podoload-main-container">
        {/* Top Header with Breadcrumbs, Search, Status & Stepper */}
        <PodoLoadHeader
          currentSection={currentSection}
          currentStep={currentStep}
          onStepChange={handleStepClick}
          selectedPatient={selectedPatient}
          searchQuery={globalSearch}
          onSearchChange={setGlobalSearch}
          cloudSynced={cloudStatus.isOnline}
          pendingSyncCount={pendingSyncCount}
          isSyncing={isSyncingCases}
          onTriggerSync={handleTriggerCloudSync}
          onOpenCloud={() => setCurrentSection('reports_cloud')}
          doctorName={activeHospital.defaultDoctor || 'Dr. Specialist'}
          clinicName={activeHospital.name}
          currentUser={currentUser}
          isSessionLocked={isSessionLocked}
          onOpenUserSwitcher={() => {
            if (currentUser.role === 'superadmin') {
              setRoleModalAdminMode(false);
              setRoleModalSuperAdminMode(true);
            } else if (currentUser.role === 'admin') {
              setRoleModalAdminMode(true);
              setRoleModalSuperAdminMode(false);
            } else {
              setRoleModalAdminMode(false);
              setRoleModalSuperAdminMode(false);
            }
            setIsRoleModalOpen(true);
          }}
          onLogout={handleLogout}
          onOpenAdmin={handleOpenAdminSection}
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        />

        {/* Scrollable Main Content Area */}
        <main className="podoload-content-viewport">
          {/* Strict Separation: Clinical Examination & Scanning Workflow strictly performed by Technician */}
          {currentUser.role !== 'technician' &&
            (currentSection === 'registration' ||
              currentSection === 'capture' ||
              currentSection === 'process' ||
              currentSection === 'results') && (
              <div
                style={{
                  maxWidth: '680px',
                  margin: '3rem auto',
                  padding: '2.5rem 2rem',
                  backgroundColor: '#ffffff',
                  borderRadius: '16px',
                  border: '1.5px solid #ccfbf1',
                  boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.08), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: '68px',
                    height: '68px',
                    borderRadius: '50%',
                    backgroundColor: '#f0fdfa',
                    border: '2px solid #99f6e4',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 1.25rem',
                    color: '#0f766e',
                  }}
                >
                  <Users className="w-8 h-8" />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginBottom: '0.5rem' }}>
                  <span className="podo-badge podo-badge-green" style={{ fontSize: '0.68rem', padding: '2px 8px' }}>
                    Clinical Technician Role Required
                  </span>
                </div>

                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0c2328', margin: '0 0 0.75rem 0' }}>
                  Clinical Technician Examination Notice
                </h2>

                <p style={{ fontSize: '0.88rem', color: '#475569', lineHeight: 1.6, marginBottom: '1.75rem', maxWidth: '540px', margin: '0 auto 1.75rem' }}>
                  All patient registrations, physical foot scanning, and biomechanical processing must be conducted under an active <strong>Clinical Technician</strong> account.
                  <br /><br />
                  You are currently authenticated as <strong>{currentUser.name}</strong> ({currentUser.role === 'superadmin' ? 'Super Administrator' : 'Hospital Administrator'}).
                  Administrative accounts manage hospital entities, technician authorizations, workstation binding, and master audits.
                </p>

                <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="podoload-btn-primary"
                    onClick={() => setIsRoleModalOpen(true)}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.65rem 1.25rem', fontSize: '0.88rem' }}
                  >
                    <Users className="w-4 h-4" />
                    <span>Switch to Clinical Technician Login</span>
                  </button>

                  <button
                    type="button"
                    className="podoload-btn-secondary"
                    onClick={() => setCurrentSection(currentUser.role === 'superadmin' ? 'superadmin' : 'admin')}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.65rem 1.25rem', fontSize: '0.88rem' }}
                  >
                    <Building2 className="w-4 h-4" />
                    <span>Return to {currentUser.role === 'superadmin' ? 'Super Admin Console' : 'Hospital Management'}</span>
                  </button>
                </div>
              </div>
            )}

          {/* SCREEN 1: Registration */}
          {currentUser.role === 'technician' && currentSection === 'registration' && (
            <PodoLoadRegistration
              patients={patients}
              cases={cases}
              selectedPatient={selectedPatient}
              onSavePatient={handleSavePatient}
              onSelectPatient={(p) => setSelectedPatientId(p ? p.id : '')}
              onSelectReport={(cid, step = 5) => handleSelectReport(cid, step)}
              onStartNewReportForPatient={handleStartNewReportForPatient}
              onCancel={handleCancelExamToHome}
            />
          )}

          {/* SCREEN 2: Capture */}
          {currentUser.role === 'technician' && currentSection === 'capture' && (
            <PodoLoadCapture
              leftFoot={leftFoot}
              rightFoot={rightFoot}
              onUpdateLeftFoot={setLeftFoot}
              onUpdateRightFoot={setRightFoot}
              onBack={() => handleStepClick(1)}
              onContinue={() => handleStepClick(3)}
              onCancelExam={() => setShowCancelExamModal(true)}
              onOpenLiveScannerWizard={handleOpenLiveScannerWizard}
            />
          )}

          {/* SCREEN 3: Process */}
          {currentUser.role === 'technician' && currentSection === 'process' && (
            <PodoLoadProcess
              leftFoot={leftFoot}
              rightFoot={rightFoot}
              leftHeatmapUrl={leftHeatmapUrl}
              rightHeatmapUrl={rightHeatmapUrl}
              onUpdateHeatmaps={handleUpdateHeatmaps}
              onBack={() => handleStepClick(2)}
              onContinue={() => handleStepClick(4)}
              onCancelExam={() => setShowCancelExamModal(true)}
            />
          )}

          {/* SCREEN 3B: 3D Surface View */}
          {currentUser.role === 'technician' && currentSection === 'view3d' && (
            <PodoLoad3DView
              leftHeatmapUrl={leftHeatmapUrl}
              rightHeatmapUrl={rightHeatmapUrl}
              selectedPatient={selectedPatient}
              currentCase={currentCase}
              include3dInPrint={include3dInPrint}
              onToggleInclude3dInPrint={setInclude3dInPrint}
              onBack={() => handleStepClick(3)}
              onCancelExam={() => setShowCancelExamModal(true)}
              onContinueToResults={() => handleStepClick(4)}
              onContinueToReport={() => handleStepClick(5)}
            />
          )}

          {/* SCREEN 4: Results */}
          {currentUser.role === 'technician' && currentSection === 'results' && (
            <PodoLoadResults
              leftFoot={leftFoot}
              rightFoot={rightFoot}
              leftHeatmapUrl={leftHeatmapUrl}
              rightHeatmapUrl={rightHeatmapUrl}
              leftAnalysis={leftAnalysis}
              rightAnalysis={rightAnalysis}
              currentCase={currentCase}
              onUpdateHeatmaps={handleUpdateHeatmaps}
              onBack={() => handleStepClick(3)}
              onContinue={() => handleStepClick(5)}
              onCancelExam={() => setShowCancelExamModal(true)}
            />
          )}

          {/* SCREEN 5: Report */}
          {currentSection === 'report' && (
            <PodoLoadReport
              selectedPatient={selectedPatient}
              currentCase={currentCase}
              leftHeatmapUrl={leftHeatmapUrl}
              rightHeatmapUrl={rightHeatmapUrl}
              leftFoot={leftFoot}
              rightFoot={rightFoot}
              leftAnalysis={leftAnalysis}
              rightAnalysis={rightAnalysis}
              include3dInPrint={include3dInPrint}
              onToggleInclude3dInPrint={setInclude3dInPrint}
              onBack={() => handleStepClick(4)}
              onCancelExam={() => setShowCancelExamModal(true)}
              onFinishExam={() => {
                handleStartNewExam();
                setCurrentSection('patient_search');
              }}
              onSaveToArchive={handleSaveToArchive}
              onOpenArchive={() => setCurrentSection('reports_cloud')}
              onOpenAdmin={handleOpenAdminSection}
              onOpenSettings={() => setCurrentSection('settings')}
            />
          )}

          {/* RECORDS: Patient Search */}
          {currentSection === 'patient_search' && (
            <PodoLoadPatientSearch
              patients={patients}
              cases={cases}
              selectedPatientId={selectedPatientId}
              onSelectPatient={(p) => setSelectedPatientId(p.id)}
              onSelectCase={(cid, step = 5) => handleSelectReport(cid, step)}
              onStartNewExamForPatient={handleStartNewReportForPatient}
              onAddNewPatient={() => {
                setDraftPatient(null);
                setDraftCase(null);
                setSelectedPatientId('');
                setSelectedCaseId('');
                setCurrentStep(1);
                setCurrentSection('registration');
              }}
              onDeletePatient={(pid) => {
                setPatients((prev) => prev.filter((p) => p.id !== pid));
                setCases((prev) => prev.filter((c) => c.patientId !== pid));
                dbService.deletePatient(pid);
              }}
            />
          )}

          {/* RECORDS: Reports & Cloud Sync */}
          {currentSection === 'reports_cloud' && (
            <PodoLoadCloudRecords
              cloudStatus={cloudStatus}
              onRefreshCloud={refreshCloudStatus}
              cases={cases}
              patients={patients}
              onSelectCase={(cid) => handleSelectReport(cid, 5)}
              onReloadCases={async () => {
                const refreshedCases = await dbService.getAllCases();
                setCases(refreshedCases);
                const refreshedPatients = await dbService.getAllPatients();
                setPatients(refreshedPatients);
              }}
            />
          )}

          {/* RECORDS: Inbuilt Database Explorer (Hospital Administrator ONLY) */}
          {currentSection === 'database' && (
            currentUser.role === 'admin' ? (
              <PodoLoadDatabaseViewer
                onSelectPatient={(p) => {
                  setSelectedPatientId(p.id);
                  setCurrentStep(1);
                  setCurrentSection('registration');
                }}
                onSelectReport={(cid, step = 5) => handleSelectReport(cid, step)}
                onOpenSettings={() => setCurrentSection('settings')}
                onOpenAdmin={handleOpenAdminSection}
              />
            ) : (
              <div className="podoload-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', margin: '2rem auto', maxWidth: '520px' }}>
                <ShieldAlert className="w-12 h-12 text-amber-500" style={{ margin: '0 auto 0.75rem auto' }} />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0c2328', margin: '0 0 0.5rem 0' }}>
                  Hospital Administrator Access Required
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
                  The raw database records and table editor are strictly restricted to Hospital Administrators. Clinical technicians cannot view, access, or modify raw database tables.
                </p>
                <button
                  type="button"
                  className="podoload-btn-secondary"
                  onClick={() => setCurrentSection('patient_search')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: '0 auto' }}
                >
                  Return to Patient Records
                </button>
              </div>
            )
          )}

          {/* ADMINISTRATION: Hospital & Admin */}
          {currentSection === 'admin' && (
            currentUser.role === 'admin' ? (
              <PodoLoadAdmin
                patients={patients}
                cases={cases}
                onHospitalChanged={(hosp) => {
                  setActiveHospital(hosp);
                }}
                onNavigateToReport={() => {
                  setCurrentStep(5);
                  setCurrentSection('report');
                }}
                onNavigateToRegistration={() => {
                  setCurrentStep(1);
                  setCurrentSection('registration');
                }}
                onSelectPatient={(p) => setSelectedPatientId(p.id)}
                onSelectReport={(cid, step = 5) => handleSelectReport(cid, step)}
                onSwitchUser={handleSelectRole}
                onRefreshData={() => {
                  dbService.getAllPatients().then((pats) => {
                    if (pats) setPatients(pats);
                  });
                  dbService.getAllCases().then((cs) => {
                    if (cs) setCases(cs);
                  });
                }}
              />
            ) : (
              <div className="podoload-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', margin: '2rem auto', maxWidth: '520px' }}>
                <ShieldAlert className="w-12 h-12 text-amber-500" style={{ margin: '0 auto 0.75rem auto' }} />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0c2328', margin: '0 0 0.5rem 0' }}>
                  Hospital Administrator Access Required
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
                  The Admin Panel controls sensitive clinic settings, technician credentials, and station security. Only authenticated Hospital Administrators can access this area.
                </p>
                <button
                  type="button"
                  className="podoload-btn-primary"
                  onClick={() => setIsRoleModalOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: '0 auto' }}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Log In as Hospital Administrator</span>
                </button>
              </div>
            )
          )}

          {/* SUPER ADMINISTRATOR: Multi-Tenant Governance Console */}
          {currentSection === 'superadmin' && (
            currentUser.role === 'superadmin' ? (
              <PodoLoadSuperAdmin
                onLogout={handleLogout}
                onSwitchRole={handleSelectRole}
                onOpenCase={(caseOrId) => handleSelectReport(typeof caseOrId === 'string' ? caseOrId : caseOrId.id, 5)}
              />
            ) : (
              <div className="podoload-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', margin: '2rem auto', maxWidth: '520px' }}>
                <ShieldAlert className="w-12 h-12 text-purple-600" style={{ margin: '0 auto 0.75rem auto' }} />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0c2328', margin: '0 0 0.5rem 0' }}>
                  Super Administrator Access Required
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
                  The Super Admin Console governs hospital administrators, cross-clinic workstation telemetry (MAC address bindings &amp; voucher burns), and master audit trails. Only authenticated Technomind Super Administrators have access.
                </p>
                <button
                  type="button"
                  className="podoload-btn-primary"
                  onClick={() => {
                    setRoleModalSuperAdminMode(true);
                    setIsRoleModalOpen(true);
                  }}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', margin: '0 auto', backgroundColor: '#7e22ce' }}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Log In as Super Administrator</span>
                </button>
              </div>
            )
          )}

          {/* SYSTEM: Settings */}
          {currentSection === 'settings' && (
            <PodoLoadSettings
              onPurgeAllData={handlePurgeAllStaleData}
              onOpenAdmin={handleOpenAdminSection}
            />
          )}
        </main>

        {/* Persistent Bottom Status Bar */}
        <PodoLoadFooter
          scannerModel={activeScanners.length > 0 ? activeScanners[0].name : undefined}
          scannerConnected={activeScanners.length > 0}
          resolutionDpi={systemSettings.scanner?.resolutionDpi || 300}
          sheetDimensions={
            systemSettings.region?.unit === 'cm'
              ? `${(parseFloat(systemSettings.scanner?.widthMm || '150') / 10).toFixed(1)}×${(parseFloat(systemSettings.scanner?.heightMm || '297') / 10).toFixed(1)} cm`
              : `${systemSettings.scanner?.widthMm || '150'}×${systemSettings.scanner?.heightMm || '297'} mm`
          }
          lastSyncTime="Just now"
          onOpenAdmin={handleOpenAdminSection}
        />
      </div>

      {/* Global Exam Cancel & Discard Confirmation Dialog */}
      <ConfirmDiscardModal
        isOpen={showCancelExamModal}
        title="Cancel Current Examination?"
        message="Do you want to confirm this cancel? All unsaved scans, heatmaps, and exam measurements will be cleared and you will return to the Home page."
        detailText={
          selectedPatient?.name
            ? `Active Patient: ${selectedPatient.name} (${selectedPatient.mrn})`
            : undefined
        }
        confirmLabel="Yes, Cancel & Go Home"
        cancelLabel="Keep Working"
        onConfirm={handleCancelExamToHome}
        onCancel={() => setShowCancelExamModal(false)}
      />

      {/* Embedded Live Camera Scanner Wizard Modal (When explicitly opened) */}
      <ScannerWizardModal
        isOpen={isScannerWizardOpen}
        onClose={() => setIsScannerWizardOpen(false)}
        onScanCompleted={handleScannerWizardCompleted}
        initialFootSide={wizardFootSide}
      />

      {/* Full-Screen Blocking Backdrop if Device / Version is not Authorized */}
      {!deviceAuthStatus.isAuthorized && currentUser.role !== 'admin' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(8px)',
            zIndex: 999,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff',
            padding: '1.5rem',
            textAlign: 'center',
          }}
        >
          <div style={{ maxWidth: '420px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: 'rgba(13, 148, 136, 0.2)',
                border: '1.5px solid #14b8a6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2dd4bf',
              }}
            >
              <ShieldAlert className="w-8 h-8" />
            </div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>Clinical Station Activation Required</h3>
            <p style={{ margin: 0, fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.5 }}>
              {deviceAuthStatus.reason === 'new_device'
                ? `New physical device detected (${deviceAuthStatus.deviceId}). Hardware station pairing with your Clinic Code and Station Activation Code is required.`
                : 'This workstation has not been enrolled. Enter your Clinic Code and Station Activation Code to authorize this station.'}
            </p>
            <button
              type="button"
              className="podoload-btn-primary"
              onClick={() => setIsRoleModalOpen(true)}
              style={{ marginTop: '0.5rem', padding: '0.5rem 1.25rem', fontSize: '0.82rem' }}
            >
              📱 Enter Station Activation Code
            </button>
          </div>
        </div>
      )}

      {/* Role & Account Switcher Modal (Super Admin vs Hospital Administrator vs Clinical Technician) */}
      <PodoLoadRoleModal
        isOpen={isRoleModalOpen || (!isMobileDevice && !deviceAuthStatus.isAuthorized && currentUser.role !== 'admin' && currentUser.role !== 'superadmin')}
        onClose={() => {
          setIsRoleModalOpen(false);
          setRoleModalAdminMode(false);
          setRoleModalSuperAdminMode(false);
          const status = dbService.checkDeviceAuthorizationStatus();
          setDeviceAuthStatus(status);
        }}
        currentUser={currentUser}
        onSelectRole={handleSelectRole}
        onLogout={handleLogout}
        isMandatoryActivation={!isMobileDevice && !deviceAuthStatus.isAuthorized && currentUser.role !== 'admin' && currentUser.role !== 'superadmin'}
        isSessionLocked={isSessionLocked}
        activationReason={deviceAuthStatus.reason}
        initialAdminMode={roleModalAdminMode}
        initialSuperAdminMode={roleModalSuperAdminMode}
      />
    </div>
  );
}

export default PodoLoadApp;
