import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Check,
  ChevronRight,
  Layers,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ShoppingBag,
  Sun,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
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
  DEFAULT_STUDIO_LIGHTING_MODE,
  DEFAULT_STUDIO_MATERIAL_FINISH_MODE,
  STUDIO_LIGHTING_PRESETS,
  STUDIO_MATERIAL_FINISH_PRESETS,
  type StudioLightingMode,
  type StudioMaterialFinishMode,
  getStudioLightingPreset,
  getStudioMaterialFinishPreset,
} from '../utils/smartphone3dPreviewHelpers';
import {
  SPIN_ANGLE_WAYPOINTS,
  SPIN_PREVIEW_DEFAULT_DISTANCE,
  SPIN_PREVIEW_MAX_DISTANCE,
  SPIN_PREVIEW_MIN_DISTANCE,
  SPIN_SPEED_OPTIONS,
  azimuthRadiansToDegrees,
  degreesToAzimuthRadians,
  formatSpinDegreeReadout,
  normalizeSpinDegrees,
  resolveSpinCardinalLabel,
  stepSpinDegrees,
  stepSpinZoomDistance,
  type SpinAngleWaypoint,
} from '../utils/spinPreviewModalHelpers';
import { ProductStudioCanvas, type StudioCameraPose } from './three/ProductStudioCanvas';

