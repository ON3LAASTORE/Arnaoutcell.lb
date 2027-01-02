import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Layers,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  ShoppingCart,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Contrast,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { ProductStudioCanvas, type ProductStudioCanvasApi, type StudioCameraPose } from './three/ProductStudioCanvas';
import {
  buildPhoneFinishPreset,
  resolvePhoneCameraStyle,
  resolvePhoneFinishVisual,
  resolvePhoneModel3dUrl,
} from '../utils/mobilePhoneShowcase';
import { getProductColorOptions, resolveColorShowcaseImage } from '../utils/colorVariantHelpers';
import { resolveDefaultCartSelection } from '../utils/checkoutHelpers';
import { convertUsdToLbp, formatLbpNumber } from '../utils/currencyRateHelpers';
import {
  DEFAULT_STUDIO_MATERIAL_FINISH_MODE,
  getStudioLightingPreset,
  getStudioMaterialFinishPreset,
  type StudioLightingMode,
} from '../utils/smartphone3dPreviewHelpers';
import { MACBOOK_FINISH_SWATCHES } from '../utils/viewer3dStudioHelpers';
import {
  buildArUsdzFilename,
  buildIosQuickLookHref,
  detectArQuickLookPlatform,
  supportsIosRelArDom,
} from '../utils/arQuickLookHelpers';
import { composeArSnapshot, triggerSnapshotDownload } from '../utils/arSnapshotHelpers';
import {
  AR_AMBIENT_DEFAULT,
  AR_AMBIENT_MAX,
  AR_AMBIENT_MIN,
  AR_AMBIENT_STEP,
  AR_DEFAULT_SCALE,
  AR_DESK_BACKDROP_PRESETS,
  AR_LIGHTING_OPTIONS,
  AR_MAX_SCALE,
  AR_MIN_SCALE,
  AR_SHADOW_DEFAULT,
  AR_SHADOW_MAX,
  AR_SHADOW_MIN,
  AR_SHADOW_STEP,
  type ArDeskSurfaceId,
  buildAdjustedArLightingPreset,
  buildArDeskSpecSummary,
  buildArWhatsAppInquiryUrl,
  clampArAmbientIntensity,
  clampArPlacementScale,
  clampArShadowIntensity,
  computeArShadowOverlayStyle,
  formatArPercentReadout,
  formatArScaleBadge,
  getArRoomCopy,
  resolveArCameraDistanceForScale,
  resolveArRoomDeviceKind,
  resolveArRoomModelKey,
  stepArPlacementScale,
} from '../utils/arRoomPreviewHelpers';

interface FinishSwatchItem {
  id: string;
  name: string;
  hex: string;
  imageUrl?: string;
  priceAdjustment?: number;
}

