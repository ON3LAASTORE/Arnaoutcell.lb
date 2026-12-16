import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Layers,
  RotateCcw,
  Scan,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { Language, Product } from '../../types';
import {
  buildPhoneFinishPreset,
  resolvePhoneCameraStyle,
  resolvePhoneFinishVisual,
  resolvePhoneModel3dUrl,
} from '../../utils/mobilePhoneShowcase';
import { getProductColorOptions, resolveColorShowcaseImage } from '../../utils/colorVariantHelpers';
import {
  DEFAULT_STUDIO_LIGHTING_MODE,
  DEFAULT_STUDIO_MATERIAL_FINISH_MODE,
  SMARTPHONE_3D_MAX_ZOOM_DISTANCE,
  SMARTPHONE_3D_MIN_ZOOM_DISTANCE,
  SMARTPHONE_3D_PRESETS,
  STUDIO_LIGHTING_PRESETS,
  STUDIO_MATERIAL_FINISH_PRESETS,
  type Smartphone3dPresetId,
  type StudioLightingMode,
  type StudioMaterialFinishMode,
  getSmartphone3dPresetById,
  getStudioLightingPreset,
  getStudioMaterialFinishPreset,
  stepSmartphone3dZoom,
} from '../../utils/smartphone3dPreviewHelpers';
import {
  composeArSnapshot,
  triggerSnapshotDownload,
  type ComposeArSnapshotResult,
} from '../../utils/arSnapshotHelpers';
import {
  ProductStudioCanvas,
  type ProductStudioCanvasApi,
  type StudioCameraPose,
} from './ProductStudioCanvas';

export interface FlagshipPhone3dViewerProps {
  product: Product;
  selectedColor?: string;
  selectedColorImage?: string;
  selectedStorageLabel?: string;
  lang: Language;
}

function getShortModelName(product: Product): string {
  return (product.name || 'Flagship Edition')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 32);
}

