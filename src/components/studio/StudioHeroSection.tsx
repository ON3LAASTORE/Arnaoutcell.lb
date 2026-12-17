import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Laptop,
  ArrowRight,
  BatteryCharging,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  HardDrive,
  Layers,
  Monitor,
  RotateCw,
  Scan,
  ShoppingBag,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import type { Product } from '../../types';
import {
  type CameraAnglePresetId,
  type CurrencyMode,
  DEFAULT_SHOWCASE_LIGHTING_MODE,
  type HardwareModelKey,
  SHOWCASE_LIGHTING_PRESETS,
  STUDIO_AUTO_ROTATE_DEFAULT_SPEED,
  STUDIO_AUTO_ROTATE_MAX_SPEED,
  STUDIO_AUTO_ROTATE_MIN_SPEED,
  STUDIO_AUTO_ROTATE_SPEED_STEP,
  type ShowcaseStudioLightingMode,
  clampAutoRotateSpeed,
  formatAutoRotateSpeed,
  formatShowcasePrice,
  getShowcaseLightingPreset,
  isExplodedViewActive,
} from '../../utils/studioShowcaseData';
import {
  PREVIEWER_FINISH_SWATCHES,
  type PreviewerFinishSwatchOption,
  type ResolvedPhoneSelection,
  findMatchingCatalogColorName,
  getPreviewerFinishSwatchById,
  matchPreviewerSwatchIdFromColorName,
  resolvePhoneModel3dUrl,
} from '../../utils/mobilePhoneShowcase';
import {
  MACBOOK_FINISH_SWATCHES,
  type MacbookFinishSwatchOption,
  type ViewerDeviceKind,
  extractDeviceBulletSpecs,
  getDeviceInternalArchitectureParts,
  matchMacbookSwatchIdFromColorName,
  resolveDeviceCameraPresets,
  resolveMacbookFinishVisual,
} from '../../utils/viewer3dStudioHelpers';
import { resolvePhoneFinishVisual } from '../../utils/mobilePhoneShowcase';
import {
  buildAndroidSceneViewerIntentUrl,
  buildArUsdzFilename,
  buildIosQuickLookHref,
  detectArQuickLookPlatform,
  supportsIosRelArDom,
} from '../../utils/arQuickLookHelpers';
import { composeArSnapshot, triggerSnapshotDownload } from '../../utils/arSnapshotHelpers';
import {
  ProductStudioCanvas,
  type ProductStudioCanvasApi,
  type StudioCameraPose,
} from '../three/ProductStudioCanvas';

export interface StudioHeroSectionProps {
  lang: 'en' | 'ar';
  mobilePhones: Product[];
  activeSelection: ResolvedPhoneSelection | null;
  deviceKind?: ViewerDeviceKind;
  modelKey?: HardwareModelKey;
  onSelectPhone: (phoneId: string) => void;
  onSelectColor: (colorName: string) => void;
  onSelectVariant: (variantId: string) => void;
  onOrderActivePhone: () => void;
  onOpenPhoneDetail: (phoneId: string, variantId?: string) => void;
  currencyMode: CurrencyMode;
  onCurrencyChange: (mode: CurrencyMode) => void;
  lbpRate: number;
  heroPose: StudioCameraPose;
  onPoseChange: (pose: StudioCameraPose) => void;
  onInspectCameraAndFrame: () => void;
  onExploreLineup: () => void;
}

function getShortModelLabel(product: Product, isRtl: boolean): string {
  const raw = (isRtl && product.nameAr ? product.nameAr : product.name).trim();
  const stripped = raw
    .replace(/\s*-\s*4GB\s*Ram.*$/i, '')
    .replace(/\s*\(3D Pop Planet Edition\)$/i, '')
    .replace(/\s*Hasselblad Edition$/i, '')
    .replace(/\s*AI Portrait Expert$/i, '')
    .replace(/\s*10800mAh.*$/i, '')
    .replace(/\s*(?:256GB|512GB|128GB)\s*(?:Desert Titanium|Titanium Gray)?$/i, '')
    .trim();
  return stripped.length > 30 ? `${stripped.slice(0, 28)}…` : stripped;
}

