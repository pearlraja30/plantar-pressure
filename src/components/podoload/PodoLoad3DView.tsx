import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Box,
  RotateCcw,
  Printer,
  Download,
  RefreshCw,
  Sun,
  Moon,
  Grid3x3,
  Eye,
  CheckSquare,
  Square,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import {
  extract3DIntensityGrid,
  buildThreeJSFootGeometry,
  Heatmap3DGrid,
} from '../../services/heatmap3DService';
import { Patient, AnalysisCase } from '../../types';
import { dbService } from '../../services/dbService';

interface PodoLoad3DViewProps {
  leftHeatmapUrl: string | null;
  rightHeatmapUrl: string | null;
  selectedPatient?: Patient;
  currentCase?: AnalysisCase;
  include3dInPrint: boolean;
  onToggleInclude3dInPrint: (include: boolean) => void;
  onCapture3DSnapshots?: (leftSnap: string | null, rightSnap: string | null, bilateralSnap?: string | null) => void;
  onUpdate3DConfig?: (cfg: { yaw: number; pitch: number; heightScale: number; wireframe: boolean; bgTheme: ViewBgTheme }) => void;
  onBack?: () => void;
  onCancelExam?: () => void;
  onContinueToResults?: () => void;
  onContinueToReport?: () => void;
}

type ViewBgTheme = 'light' | 'dark' | 'black';
type FootSelection = 'left' | 'right' | 'both';

const HOME_CAM = { yaw: 0.0, pitch: 1.48, dist: 380 };

