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
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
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
  const [include3dInPrint, setInclude3dInPrint] = useState<boolean>(false);
  const [left3DSnap, setLeft3DSnap] = useState<string | null>(null);
  const [right3DSnap, setRight3DSnap] = useState<string | null>(null);
  const [bilateral3DSnap, setBilateral3DSnap] = useState<string | null>(null);
  const [last3DConfig, setLast3DConfig] = useState<{
    yaw: number;
    pitch: number;
    heightScale: number;
    wireframe: boolean;
    bgTheme: 'light' | 'dark' | 'black';
  } | null>(null);
  const [includeLengthWidthInReport, setIncludeLengthWidthInReport] = useState<boolean>(true);
  const [includePeakHighlightInReport, setIncludePeakHighlightInReport] = useState<boolean>(true);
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

    const refreshScanners = () => {
      hardwareScannerService.enumerateAttachedScanners(true).then((list) => {
        setActiveScanners(list);
      });
    };
    refreshScanners();
    const scannerPollTimer = setInterval(refreshScanners, 5000);
    window.addEventListener('focus', refreshScanners);
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshScanners);
    }

    dbService.getAllPatients().then((dbPatients) => {
      if (dbPatients && dbPatients.length > 0) {
        setPatients(dbPatients);
      }
    });
    dbService.getAllCases().then((dbCases) => {
      if (dbCases && dbCases.length > 0) {
        setCases(dbCases);
      }
    });

    return () => {
      clearInterval(scannerPollTimer);
      window.removeEventListener('focus', refreshScanners);
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.removeEventListener) {
        navigator.mediaDevices.removeEventListener('devicechange', refreshScanners);
      }
    };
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

  const clearActiveExamState = () => {
    setDraftCase(null);
    setSelectedCaseId('');
    setActiveLoadedCase(null);
    setLeftFoot(null);
    setRightFoot(null);
    setLeftHeatmapUrl(null);
    setRightHeatmapUrl(null);
    setLeftAnalysis(null);
    setRightAnalysis(null);
  };

  const handlePurgeSessionData = () => {
    // Zero Stale Data Guarantee:
    // Reset all in-memory clinical examination, scan, heatmap, and patient states
    setDraftPatient(null);
    setSelectedPatientId('');
    clearActiveExamState();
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
    else if (section === 'process') setCurrentStep(3);
    else if (section === 'view3d') setCurrentStep(4);
    else if (section === 'results') setCurrentStep(5);
    else if (section === 'report') setCurrentStep(6);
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

  const handleStepClick = (step: 1 | 2 | 3 | 4 | 5 | 6) => {
    setCurrentStep(step);
    if (step === 1) setCurrentSection('registration');
    else if (step === 2) setCurrentSection('capture');
    else if (step === 3) setCurrentSection('process');
    else if (step === 4) setCurrentSection('view3d');
    else if (step === 5) setCurrentSection('results');
    else if (step === 6) {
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
      setCurrentSection('registration');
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
    const previousPatientId = draftPatient?.id || selectedPatientId;
    if (previousPatientId !== fullPatient.id || (activeLoadedCase && activeLoadedCase.patientId !== fullPatient.id)) {
      clearActiveExamState();
    }
    setDraftPatient(fullPatient);
    setSelectedPatientId(fullPatient.id);

    // Advance to Step 2: Capture (do NOT persist to DB until Final Report)
    setCurrentStep(2);
    setCurrentSection('capture');
  };

  // Load full historical report and scans from Inbuilt Database (IndexedDB) into active session
  const handleSelectReport = async (caseId: string, targetStep: 5 | 6 = 6) => {
    setSelectedCaseId(caseId);

    // Fetch full uncompressed case from IndexedDB
    let fullCase = await dbService.getCase(caseId);
    if (!fullCase) {
      fullCase = cases.find((c) => c.id === caseId);
    }

    if (fullCase) {
      const lRaw = fullCase.footSide !== 'Right' ? (fullCase.rawScanDataUrl || '') : '';
      const rRaw =
        fullCase.rightRawScanDataUrl ||
        (fullCase.footSide === 'Right' ? fullCase.rawScanDataUrl || '' : '');

      const lHeat = fullCase.footSide !== 'Right' ? (fullCase.processedHeatMapDataUrl || '') : '';
      const rHeat =
        fullCase.rightProcessedHeatMapDataUrl ||
        (fullCase.footSide === 'Right' ? fullCase.processedHeatMapDataUrl || '' : '');

      const hydratedCase: AnalysisCase = {
        ...fullCase,
        rawScanDataUrl: lRaw,
        rightRawScanDataUrl: rRaw,
        processedHeatMapDataUrl: lHeat,
        rightProcessedHeatMapDataUrl: rHeat,
      };

      setActiveLoadedCase(hydratedCase);

      setCases((prev) => {
        const exists = prev.some((c) => c.id === hydratedCase.id);
        if (exists) {
          return prev.map((c) => (c.id === hydratedCase.id ? hydratedCase : c));
        }
        return [hydratedCase, ...prev];
      });

      if (hydratedCase.patientId) {
        setSelectedPatientId(hydratedCase.patientId);
      }

      setLeftFoot(
        lRaw
          ? {
              rawDataUrl: lRaw,
              capturedAt: hydratedCase.createdAt?.slice(11, 19) || '',
              sizePx: 'Calibrated Scan',
              scalePxMm: '300 DPI',
              confidence: hydratedCase.qcResult?.score ?? 95,
              markersCount: 4,
              lightingOk: true,
              sharp: true,
            }
          : null
      );

      setRightFoot(
        rRaw
          ? {
              rawDataUrl: rRaw,
              capturedAt: hydratedCase.createdAt?.slice(11, 19) || '',
              sizePx: 'Calibrated Scan',
              scalePxMm: '300 DPI',
              confidence: hydratedCase.qcResult?.score ?? 95,
              markersCount: 4,
              lightingOk: true,
              sharp: true,
            }
          : null
      );

      setLeftHeatmapUrl(lHeat || null);
      setRightHeatmapUrl(rHeat || null);

      const leftAnalysisData = {
        regionalAnalysis: hydratedCase.regionalAnalysis,
        orthoticMeasurements: hydratedCase.orthoticMeasurements,
        categoryDistribution: hydratedCase.categoryDistribution,
        landmarks: hydratedCase.landmarks,
        qcResult: hydratedCase.qcResult,
        annotatedDataUrl: hydratedCase.annotatedHeatMapDataUrl,
        annotatedLinesOnlyDataUrl: hydratedCase.annotatedLinesOnlyDataUrl,
        annotatedPeakOnlyDataUrl: hydratedCase.annotatedPeakOnlyDataUrl,
      };
      const rightAnalysisData = {
        regionalAnalysis: hydratedCase.regionalAnalysis,
        orthoticMeasurements: hydratedCase.orthoticMeasurements,
        categoryDistribution: hydratedCase.categoryDistribution,
        landmarks: hydratedCase.landmarks,
        qcResult: hydratedCase.qcResult,
        annotatedDataUrl: hydratedCase.rightAnnotatedHeatMapDataUrl,
        annotatedLinesOnlyDataUrl: hydratedCase.rightAnnotatedLinesOnlyDataUrl,
        annotatedPeakOnlyDataUrl: hydratedCase.rightAnnotatedPeakOnlyDataUrl,
      };
      setLeftAnalysis(lHeat || lRaw ? leftAnalysisData : null);
      setRightAnalysis(rHeat || rRaw ? rightAnalysisData : null);
    }

    // Navigate to target step (5 for Results, 6 for Report)
    setCurrentStep(targetStep);
    setCurrentSection(targetStep === 5 ? 'results' : 'report');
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
      annotatedHeatMapDataUrl: leftAnalysis?.annotatedDataUrl || existingCase?.annotatedHeatMapDataUrl,
      rightAnnotatedHeatMapDataUrl: rightAnalysis?.annotatedDataUrl || existingCase?.rightAnnotatedHeatMapDataUrl,
      annotatedLinesOnlyDataUrl: leftAnalysis?.annotatedLinesOnlyDataUrl || existingCase?.annotatedLinesOnlyDataUrl,
      rightAnnotatedLinesOnlyDataUrl: rightAnalysis?.annotatedLinesOnlyDataUrl || existingCase?.rightAnnotatedLinesOnlyDataUrl,
      annotatedPeakOnlyDataUrl: leftAnalysis?.annotatedPeakOnlyDataUrl || existingCase?.annotatedPeakOnlyDataUrl,
      rightAnnotatedPeakOnlyDataUrl: rightAnalysis?.annotatedPeakOnlyDataUrl || existingCase?.rightAnnotatedPeakOnlyDataUrl,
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
              onSelectPatient={(p) => {
                const nextId = p ? p.id : '';
                if (nextId !== selectedPatientId) {
                  setDraftPatient(null);
                  clearActiveExamState();
                }
                setSelectedPatientId(nextId);
              }}
              onSelectReport={(cid, step = 6) => handleSelectReport(cid, step)}
              onStartNewReportForPatient={handleStartNewReportForPatient}
              onCancel={handleCancelExamToHome}
            />
          )}

          {/* SCREEN 2: Capture */}
          {currentUser.role === 'technician' && currentSection === 'capture' && (
            <PodoLoadCapture
              leftFoot={leftFoot}
              rightFoot={rightFoot}
              onUpdateLeftFoot={(foot) => {
                setLeftFoot(foot);
                setLeftHeatmapUrl(null);
                setLeftAnalysis(null);
                setLeft3DSnap(null);
                setBilateral3DSnap(null);
              }}
              onUpdateRightFoot={(foot) => {
                setRightFoot(foot);
                setRightHeatmapUrl(null);
                setRightAnalysis(null);
                setRight3DSnap(null);
                setBilateral3DSnap(null);
              }}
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
              leftAnalysis={leftAnalysis}
              rightAnalysis={rightAnalysis}
              showLengthWidth={includeLengthWidthInReport}
              onToggleLengthWidth={setIncludeLengthWidthInReport}
              showPeakHighlight={includePeakHighlightInReport}
              onTogglePeakHighlight={setIncludePeakHighlightInReport}
              onUpdateHeatmaps={handleUpdateHeatmaps}
              onBack={() => handleStepClick(2)}
              onContinue={() => handleStepClick(4)}
              onCancelExam={() => setShowCancelExamModal(true)}
            />
          )}

          {/* SCREEN 4: 3D Surface View */}
          {currentUser.role === 'technician' && currentSection === 'view3d' && (
            <PodoLoad3DView
              leftHeatmapUrl={leftAnalysis?.heatmapDataUrl || leftHeatmapUrl}
              rightHeatmapUrl={rightAnalysis?.heatmapDataUrl || rightHeatmapUrl}
              selectedPatient={selectedPatient}
              currentCase={currentCase}
              include3dInPrint={include3dInPrint}
              onToggleInclude3dInPrint={setInclude3dInPrint}
              onCapture3DSnapshots={(lSnap, rSnap, bSnap) => {
                if (lSnap) setLeft3DSnap(lSnap);
                if (rSnap) setRight3DSnap(rSnap);
                if (bSnap) setBilateral3DSnap(bSnap);
              }}
              onUpdate3DConfig={setLast3DConfig}
              onBack={() => handleStepClick(3)}
              onCancelExam={() => setShowCancelExamModal(true)}
              onContinueToResults={() => handleStepClick(5)}
              onContinueToReport={() => handleStepClick(6)}
            />
          )}

          {/* SCREEN 5: Results */}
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
              onBack={() => handleStepClick(4)}
              onContinue={() => handleStepClick(6)}
              onCancelExam={() => setShowCancelExamModal(true)}
            />
          )}

          {/* SCREEN 6: Report */}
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
              last3DConfig={last3DConfig}
              savedBilateral3DSnap={bilateral3DSnap}
              includeLengthWidthInReport={includeLengthWidthInReport}
              onToggleIncludeLengthWidthInReport={setIncludeLengthWidthInReport}
              includePeakHighlightInReport={includePeakHighlightInReport}
              onToggleIncludePeakHighlightInReport={setIncludePeakHighlightInReport}
              onBack={() => handleStepClick(5)}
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
              onSelectPatient={(p) => {
                if (p.id !== selectedPatientId) {
                  setDraftPatient(null);
                  clearActiveExamState();
                }
                setSelectedPatientId(p.id);
              }}
              onSelectCase={(cid, step = 6) => handleSelectReport(cid, step)}
              onStartNewExamForPatient={handleStartNewReportForPatient}
              onAddNewPatient={() => {
                setDraftPatient(null);
                setSelectedPatientId('');
                clearActiveExamState();
                setCurrentStep(1);
                setCurrentSection('registration');
              }}
              onDeletePatient={(pid) => {
                setPatients((prev) => prev.filter((p) => p.id !== pid));
                setCases((prev) => prev.filter((c) => c.patientId !== pid));
                dbService.deletePatient(pid);
                if (pid === selectedPatientId || pid === draftPatient?.id) {
                  setDraftPatient(null);
                  setSelectedPatientId('');
                  clearActiveExamState();
                }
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
              currentUserRole={currentUser.role}
              showSupabaseDiagnostics={Boolean(systemSettings?.cloud?.showSupabaseDiagnostics)}
              onSelectCase={(cid) => handleSelectReport(cid, 6)}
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
                  if (p.id !== selectedPatientId) {
                    setDraftPatient(null);
                    clearActiveExamState();
                  }
                  setSelectedPatientId(p.id);
                  setCurrentStep(1);
                  setCurrentSection('registration');
                }}
                onSelectReport={(cid, step = 6) => handleSelectReport(cid, step)}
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
                onSelectReport={(cid, step = 6) => handleSelectReport(cid, step)}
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
                onOpenCase={(caseOrId) => handleSelectReport(typeof caseOrId === 'string' ? caseOrId : caseOrId.id, 6)}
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

          {/* SYSTEM: Settings (Administrator / Super Admin ONLY) */}
          {currentSection === 'settings' && (
            currentUser.role === 'admin' || currentUser.role === 'superadmin' ? (
              <PodoLoadSettings
                onPurgeAllData={handlePurgeAllStaleData}
                onOpenAdmin={handleOpenAdminSection}
              />
            ) : (
              <div className="podoload-card" style={{ padding: '3rem 1.5rem', textAlign: 'center', margin: '2rem auto', maxWidth: '520px' }}>
                <ShieldAlert className="w-12 h-12 text-amber-500" style={{ margin: '0 auto 0.75rem auto' }} />
                <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0c2328', margin: '0 0 0.5rem 0' }}>
                  Administrator Login Required
                </h3>
                <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0 0 1.25rem 0', lineHeight: 1.5 }}>
                  Clinical device settings, calibration parameters, and hospital branding can only be changed with an Administrator account. Clinical technicians are not permitted to modify system settings.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="podoload-btn-primary"
                    onClick={() => setIsRoleModalOpen(true)}
                  >
                    Admin Login
                  </button>
                  <button
                    type="button"
                    className="podoload-btn-secondary"
                    onClick={() => {
                      setCurrentStep(1);
                      setCurrentSection('registration');
                    }}
                  >
                    Return to Registration
                  </button>
                </div>
              </div>
            )
          )}
        </main>

        {/* Persistent Bottom Status Bar */}
        <PodoLoadFooter
          scannerModel={activeScanners.length > 0 ? activeScanners[0].name : undefined}
          scannerConnected={activeScanners.some((s) => s.isPhysicalOnline === true)}
          resolutionDpi={systemSettings.scanner?.resolutionDpi || 300}
          sheetDimensions={
            systemSettings.region?.unit === 'cm'
              ? `${(parseFloat(systemSettings.scanner?.widthMm || '150') / 10).toFixed(1)}×${(parseFloat(systemSettings.scanner?.heightMm || '297') / 10).toFixed(1)} cm`
              : `${systemSettings.scanner?.widthMm || '150'}×${systemSettings.scanner?.heightMm || '297'} mm`
          }
          lastSyncTime="Just now"
        />
      </div>

      {/* Global Exam Cancel & Discard Confirmation Dialog */}
      <ConfirmDiscardModal
        isOpen={showCancelExamModal}
        title="Cancel Current Examination?"
        message="Do you want to confirm this cancel? All unsaved scans, heatmaps, and examination measurements will be cleared and you will return to the Registration menu."
        detailText={
          selectedPatient?.name
            ? `Active Patient: ${selectedPatient.name} (${selectedPatient.mrn})`
            : undefined
        }
        confirmLabel="Yes, Cancel & Go to Registration"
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