export const ArRoomPreviewModal: React.FC = () => {
  const {
    arPreviewProduct: product,
    setArPreviewProduct,
    categories,
    lang,
    lbpRate,
    addToCart,
    viewProductDetail,
    storeSettings,
    pushToast,
  } = useShop();

  const isRtl = lang === 'ar';
  const copy = useMemo(() => getArRoomCopy(lang), [lang]);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const canvasApiRef = useRef<ProductStudioCanvasApi | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const usdzBlobUrlRef = useRef<string | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  const deviceKind = useMemo(
    () => resolveArRoomDeviceKind(product, categories),
    [product, categories]
  );
  const modelKey = useMemo(
    () => resolveArRoomModelKey(product, categories),
    [product, categories]
  );
  const isLaptop = deviceKind === 'macbook';

  const swatchOptions: FinishSwatchItem[] = useMemo(() => {
    if (!product) return [];
    const catalogColors = getProductColorOptions(product);
    if (catalogColors.length > 0) {
      return catalogColors.slice(0, 6).map((opt) => ({
        id: opt.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: opt.name,
        hex: opt.hex || resolvePhoneFinishVisual(opt.name).bodyHex,
        imageUrl: opt.imageUrl,
        priceAdjustment: opt.priceAdjustment,
      }));
    }
    if (isLaptop) {
      return MACBOOK_FINISH_SWATCHES.slice(0, 4).map((sw) => ({
        id: sw.id,
        name: sw.colorName,
        hex: sw.swatchHex,
      }));
    }
    return [
      { id: 'natural-titanium', name: 'Natural Titanium', hex: '#8E949E' },
      { id: 'desert-titanium', name: 'Desert Titanium', hex: '#B99A7B' },
      { id: 'black-titanium', name: 'Black Titanium', hex: '#1E232C' },
      { id: 'white-titanium', name: 'White Titanium', hex: '#E2E7EE' },
    ];
  }, [product, isLaptop]);

  const [selectedColorName, setSelectedColorName] = useState<string>('');
  const [surfaceMode, setSurfaceMode] = useState<ArDeskSurfaceId>('walnut-desk');
  const [lightingMode, setLightingMode] = useState<StudioLightingMode>('daylight');
  const [ambientIntensity, setAmbientIntensity] = useState<number>(AR_AMBIENT_DEFAULT);
  const [shadowIntensity, setShadowIntensity] = useState<number>(AR_SHADOW_DEFAULT);
  const [deskScale, setDeskScale] = useState<number>(AR_DEFAULT_SCALE);
  const [isAutoSpinning, setIsAutoSpinning] = useState<boolean>(false);
  const [poseRevision, setPoseRevision] = useState<number>(0);
  const [isControlsExpanded, setIsControlsExpanded] = useState<boolean>(true);
  const [cameraState, setCameraState] = useState<'idle' | 'loading' | 'active' | 'error'>('idle');
  const [cameraMessage, setCameraMessage] = useState<string | null>(null);
  const [snapshotState, setSnapshotState] = useState<{
    dataUrl: string;
    filename: string;
    usedLiveCamera: boolean;
  } | null>(null);
  const [isExportingUsdz, setIsExportingUsdz] = useState<boolean>(false);
  const [arStatusNotice, setArStatusNotice] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<boolean>(false);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during teardown
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // Reset modal state cleanly whenever a different product opens
  useEffect(() => {
    if (!product) {
      stopCameraStream();
      setCameraState('idle');
      setCameraMessage(null);
      setSnapshotState(null);
      setArStatusNotice(null);
      return;
    }
    const defaults = resolveDefaultCartSelection(product);
    setSelectedColorName(
      defaults.selectedColor || swatchOptions[0]?.name || (isLaptop ? 'Space Black' : 'Natural Titanium')
    );
    setSurfaceMode('walnut-desk');
    setLightingMode('daylight');
    setAmbientIntensity(AR_AMBIENT_DEFAULT);
    setShadowIntensity(AR_SHADOW_DEFAULT);
    setDeskScale(AR_DEFAULT_SCALE);
    setIsAutoSpinning(false);
    setPoseRevision((p) => p + 1);
    setIsControlsExpanded(true);
    setCameraMessage(null);
    setSnapshotState(null);
    setArStatusNotice(null);
    setJustAdded(false);
  }, [product?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus close button, bind Escape, and lock body scroll while open
  useEffect(() => {
    if (!product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setArPreviewProduct(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      stopCameraStream();
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
        addedTimerRef.current = null;
      }
      if (usdzBlobUrlRef.current) {
        URL.revokeObjectURL(usdzBlobUrlRef.current);
        usdzBlobUrlRef.current = null;
      }
    };
  }, [product, setArPreviewProduct, stopCameraStream]);

  // Manage live rear camera stream when user activates Camera mode
  useEffect(() => {
    if (!product) return;
    if (surfaceMode !== 'camera') {
      stopCameraStream();
      setCameraState('idle');
      return;
    }

    let cancelled = false;

    const startCamera = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (!cancelled) {
          setCameraState('error');
          setCameraMessage(copy.cameraFallbackNotice);
          setSurfaceMode('walnut-desk');
        }
        return;
      }

      setCameraState('loading');
      setCameraMessage(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraState('active');
      } catch (err) {
        if (cancelled) return;
        const isDenied =
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        setCameraState('error');
        setCameraMessage(isDenied ? copy.cameraDeniedNotice : copy.cameraFallbackNotice);
        setSurfaceMode('walnut-desk');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
    };
  }, [product, surfaceMode, stopCameraStream, copy.cameraDeniedNotice, copy.cameraFallbackNotice]);

  const activeSwatch = useMemo(
    () =>
      swatchOptions.find(
        (sw) => sw.name.toLowerCase() === selectedColorName.toLowerCase()
      ) || swatchOptions[0],
    [swatchOptions, selectedColorName]
  );

  const finishVisual = useMemo(() => {
    const matchedMacSwatch = isLaptop
      ? MACBOOK_FINISH_SWATCHES.find(
          (sw) => sw.colorName.toLowerCase() === (activeSwatch?.name || '').toLowerCase()
        )
      : undefined;
    if (matchedMacSwatch) return matchedMacSwatch.visual;
    return resolvePhoneFinishVisual(activeSwatch?.name || 'Natural Titanium', activeSwatch?.hex);
  }, [isLaptop, activeSwatch?.name, activeSwatch?.hex]);

  const finishPreset = useMemo(() => buildPhoneFinishPreset(finishVisual), [finishVisual]);
  const baseLightingPreset = useMemo(() => getStudioLightingPreset(lightingMode), [lightingMode]);
  const lightingPreset = useMemo(
    () =>
      buildAdjustedArLightingPreset(
        baseLightingPreset,
        ambientIntensity,
        shadowIntensity
      ),
    [baseLightingPreset, ambientIntensity, shadowIntensity]
  );
  const shadowOverlay = useMemo(
    () =>
      computeArShadowOverlayStyle({
        shadowIntensity,
        ambientIntensity,
        deviceKind,
        deskScale,
      }),
    [shadowIntensity, ambientIntensity, deviceKind, deskScale]
  );
  const isLightingAdjusted =
    Math.abs(ambientIntensity - AR_AMBIENT_DEFAULT) > 0.005 ||
    Math.abs(shadowIntensity - AR_SHADOW_DEFAULT) > 0.005;
  const materialPreset = useMemo(
    () => getStudioMaterialFinishPreset(DEFAULT_STUDIO_MATERIAL_FINISH_MODE),
    []
  );

  const deskSpec = useMemo(() => {
    if (!product) return null;
    return buildArDeskSpecSummary(product, deviceKind, lang);
  }, [product, deviceKind, lang]);

  const phoneSpec = useMemo(() => {
    if (!product) return undefined;
    return {
      id: product.id,
      brand: product.brand,
      title: isRtl ? product.nameAr || product.name : product.name,
      deviceKind,
      storageLabel: product.variants?.[0]?.name,
      cameraStyle: resolvePhoneCameraStyle(product),
      model3dUrl: resolvePhoneModel3dUrl(product),
      productImageUrl:
        activeSwatch?.imageUrl ||
        resolveColorShowcaseImage(product, activeSwatch?.name || '') ||
        product.images?.[0],
      backHex: finishVisual.backHex,
    };
  }, [product, isRtl, deviceKind, activeSwatch?.imageUrl, activeSwatch?.name, finishVisual.backHex]);

  const targetPose: StudioCameraPose = useMemo(
    () => ({
      azimuth: isLaptop ? -0.52 : -0.46,
      elevation: isLaptop ? 0.34 : 0.24,
      distance: resolveArCameraDistanceForScale(deviceKind, deskScale),
      explodeAmount: 0,
    }),
    [isLaptop, deviceKind, deskScale]
  );

  const handleScaleChange = (nextScale: number) => {
    setDeskScale(clampArPlacementScale(nextScale));
    setPoseRevision((p) => p + 1);
  };

  const handleScaleStep = (direction: 'up' | 'down' | 'reset') => {
    setDeskScale((prev) => stepArPlacementScale(prev, direction));
    setPoseRevision((p) => p + 1);
  };

  const handleCaptureSnapshot = () => {
    if (!product) return;
    const fgCanvas = canvasApiRef.current?.captureFrameCanvas() ?? null;
    const displayTitle = isRtl ? product.nameAr || product.name : product.name;
    const surfacePreset = AR_DESK_BACKDROP_PRESETS.find((p) => p.id === surfaceMode);

    const result = composeArSnapshot({
      foregroundCanvas: fgCanvas,
      backdropStyle: surfaceMode === 'camera' && cameraState === 'active' ? 'camera' : 'ar-grid',
      videoEl: videoRef.current,
      productName: displayTitle,
      brand: product.brand,
      colorName: activeSwatch?.name,
      storageLabel: product.variants?.[0]?.name,
      presetId: `${deviceKind}-${surfaceMode}`,
      presetLabel: isRtl ? surfacePreset?.labelAr : surfacePreset?.labelEn,
      accentHex: surfacePreset?.gridAccentHex || '#38BDF8',
      lang,
      storeName: storeSettings.storeName || 'ON ALAA STORE',
    });

    if (!result) {
      setArStatusNotice(copy.nativeArUnavailable);
      return;
    }

    setSnapshotState({
      dataUrl: result.dataUrl,
      filename: result.filename,
      usedLiveCamera: result.usedLiveCamera,
    });
    setArStatusNotice(copy.snapshotReady);
    pushToast({
      kind: 'cart',
      tone: 'success',
      title: copy.snapshotReady,
      description: result.filename,
    });
  };

  const handleOpenNativeAr = async () => {
    if (!product || isExportingUsdz) return;
    setIsExportingUsdz(true);
    setArStatusNotice(copy.nativeArExporting);

    try {
      const blob = await canvasApiRef.current?.exportUsdzBlob?.();
      if (!blob) {
        setArStatusNotice(copy.nativeArUnavailable);
        return;
      }

      if (usdzBlobUrlRef.current) {
        URL.revokeObjectURL(usdzBlobUrlRef.current);
      }
      const blobUrl = URL.createObjectURL(blob);
      usdzBlobUrlRef.current = blobUrl;

      const filename = buildArUsdzFilename({
        brand: product.brand,
        productName: product.name,
        colorName: activeSwatch?.name,
      });

      const platform = detectArQuickLookPlatform({
        supportsRelAr: supportsIosRelArDom(),
      });

      const link = document.createElement('a');
      if (platform === 'ios-quicklook') {
        link.rel = 'ar';
        link.href = buildIosQuickLookHref(blobUrl);
        link.setAttribute('download', filename);
        const img = document.createElement('img');
        img.alt = product.name;
        img.style.display = 'none';
        link.appendChild(img);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setArStatusNotice(copy.nativeArReadyIos);
      } else {
        link.href = blobUrl;
        link.download = filename;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setArStatusNotice(copy.nativeArDownloaded);
      }
    } catch {
      setArStatusNotice(copy.nativeArUnavailable);
    } finally {
      setIsExportingUsdz(false);
    }
  };

  const handleAddToCart = () => {
    if (!product || product.stock <= 0) return;
    const defaults = resolveDefaultCartSelection(product);
    const chosenVariant =
      product.variants?.find(
        (v) => v.color?.toLowerCase() === (activeSwatch?.name || '').toLowerCase()
      ) || defaults.selectedVariant;
    const colorImage =
      activeSwatch?.imageUrl ||
      resolveColorShowcaseImage(product, activeSwatch?.name || '') ||
      defaults.selectedColorImage;

    addToCart(
      product,
      1,
      activeSwatch?.name || defaults.selectedColor,
      chosenVariant,
      colorImage,
      activeSwatch?.priceAdjustment ?? defaults.colorPriceAdjustment,
      false
    );
    setJustAdded(true);
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => setJustAdded(false), 1600);
  };

  if (!product) return null;

  const displayTitle = isRtl ? product.nameAr || product.name : product.name;
  const defaults = resolveDefaultCartSelection(product);
  const unitPrice = Math.max(
    0,
    (defaults.selectedVariant?.price ?? product.price) +
      (activeSwatch?.priceAdjustment ?? defaults.colorPriceAdjustment ?? 0)
  );
  const lbpFormatted = `${formatLbpNumber(convertUsdToLbp(unitPrice, lbpRate))} ${
    isRtl ? 'ل.ل' : 'LBP'
  }`;
  const isOutOfStock = product.stock <= 0;

  const whatsappUrl = buildArWhatsAppInquiryUrl({
    productName: displayTitle,
    colorName: activeSwatch?.name,
    unitPrice,
    deviceKind,
    lang,
    whatsappNumber: storeSettings.whatsapp,
    storeName: storeSettings.storeName,
  });

  const activeSurfacePreset =
    AR_DESK_BACKDROP_PRESETS.find((p) => p.id === surfaceMode) ||
    AR_DESK_BACKDROP_PRESETS[1];

  // Rich non-blurred CSS desk backdrop surfaces
  const deskBackdropStyle: React.CSSProperties =
    surfaceMode === 'walnut-desk'
      ? {
          background:
            'radial-gradient(ellipse 85% 58% at 50% 42%, rgba(251,191,36,0.16) 0%, rgba(120,76,42,0.22) 38%, rgba(24,16,12,0.96) 78%), linear-gradient(180deg, #1E1713 0%, #3A2518 54%, #261810 74%, #160F0B 100%)',
        }
      : {
          background:
            'radial-gradient(ellipse 80% 54% at 50% 44%, rgba(56,189,248,0.16) 0%, rgba(15,23,42,0.52) 48%, rgba(6,11,22,0.98) 82%), linear-gradient(180deg, #090F1D 0%, #131C2E 58%, #0B1220 100%)',
        };

  return (
    <AnimatePresence>
      <div
        data-testid="ar-room-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${copy.modalKicker} — ${displayTitle}`}
        className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
      >
        {/* Outer dim overlay (kept outside the WebGL canvas box) */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setArPreviewProduct(null)}
          className="fixed inset-0 bg-[#050814]/80"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-5xl max-h-[94vh] flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-[#0B1120] border border-[#DCE5F0] dark:border-slate-800 shadow-2xl my-auto"
        >
          {/* Compact Top Modal Bar */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#0B1120] shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold text-[#007AFF] dark:text-[#38BDF8]">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.modalKicker}</span>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-[#64748B] dark:text-slate-400 truncate">
                  {product.brand}
                </span>
              </div>
              <h2 className="text-sm sm:text-lg font-bold text-[#0F172A] dark:text-white truncate mt-0.5">
                {displayTitle}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {deskSpec && (
                <div
                  data-testid="ar-modal-footprint-badge"
                  className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F1F5F9] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 text-[11px] font-semibold text-[#334155] dark:text-slate-200 tabular-nums"
                >
                  <Ruler className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                  <span>{deskSpec.widthCm.toFixed(1)} × {deskSpec.depthCm.toFixed(1)} cm</span>
                </div>
              )}

              <button
                ref={closeBtnRef}
                type="button"
                data-testid="ar-modal-close-btn"
                onClick={() => setArPreviewProduct(null)}
                aria-label={copy.closeAria}
                className="w-9 h-9 rounded-full bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF] text-[#0F172A] dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* AR Desk Viewport */}
          <div className="relative w-full h-[250px] sm:h-[420px] bg-[#0B1120] overflow-hidden shrink-0">
            {/* Live Camera Feed (when Camera mode active) */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              style={{ filter: `brightness(${shadowOverlay.backdropBrightness})` }}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                surfaceMode === 'camera' && cameraState === 'active'
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            />

            {/* Calibrated Studio Desk Surface (zero backdrop-blur over WebGL) */}
            {surfaceMode !== 'camera' && (
              <div
                aria-hidden="true"
                className="absolute inset-0 transition-[filter] duration-150"
                style={{
                  ...deskBackdropStyle,
                  filter: `brightness(${shadowOverlay.backdropBrightness})`,
                }}
              >
                {/* Perspective desk plane with 10 cm calibration grid */}
                <div
                  className="absolute inset-x-[-20%] bottom-[-18%] h-[68%]"
                  style={{
                    transform: 'perspective(760px) rotateX(62deg)',
                    transformOrigin: 'center top',
                    backgroundImage: `linear-gradient(${
                      surfaceMode === 'walnut-desk'
                        ? 'rgba(251,191,36,0.2)'
                        : 'rgba(56,189,248,0.2)'
                    } 1px, transparent 1px), linear-gradient(90deg, ${
                      surfaceMode === 'walnut-desk'
                        ? 'rgba(251,191,36,0.2)'
                        : 'rgba(56,189,248,0.2)'
                    } 1px, transparent 1px)`,
                    backgroundSize: '48px 48px',
                    maskImage:
                      'radial-gradient(ellipse 68% 72% at 50% 42%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0) 82%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 68% 72% at 50% 42%, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0) 82%)',
                  }}
                />
              </div>
            )}

            {/* Dynamic Grounded Desk Contact Shadow (active on Camera, Wood, and Slate surfaces) */}
            <div
              aria-hidden="true"
              data-testid="ar-desk-shadow-layer"
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[13%] z-[4] rounded-full transition-opacity duration-150"
              style={{
                width: `${shadowOverlay.widthPercent}%`,
                maxWidth: isLaptop ? '520px' : '280px',
                height: `${shadowOverlay.heightPx}px`,
                opacity: shadowOverlay.opacity,
                transform: `translate(-50%, ${shadowOverlay.offsetYPx}px)`,
                filter: `blur(${shadowOverlay.blurPx}px)`,
                background:
                  'radial-gradient(ellipse at center, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 48%, rgba(0,0,0,0) 78%)',
              }}
            />

            {/* Corner Spatial Reticle Brackets (clean vector lines, no blur) */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-4 z-10">
              <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/45 rounded-tl-md" />
              <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/45 rounded-tr-md" />
              <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/45 rounded-bl-md" />
              <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/45 rounded-br-md" />
            </div>

            {/* Minimal Top Stage Readout Row (non-blurred solid-alpha pills) */}
            <div className="relative z-20 flex items-center justify-between gap-2 px-3 sm:px-4 pt-3 pointer-events-none">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#090F1D]/85 border border-white/15 text-[11px] font-semibold text-white pointer-events-auto">
                <Layers className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span data-testid="ar-modal-surface-label">
                  {surfaceMode === 'camera' && cameraState === 'loading'
                    ? copy.cameraLoading
                    : surfaceMode === 'camera' && cameraState === 'active'
                    ? copy.liveCameraActive
                    : isRtl
                    ? activeSurfacePreset.labelAr
                    : activeSurfacePreset.labelEn}
                </span>
              </div>

              <div className="inline-flex items-center gap-1.5 pointer-events-auto">
                <span
                  data-testid="ar-modal-scale-readout"
                  className="px-2 py-1 rounded-lg bg-[#090F1D]/85 border border-white/15 text-[11px] font-mono font-bold text-[#38BDF8] tabular-nums"
                >
                  {formatArScaleBadge(deskScale)}
                </span>
                <button
                  type="button"
                  data-testid="ar-modal-toggle-controls-btn"
                  onClick={() => setIsControlsExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#090F1D]/85 hover:bg-[#007AFF] border border-white/15 text-[11px] font-semibold text-white transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span className="hidden sm:inline">
                    {isControlsExpanded ? copy.hideControls : copy.showControls}
                  </span>
                  {isControlsExpanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronUp className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>

            {/* Live Transparent Three.js Hardware Canvas */}
            <div className="absolute inset-0 z-[5]">
              <ProductStudioCanvas
                modelKey={modelKey}
                finishPreset={finishPreset}
                targetPose={targetPose}
                phoneSpec={phoneSpec}
                interactive={true}
                isRtl={isRtl}
                productLabel={displayTitle}
                heightClassName="h-full"
                poseRevision={poseRevision}
                apiRef={canvasApiRef}
                transparentStage={true}
                lightingPreset={lightingPreset}
                materialFinish={materialPreset}
                autoRotate={isAutoSpinning}
                autoRotateSpeed={1.0}
                hideStageHud={true}
              />
            </div>

            {/* Subtle inline camera/AR status toast inside bottom corner of viewport */}
            {(cameraMessage || arStatusNotice) && (
              <div
                role="status"
                data-testid="ar-modal-status-banner"
                className="absolute left-3 right-3 sm:left-auto sm:right-4 bottom-3 z-20 sm:max-w-sm px-3 py-2 rounded-xl bg-[#090F1D]/92 border border-sky-400/35 text-[11px] font-medium text-sky-100 flex items-center justify-between gap-2"
              >
                <span className="leading-snug">{arStatusNotice || cameraMessage}</span>
                <button
                  type="button"
                  onClick={() => {
                    setCameraMessage(null);
                    setArStatusNotice(null);
                  }}
                  aria-label="Dismiss notice"
                  className="text-slate-300 hover:text-white shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Snapshot Inline Preview Thumbnail (top-left under surface badge) */}
            {snapshotState && (
              <div
                data-testid="ar-modal-snapshot-preview"
                className="absolute top-12 left-3 rtl:left-auto rtl:right-3 z-20 w-44 rounded-xl overflow-hidden bg-[#090F1D]/92 border border-white/20 shadow-lg p-1.5"
              >
                <img
                  src={snapshotState.dataUrl}
                  alt={copy.snapshotReady}
                  className="w-full h-24 object-cover rounded-lg"
                />
                <div className="flex items-center justify-between gap-1.5 pt-1.5">
                  <button
                    type="button"
                    onClick={() => triggerSnapshotDownload(snapshotState.dataUrl, snapshotState.filename)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-[#007AFF] hover:bg-[#0284C7] text-white text-[10px] font-bold cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>{copy.downloadSnapshot}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSnapshotState(null)}
                    aria-label="Close snapshot preview"
                    className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Grounded drag hint at bottom center when controls collapsed */}
            {!isControlsExpanded && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-lg bg-[#090F1D]/82 border border-white/15 text-[11px] font-medium text-slate-200 pointer-events-none">
                {copy.dragHint}
              </div>
            )}
          </div>

          {/* Collapsible Consolidated Bottom Control Dock + Commerce Bar */}
          {isControlsExpanded && (
            <div className="bg-white dark:bg-[#0B1120] border-t border-[#E2E8F0] dark:border-slate-800 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3">
              {/* Row 1: Surface Selector + Desk Scale Slider + Rotate/Lighting */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Desk Surface Modes */}
                <div className="md:col-span-4 flex items-center gap-1.5 flex-wrap">
                  {AR_DESK_BACKDROP_PRESETS.map((preset) => {
                    const active = surfaceMode === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`ar-surface-btn-${preset.id}`}
                        aria-pressed={active}
                        onClick={() => {
                          setArStatusNotice(null);
                          setCameraMessage(null);
                          setSurfaceMode(preset.id);
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#007AFF] text-white border-[#007AFF]'
                            : 'bg-[#F8FAFC] dark:bg-[#111A2E] text-[#172033] dark:text-slate-200 border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF]'
                        }`}
                      >
                        {preset.id === 'camera' && <Camera className="w-3.5 h-3.5 shrink-0" />}
                        <span>{isRtl ? preset.shortLabelAr : preset.shortLabelEn}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Desk Scale Control */}
                <div className="md:col-span-5 flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800 rounded-xl px-2.5 py-1.5">
                  <button
                    type="button"
                    data-testid="ar-scale-down-btn"
                    onClick={() => handleScaleStep('down')}
                    disabled={deskScale <= AR_MIN_SCALE}
                    aria-label={isRtl ? 'تصغير الحجم' : 'Decrease desk scale'}
                    className="w-6 h-6 rounded-md text-[#334155] dark:text-slate-200 hover:bg-[#E2E8F0] dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#64748B] dark:text-slate-400 shrink-0 hidden sm:inline">
                    {copy.deskScaleLabel}
                  </span>
                  <input
                    type="range"
                    min={AR_MIN_SCALE}
                    max={AR_MAX_SCALE}
                    step={0.05}
                    value={deskScale}
                    data-testid="ar-scale-slider"
                    aria-label={copy.deskScaleLabel}
                    onChange={(e) => handleScaleChange(Number(e.target.value))}
                    className="flex-1 min-w-0 accent-[#007AFF] cursor-pointer h-1.5"
                  />
                  <button
                    type="button"
                    data-testid="ar-scale-up-btn"
                    onClick={() => handleScaleStep('up')}
                    disabled={deskScale >= AR_MAX_SCALE}
                    aria-label={isRtl ? 'تكبير الحجم' : 'Increase desk scale'}
                    className="w-6 h-6 rounded-md text-[#334155] dark:text-slate-200 hover:bg-[#E2E8F0] dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    data-testid="ar-scale-reset-btn"
                    onClick={() => handleScaleStep('reset')}
                    title={isRtl ? 'إعادة إلى 1:1' : 'Reset to 1:1 scale'}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-slate-700 text-[10px] font-mono font-bold text-[#0F172A] dark:text-slate-100 hover:border-[#007AFF] cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>{copy.resetScaleLabel}</span>
                  </button>
                </div>

                {/* Spin Toggle + Lighting */}
                <div className="md:col-span-3 flex items-center md:justify-end gap-1.5 flex-wrap">
                  <button
                    type="button"
                    data-testid="ar-spin-toggle-btn"
                    aria-pressed={isAutoSpinning}
                    onClick={() => setIsAutoSpinning((prev) => !prev)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      isAutoSpinning
                        ? 'bg-[#0F172A] dark:bg-[#007AFF] text-white border-[#0F172A] dark:border-[#007AFF]'
                        : 'bg-[#F8FAFC] dark:bg-[#111A2E] text-[#172033] dark:text-slate-200 border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF]'
                    }`}
                  >
                    {isAutoSpinning ? (
                      <Pause className="w-3 h-3 shrink-0" />
                    ) : (
                      <Play className="w-3 h-3 shrink-0" />
                    )}
                    <span>{isAutoSpinning ? copy.autoRotateOn : copy.autoRotateOff}</span>
                  </button>
                </div>
              </div>

              {/* Row 1b: Ambient Lighting & Desk Shadow Calibration Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-1.5 border-t border-[#F1F5F9] dark:border-slate-800/80">
                <label className="sm:col-span-5 flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800 rounded-xl px-2.5 py-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#475569] dark:text-slate-300 shrink-0">
                    {copy.ambientLightLabel}
                  </span>
                  <input
                    type="range"
                    min={AR_AMBIENT_MIN}
                    max={AR_AMBIENT_MAX}
                    step={AR_AMBIENT_STEP}
                    value={ambientIntensity}
                    data-testid="ar-ambient-slider"
                    aria-label={copy.ambientLightAria}
                    onChange={(e) => setAmbientIntensity(clampArAmbientIntensity(Number(e.target.value)))}
                    className="flex-1 min-w-0 accent-amber-500 cursor-pointer h-1.5"
                  />
                  <span
                    data-testid="ar-ambient-readout"
                    className="text-[10px] font-mono font-bold text-[#0F172A] dark:text-slate-100 tabular-nums w-9 text-end shrink-0"
                  >
                    {formatArPercentReadout(ambientIntensity)}
                  </span>
                </label>

                <label className="sm:col-span-5 flex items-center gap-2 bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800 rounded-xl px-2.5 py-1.5">
                  <Contrast className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8] shrink-0" />
                  <span className="text-[10px] font-bold uppercase tracking-wide text-[#475569] dark:text-slate-300 shrink-0">
                    {copy.shadowLabel}
                  </span>
                  <input
                    type="range"
                    min={AR_SHADOW_MIN}
                    max={AR_SHADOW_MAX}
                    step={AR_SHADOW_STEP}
                    value={shadowIntensity}
                    data-testid="ar-shadow-slider"
                    aria-label={copy.shadowAria}
                    onChange={(e) => setShadowIntensity(clampArShadowIntensity(Number(e.target.value)))}
                    className="flex-1 min-w-0 accent-[#007AFF] cursor-pointer h-1.5"
                  />
                  <span
                    data-testid="ar-shadow-readout"
                    className="text-[10px] font-mono font-bold text-[#0F172A] dark:text-slate-100 tabular-nums w-9 text-end shrink-0"
                  >
                    {formatArPercentReadout(shadowIntensity)}
                  </span>
                </label>

                <div className="sm:col-span-2 flex sm:justify-end">
                  <button
                    type="button"
                    data-testid="ar-lighting-reset-btn"
                    disabled={!isLightingAdjusted}
                    onClick={() => {
                      setAmbientIntensity(AR_AMBIENT_DEFAULT);
                      setShadowIntensity(AR_SHADOW_DEFAULT);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF] disabled:opacity-40 disabled:cursor-default text-[10px] font-bold text-[#0F172A] dark:text-slate-100 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span>{copy.resetLightShadowLabel}</span>
                  </button>
                </div>
              </div>

              {/* Row 2: Color Swatches + Lighting Mood + Capture/Native AR */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pt-2 border-t border-[#F1F5F9] dark:border-slate-800/80">
                <div className="flex flex-wrap items-center gap-3">
                  {/* Finish Swatches */}
                  {swatchOptions.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                        {copy.finishLabel}:
                      </span>
                      <div className="flex items-center gap-1.5">
                        {swatchOptions.map((sw) => {
                          const isSelected = activeSwatch?.id === sw.id;
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.name}
                              aria-label={sw.name}
                              aria-pressed={isSelected}
                              onClick={() => setSelectedColorName(sw.name)}
                              className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                                isSelected
                                  ? 'border-[#007AFF] scale-110 ring-2 ring-[#007AFF]/25'
                                  : 'border-[#CBD5E1] dark:border-slate-600 hover:scale-105'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Lighting Presets */}
                  <div className="flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    {AR_LIGHTING_OPTIONS.map((opt) => {
                      const active = lightingMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setLightingMode(opt.id)}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0F172A] dark:bg-slate-200 text-white dark:text-[#0F172A]'
                              : 'bg-[#F1F5F9] dark:bg-[#111A2E] text-[#475569] dark:text-slate-300 hover:bg-[#E2E8F0] dark:hover:bg-slate-800'
                          }`}
                        >
                          {isRtl ? opt.labelAr : opt.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Native AR (.USDZ) & Snapshot Actions */}
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="ar-snapshot-btn"
                    onClick={handleCaptureSnapshot}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] dark:bg-[#111A2E] hover:border-[#007AFF] border border-[#DCE5F0] dark:border-slate-700 text-[11px] font-bold text-[#0F172A] dark:text-slate-100 transition-colors cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                    <span>{copy.snapshotBtn}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="ar-native-usdz-btn"
                    disabled={isExportingUsdz}
                    onClick={handleOpenNativeAr}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] dark:bg-[#007AFF] hover:bg-[#1E293B] dark:hover:bg-[#0284C7] disabled:opacity-60 text-[11px] font-bold text-white transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{isExportingUsdz ? copy.nativeArExporting : copy.nativeArBtn}</span>
                  </button>
                </div>
              </div>

              {/* Row 3: Price, Desk Fit Note & Lebanon Shopping Actions */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-[#E2E8F0] dark:border-slate-800">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-lg font-extrabold text-[#0F172A] dark:text-white tabular-nums">
                      ${unitPrice.toLocaleString('en-US')}
                    </span>
                    <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400 tabular-nums">
                      {lbpFormatted}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate mt-0.5">
                    {deskSpec ? `${deskSpec.deskFitNote} · ` : ''}
                    {copy.lebanonDeliveryHint}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    data-testid="ar-view-details-btn"
                    onClick={() => {
                      setArPreviewProduct(null);
                      viewProductDetail(product.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF] text-xs font-bold text-[#0F172A] dark:text-slate-100 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{copy.viewDetails}</span>
                  </button>

                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="ar-whatsapp-btn"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.whatsappCta}</span>
                  </a>

                  <button
                    type="button"
                    data-testid="ar-add-to-cart-btn"
                    disabled={isOutOfStock}
                    onClick={handleAddToCart}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      justAdded
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[#007AFF] hover:bg-[#0284C7] text-white'
                    }`}
                  >
                    {justAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{copy.addedToCart}</span>
                      </>
                    ) : (
                      <>
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>{isOutOfStock ? copy.outOfStock : copy.addToCart}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default ArRoomPreviewModal;