export const SmartphoneSpinPreviewModal: React.FC = () => {
  const {
    lang,
    spinPreviewProduct,
    setSpinPreviewProduct,
    addToCart,
    viewProductDetail,
    lbpRate,
  } = useShop();

  const isRtl = lang === 'ar';
  const product = spinPreviewProduct;

  const [selectedColor, setSelectedColor] = useState<string>('');
  const [targetDegrees, setTargetDegrees] = useState<number>(45);
  const [liveDegrees, setLiveDegrees] = useState<number>(45);
  const [elevation, setElevation] = useState<number>(0.16);
  const [distance, setDistance] = useState<number>(SPIN_PREVIEW_DEFAULT_DISTANCE);
  const [poseRevision, setPoseRevision] = useState<number>(0);
  const [isAutoSpinning, setIsAutoSpinning] = useState<boolean>(true);
  const [spinSpeedId, setSpinSpeedId] = useState<'slow' | 'standard' | 'fast'>('standard');
  const [lightingMode, setLightingMode] = useState<StudioLightingMode>(DEFAULT_STUDIO_LIGHTING_MODE);
  const [materialMode, setMaterialMode] = useState<StudioMaterialFinishMode>(
    DEFAULT_STUDIO_MATERIAL_FINISH_MODE
  );
  const [isExploded, setIsExploded] = useState<boolean>(false);
  const [justAdded, setJustAdded] = useState<boolean>(false);
  const addedTimerRef = useRef<number | null>(null);

  const colorOptions = useMemo(
    () => (product ? getProductColorOptions(product) : []),
    [product]
  );

  // Initialize defaults cleanly whenever a new flagship phone opens in the modal
  useEffect(() => {
    if (!product) return;
    const defaults = resolveDefaultCartSelection(product);
    const fallbackColor = colorOptions[0]?.name || 'Natural Titanium';
    setSelectedColor(defaults.selectedColor || fallbackColor);
    setTargetDegrees(45);
    setLiveDegrees(45);
    setElevation(0.16);
    setDistance(SPIN_PREVIEW_DEFAULT_DISTANCE);
    setIsAutoSpinning(true);
    setSpinSpeedId('standard');
    setIsExploded(false);
    setJustAdded(false);
    setPoseRevision((prev) => prev + 1);
  }, [product, colorOptions]);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpinPreviewProduct(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [product, setSpinPreviewProduct]);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const activeColorOption = useMemo(() => {
    if (selectedColor) {
      const match = colorOptions.find(
        (opt) => opt.name.trim().toLowerCase() === selectedColor.trim().toLowerCase()
      );
      if (match) return match;
    }
    return colorOptions[0];
  }, [colorOptions, selectedColor]);

  const activeColorName = activeColorOption?.name || selectedColor || 'Natural Titanium';
  const finishVisual = useMemo(
    () => resolvePhoneFinishVisual(activeColorName, activeColorOption?.hex),
    [activeColorName, activeColorOption?.hex]
  );
  const finishPreset = useMemo(() => buildPhoneFinishPreset(finishVisual), [finishVisual]);
  const lightingPreset = useMemo(() => getStudioLightingPreset(lightingMode), [lightingMode]);
  const materialPreset = useMemo(() => getStudioMaterialFinishPreset(materialMode), [materialMode]);
  const activeSpeed = useMemo(
    () => SPIN_SPEED_OPTIONS.find((s) => s.id === spinSpeedId)?.speed ?? 1.15,
    [spinSpeedId]
  );

  const phoneSpec = useMemo(() => {
    if (!product) return undefined;
    return {
      id: product.id,
      brand: product.brand,
      title: isRtl ? product.nameAr || product.name : product.name,
      deviceKind: 'smartphone' as const,
      storageLabel: product.variants?.[0]?.name,
      cameraStyle: resolvePhoneCameraStyle(product),
      model3dUrl: resolvePhoneModel3dUrl(product),
      productImageUrl:
        activeColorOption?.imageUrl ||
        resolveColorShowcaseImage(product, activeColorName) ||
        product.images?.[0],
      backHex: finishVisual.backHex,
    };
  }, [product, isRtl, activeColorOption?.imageUrl, activeColorName, finishVisual.backHex]);

  const targetPose: StudioCameraPose = useMemo(
    () => ({
      azimuth: degreesToAzimuthRadians(targetDegrees),
      elevation,
      distance,
      explodeAmount: isExploded ? 0.78 : 0,
    }),
    [targetDegrees, elevation, distance, isExploded]
  );

  const handleOrbitAzimuthChange = useCallback((azimuthRadians: number) => {
    setLiveDegrees(azimuthRadiansToDegrees(azimuthRadians));
  }, []);

  const handleScrubAngle = (nextDeg: number) => {
    const normalized = normalizeSpinDegrees(nextDeg);
    setIsAutoSpinning(false);
    setTargetDegrees(normalized);
    setLiveDegrees(normalized);
    setPoseRevision((prev) => prev + 1);
  };

  const handleWaypointSelect = (wp: SpinAngleWaypoint) => {
    setIsAutoSpinning(false);
    setTargetDegrees(wp.degrees);
    setLiveDegrees(wp.degrees);
    setElevation(wp.elevation);
    setPoseRevision((prev) => prev + 1);
  };

  const handleStepAngle = (deltaDeg: number) => {
    const baseDeg = isAutoSpinning ? liveDegrees : targetDegrees;
    const nextDeg = stepSpinDegrees(baseDeg, deltaDeg);
    setIsAutoSpinning(false);
    setTargetDegrees(nextDeg);
    setLiveDegrees(nextDeg);
    setPoseRevision((prev) => prev + 1);
  };

  const handleZoomStep = (direction: 'in' | 'out') => {
    setDistance((prev) => stepSpinZoomDistance(prev, direction));
    setPoseRevision((prev) => prev + 1);
  };

  const handleAddToCart = () => {
    if (!product || product.stock <= 0) return;
    const defaults = resolveDefaultCartSelection(product);
    const chosenVariant =
      product.variants?.find(
        (v) => v.color?.toLowerCase() === activeColorName.toLowerCase()
      ) || defaults.selectedVariant;
    const colorImage =
      activeColorOption?.imageUrl ||
      resolveColorShowcaseImage(product, activeColorName) ||
      defaults.selectedColorImage;

    addToCart(
      product,
      1,
      activeColorName,
      chosenVariant,
      colorImage,
      activeColorOption?.priceAdjustment ?? defaults.colorPriceAdjustment,
      false
    );
    setJustAdded(true);
    if (addedTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(addedTimerRef.current);
    }
    addedTimerRef.current = window.setTimeout(() => {
      setJustAdded(false);
    }, 1500);
  };

  if (!product) return null;

  const displayTitle = isRtl ? product.nameAr || product.name : product.name;
  const defaults = resolveDefaultCartSelection(product);
  const unitPrice = Math.max(
    0,
    (defaults.selectedVariant?.price ?? product.price) + (activeColorOption?.priceAdjustment ?? 0)
  );
  const lbpFormatted = `${formatLbpNumber(convertUsdToLbp(unitPrice, lbpRate))} ${isRtl ? 'ل.ل' : 'LBP'}`;
  const degreeBadge = formatSpinDegreeReadout(liveDegrees);
  const cardinalLabel = resolveSpinCardinalLabel(liveDegrees, lang);

  return (
    <AnimatePresence>
      <div
        data-testid="smartphone-spin-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-label={isRtl ? `معاينة دوران 360 درجة — ${displayTitle}` : `360° Interactive Spin Preview — ${displayTitle}`}
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      >
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setSpinPreviewProduct(null)}
          className="fixed inset-0 bg-[#050814]/75 backdrop-blur-xs"
        />

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 8 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0B1120] border border-[#DCE5F0] dark:border-slate-800 shadow-2xl p-4 sm:p-6 lg:p-7 my-auto"
        >
          {/* Header Strip */}
          <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E2E8F0] dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#64748B] dark:text-slate-400">
                <span>{product.brand}</span>
                <span aria-hidden="true">·</span>
                <span>{isRtl ? 'استوديو دوران 360° التفاعلي' : '360° Interactive Turntable'}</span>
              </div>
              <h2 className="text-base sm:text-xl font-bold text-[#0F172A] dark:text-white truncate mt-0.5">
                {displayTitle}
              </h2>
            </div>

            <button
              type="button"
              data-testid="spin-modal-close-btn"
              onClick={() => setSpinPreviewProduct(null)}
              aria-label={isRtl ? 'إغلاق معاينة الدوران 360°' : 'Close 360° preview modal'}
              className="w-9 h-9 rounded-full bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF] text-[#0F172A] dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Interactive 360° WebGL Stage + Turntable Scrubber */}
            <div className="lg:col-span-7 space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-[#060B16] border border-slate-800">
                {/* Ambient Stage Lighting Glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-75"
                  style={{
                    background: `radial-gradient(circle at 50% 54%, ${lightingPreset.stageGlowRgba} 0%, rgba(6,11,22,0) 68%)`,
                  }}
                />

                {/* Top Stage HUD Bar (positioned cleanly above canvas so it never overlaps the 3D device) */}
                <div className="relative z-20 flex items-center justify-between gap-2 px-3 pt-3 pb-1">
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/60 border border-white/15 text-white text-xs font-medium min-w-0">
                    <span
                      data-testid="spin-modal-degree-readout"
                      className="font-mono tabular-nums font-bold text-[#38BDF8] shrink-0"
                    >
                      {degreeBadge}
                    </span>
                    <span aria-hidden="true" className="text-white/40 shrink-0">
                      ·
                    </span>
                    <span data-testid="spin-modal-cardinal-label" className="truncate">
                      {cardinalLabel}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1 rounded-xl bg-black/60 border border-white/15 p-1 shrink-0">
                    <button
                      type="button"
                      data-testid="spin-modal-zoom-out"
                      onClick={() => handleZoomStep('out')}
                      disabled={distance >= SPIN_PREVIEW_MAX_DISTANCE}
                      aria-label={isRtl ? 'تصغير' : 'Zoom out'}
                      className="w-7 h-7 rounded-lg text-white/85 hover:bg-white/15 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="spin-modal-zoom-in"
                      onClick={() => handleZoomStep('in')}
                      disabled={distance <= SPIN_PREVIEW_MIN_DISTANCE}
                      aria-label={isRtl ? 'تكبير' : 'Zoom in'}
                      className="w-7 h-7 rounded-lg text-white/85 hover:bg-white/15 disabled:opacity-40 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live 3D Smartphone Canvas */}
                <ProductStudioCanvas
                  modelKey="titanium-slate"
                  finishPreset={finishPreset}
                  targetPose={targetPose}
                  phoneSpec={phoneSpec}
                  interactive={true}
                  isRtl={isRtl}
                  productLabel={displayTitle}
                  heightClassName="h-[290px] sm:h-[380px]"
                  poseRevision={poseRevision}
                  transparentStage={true}
                  lightingPreset={lightingPreset}
                  materialFinish={materialPreset}
                  autoRotate={isAutoSpinning}
                  autoRotateSpeed={activeSpeed}
                  onOrbitAzimuthChange={handleOrbitAzimuthChange}
                  hideStageHud={true}
                />
              </div>

              {/* Manual 360° Scrubber + Turntable Step Controls */}
              <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800 p-3 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="spin-modal-play-toggle-btn"
                    onClick={() => setIsAutoSpinning((prev) => !prev)}
                    aria-pressed={isAutoSpinning}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                      isAutoSpinning
                        ? 'bg-[#007AFF] text-white'
                        : 'bg-white dark:bg-[#152033] text-[#172033] dark:text-slate-200 border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF]'
                    }`}
                  >
                    {isAutoSpinning ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'إيقاف' : 'Pause'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'دوران 360°' : 'Spin 360°'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="spin-modal-step-prev-btn"
                    onClick={() => handleStepAngle(-15)}
                    aria-label={isRtl ? 'تدوير 15 درجة للخلف' : 'Rotate -15 degrees'}
                    className="w-8 h-8 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-slate-700 text-[#172033] dark:text-slate-200 hover:border-[#007AFF] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  <input
                    type="range"
                    min={0}
                    max={359}
                    step={1}
                    value={liveDegrees}
                    data-testid="spin-modal-angle-slider"
                    aria-label={isRtl ? 'شريط الزاوية 360 درجة' : '360-degree spin angle scrubber'}
                    onChange={(e) => handleScrubAngle(Number(e.target.value))}
                    className="flex-1 min-w-0 w-full accent-[#007AFF] cursor-pointer h-1.5"
                  />

                  <button
                    type="button"
                    data-testid="spin-modal-step-next-btn"
                    onClick={() => handleStepAngle(15)}
                    aria-label={isRtl ? 'تدوير 15 درجة للأمام' : 'Rotate +15 degrees'}
                    className="w-8 h-8 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-slate-700 text-[#172033] dark:text-slate-200 hover:border-[#007AFF] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Cardinal Angle Waypoints */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {SPIN_ANGLE_WAYPOINTS.map((wp) => {
                    const isNearWaypoint =
                      !isAutoSpinning &&
                      Math.abs(normalizeSpinDegrees(liveDegrees - wp.degrees)) <= 6;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        data-testid={`spin-modal-waypoint-${wp.id}`}
                        onClick={() => handleWaypointSelect(wp)}
                        className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          isNearWaypoint
                            ? 'bg-[#172033] dark:bg-[#007AFF] text-white'
                            : 'bg-white dark:bg-[#152033] text-[#475569] dark:text-slate-300 border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF]'
                        }`}
                      >
                        {isRtl ? wp.labelAr : wp.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT: Finish, Lighting, Spin Speed, Layers & Purchase Action */}
            <div className="lg:col-span-5 space-y-4">
              {/* Price & Stock Readout */}
              <div className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-black text-[#0F172A] dark:text-white tabular-nums">
                    ${unitPrice.toLocaleString()}
                  </span>
                  <span className="text-xs font-semibold text-[#64748B] dark:text-slate-400 tabular-nums">
                    ≈ {lbpFormatted}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">
                  {product.stock > 0
                    ? isRtl
                      ? `متوفر (${product.stock}) · كفالة ${product.warrantyMonths} شهراً`
                      : `In Stock (${product.stock}) · ${product.warrantyMonths}M Official Warranty`
                    : isRtl
                    ? 'غير متوفر حالياً'
                    : 'Currently Out of Stock'}
                </p>
              </div>

              {/* Color Finish Swatches */}
              {colorOptions.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#172033] dark:text-slate-200">
                      {isRtl ? 'لون الهيكل:' : 'Finish:'}
                    </span>
                    <span className="font-semibold text-[#007AFF] dark:text-[#38BDF8]">
                      {activeColorName}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {colorOptions.map((opt, idx) => {
                      const active = opt.name.toLowerCase() === activeColorName.toLowerCase();
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          data-testid={`spin-modal-color-${idx}`}
                          onClick={() => setSelectedColor(opt.name)}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#172033] dark:bg-[#007AFF] text-white border-[#172033] dark:border-[#007AFF]'
                              : 'bg-white dark:bg-[#111A2E] text-[#475569] dark:text-slate-300 border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                            style={{ backgroundColor: opt.hex || '#64748B' }}
                          />
                          <span>{opt.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Spin Speed + Exploded Layers */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-[#172033] dark:text-slate-200 block">
                    {isRtl ? 'سرعة الدوران' : 'Spin Speed'}
                  </span>
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-800">
                    {SPIN_SPEED_OPTIONS.map((opt) => {
                      const active = spinSpeedId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`spin-modal-speed-${opt.id}`}
                          onClick={() => {
                            setSpinSpeedId(opt.id);
                            setIsAutoSpinning(true);
                          }}
                          className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer tabular-nums ${
                            active
                              ? 'bg-white dark:bg-[#007AFF] text-[#0F172A] dark:text-white shadow-xs'
                              : 'text-[#64748B] dark:text-slate-400 hover:text-[#0F172A] dark:hover:text-white'
                          }`}
                        >
                          {isRtl ? opt.labelAr : opt.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-[#172033] dark:text-slate-200 block">
                    {isRtl ? 'هيكل داخلي' : 'Architecture'}
                  </span>
                  <button
                    type="button"
                    data-testid="spin-modal-explode-toggle-btn"
                    onClick={() => {
                      setIsExploded((prev) => !prev);
                      setPoseRevision((prev) => prev + 1);
                    }}
                    aria-pressed={isExploded}
                    className={`w-full py-2 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
                      isExploded
                        ? 'bg-[#007AFF] text-white border-[#007AFF]'
                        : 'bg-[#F1F5F9] dark:bg-[#111A2E] text-[#172033] dark:text-slate-200 border-[#DCE5F0] dark:border-slate-800 hover:border-[#007AFF]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'تفكيك الطبقات' : 'Exploded Layers'}</span>
                  </button>
                </div>
              </div>

              {/* Lighting & Material Presets */}
              <div className="space-y-2.5 pt-1 border-t border-[#E2E8F0] dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#64748B] dark:text-slate-400 inline-flex items-center gap-1">
                    <Sun className="w-3.5 h-3.5 text-[#007AFF]" />
                    {isRtl ? 'الإضاءة:' : 'Lighting:'}
                  </span>
                  <div className="flex items-center gap-1">
                    {STUDIO_LIGHTING_PRESETS.map((preset) => {
                      const active = lightingMode === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`spin-modal-lighting-${preset.id}`}
                          onClick={() => setLightingMode(preset.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#172033] dark:bg-[#007AFF] text-white'
                              : 'bg-[#F1F5F9] dark:bg-[#111A2E] text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                          }`}
                        >
                          {isRtl ? preset.labelAr : preset.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#64748B] dark:text-slate-400">
                    {isRtl ? 'الملمس:' : 'Surface:'}
                  </span>
                  <div className="flex items-center gap-1">
                    {STUDIO_MATERIAL_FINISH_PRESETS.map((mat) => {
                      const active = materialMode === mat.id;
                      return (
                        <button
                          key={mat.id}
                          type="button"
                          data-testid={`spin-modal-material-${mat.id}`}
                          onClick={() => setMaterialMode(mat.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#172033] dark:bg-[#007AFF] text-white'
                              : 'bg-[#F1F5F9] dark:bg-[#111A2E] text-[#475569] dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
                          }`}
                        >
                          {isRtl ? mat.labelAr : mat.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Primary & Secondary Actions */}
              <div className="pt-2 space-y-2.5">
                <button
                  type="button"
                  data-testid="spin-modal-add-to-cart-btn"
                  disabled={product.stock <= 0}
                  onClick={handleAddToCart}
                  className="w-full py-3 px-4 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
                >
                  {justAdded ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>{isRtl ? 'تمت الإضافة للسلة' : 'Added to Cart'}</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>{isRtl ? 'أضف إلى السلة' : 'Order / Add to Cart'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  data-testid="spin-modal-full-details-btn"
                  onClick={() => {
                    const targetId = product.id;
                    setSpinPreviewProduct(null);
                    viewProductDetail(targetId, false);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-slate-700 hover:border-[#007AFF] text-[#0F172A] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{isRtl ? 'عرض كافة المواصفات والصفحة الكاملة' : 'View Full Specifications'}</span>
                  <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default SmartphoneSpinPreviewModal;