export const StudioHeroSection: React.FC<StudioHeroSectionProps> = ({
  lang,
  mobilePhones,
  activeSelection,
  deviceKind = 'smartphone',
  modelKey = 'titanium-slate',
  onSelectPhone,
  onSelectColor,
  onSelectVariant,
  onOrderActivePhone,
  onOpenPhoneDetail,
  currencyMode,
  onCurrencyChange,
  lbpRate,
  heroPose,
  onPoseChange,
  onInspectCameraAndFrame,
  onExploreLineup,
}) => {
  const isRtl = lang === 'ar';
  const [dockExpanded, setDockExpanded] = useState(true);
  const [activeAngleId, setActiveAngleId] = useState<CameraAnglePresetId>('hero');
  const [previewFinishSwatchId, setPreviewFinishSwatchId] = useState<string | null>(null);
  const [studioLightingMode, setStudioLightingMode] =
    useState<ShowcaseStudioLightingMode>(DEFAULT_SHOWCASE_LIGHTING_MODE);
  const [autoRotate, setAutoRotate] = useState(false);
  const [autoRotateSpeed, setAutoRotateSpeed] = useState(STUDIO_AUTO_ROTATE_DEFAULT_SPEED);
  const [orderAddedFlash, setOrderAddedFlash] = useState(false);
  const [arActive, setArActive] = useState(false);
  const [arCameraStatus, setArCameraStatus] = useState<'off' | 'requesting' | 'live' | 'studio'>(
    'off'
  );
  const [exportingUsdz, setExportingUsdz] = useState(false);
  const [arNotice, setArNotice] = useState<string | null>(null);

  const specPanelRef = useRef<HTMLDivElement | null>(null);
  const lastAnimatedPhoneIdRef = useRef<string | null>(null);
  const canvasApiRef = useRef<ProductStudioCanvasApi | null>(null);
  const arVideoRef = useRef<HTMLVideoElement | null>(null);
  const arStreamRef = useRef<MediaStream | null>(null);
  const usdzObjectUrlRef = useRef<string | null>(null);
  const usdzRevokeTimerRef = useRef<number | null>(null);
  const arNoticeTimerRef = useRef<number | null>(null);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const activePhone = activeSelection?.phone ?? mobilePhones[0] ?? null;

  const stopArCameraStream = () => {
    if (arStreamRef.current) {
      arStreamRef.current.getTracks().forEach((track) => track.stop());
      arStreamRef.current = null;
    }
    if (arVideoRef.current) {
      arVideoRef.current.srcObject = null;
    }
  };

  // Reset temporary 3D previewer swatch override when switching phones
  useEffect(() => {
    setPreviewFinishSwatchId(null);
  }, [activePhone?.id]);

  // Manage live camera feed while AR Quick Look projection mode is active
  useEffect(() => {
    if (!arActive) {
      stopArCameraStream();
      setArCameraStatus('off');
      return;
    }

    let cancelled = false;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setArCameraStatus('studio');
      return;
    }

    setArCameraStatus('requesting');
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        arStreamRef.current = stream;
        if (arVideoRef.current) {
          arVideoRef.current.srcObject = stream;
          void arVideoRef.current.play().catch(() => {});
        }
        setArCameraStatus('live');
      })
      .catch(() => {
        if (!cancelled) {
          setArCameraStatus('studio');
        }
      });

    return () => {
      cancelled = true;
      stopArCameraStream();
    };
  }, [arActive]);

  // Cleanup camera stream, blob URLs, and transient timers on unmount
  useEffect(() => {
    return () => {
      stopArCameraStream();
      if (usdzRevokeTimerRef.current) {
        window.clearTimeout(usdzRevokeTimerRef.current);
      }
      if (arNoticeTimerRef.current) {
        window.clearTimeout(arNoticeTimerRef.current);
      }
      if (usdzObjectUrlRef.current) {
        URL.revokeObjectURL(usdzObjectUrlRef.current);
        usdzObjectUrlRef.current = null;
      }
    };
  }, []);

  // Smooth GSAP spec panel crossfade whenever the selected Mobile Phone switches
  useEffect(() => {
    const id = activePhone?.id ?? null;
    if (!id || id === lastAnimatedPhoneIdRef.current) return;
    lastAnimatedPhoneIdRef.current = id;

    if (prefersReducedMotion || !specPanelRef.current) return;
    const tween = gsap.fromTo(
      specPanelRef.current,
      { opacity: 0.35, y: 10 },
      { opacity: 1, y: 0, duration: 0.36, ease: 'power2.out', clearProps: 'transform,opacity' }
    );
    return () => {
      tween.kill();
    };
  }, [activePhone?.id, prefersReducedMotion]);

  const deviceCameraPresets = useMemo(
    () => resolveDeviceCameraPresets(deviceKind),
    [deviceKind]
  );

  const internalArchitectureParts = useMemo(
    () => getDeviceInternalArchitectureParts(deviceKind),
    [deviceKind]
  );

  const bulletSpecs = useMemo(() => {
    if (!activePhone) return [];
    return extractDeviceBulletSpecs(activePhone, deviceKind, activeSelection?.storageLabel);
  }, [activePhone, deviceKind, activeSelection?.storageLabel]);

  const isExplodedView = isExplodedViewActive(heroPose.explodeAmount);

  const handleToggleExplodedView = () => {
    const targetPreset = isExplodedView
      ? deviceCameraPresets.hero
      : deviceCameraPresets.exploded;
    setActiveAngleId(targetPreset.id);
    onPoseChange({
      azimuth: targetPreset.azimuth,
      elevation: targetPreset.elevation,
      distance: targetPreset.distance,
      explodeAmount: targetPreset.explodeAmount,
    });
  };

  const handleAngleSelect = (presetId: CameraAnglePresetId) => {
    const preset = deviceCameraPresets[presetId];
    setActiveAngleId(presetId);
    onPoseChange({
      azimuth: preset.azimuth,
      elevation: preset.elevation,
      distance: preset.distance,
      explodeAmount: preset.explodeAmount,
    });
  };

  const handleExplodeSlider = (value: number) => {
    setActiveAngleId(value > 0.6 ? 'exploded' : 'hero');
    onPoseChange({
      ...heroPose,
      explodeAmount: value,
    });
  };

  const handlePrimaryOrderClick = () => {
    if (!activeSelection?.inStock) return;
    onOrderActivePhone();
    setOrderAddedFlash(true);
    window.setTimeout(() => setOrderAddedFlash(false), 1600);
  };

  const specIconMap = {
    display: Monitor,
    camera: Camera,
    battery: BatteryCharging,
    storage: HardDrive,
    processor: Cpu,
    ports: Layers,
  };

  const activeFinish = activeSelection?.finishPreset || {
    id: 'default-titanium',
    labelEn: deviceKind === 'macbook' ? 'Space Black' : 'Natural Titanium',
    labelAr: deviceKind === 'macbook' ? 'أسود فضائي' : 'تيتانيوم طبيعي',
    bodyHex: deviceKind === 'macbook' ? '#1E232C' : '#8E949E',
    secondaryHex: '#232832',
    accentHex: '#00A8E8',
    emissiveHex: '#0284C7',
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.35,
    materialNoteEn:
      deviceKind === 'macbook' ? 'CNC Aluminum Unibody' : 'Grade-5 Titanium Frame',
    materialNoteAr:
      deviceKind === 'macbook' ? 'هيكل ألومنيوم CNC موحد' : 'إطار تيتانيوم درجة خامسة',
  };

  const finishSwatchList: readonly (PreviewerFinishSwatchOption | MacbookFinishSwatchOption)[] =
    deviceKind === 'macbook' ? MACBOOK_FINISH_SWATCHES : PREVIEWER_FINISH_SWATCHES;

  const selectedPreviewSwatch = useMemo(() => {
    if (!previewFinishSwatchId) return null;
    if (deviceKind === 'macbook') {
      return (
        MACBOOK_FINISH_SWATCHES.find((opt) => opt.id === previewFinishSwatchId) || null
      );
    }
    return getPreviewerFinishSwatchById(previewFinishSwatchId);
  }, [previewFinishSwatchId, deviceKind]);

  const activeSwatchId = useMemo(
    () =>
      previewFinishSwatchId ??
      (deviceKind === 'macbook'
        ? matchMacbookSwatchIdFromColorName(activeSelection?.activeColorName)
        : matchPreviewerSwatchIdFromColorName(activeSelection?.activeColorName)),
    [previewFinishSwatchId, activeSelection?.activeColorName, deviceKind]
  );

  const stageFinishPreset = selectedPreviewSwatch
    ? selectedPreviewSwatch.finishPreset
    : activeFinish;
  const stageBackHex = selectedPreviewSwatch
    ? selectedPreviewSwatch.visual.backHex
    : activeSelection?.finishVisual.backHex;
  const activeLightingPreset = useMemo(
    () => getShowcaseLightingPreset(studioLightingMode),
    [studioLightingMode]
  );

  const handleSelectPreviewerSwatch = (
    swatch: PreviewerFinishSwatchOption | MacbookFinishSwatchOption
  ) => {
    setPreviewFinishSwatchId(swatch.id);
    if (deviceKind === 'macbook') {
      const exactOrFamily = activeSelection?.colorOptions.find((opt) => {
        const lower = opt.name.trim().toLowerCase();
        return (
          lower === swatch.colorName.toLowerCase() ||
          matchMacbookSwatchIdFromColorName(opt.name) === swatch.id
        );
      });
      if (exactOrFamily) {
        onSelectColor(exactOrFamily.name);
      }
      return;
    }

    const matchingCatalogColor = findMatchingCatalogColorName(
      activeSelection?.colorOptions ?? [],
      swatch as PreviewerFinishSwatchOption
    );
    if (matchingCatalogColor) {
      onSelectColor(matchingCatalogColor);
    }
  };

  const showTimedArNotice = (message: string) => {
    setArNotice(message);
    if (arNoticeTimerRef.current) {
      window.clearTimeout(arNoticeTimerRef.current);
    }
    arNoticeTimerRef.current = window.setTimeout(() => {
      setArNotice(null);
    }, 4500);
  };

  const exportCurrentUsdz = async (triggerIosQuickLook: boolean): Promise<void> => {
    if (!activePhone || exportingUsdz) return;
    setExportingUsdz(true);
    try {
      const blob = await canvasApiRef.current?.exportUsdzBlob?.();
      if (!blob) {
        showTimedArNotice(
          isRtl
            ? 'وضع الإسقاط AR المباشر نشط داخل العارض.'
            : 'In-stage 1:1 AR projection active for this browser.'
        );
        return;
      }

      if (usdzRevokeTimerRef.current) {
        window.clearTimeout(usdzRevokeTimerRef.current);
      }
      if (usdzObjectUrlRef.current) {
        URL.revokeObjectURL(usdzObjectUrlRef.current);
      }

      const objectUrl = URL.createObjectURL(blob);
      usdzObjectUrlRef.current = objectUrl;
      usdzRevokeTimerRef.current = window.setTimeout(() => {
        if (usdzObjectUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          usdzObjectUrlRef.current = null;
        }
      }, 45000);

      const filename = buildArUsdzFilename({
        brand: activePhone.brand,
        productName: getShortModelLabel(activePhone, false),
        colorName: selectedPreviewSwatch?.labelEn ?? activeSelection?.activeColorName,
      });

      const link = document.createElement('a');
      if (triggerIosQuickLook) {
        link.setAttribute('rel', 'ar');
        link.href = buildIosQuickLookHref(objectUrl);
        link.download = filename;
        const img = document.createElement('img');
        img.src =
          'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
        img.alt = '';
        img.style.width = '1px';
        img.style.height = '1px';
        link.appendChild(img);
      } else {
        link.href = objectUrl;
        link.download = filename;
      }
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showTimedArNotice(
        triggerIosQuickLook
          ? isRtl
            ? 'تم تشغيل AR Quick Look للآيفون (.usdz).'
            : `Launched Quick Look scene (${filename}).`
          : isRtl
          ? `تم حفظ مجسم AR بصيغة USDZ (${filename}).`
          : `Saved Apple AR Quick Look file (${filename}).`
      );
    } catch {
      showTimedArNotice(
        isRtl
          ? 'تعذر تصدير ملف USDZ في هذا المتصفح — استمر باستخدام المعاينة المباشرة.'
          : 'USDZ export unavailable here — live in-stage AR projection remains active.'
      );
    } finally {
      setExportingUsdz(false);
    }
  };

  const handleLaunchArQuickLook = () => {
    if (arActive) {
      setArActive(false);
      setArNotice(null);
      return;
    }

    setArActive(true);
    const platform = detectArQuickLookPlatform({
      supportsRelAr: supportsIosRelArDom(),
    });

    if (platform === 'ios-quicklook') {
      void exportCurrentUsdz(true);
      return;
    }

    if (platform === 'android-scene-viewer' && activePhone) {
      const intentUrl = buildAndroidSceneViewerIntentUrl({
        modelUrl: resolvePhoneModel3dUrl(activePhone),
        title: getShortModelLabel(activePhone, false),
        fallbackUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      });
      if (intentUrl) {
        const link = document.createElement('a');
        link.href = intentUrl;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showTimedArNotice(
          isRtl
            ? 'جاري فتح Android AR Scene Viewer مع تفعيل العرض التفاعلي...'
            : 'Opening Android Scene Viewer with in-stage AR fallback...'
        );
        return;
      }
    }

    showTimedArNotice(
      isRtl
        ? 'تم تفعيل إسقاط AR بمقياس 1:1 — يمكنك حفظ ملف USDZ لأجهزة iOS أو التقاط صورة AR.'
        : '1:1 AR spatial projection active — save .USDZ for iPhone Quick Look or capture an AR snapshot.'
    );
  };

  const handleCaptureArSnapshot = () => {
    if (!activePhone) return;
    const fgCanvas = canvasApiRef.current?.captureFrameCanvas() ?? null;
    const result = composeArSnapshot({
      foregroundCanvas: fgCanvas,
      backdropStyle: arCameraStatus === 'live' ? 'camera' : 'ar-grid',
      videoEl: arVideoRef.current,
      productName: getShortModelLabel(activePhone, false),
      brand: activePhone.brand,
      colorName: selectedPreviewSwatch?.labelEn ?? activeSelection?.activeColorName,
      storageLabel: activeSelection?.storageLabel,
      accentHex: stageFinishPreset.accentHex,
      lang,
      storeName: 'ON ALAA STORE',
    });

    if (result && triggerSnapshotDownload(result.dataUrl, result.filename)) {
      showTimedArNotice(
        isRtl
          ? `تم حفظ لقطة AR (${result.filename})`
          : `Saved AR snapshot (${result.filename})`
      );
    }
  };

  return (
    <section
      id="studio-hero"
      aria-labelledby="studio-hero-heading"
      className="relative overflow-hidden bg-[#F8FAFC] dark:bg-[#050811] text-[#0F172A] dark:text-[#F8FAFC] border-b border-[#E2E8F0] dark:border-[#1E293B]"
    >
      {/* Subtle architectural blueprint backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.04] dark:opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-10 sm:pt-10 sm:pb-14 lg:pt-12 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left Column: Live Synced Mobile Phone Headline, Key Specs, Swatches, Storage & Order CTA */}
          <div className="lg:col-span-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#007AFF] dark:text-[#38BDF8] font-semibold">
                {deviceKind === 'macbook'
                  ? isRtl
                    ? `أجهزة ماك بوك · توصيل لكل لبنان (${mobilePhones.length})`
                    : `MacBooks Studio · Lebanon Express (${mobilePhones.length})`
                  : isRtl
                  ? `الهواتف الرائدة · توصيل لكل لبنان (${mobilePhones.length})`
                  : `Flagship Models · Lebanon Express (${mobilePhones.length})`}
              </p>

              {/* Currency Display Switcher (USD / L.L.) */}
              <div
                role="group"
                aria-label={isRtl ? 'العملة' : 'Display Currency'}
                className="inline-flex shrink-0 rounded-lg border border-[#CBD5E1] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-0.5 text-xs font-mono"
              >
                <button
                  type="button"
                  data-testid="currency-toggle-usd"
                  onClick={() => onCurrencyChange('USD')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    currencyMode === 'USD'
                      ? 'bg-[#007AFF] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  USD
                </button>
                <button
                  type="button"
                  data-testid="currency-toggle-lbp"
                  onClick={() => onCurrencyChange('LBP')}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    currencyMode === 'LBP'
                      ? 'bg-[#007AFF] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  L.L.
                </button>
              </div>
            </div>

            {activePhone && activeSelection ? (
              <div ref={specPanelRef} data-testid="hero-active-phone-panel" className="space-y-5">
                {/* Brand + Model Title + Live Pricing */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <span className="font-bold text-[#0F172A] dark:text-white">
                      {activePhone.brand}
                    </span>
                    <span>·</span>
                    <span>{activePhone.subcategory || (isRtl ? 'هواتف ذكية' : 'Mobile Phones')}</span>
                  </div>

                  <h1
                    id="studio-hero-heading"
                    data-testid="hero-phone-title"
                    style={{ fontFamily: 'var(--font-heading)' }}
                    className="text-2xl sm:text-4xl lg:text-[2.5rem] font-bold tracking-[-0.025em] leading-[1.1] text-[#0F172A] dark:text-white [text-wrap:balance]"
                  >
                    {isRtl && activePhone.nameAr ? activePhone.nameAr : activePhone.name}
                  </h1>

                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pt-1">
                    <span
                      dir="ltr"
                      data-testid="hero-active-price"
                      className="font-mono text-2xl sm:text-3xl font-bold text-[#0F172A] dark:text-[#38BDF8] tabular-nums"
                    >
                      {formatShowcasePrice(activeSelection.unitPrice, currencyMode, lbpRate)}
                    </span>

                    {activeSelection.hasDiscount && (
                      <span
                        dir="ltr"
                        className="font-mono text-sm text-slate-400 line-through tabular-nums"
                      >
                        {formatShowcasePrice(
                          activeSelection.originalUnitPrice,
                          currencyMode,
                          lbpRate
                        )}
                      </span>
                    )}

                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {activeSelection.inStock
                        ? isRtl
                          ? `متوفر (${activeSelection.availableStock} قطع) · كفالة ${activePhone.warrantyMonths || 12} شهراً`
                          : `In Stock (${activeSelection.availableStock}) · ${activePhone.warrantyMonths || 12}M Warranty`
                        : isRtl
                        ? 'نفدت الكمية مؤقتاً'
                        : 'Temporarily Out of Stock'}
                    </span>
                  </div>
                </div>

                {/* Bulleted Key Hardware Specs (Display, Camera, Battery, Storage) */}
                <ul
                  data-testid="hero-phone-specs"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]"
                >
                  {bulletSpecs.map((spec) => {
                    const SpecIcon = specIconMap[spec.key] || Cpu;
                    return (
                      <li
                        key={spec.key}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/80 dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-[#1E293B]"
                      >
                        <SpecIcon className="w-4 h-4 mt-0.5 shrink-0 text-[#007AFF] dark:text-[#38BDF8]" />
                        <div className="min-w-0">
                          <p className="text-[10.5px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {isRtl ? spec.labelAr : spec.labelEn}
                          </p>
                          <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100 leading-snug line-clamp-2">
                            {spec.value}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Interactive Finish Swatches & Storage Pills */}
                <div className="space-y-3 pt-1">
                  {activeSelection.colorOptions.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {isRtl ? 'اللون والتشطيب' : 'Finish'}
                        </span>
                        <span
                          data-testid="hero-selected-color-label"
                          className="font-semibold text-[#0F172A] dark:text-white"
                        >
                          {isRtl
                            ? activeSelection.finishVisual.labelAr
                            : activeSelection.activeColorName}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {activeSelection.colorOptions.map((opt) => {
                          const visual =
                            deviceKind === 'macbook'
                              ? resolveMacbookFinishVisual(opt.name, opt.hex)
                              : resolvePhoneFinishVisual(opt.name, opt.hex);
                          const selected =
                            opt.name.toLowerCase() ===
                            activeSelection.activeColorName.toLowerCase();
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`hero-color-swatch-${opt.id}`}
                              aria-label={isRtl ? visual.labelAr : opt.name}
                              aria-pressed={selected}
                              onClick={() => {
                                setPreviewFinishSwatchId(null);
                                onSelectColor(opt.name);
                              }}
                              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                                selected
                                  ? 'bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-[#0F172A] dark:border-white font-semibold'
                                  : 'bg-white dark:bg-[#0B1120] border-[#CBD5E1] dark:border-[#1E293B] text-slate-700 dark:text-slate-300 hover:border-[#007AFF]'
                              }`}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                                style={{ backgroundColor: visual.bodyHex }}
                              />
                              <span>{isRtl ? visual.labelAr : opt.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeSelection.capacityVariants.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {deviceKind === 'macbook'
                          ? isRtl
                            ? 'تكوين التخزين SSD'
                            : 'SSD Storage Configuration'
                          : isRtl
                          ? 'السعة التخزينية'
                          : 'Storage Configuration'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeSelection.capacityVariants.map((variant) => {
                          const isSelected = activeSelection.activeVariant?.id === variant.id;
                          return (
                            <button
                              key={variant.id}
                              type="button"
                              data-testid={`hero-variant-${variant.id}`}
                              aria-pressed={isSelected}
                              onClick={() => onSelectVariant(variant.id)}
                              className={`px-3 py-1.5 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                isSelected
                                  ? 'bg-[#007AFF] border-[#007AFF] text-white'
                                  : 'bg-white dark:bg-[#0B1120] border-[#CBD5E1] dark:border-[#1E293B] text-slate-700 dark:text-slate-300 hover:border-[#007AFF]'
                              }`}
                            >
                              {variant.name} ·{' '}
                              {formatShowcasePrice(variant.price, currencyMode, lbpRate)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Primary Order Now CTA + Secondary Inspect/Details Actions */}
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={!activeSelection.inStock}
                      data-testid="hero-order-now-cta"
                      onClick={handlePrimaryOrderClick}
                      className={`inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm shadow-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap ${
                        orderAddedFlash
                          ? 'bg-emerald-600 text-white shadow-emerald-600/25'
                          : 'bg-[#007AFF] hover:bg-[#0062D1] text-white shadow-[#007AFF]/25'
                      }`}
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>
                        {!activeSelection.inStock
                          ? isRtl
                            ? 'نفدت الكمية'
                            : 'Sold Out'
                          : orderAddedFlash
                          ? isRtl
                            ? 'تمت الإضافة للسلة'
                            : 'Added to Cart'
                          : isRtl
                          ? 'اطلب الآن · أضف للسلة'
                          : 'Order Now / Add to Cart'}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="hero-inspect-cta"
                      onClick={onInspectCameraAndFrame}
                      className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-[#0F172A] dark:text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Layers className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" />
                      <span>
                        {deviceKind === 'macbook'
                          ? isRtl
                            ? 'استعراض المعالج والشاشة'
                            : 'Inspect Architecture'
                          : isRtl
                          ? 'فحص الكاميرا والإطار'
                          : 'Inspect Optics'}
                      </span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {isRtl
                        ? 'الدفع عند الاستلام USD / L.L. أو Whish Money'
                        : 'COD (USD / L.L.) & Whish Money · 24–48h Lebanon Delivery'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPhoneDetail(activePhone.id, activeSelection.activeVariant?.id)
                      }
                      className="inline-flex items-center gap-1 font-semibold text-[#007AFF] dark:text-[#38BDF8] hover:underline cursor-pointer"
                    >
                      <span>{isRtl ? 'المواصفات الكاملة' : 'Full Specs'}</span>
                      <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] space-y-3">
                <h1 id="studio-hero-heading" className="text-2xl font-bold">
                  ON ALAA STORE
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'جاري مزامنة قائمة الهواتف الذكية المتوفرة...'
                    : 'Loading available Mobile Phones catalog...'}
                </p>
                <button
                  type="button"
                  onClick={onExploreLineup}
                  className="px-4 py-2 rounded-lg bg-[#007AFF] text-white text-xs font-semibold cursor-pointer"
                >
                  {isRtl ? 'تصفح المتجر' : 'Browse Catalog'}
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Interactive 3D Phone Stage & Dynamic Mobile Phones Selector Dock */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-[#060A13] border border-[#1E293B]">
              {arActive && (
                <>
                  <video
                    ref={arVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`pointer-events-none absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                      arCameraStatus === 'live' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {arCameraStatus !== 'live' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.18) 0%, rgba(13,23,43,0.72) 52%, rgba(5,8,17,0.96) 100%)',
                      }}
                    >
                      <div
                        className="absolute inset-x-0 bottom-0 h-[44%] opacity-35"
                        style={{
                          backgroundImage:
                            'linear-gradient(to right, rgba(56,189,248,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.28) 1px, transparent 1px)',
                          backgroundSize: '36px 26px',
                          transform: 'perspective(380px) rotateX(58deg)',
                          transformOrigin: 'bottom center',
                        }}
                      />
                    </div>
                  )}

                  {/* Calibrated AR spatial placement reticle */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex justify-center"
                  >
                    <div className="w-40 h-10 rounded-full border border-dashed border-[#38BDF8]/70 bg-[#38BDF8]/5 flex items-center justify-center">
                      <div className="w-16 h-4 rounded-full border border-white/40" />
                    </div>
                  </div>
                </>
              )}

              <ProductStudioCanvas
                apiRef={canvasApiRef}
                modelKey={modelKey}
                finishPreset={stageFinishPreset}
                lightingPreset={activeLightingPreset}
                targetPose={heroPose}
                phoneSpec={
                  activePhone && activeSelection
                    ? {
                        id: activePhone.id,
                        brand: activePhone.brand,
                        title: getShortModelLabel(activePhone, false),
                        deviceKind,
                        storageLabel: activeSelection.storageLabel,
                        productImageUrl: activeSelection.activeColorImage,
                        model3dUrl: resolvePhoneModel3dUrl(activePhone),
                        cameraStyle: activeSelection.cameraStyle,
                        backHex: stageBackHex,
                      }
                    : undefined
                }
                interactive
                transparentStage={arActive}
                autoRotate={autoRotate}
                autoRotateSpeed={autoRotateSpeed}
                isRtl={isRtl}
                productLabel={activePhone?.name || '3D Interactive Hardware Studio'}
                className="!rounded-none !border-0"
                heightClassName="h-[320px] sm:h-[430px] lg:h-[490px]"
              />

              <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="showcase-exploded-view-btn"
                  aria-pressed={isExplodedView}
                  onClick={handleToggleExplodedView}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer border shadow-lg ${
                    isExplodedView
                      ? 'bg-[#007AFF] border-[#007AFF] text-white shadow-[#007AFF]/25'
                      : 'bg-[#0B1120]/95 border-white/15 hover:border-[#38BDF8] text-slate-200 hover:text-white'
                  }`}
                >
                  <Layers
                    className={`w-3.5 h-3.5 ${isExplodedView ? 'text-white' : 'text-[#38BDF8]'}`}
                  />
                  <span>{isRtl ? 'عرض تفكيكي' : 'Exploded View'}</span>
                </button>

                <button
                  type="button"
                  data-testid="showcase-ar-quicklook-btn"
                  aria-pressed={arActive}
                  onClick={handleLaunchArQuickLook}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer border shadow-lg ${
                    arActive
                      ? 'bg-rose-600 border-rose-500 hover:bg-rose-500 text-white'
                      : 'bg-[#0B1120]/95 border-[#38BDF8]/60 hover:border-[#38BDF8] hover:bg-[#007AFF] text-white'
                  }`}
                >
                  {arActive ? (
                    <>
                      <X className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'إغلاق AR' : 'Exit AR'}</span>
                    </>
                  ) : (
                    <>
                      <Scan className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>{isRtl ? 'معاينة AR السريعة' : 'AR Quick Look'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {arActive && (
              <div
                data-testid="showcase-ar-status-bar"
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B]"
              >
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-200 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                  />
                  <span>
                    {arCameraStatus === 'live'
                      ? isRtl
                        ? 'كاميرا AR مباشرة'
                        : 'Live AR Camera'
                      : isRtl
                      ? 'إسقاط AR 1:1'
                      : 'AR Quick Look · 1:1'}
                  </span>
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="showcase-ar-export-usdz-btn"
                    disabled={exportingUsdz}
                    onClick={() => void exportCurrentUsdz(false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111A2E] border border-[#38BDF8]/50 hover:border-[#38BDF8] text-[#38BDF8] hover:text-white text-[11px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {exportingUsdz
                        ? isRtl
                          ? 'جاري التصدير...'
                          : 'Exporting...'
                        : isRtl
                        ? 'حفظ USDZ'
                        : 'Save .USDZ'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="showcase-ar-snapshot-btn"
                    onClick={handleCaptureArSnapshot}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111A2E] border border-white/15 hover:border-[#38BDF8] text-slate-200 hover:text-white text-[11px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>{isRtl ? 'لقطة AR' : 'Snap AR'}</span>
                  </button>
                </div>
              </div>
            )}

            {isExplodedView && (
              <div
                data-testid="showcase-chassis-breakdown"
                className="px-3.5 py-2.5 rounded-xl bg-[#0B1120] border border-[#1E293B] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <span className="inline-flex items-center gap-1.5 text-[#38BDF8] font-semibold uppercase tracking-wider">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>
                      {deviceKind === 'macbook'
                        ? isRtl
                          ? 'معمارية Apple Silicon والهيكل الموحد'
                          : 'Apple Silicon & CNC Unibody Architecture'
                        : isRtl
                        ? 'مكونات هيكل التيتانيوم الداخلية'
                        : 'Internal Titanium Chassis Architecture'}
                    </span>
                  </span>
                  <span className="text-slate-400 tabular-nums">
                    {Math.round(heroPose.explodeAmount * 100)}% {isRtl ? 'مفكك' : 'Separated'}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5">
                  {internalArchitectureParts.map((part) => (
                    <span
                      key={part.id}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#111A2E] border border-[#1E293B] text-[10px] sm:text-[11px] font-mono text-slate-200 truncate"
                    >
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-sm shrink-0 border border-white/25"
                        style={{ backgroundColor: part.swatchHex }}
                      />
                      <span className="truncate">{isRtl ? part.labelAr : part.labelEn}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {arNotice && (
              <div
                data-testid="showcase-ar-notice"
                className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#0B1120] border border-[#1E293B] text-xs font-mono text-slate-300"
              >
                <span>{arNotice}</span>
                <button
                  type="button"
                  onClick={() => setArNotice(null)}
                  aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss notice'}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Sleek Model Switcher Carousel & Studio Controls Dock */}
            <div className="rounded-2xl bg-[#0B1120] border border-[#1E293B] text-slate-200 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1E293B]/80">
                <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
                  {deviceKind === 'macbook' ? (
                    <Laptop className="w-3.5 h-3.5 text-[#38BDF8]" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 text-[#38BDF8]" />
                  )}
                  <span>
                    {deviceKind === 'macbook'
                      ? isRtl
                        ? 'اختر جهاز ماك بوك للمعاينة 3D'
                        : 'FLAGSHIP MACBOOKS & SMARTPHONES'
                      : isRtl
                      ? 'اختر موديل للمعاينة 3D'
                      : 'FLAGSHIP SMARTPHONES & MACBOOKS'}
                  </span>
                  <span className="hidden sm:inline text-slate-500">·</span>
                  <span className="hidden sm:inline text-slate-400">
                    {isRtl ? stageFinishPreset.materialNoteAr : stageFinishPreset.materialNoteEn}
                  </span>
                </div>

                <button
                  type="button"
                  aria-expanded={dockExpanded}
                  onClick={() => setDockExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <span>
                    {dockExpanded
                      ? isRtl
                        ? 'طي الشريط'
                        : 'Collapse'
                      : isRtl
                      ? 'الموديلات والأدوات'
                      : 'Models & View'}
                  </span>
                  {dockExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {dockExpanded && (
                <div className="p-3.5 sm:p-4 space-y-3">
                  {/* Dynamic Mobile Phones Carousel / Selector Strip */}
                  <div
                    role="listbox"
                    aria-label={isRtl ? 'موديلات الهواتف الذكية' : 'Mobile Phone Models'}
                    data-testid="hero-phones-switcher"
                    className="flex items-stretch gap-2 overflow-x-auto pb-1 scrollbar-thin"
                  >
                    {mobilePhones.map((phone) => {
                      const active = activePhone?.id === phone.id;
                      const variantCount = Array.isArray(phone.variants)
                        ? phone.variants.filter((v) => !v.id.startsWith('var-color-') && !v.color)
                            .length
                        : 0;
                      const colorCount = Array.isArray(phone.colors) ? phone.colors.length : 0;
                      const subMeta = [
                        variantCount > 0
                          ? isRtl
                            ? `${variantCount} سعات`
                            : `${variantCount} storage`
                          : null,
                        colorCount > 0
                          ? isRtl
                            ? `${colorCount} ألوان`
                            : `${colorCount} finishes`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <button
                          key={phone.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-testid={`hero-phone-btn-${phone.id}`}
                          onClick={() => onSelectPhone(phone.id)}
                          className={`shrink-0 min-w-[155px] sm:min-w-[172px] max-w-[200px] px-3 py-2.5 rounded-xl text-start transition-all cursor-pointer border ${
                            active
                              ? 'bg-[#007AFF] border-[#007AFF] text-white shadow-md shadow-[#007AFF]/20'
                              : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase opacity-80">
                            <span>{phone.brand}</span>
                            <span dir="ltr" className="tabular-nums font-bold">
                              {formatShowcasePrice(phone.price, currencyMode, lbpRate)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs font-bold leading-snug line-clamp-1">
                            {getShortModelLabel(phone, isRtl)}
                          </p>
                          {subMeta && (
                            <p
                              className={`mt-0.5 text-[10px] font-mono truncate ${
                                active ? 'text-blue-100' : 'text-slate-400'
                              }`}
                            >
                              {subMeta}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Studio Finish Swatch Selector (Desert Titanium, Natural Titanium, Black, White) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#1E293B]/70">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 whitespace-nowrap">
                      {isRtl ? 'لون الهيكل' : 'Finish'}
                    </span>
                    <div
                      role="group"
                      aria-label={isRtl ? 'اختيار لون الهيكل ثلاثي الأبعاد' : '3D Finish Swatches'}
                      data-testid="showcase-finish-swatches"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {finishSwatchList.map((swatch) => {
                        const isSelected = activeSwatchId === swatch.id;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            data-testid={`showcase-swatch-${swatch.id}`}
                            aria-pressed={isSelected}
                            onClick={() => handleSelectPreviewerSwatch(swatch)}
                            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer border ${
                              isSelected
                                ? 'bg-[#007AFF] border-[#007AFF] text-white font-bold'
                                : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-full shrink-0 border border-white/40"
                              style={{ backgroundColor: swatch.swatchHex }}
                            />
                            <span>{isRtl ? swatch.labelAr : swatch.labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Studio Lighting Preset Selector (Studio, Neon Cyber, Sunset Glow, Clean White) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#1E293B]/70">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-slate-400 whitespace-nowrap">
                      <Sun className="w-3.5 h-3.5 text-[#38BDF8]" />
                      <span>{isRtl ? 'إضاءة الاستوديو' : 'Lighting'}</span>
                    </span>
                    <div
                      role="group"
                      aria-label={isRtl ? 'إعدادات إضاءة الاستوديو' : 'Studio Lighting Presets'}
                      data-testid="showcase-lighting-presets"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      {SHOWCASE_LIGHTING_PRESETS.map((preset) => {
                        const isSelected = studioLightingMode === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`showcase-lighting-${preset.id}`}
                            aria-pressed={isSelected}
                            onClick={() => setStudioLightingMode(preset.id)}
                            className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer border ${
                              isSelected
                                ? 'bg-[#007AFF] border-[#007AFF] text-white font-bold'
                                : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/40"
                              style={{ backgroundColor: preset.swatchHex }}
                            />
                            <span>{isRtl ? preset.labelAr : preset.labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Camera Presets + Optional Hardware Layer Explode Slider */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#1E293B]/70">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(Object.keys(deviceCameraPresets) as CameraAnglePresetId[]).map((id) => {
                        const preset = deviceCameraPresets[id];
                        const isActive = activeAngleId === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            data-testid={`camera-preset-${id}`}
                            onClick={() => handleAngleSelect(id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-mono whitespace-nowrap transition-colors cursor-pointer border ${
                              isActive
                                ? 'bg-white text-[#0B1120] border-white font-bold'
                                : 'bg-[#111A2E] text-slate-300 border-[#1E293B] hover:border-slate-500'
                            }`}
                          >
                            {isRtl ? preset.labelAr : preset.labelEn}
                          </button>
                        );
                      })}
                    </div>

                    <label className="flex items-center gap-2 text-[11px] font-mono text-slate-300 whitespace-nowrap">
                      <span>{isRtl ? 'تفكيك' : 'Layers'}</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={heroPose.explodeAmount}
                        onChange={(e) => handleExplodeSlider(parseFloat(e.target.value))}
                        aria-label={isRtl ? 'تفكيك طبقات الجهاز' : 'Hardware internal layers'}
                        className="w-20 accent-[#38BDF8] cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Turntable Auto-Rotate Toggle + Rotation Speed Slider */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#1E293B]/70">
                    <button
                      type="button"
                      data-testid="showcase-autorotate-btn"
                      aria-pressed={autoRotate}
                      onClick={() => setAutoRotate((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer border ${
                        autoRotate
                          ? 'bg-[#007AFF] border-[#007AFF] text-white'
                          : 'bg-[#111A2E] border-[#1E293B] text-slate-300 hover:border-slate-500 hover:text-white'
                      }`}
                    >
                      <RotateCw
                        className={`w-3.5 h-3.5 ${autoRotate ? 'text-white' : 'text-[#38BDF8]'}`}
                      />
                      <span>
                        {isRtl
                          ? autoRotate
                            ? 'إيقاف التدوير التلقائي'
                            : 'تدوير تلقائي'
                          : autoRotate
                          ? 'Auto-Rotate On'
                          : 'Auto-Rotate'}
                      </span>
                    </button>

                    <label
                      htmlFor="showcase-autorotate-speed"
                      className="flex items-center gap-2.5 text-[11px] font-mono text-slate-300 whitespace-nowrap"
                    >
                      <span>{isRtl ? 'سرعة الدوران' : 'Speed'}</span>
                      <input
                        id="showcase-autorotate-speed"
                        data-testid="showcase-autorotate-speed-slider"
                        type="range"
                        min={STUDIO_AUTO_ROTATE_MIN_SPEED}
                        max={STUDIO_AUTO_ROTATE_MAX_SPEED}
                        step={STUDIO_AUTO_ROTATE_SPEED_STEP}
                        value={autoRotateSpeed}
                        onChange={(e) =>
                          setAutoRotateSpeed(clampAutoRotateSpeed(parseFloat(e.target.value)))
                        }
                        aria-label={isRtl ? 'سرعة الدوران التلقائي' : 'Auto-rotate speed'}
                        className="w-24 sm:w-28 accent-[#38BDF8] cursor-pointer"
                      />
                      <span
                        dir="ltr"
                        data-testid="showcase-autorotate-speed-value"
                        className={`min-w-[4ch] text-end tabular-nums font-bold ${
                          autoRotate ? 'text-[#38BDF8]' : 'text-slate-400'
                        }`}
                      >
                        {formatAutoRotateSpeed(autoRotateSpeed)}
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