export const PodoLoad3DView: React.FC<PodoLoad3DViewProps> = ({
  leftHeatmapUrl,
  rightHeatmapUrl,
  selectedPatient,
  currentCase,
  include3dInPrint,
  onToggleInclude3dInPrint,
  onCapture3DSnapshots,
  onUpdate3DConfig,
  onBack,
  onCancelExam,
  onContinueToResults,
  onContinueToReport,
}) => {
  const effectiveLeft =
    leftHeatmapUrl ||
    currentCase?.processedHeatMapDataUrl ||
    null;
  const effectiveRight =
    rightHeatmapUrl ||
    currentCase?.rightProcessedHeatMapDataUrl ||
    null;

  const [footSelection, setFootSelection] = useState<FootSelection>(() => {
    if (effectiveLeft && effectiveRight) return 'both';
    if (effectiveLeft) return 'left';
    if (effectiveRight) return 'right';
    return 'left';
  });

  const [heightScale, setHeightScale] = useState<number>(60);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [bgTheme, setBgTheme] = useState<ViewBgTheme>('light');
  const [isBuilding, setIsBuilding] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gridStats, setGridStats] = useState<{
    left?: Heatmap3DGrid;
    right?: Heatmap3DGrid;
  }>({});

  const viewRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Three.js mutable refs
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const groupRef = useRef<THREE.Group | null>(null);

  const camStateRef = useRef({
    yaw: HOME_CAM.yaw,
    pitch: HOME_CAM.pitch,
    dist: HOME_CAM.dist,
    drag: false,
    pinch: 0,
  });
  const heightScaleRef = useRef(heightScale);
  heightScaleRef.current = heightScale;
  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  // Keep footSelection valid when props update
  useEffect(() => {
    if (footSelection === 'both' && (!effectiveLeft || !effectiveRight)) {
      setFootSelection(effectiveLeft ? 'left' : 'right');
    } else if (footSelection === 'left' && !effectiveLeft && effectiveRight) {
      setFootSelection('right');
    } else if (footSelection === 'right' && !effectiveRight && effectiveLeft) {
      setFootSelection('left');
    }
  }, [effectiveLeft, effectiveRight, footSelection]);

  // Extract 3D intensity grids whenever heatmaps change
  useEffect(() => {
    let cancelled = false;
    const loadGrids = async () => {
      if (!effectiveLeft && !effectiveRight) {
        setGridStats({});
        return;
      }
      setIsBuilding(true);
      setErrorMsg(null);
      try {
        const [lGrid, rGrid] = await Promise.all([
          effectiveLeft ? extract3DIntensityGrid(effectiveLeft, { targetMaxGrid: 180 }) : Promise.resolve(undefined),
          effectiveRight ? extract3DIntensityGrid(effectiveRight, { targetMaxGrid: 180 }) : Promise.resolve(undefined),
        ]);
        if (!cancelled) {
          setGridStats({ left: lGrid, right: rGrid });
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg('Unable to generate 3D mesh from heatmap: ' + (err as Error).message);
        }
      } finally {
        if (!cancelled) setIsBuilding(false);
      }
    };
    loadGrids();
    return () => {
      cancelled = true;
    };
  }, [effectiveLeft, effectiveRight]);

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const view = viewRef.current;
    const canvas = canvasRef.current;
    if (!view || !canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(38, 1, 1, 5000);
    cameraRef.current = camera;

    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 0.65);
    sun.position.set(-220, 420, 280);
    scene.add(sun);
    const fillLight = new THREE.DirectionalLight(0xe2e8f0, 0.35);
    fillLight.position.set(240, 260, -200);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.25);
    rimLight.position.set(0, 180, -340);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);
    groupRef.current = group;

    const ptr = new Map<number, [number, number]>();

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      ptr.set(e.pointerId, [e.clientX, e.clientY]);
      camStateRef.current.drag = true;
    };
    const onPointerUp = (e: PointerEvent) => {
      ptr.delete(e.pointerId);
      if (ptr.size === 0) camStateRef.current.drag = false;
      camStateRef.current.pinch = 0;
    };
    const onPointerMove = (e: PointerEvent) => {
      const prev = ptr.get(e.pointerId);
      if (!prev) return;
      if (ptr.size === 2) {
        const other = [...ptr.entries()].find(([k]) => k !== e.pointerId)?.[1];
        if (other) {
          const d = Math.hypot(e.clientX - other[0], e.clientY - other[1]);
          if (camStateRef.current.pinch > 0 && d > 0) {
            camStateRef.current.dist = Math.max(
              140,
              Math.min(1600, (camStateRef.current.dist * camStateRef.current.pinch) / d)
            );
          }
          camStateRef.current.pinch = d;
        }
      } else {
        camStateRef.current.yaw -= (e.clientX - prev[0]) * 0.008;
        camStateRef.current.pitch = Math.max(
          -0.15,
          Math.min(1.5, camStateRef.current.pitch + (e.clientY - prev[1]) * 0.008)
        );
      }
      ptr.set(e.pointerId, [e.clientX, e.clientY]);
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camStateRef.current.dist = Math.max(
        140,
        Math.min(1600, camStateRef.current.dist * Math.exp(e.deltaY * 0.001))
      );
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const updateSize = () => {
      const w = Math.max(100, view.clientWidth);
      const h = Math.max(100, view.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(updateSize);
    ro.observe(view);
    updateSize();

    let rafId = 0;
    const renderLoop = () => {
      rafId = requestAnimationFrame(renderLoop);
      if (autoRotateRef.current && !camStateRef.current.drag) {
        camStateRef.current.yaw += 0.005;
      }
      const { yaw, pitch, dist } = camStateRef.current;
      const targetY = 6 + heightScaleRef.current * 0.3;
      camera.position.set(
        dist * Math.cos(pitch) * Math.sin(yaw),
        targetY + dist * Math.sin(pitch),
        dist * Math.cos(pitch) * Math.cos(yaw)
      );
      camera.lookAt(0, targetY, 0);
      renderer.render(scene, camera);
    };
    renderLoop();

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('wheel', onWheel);
      renderer.dispose();
    };
  }, []);

  // Rebuild 3D meshes whenever gridStats, footSelection, heightScale, or wireframe changes
  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children.pop() as THREE.Mesh;
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.05,
      side: THREE.DoubleSide,
      wireframe,
    });

    const addFoot = (grid: Heatmap3DGrid, offsetX: number) => {
      const geom = buildThreeJSFootGeometry(grid, heightScale, 6);
      const mesh = new THREE.Mesh(geom, material);
      mesh.position.set(offsetX, 0, 0);
      group.add(mesh);
    };

    if (footSelection === 'both' && gridStats.left && gridStats.right) {
      const gap = Math.max(gridStats.left.width, gridStats.right.width) * 0.68 + 20;
      addFoot(gridStats.left, -gap);
      addFoot(gridStats.right, gap);
      camStateRef.current.dist = Math.max(gridStats.left.height, gridStats.right.height, 240) * 1.72;
    } else if (footSelection === 'left' && gridStats.left) {
      addFoot(gridStats.left, 0);
      camStateRef.current.dist = Math.max(gridStats.left.height, 240) * 1.55;
    } else if (footSelection === 'right' && gridStats.right) {
      addFoot(gridStats.right, 0);
      camStateRef.current.dist = Math.max(gridStats.right.height, 240) * 1.55;
    }
  }, [gridStats, footSelection, heightScale, wireframe]);

  const emit3DState = () => {
    if (onUpdate3DConfig) {
      onUpdate3DConfig({
        yaw: camStateRef.current.yaw,
        pitch: camStateRef.current.pitch,
        heightScale,
        wireframe,
        bgTheme,
      });
    }
    const canvas = canvasRef.current;
    if (canvas && onCapture3DSnapshots) {
      try {
        const snapshotUrl = canvas.toDataURL('image/png');
        if (footSelection === 'both') {
          onCapture3DSnapshots(null, null, snapshotUrl);
        } else if (footSelection === 'left') {
          onCapture3DSnapshots(snapshotUrl, null, null);
        } else {
          onCapture3DSnapshots(null, snapshotUrl, null);
        }
      } catch {
        // Ignore
      }
    }
  };

  useEffect(() => {
    if (onUpdate3DConfig) {
      onUpdate3DConfig({
        yaw: camStateRef.current.yaw,
        pitch: camStateRef.current.pitch,
        heightScale,
        wireframe,
        bgTheme,
      });
    }
  }, [heightScale, wireframe, bgTheme]);

  const handleResetView = () => {
    camStateRef.current.yaw = HOME_CAM.yaw;
    camStateRef.current.pitch = HOME_CAM.pitch;
    camStateRef.current.dist =
      footSelection === 'both'
        ? Math.max(gridStats.left?.height || 0, gridStats.right?.height || 0, 240) * 1.72
        : Math.max(gridStats.left?.height || 0, gridStats.right?.height || 0, 240) * 1.55;
  };

  const applyCameraPreset = (yaw: number, pitch: number) => {
    camStateRef.current.yaw = yaw;
    camStateRef.current.pitch = pitch;
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `PodoPress-3D-Surface-${selectedPatient?.mrn || 'scan'}.png`;
    a.click();
  };

  const handlePrint3DView = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshotUrl = canvas.toDataURL('image/png');
    if (onCapture3DSnapshots) {
      onCapture3DSnapshots(
        footSelection === 'right' ? null : snapshotUrl,
        footSelection === 'left' ? null : snapshotUrl
      );
    }

    const activeHospital = dbService.getActiveHospitalSync();
    const printWin = window.open('', '_blank', 'width=900,height=720');
    if (!printWin) {
      window.print();
      return;
    }
    const dateStr = dbService.formatClinicalDate(new Date());
    printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>3D Plantar Pressure Surface - ${selectedPatient?.name || 'Patient'}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0c2328; margin: 24px; }
    .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0d9488; padding-bottom: 10px; margin-bottom: 16px; }
    .hdr h1 { margin: 0; font-size: 18px; color: #0f766e; }
    .meta { font-size: 12px; color: #475569; margin-bottom: 16px; display: flex; gap: 24px; }
    .canvas-wrap { border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; text-align: center; background: ${bgTheme === 'black' ? '#000000' : bgTheme === 'dark' ? '#0e1319' : '#f8fafc'}; }
    .canvas-wrap img { max-width: 100%; max-height: 540px; object-fit: contain; }
    .legend { display: flex; align-items: center; gap: 10px; margin-top: 14px; font-size: 12px; color: #475569; }
    .bar { width: 180px; height: 10px; border-radius: 5px; background: linear-gradient(90deg,#000080,#0000ff,#00ffff,#80ff80,#ffff00,#ff8000,#ff0000,#800000); }
    .note { margin-top: 10px; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1>${activeHospital?.name || 'Technomind Healthcare Systems'} — 3D Plantar Pressure Surface View</h1>
      <div style="font-size:12px;color:#64748b;">Height Scale: ${heightScale} · Foot View: ${footSelection.toUpperCase()}</div>
    </div>
    <div style="font-size:12px;color:#475569;">Date: ${dateStr}</div>
  </div>
  <div class="meta">
    <div><strong>Patient:</strong> ${selectedPatient?.name || 'Clinical Patient'}</div>
    <div><strong>ID:</strong> ${selectedPatient?.mrn || '—'}</div>
    <div><strong>Case:</strong> ${currentCase?.caseNumber || 'Active Session'}</div>
  </div>
  <div class="canvas-wrap">
    <img src="${snapshotUrl}" alt="3D Plantar Load View" />
  </div>
  <div class="legend">
    <span>Low Intensity</span>
    <div class="bar"></div>
    <span>Peak Intensity</span>
  </div>
  <div class="note">Note: 3D vertical extrusion height represents relative ink intensity extracted via inverted JET colormap and normalized Gaussian smoothing, not calibrated kPa pressure.</div>
  <script>window.onload = () => { setTimeout(() => { window.print(); }, 250); };</script>
</body>
</html>`);
    printWin.document.close();
  };

  const themeBg = bgTheme === 'black' ? '#000000' : bgTheme === 'dark' ? '#0e1319' : '#f4f6f9';
  const themeFg = bgTheme === 'light' ? '#1b2733' : '#e8eef4';
  const themeMut = bgTheme === 'light' ? '#5b6b7b' : '#9fb0c0';

  if (!effectiveLeft && !effectiveRight) {
    return (
      <div className="podoload-card" style={{ padding: '2rem', textAlign: 'center' }}>
        <Box className="w-10 h-10 text-teal-600" style={{ margin: '0 auto 0.75rem' }} />
        <h3 style={{ margin: '0 0 0.5rem', color: '#0c2328' }}>No Processed Footprint Heatmap Available</h3>
        <p style={{ fontSize: '0.82rem', color: '#64748b', marginBottom: '1rem' }}>
          Please capture and process at least one footprint image before inspecting the interactive 3D Plantar Load surface.
        </p>
        {onBack && (
          <button type="button" className="podoload-btn-primary" onClick={onBack}>
            ← Return to Capture / Process
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', height: '100%' }}>
      {/* Advanced Top Toolbar matching & extending heatmap_to_3d.py header */}
      <div
        className="podoload-card"
        style={{
          padding: '0.75rem 1rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Box className="w-4 h-4 text-teal-600" />
            <strong style={{ fontSize: '0.9rem', color: '#0c2328' }}>Plantar Load · 3D Surface View</strong>
          </div>

          {/* Foot Selector */}
          <div className="podoload-segmented-buttons" style={{ marginLeft: '0.25rem' }}>
            {effectiveLeft && (
              <button
                type="button"
                className={`podoload-seg-btn ${footSelection === 'left' ? 'active' : ''}`}
                onClick={() => setFootSelection('left')}
              >
                Left Foot
              </button>
            )}
            {effectiveRight && (
              <button
                type="button"
                className={`podoload-seg-btn ${footSelection === 'right' ? 'active' : ''}`}
                onClick={() => setFootSelection('right')}
              >
                Right Foot
              </button>
            )}
            {effectiveLeft && effectiveRight && (
              <button
                type="button"
                className={`podoload-seg-btn ${footSelection === 'both' ? 'active' : ''}`}
                onClick={() => setFootSelection('both')}
              >
                Bilateral (Both)
              </button>
            )}
          </div>
        </div>

        {/* Interactive 3D Controls: Height Slider, Auto-rotate, Reset View */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.76rem', fontWeight: 600, color: '#334155' }}>
            <span>Height ({heightScale})</span>
            <input
              type="range"
              min={10}
              max={140}
              value={heightScale}
              onChange={(e) => setHeightScale(Number(e.target.value))}
              style={{ accentColor: 'var(--podo-primary)', width: '110px' }}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoRotate}
              onChange={(e) => setAutoRotate(e.target.checked)}
              style={{ accentColor: 'var(--podo-primary)' }}
            />
            <span>Auto-rotate</span>
          </label>

          <button
            type="button"
            className="podoload-btn-secondary podoload-btn-sm"
            onClick={() => setWireframe((w) => !w)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', backgroundColor: wireframe ? '#e6fffa' : undefined }}
            title="Toggle 3D Mesh Wireframe"
          >
            <Grid3x3 className="w-3.5 h-3.5" />
            <span>Wireframe</span>
          </button>

          <button
            type="button"
            className="podoload-btn-secondary podoload-btn-sm"
            onClick={handleResetView}
            style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset view</span>
          </button>
        </div>
      </div>

      {/* Camera Presets, Theme Selector & Print Option Bar */}
      <div
        className="podoload-card"
        style={{
          padding: '0.55rem 0.9rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.65rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <Eye className="w-3.5 h-3.5" /> Angle:
          </span>
          {[
            { label: 'Isometric', yaw: 0.5, pitch: 0.55 },
            { label: 'Medial Arch', yaw: 1.55, pitch: 0.25 },
            { label: 'Lateral', yaw: -1.55, pitch: 0.25 },
            { label: 'Top-Down', yaw: 0.0, pitch: 1.48 },
            { label: 'Heel View', yaw: 3.14, pitch: 0.35 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="podoload-btn-secondary podoload-btn-sm"
              style={{ fontSize: '0.7rem', padding: '0.2rem 0.55rem' }}
              onClick={() => applyCameraPreset(preset.yaw, preset.pitch)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {/* Background theme selector */}
          <div className="podoload-segmented-buttons">
            <button
              type="button"
              className={`podoload-seg-btn ${bgTheme === 'light' ? 'active' : ''}`}
              onClick={() => setBgTheme('light')}
              style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            >
              <Sun className="w-3 h-3" /> Light
            </button>
            <button
              type="button"
              className={`podoload-seg-btn ${bgTheme === 'dark' ? 'active' : ''}`}
              onClick={() => setBgTheme('dark')}
              style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
            >
              <Moon className="w-3 h-3" /> Dark
            </button>
            <button
              type="button"
              className={`podoload-seg-btn ${bgTheme === 'black' ? 'active' : ''}`}
              onClick={() => setBgTheme('black')}
              style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
            >
              Black
            </button>
          </div>

          {/* Print Toggle: whether 3D image is required to print during report printing */}
          <button
            type="button"
            onClick={() => onToggleInclude3dInPrint(!include3dInPrint)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.65rem',
              borderRadius: '6px',
              border: `1px solid ${include3dInPrint ? '#0d9488' : '#cbd5e1'}`,
              backgroundColor: include3dInPrint ? '#f0fdfa' : '#ffffff',
              color: include3dInPrint ? '#0f766e' : '#475569',
              fontSize: '0.72rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
            title="Choose whether the 3D surface image is included when printing the clinical report"
          >
            {include3dInPrint ? <CheckSquare className="w-3.5 h-3.5 text-teal-600" /> : <Square className="w-3.5 h-3.5" />}
            <span>Include 3D Image in Report Print</span>
          </button>

          <button
            type="button"
            className="podoload-btn-secondary podoload-btn-sm"
            onClick={handleExportPng}
            style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save PNG</span>
          </button>

          <button
            type="button"
            className="podoload-btn-primary podoload-btn-sm"
            onClick={handlePrint3DView}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print 3D View</span>
          </button>
        </div>
      </div>

      {/* Main Three.js WebGL 3D Viewport */}
      <div
        ref={viewRef}
        style={{
          position: 'relative',
          flex: 1,
          minHeight: '440px',
          height: 'calc(100vh - 280px)',
          backgroundColor: themeBg,
          color: themeFg,
          borderRadius: '10px',
          border: '1px solid #cbd5e1',
          overflow: 'hidden',
          touchAction: 'none',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ display: 'block', width: '100%', height: '100%', cursor: 'grab' }}
        />

        {isBuilding && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(15, 23, 42, 0.35)',
              color: '#ffffff',
              fontSize: '0.85rem',
              fontWeight: 700,
              gap: '0.5rem',
            }}
          >
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Reconstructing 3D Plantar Pressure Mesh...</span>
          </div>
        )}

        {errorMsg && (
          <div
            style={{
              position: 'absolute',
              top: '12px',
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: '#fef2f2',
              color: '#991b1b',
              border: '1px solid #fecaca',
              padding: '0.5rem 0.9rem',
              borderRadius: '6px',
              fontSize: '0.76rem',
              fontWeight: 600,
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Legend matching heatmap_to_3d.py */}
        <div
          style={{
            position: 'absolute',
            left: '14px',
            bottom: '14px',
            fontSize: '12px',
            color: themeMut,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              width: '150px',
              height: '10px',
              borderRadius: '5px',
              background:
                'linear-gradient(90deg,#000080,#0000ff,#00ffff,#80ff80,#ffff00,#ff8000,#ff0000,#800000)',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px' }}>
            <span>Low</span>
            <span>High</span>
          </div>
        </div>

        {/* Clinical Note matching heatmap_to_3d.py */}
        <div
          style={{
            position: 'absolute',
            right: '14px',
            bottom: '14px',
            fontSize: '12px',
            color: themeMut,
            maxWidth: '280px',
            textAlign: 'right',
            pointerEvents: 'none',
          }}
        >
          Drag to rotate, scroll or pinch to zoom. Height is relative ink intensity, not calibrated pressure.
        </div>
      </div>

      {/* Bottom Navigation Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {onBack && (
            <button
              type="button"
              className="podoload-btn-secondary"
              onClick={() => { emit3DState(); onBack(); }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}
          {onCancelExam && (
            <button
              type="button"
              className="podoload-btn-secondary"
              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
              onClick={onCancelExam}
            >
              Cancel Examination
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {onContinueToResults && (
            <button
              type="button"
              className="podoload-btn-secondary"
              onClick={() => { emit3DState(); onContinueToResults(); }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <span>Results &amp; Metrics</span>
            </button>
          )}
          {onContinueToReport && (
            <button
              type="button"
              className="podoload-btn-primary"
              onClick={() => { emit3DState(); onContinueToReport(); }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <span>Continue to Report</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