export const FlagshipPhone3dViewer: React.FC<FlagshipPhone3dViewerProps> = ({
  product,
  selectedColor,
  selectedColorImage,
  selectedStorageLabel,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const [activePresetId, setActivePresetId] = useState<Smartphone3dPresetId>('three-quarter');
  const [lightingMode, setLightingMode] = useState<StudioLightingMode>(DEFAULT_STUDIO_LIGHTING_MODE);
  const [materialMode, setMaterialMode] = useState<StudioMaterialFinishMode>(
    DEFAULT_STUDIO_MATERIAL_FINISH_MODE
  );
  const [zoomDistance, setZoomDistance] = useState<number>(SMARTPHONE_3D_PRESETS[0].distance);
  const [poseRevision, setPoseRevision] = useState<number>(0);

  const [isArMode, setIsArMode] = useState<boolean>(false);
  const [cameraFeedStatus, setCameraFeedStatus] = useState<'off' | 'requesting' | 'live' | 'studio'>(
    'off'
  );
  const [capturingSnapshot, setCapturingSnapshot] = useState<boolean>(false);
  const [capturedSnapshot, setCapturedSnapshot] = useState<ComposeArSnapshotResult | null>(null);
  const [snapshotStatusNotice, setSnapshotStatusNotice] = useState<string | null>(null);

  const canvasApiRef = useRef<ProductStudioCanvasApi | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!isArMode) {
      stopCameraStream();
      setCameraFeedStatus('off');
      return;
    }

    let cancelled = false;
    const startCameraFeed = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraFeedStatus('studio');
        return;
      }

      setCameraFeedStatus('requesting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraFeedStatus('live');
      } catch {
        if (!cancelled) {
          setCameraFeedStatus('studio');
        }
      }
    };

    startCameraFeed();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [isArMode]);

  useEffect(() => {
    setCapturedSnapshot(null);
    setSnapshotStatusNotice(null);
  }, [product.id]);

  const colorOptions = useMemo(() => getProductColorOptions(product), [product]);
  const activeColorOption = useMemo(() => {
    if (selectedColor) {
      const matched = colorOptions.find(
        (opt) => opt.name.trim().toLowerCase() === selectedColor.trim().toLowerCase()
      );
      if (matched) return matched;
    }
    return colorOptions[0];
  }, [colorOptions, selectedColor]);

  const activeColorName = activeColorOption?.name || selectedColor || 'Natural Titanium';
  const finishVisual = useMemo(
    () => resolvePhoneFinishVisual(activeColorName, activeColorOption?.hex),
    [activeColorName, activeColorOption?.hex]
  );
  const finishPreset = useMemo(() => buildPhoneFinishPreset(finishVisual), [finishVisual]);
  const cameraStyle = useMemo(() => resolvePhoneCameraStyle(product), [product]);
  const model3dUrl = useMemo(() => resolvePhoneModel3dUrl(product), [product]);

  const resolvedProductImageUrl = useMemo(
    () =>
      selectedColorImage ||
      activeColorOption?.imageUrl ||
      resolveColorShowcaseImage(product, activeColorName) ||
      product.images?.[0],
    [selectedColorImage, activeColorOption?.imageUrl, product, activeColorName]
  );

  const activePreset = useMemo(
    () => getSmartphone3dPresetById(activePresetId),
    [activePresetId]
  );

  const targetPose: StudioCameraPose = useMemo(
    () => ({
      azimuth: activePreset.azimuth,
      elevation: activePreset.elevation,
      distance: zoomDistance,
      explodeAmount: activePreset.explodeAmount,
    }),
    [activePreset, zoomDistance]
  );

  const activeLightingPreset = useMemo(
    () => getStudioLightingPreset(lightingMode),
    [lightingMode]
  );

  const activeMaterialPreset = useMemo(
    () => getStudioMaterialFinishPreset(materialMode),
    [materialMode]
  );

  const handleSelectPreset = (presetId: Smartphone3dPresetId) => {
    const preset = getSmartphone3dPresetById(presetId);
    setActivePresetId(presetId);
    setZoomDistance(preset.distance);
    setPoseRevision((n) => n + 1);
  };

  const handleZoomStep = (direction: 'in' | 'out') => {
    setZoomDistance((prev) => stepSmartphone3dZoom(prev, direction));
    setPoseRevision((n) => n + 1);
  };

  const handleResetView = () => {
    const defaultPreset = SMARTPHONE_3D_PRESETS[0];
    setActivePresetId(defaultPreset.id);
    setZoomDistance(defaultPreset.distance);
    setPoseRevision((n) => n + 1);
  };

  const handleCaptureArSnapshot = async () => {
    if (capturingSnapshot) return;
    setCapturingSnapshot(true);
    setSnapshotStatusNotice(null);

    try {
      const foregroundCanvas = canvasApiRef.current?.captureFrameCanvas() ?? null;

      let fallbackImage: HTMLImageElement | null = null;
      if (!foregroundCanvas && resolvedProductImageUrl) {
        fallbackImage = await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = resolvedProductImageUrl;
        });
      }

      const displayTitle = isRtl ? product.nameAr || product.name : product.name;
      const result = composeArSnapshot({
        foregroundCanvas,
        fallbackImage,
        width: 1200,
        height: 900,
        backdropStyle: cameraFeedStatus === 'live' ? 'camera' : 'ar-grid',
        videoEl: cameraFeedStatus === 'live' ? videoRef.current : null,
        productName: displayTitle,
        brand: product.brand,
        colorName: isRtl ? finishVisual.labelAr : finishVisual.labelEn,
        storageLabel: selectedStorageLabel,
        presetId: activePresetId,
        presetLabel: isRtl ? activePreset.labelAr : activePreset.labelEn,
        accentHex: finishPreset.accentHex,
        lang,
      });

      if (!result) {
        setSnapshotStatusNotice(
          isRtl
            ? 'تعذر إنشاء لقطة الواقع المعزز في هذا المتصفح.'
            : 'Unable to compose AR snapshot in this browser.'
        );
        return;
      }

      setCapturedSnapshot(result);
      triggerSnapshotDownload(result.dataUrl, result.filename);
      setSnapshotStatusNotice(
        isRtl ? 'تم حفظ لقطة AR وتنزيلها بنجاح.' : 'AR snapshot captured and downloaded.'
      );
    } finally {
      setCapturingSnapshot(false);
    }
  };

  const displayTitle = isRtl ? product.nameAr || product.name : product.name;

  return (
    <div
      data-testid="pdp-3d-preview-panel"
      data-active-preset={activePresetId}
      data-active-finish={finishVisual.id}
      data-active-lighting={lightingMode}
      data-active-material={materialMode}
      data-ar-mode={isArMode ? cameraFeedStatus : 'off'}
      className="relative w-full rounded-2xl overflow-hidden bg-[#060A13] border border-[#1E293B] shadow-sm select-none"
    >
      {/* Interactive 3D & AR Viewport */}
      <div className="relative overflow-hidden bg-[#060A13]">
        {/* Optional AR Camera / Calibrated Spatial AR Backdrop */}
        {isArMode && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover transition-opacity duration-300 ${
                cameraFeedStatus === 'live' ? 'opacity-100' : 'opacity-0'
              }`}
            />
            {cameraFeedStatus !== 'live' && (
              <div
                className="absolute inset-0"
                style={{
                  backgroundImage: `radial-gradient(circle at 50% 45%, rgba(${activeLightingPreset.arAccentRgb}, 0.22) 0%, rgba(11, 20, 38, 0.92) 60%, #050811 100%), linear-gradient(to right, rgba(148, 163, 184, 0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.1) 1px, transparent 1px)`,
                  backgroundSize: '100% 100%, 36px 36px, 36px 36px',
                }}
              />
            )}
            {/* Subtle AR Reticle Brackets */}
            <div className="absolute inset-5 border border-dashed border-[#38BDF8]/30 rounded-xl" />
          </div>
        )}

        <ProductStudioCanvas
          modelKey="titanium-slate"
          finishPreset={finishPreset}
          targetPose={targetPose}
          poseRevision={poseRevision}
          apiRef={canvasApiRef}
          transparentStage={isArMode}
          lightingPreset={activeLightingPreset}
          materialFinish={activeMaterialPreset}
          phoneSpec={{
            id: product.id,
            brand: product.brand,
            title: getShortModelName(product),
            storageLabel: selectedStorageLabel,
            productImageUrl: resolvedProductImageUrl,
            model3dUrl,
            cameraStyle,
            backHex: finishVisual.backHex,
          }}
          interactive
          isRtl={isRtl}
          productLabel={
            isRtl ? `معاينة ثلاثية الأبعاد: ${displayTitle}` : `Interactive 3D preview: ${displayTitle}`
          }
          heightClassName="h-[320px] sm:h-[390px]"
          className="!rounded-none !border-0"
        />

        {/* AR Space & Capture Snapshot Action Cluster */}
        <div
          className={`absolute bottom-3 ${
            isRtl ? 'right-3' : 'left-3'
          } z-20 inline-flex items-center gap-1 sm:gap-1.5`}
        >
          <button
            type="button"
            onClick={() => setIsArMode((prev) => !prev)}
            aria-pressed={isArMode}
            data-testid="pdp-3d-ar-mode-btn"
            aria-label={isRtl ? 'تبديل وضع الواقع المعزز' : 'Toggle AR space backdrop'}
            title={isRtl ? 'وضع الواقع المعزز' : 'AR Space Backdrop'}
            className={`h-8 sm:h-9 px-2 sm:px-3 rounded-lg border text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              isArMode
                ? 'bg-[#0070F3] border-[#38BDF8] text-white'
                : 'bg-[#0B1120]/90 border-white/15 text-slate-200 hover:border-white/35 hover:text-white'
            }`}
          >
            <Scan className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">{isRtl ? 'AR' : 'AR'}</span>
            <span className="hidden sm:inline">{isRtl ? 'وضع AR' : 'AR View'}</span>
          </button>

          <button
            type="button"
            onClick={handleCaptureArSnapshot}
            disabled={capturingSnapshot}
            data-testid="pdp-3d-capture-ar-btn"
            aria-label={
              isRtl
                ? 'التقاط وتنزيل صورة الواقع المعزز'
                : 'Capture and download AR snapshot'
            }
            title={isRtl ? 'التقاط صورة AR' : 'Capture AR Snapshot'}
            className="h-8 sm:h-9 px-2 sm:px-3 rounded-lg bg-[#0B1120]/90 border border-white/15 hover:border-[#38BDF8] text-white text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="sm:hidden">{isRtl ? 'التقاط' : 'Snapshot'}</span>
            <span className="hidden sm:inline">{isRtl ? 'لقطة AR' : 'AR Snapshot'}</span>
          </button>
        </div>

        {/* Compact Camera Zoom & Reset Cluster */}
        <div
          className={`absolute bottom-3 ${
            isRtl ? 'left-3' : 'right-3'
          } z-20 inline-flex items-center gap-1 rounded-lg bg-[#0B1120]/90 border border-white/15 p-0.5`}
        >
          <button
            type="button"
            onClick={() => handleZoomStep('in')}
            disabled={zoomDistance <= SMARTPHONE_3D_MIN_ZOOM_DISTANCE}
            data-testid="pdp-3d-zoom-in-btn"
            aria-label={isRtl ? 'تقريب المجسم' : 'Zoom in 3D model'}
            title={isRtl ? 'تقريب' : 'Zoom in'}
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-200 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleZoomStep('out')}
            disabled={zoomDistance >= SMARTPHONE_3D_MAX_ZOOM_DISTANCE}
            data-testid="pdp-3d-zoom-out-btn"
            aria-label={isRtl ? 'إبعاد المجسم' : 'Zoom out 3D model'}
            title={isRtl ? 'إبعاد' : 'Zoom out'}
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-200 hover:bg-white/10 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-white/15" aria-hidden="true" />
          <button
            type="button"
            onClick={handleResetView}
            data-testid="pdp-3d-reset-btn"
            aria-label={isRtl ? 'إعادة ضبط زاوية العرض' : 'Reset 3D camera view'}
            title={isRtl ? 'إعادة الضبط' : 'Reset view'}
            className="w-8 h-8 rounded-md flex items-center justify-center text-slate-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Unified Camera Angle & Studio Lighting Control Dock */}
      <div className="border-t border-[#1E293B] bg-[#0B1120] px-3 py-2.5 sm:px-4 sm:py-3 space-y-2.5">
        <div
          role="group"
          aria-label={isRtl ? 'زوايا العرض ثلاثي الأبعاد' : '3D Camera Angles'}
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        >
          {SMARTPHONE_3D_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isActive}
                data-testid={`pdp-3d-preset-${preset.id}`}
                onClick={() => handleSelectPreset(preset.id)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#0070F3] border-[#0070F3] text-white'
                    : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                {isRtl ? preset.labelAr : preset.labelEn}
              </button>
            );
          })}
        </div>

        {/* Studio Lighting Temperature Controls (Warm, Cool, Studio Daylight) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 border-t border-white/5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>{isRtl ? 'إضاءة الاستوديو:' : 'Studio Light:'}</span>
          </div>
          <div
            role="group"
            aria-label={isRtl ? 'إعدادات إضاءة الاستوديو' : 'Studio Lighting Presets'}
            className="flex flex-wrap items-center gap-1.5"
          >
            {STUDIO_LIGHTING_PRESETS.map((preset) => {
              const isSelected = lightingMode === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`pdp-3d-lighting-${preset.id}`}
                  onClick={() => setLightingMode(preset.id)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0070F3]/25 border-[#38BDF8] text-white'
                      : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full shrink-0 border border-white/25"
                    style={{ backgroundColor: preset.swatchHex }}
                  />
                  <span>{isRtl ? preset.labelAr : preset.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Material Finish Selector (Matte Ceramic, Mirror Titanium, Brushed Carbon) */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <Layers className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>{isRtl ? 'خامة السطح:' : 'Material Finish:'}</span>
          </div>
          <div
            role="group"
            aria-label={isRtl ? 'اختيار خامة الهيكل' : 'Material Finish Presets'}
            className="flex flex-wrap items-center gap-1.5"
          >
            {STUDIO_MATERIAL_FINISH_PRESETS.map((finish) => {
              const isSelected = materialMode === finish.id;
              return (
                <button
                  key={finish.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`pdp-3d-finish-${finish.id}`}
                  onClick={() => setMaterialMode(finish.id)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-[10.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0070F3]/25 border-[#38BDF8] text-white'
                      : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-sm shrink-0 border border-white/25"
                    style={{ backgroundColor: finish.swatchHex }}
                  />
                  <span>{isRtl ? finish.labelAr : finish.labelEn}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="truncate">
            {isArMode
              ? cameraFeedStatus === 'live'
                ? isRtl
                  ? 'الكاميرا المباشرة مفعّلة للمعاينة والالتقاط'
                  : 'Live AR camera active — snap when ready'
                : isRtl
                ? 'فضاء AR جاهز لالتقاط صورة معاينة عالية الدقة'
                : 'AR Spatial studio active — ready to capture'
              : isRtl
              ? `${finishVisual.materialNoteAr} · ${activeMaterialPreset.materialNoteAr}`
              : `${activeMaterialPreset.materialNoteEn}`}
          </span>
          <span className="text-slate-500 whitespace-nowrap">
            {isRtl ? 'اسحب للدوران · اختر اللون أدناه' : 'Drag 360° · Swatches update finish'}
          </span>
        </div>

        {/* Captured AR Snapshot Preview & Download Card */}
        {capturedSnapshot && (
          <div
            data-testid="pdp-ar-snapshot-result"
            className="mt-1 p-2.5 rounded-xl bg-[#111A2E] border border-[#1E293B] flex items-center gap-3"
          >
            <img
              src={capturedSnapshot.dataUrl}
              alt={isRtl ? 'معاينة لقطة الواقع المعزز' : 'Captured AR snapshot preview'}
              data-testid="pdp-ar-snapshot-img"
              className="w-20 h-15 rounded-lg object-cover border border-white/10 shrink-0 bg-[#060A13]"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {snapshotStatusNotice ||
                    (isRtl ? 'لقطة الواقع المعزز جاهزة' : 'AR snapshot ready')}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate font-mono">
                {capturedSnapshot.filename}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <a
                href={capturedSnapshot.dataUrl}
                download={capturedSnapshot.filename}
                data-testid="pdp-ar-snapshot-download-btn"
                className="px-2.5 py-1.5 rounded-lg bg-[#0070F3] hover:bg-[#0060D0] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isRtl ? 'تنزيل PNG' : 'Download'}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setCapturedSnapshot(null);
                  setSnapshotStatusNotice(null);
                }}
                data-testid="pdp-ar-snapshot-dismiss-btn"
                aria-label={isRtl ? 'إغلاق معاينة اللقطة' : 'Dismiss snapshot preview'}
                className="w-7 h-7 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FlagshipPhone3dViewer;
