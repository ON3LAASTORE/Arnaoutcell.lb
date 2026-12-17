import React, { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { ShoppingBag, Truck } from 'lucide-react';
import {
  type CurrencyMode,
  type HardwareModelKey,
  formatShowcasePrice,
  interpolateStoryPose,
} from '../../utils/studioShowcaseData';
import {
  PHONE_STORY_BEATS,
  resolvePhoneFinishVisual,
  resolvePhoneModel3dUrl,
  type ResolvedPhoneSelection,
} from '../../utils/mobilePhoneShowcase';
import {
  MACBOOK_STORY_BEATS,
  type ViewerDeviceKind,
  extractDeviceBulletSpecs,
  resolveMacbookFinishVisual,
} from '../../utils/viewer3dStudioHelpers';
import { ProductStudioCanvas } from '../three/ProductStudioCanvas';

gsap.registerPlugin(ScrollTrigger);

export interface ScrollStorySectionProps {
  lang: 'en' | 'ar';
  activeSelection: ResolvedPhoneSelection | null;
  deviceKind?: ViewerDeviceKind;
  modelKey?: HardwareModelKey;
  currencyMode: CurrencyMode;
  lbpRate: number;
  onSelectColor: (colorName: string) => void;
  onSelectVariant: (variantId: string) => void;
  onOrderActivePhone: () => void;
}

export const ScrollStorySection: React.FC<ScrollStorySectionProps> = ({
  lang,
  activeSelection,
  deviceKind = 'smartphone',
  modelKey = 'titanium-slate',
  currencyMode,
  lbpRate,
  onSelectColor,
  onSelectVariant,
  onOrderActivePhone,
}) => {
  const isRtl = lang === 'ar';
  const sectionRef = useRef<HTMLElement | null>(null);
  const ignoreScrollUntilRef = useRef<number>(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [manualBeatIndex, setManualBeatIndex] = useState<number | null>(null);
  const [beatAddedFlash, setBeatAddedFlash] = useState(false);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Unified Lenis smooth scroll + GSAP ScrollTrigger ticker choreography across Beats 1–3
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || prefersReducedMotion) return;

    let glIsSoftware = false;
    try {
      const testCanvas = document.createElement('canvas');
      const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
        glIsSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    } catch {
      glIsSoftware = true;
    }

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: 'top 65%',
      end: 'bottom 65%',
      scrub: glIsSoftware ? true : 0.25,
      onUpdate: (self) => {
        if (performance.now() < ignoreScrollUntilRef.current) return;
        setManualBeatIndex(null);
        setScrollProgress(self.progress);
      },
    });

    if (glIsSoftware) {
      return () => {
        trigger.kill();
      };
    }

    const lenis = new Lenis({
      duration: 0.95,
      smoothWheel: true,
      wheelMultiplier: 0.95,
    });

    lenis.on('scroll', ScrollTrigger.update);

    const tickerFn = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);

    return () => {
      trigger.kill();
      gsap.ticker.remove(tickerFn);
      lenis.destroy();
    };
  }, [prefersReducedMotion]);

  const storyBeats = deviceKind === 'macbook' ? MACBOOK_STORY_BEATS : PHONE_STORY_BEATS;

  const effectiveProgress =
    manualBeatIndex !== null
      ? manualBeatIndex / Math.max(1, storyBeats.length - 1)
      : scrollProgress;

  const interpolated = useMemo(
    () => interpolateStoryPose(storyBeats, effectiveProgress),
    [storyBeats, effectiveProgress]
  );

  const activeBeat = storyBeats[interpolated.chapterIndex] || storyBeats[0];
  const activePhone = activeSelection?.phone || null;

  const deviceSpecs = useMemo(() => {
    if (!activePhone) return [];
    return extractDeviceBulletSpecs(activePhone, deviceKind, activeSelection?.storageLabel);
  }, [activePhone, deviceKind, activeSelection?.storageLabel]);

  const cameraOrPortsSpec =
    deviceSpecs.find((s) => s.key === 'camera')?.value ||
    deviceSpecs.find((s) => s.key === 'ports')?.value;
  const displaySpec = deviceSpecs.find((s) => s.key === 'display')?.value;
  const batteryOrProcSpec =
    deviceSpecs.find((s) => s.key === 'battery')?.value ||
    deviceSpecs.find((s) => s.key === 'processor')?.value;

  const handleSelectBeat = (idx: number) => {
    ignoreScrollUntilRef.current = performance.now() + 400;
    setManualBeatIndex(idx);
    const targetProgress = idx / Math.max(1, storyBeats.length - 1);
    setScrollProgress(targetProgress);
  };

  const handleBeatOrder = () => {
    if (!activeSelection?.inStock) return;
    onOrderActivePhone();
    setBeatAddedFlash(true);
    window.setTimeout(() => setBeatAddedFlash(false), 1600);
  };

  const activeFinish = activeSelection?.finishPreset || {
    id: 'default-titanium',
    labelEn: 'Natural Titanium',
    labelAr: 'تيتانيوم طبيعي',
    bodyHex: '#8E949E',
    secondaryHex: '#232832',
    accentHex: '#00A8E8',
    emissiveHex: '#0284C7',
    metalness: 0.92,
    roughness: 0.2,
    clearcoat: 0.35,
    materialNoteEn: 'Grade-5 Titanium Frame',
    materialNoteAr: 'إطار تيتانيوم درجة خامسة',
  };

  return (
    <section
      id="studio-story"
      ref={sectionRef}
      aria-labelledby="studio-story-heading"
      className="relative bg-white dark:bg-[#070B14] text-[#0F172A] dark:text-[#F8FAFC] border-b border-[#E2E8F0] dark:border-[#1E293B]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <div className="max-w-3xl mb-10 sm:mb-12 space-y-3">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#007AFF] dark:text-[#38BDF8]">
            {activePhone
              ? isRtl
                ? `فحص 3D تفاعلي · ${activePhone.brand}`
                : `Interactive 3D Inspection · ${activePhone.brand}`
              : isRtl
              ? 'الفحص الهندسي التفاعلي'
              : 'Interactive 3D Inspection'}
          </p>
          <h2
            id="studio-story-heading"
            style={{ fontFamily: 'var(--font-heading)' }}
            className="text-2xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]"
          >
            {activePhone
              ? isRtl
                ? `استكشف ${activePhone.nameAr || activePhone.name} بالتمرير أو اختر المرحلة`
                : `Inspect ${activePhone.name} Across Camera, Frame & Finish`
              : isRtl
              ? 'مرّر أو اختر مرحلة لمعاينة كل تفاصيل الهاتف'
              : 'Scroll or Select Any Beat to Inspect Phone Hardware'}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Narrative Story Beats 1, 2 & 3 (with live Camera/Processor Callouts & Configurator) */}
          <div className="lg:col-span-5 space-y-4">
            {storyBeats.map((beat, idx) => {
              const isActive = idx === interpolated.chapterIndex;
              const isBeat1 = idx === 0;
              const isBeat2 = idx === 1;
              const isBeat3 = idx === 2;

              return (
                <div
                  key={beat.id}
                  data-testid={`story-chapter-${beat.chapterNumber}`}
                  className={`rounded-2xl border transition-all ${
                    isActive
                      ? 'bg-[#F1F5F9] dark:bg-[#0E172A] border-[#007AFF] dark:border-[#38BDF8] shadow-md'
                      : 'bg-transparent border-[#E2E8F0] dark:border-[#1E293B] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isActive}
                    onClick={() => handleSelectBeat(idx)}
                    className="w-full text-start p-5 sm:p-6 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-4 mb-2">
                      <span className="font-mono text-xs font-bold tracking-widest text-[#007AFF] dark:text-[#38BDF8]">
                        {isRtl ? beat.kickerAr : beat.kickerEn}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-200/80 dark:bg-[#1E293B] text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap shrink-0"
                      >
                        {beat.specValue}
                      </span>
                    </div>

                    <h3
                      style={{ fontFamily: 'var(--font-heading)' }}
                      className="text-lg sm:text-xl font-bold mb-2 text-[#0F172A] dark:text-white"
                    >
                      {isRtl ? beat.titleAr : beat.titleEn}
                    </h3>

                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {isRtl ? beat.descriptionAr : beat.descriptionEn}
                    </p>
                  </button>

                  {/* Dynamic Phone-Synced Callouts inside each Beat */}
                  {activePhone && activeSelection && (
                    <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-1 space-y-3">
                      {isBeat1 && displaySpec && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-300/60 dark:border-slate-700/60 text-xs">
                          <span className="font-mono uppercase text-slate-500 dark:text-slate-400">
                            {deviceKind === 'macbook'
                              ? isRtl
                                ? 'شاشة Liquid Retina'
                                : 'Liquid Retina Display'
                              : isRtl
                              ? 'الشاشة الأمامية'
                              : 'OLED Display'}
                          </span>
                          <span className="font-semibold text-[#0F172A] dark:text-white">
                            {displaySpec}
                          </span>
                        </div>
                      )}

                      {isBeat2 && (
                        <div className="space-y-2 pt-3 border-t border-slate-300/60 dark:border-slate-700/60 text-xs">
                          {cameraOrPortsSpec && (
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-[10.5px] text-slate-500 dark:text-slate-400">
                                {deviceKind === 'macbook'
                                  ? isRtl
                                    ? 'منافذ التوسعة I/O'
                                    : 'Ports & I/O Connectivity'
                                  : isRtl
                                  ? 'وحدة الكاميرا الخلفية'
                                  : 'Rear Camera Module'}
                              </span>
                              <span className="font-semibold text-[#0F172A] dark:text-white">
                                {cameraOrPortsSpec}
                              </span>
                            </div>
                          )}
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono uppercase text-[10.5px] text-slate-500 dark:text-slate-400">
                              {deviceKind === 'macbook'
                                ? isRtl
                                  ? 'التشطيب المعدني والمعالج'
                                  : 'Chassis Alloy & Apple Silicon'
                                : isRtl
                                ? 'مادة الإطار والبطارية'
                                : 'Frame Material & Battery'}
                            </span>
                            <span className="font-semibold text-[#0F172A] dark:text-white">
                              {isRtl ? activeFinish.materialNoteAr : activeFinish.materialNoteEn}
                              {batteryOrProcSpec ? ` · ${batteryOrProcSpec}` : ''}
                            </span>
                          </div>
                        </div>
                      )}

                      {isBeat3 && (
                        <div
                          data-testid="beat3-configurator"
                          className="space-y-3.5 pt-3 border-t border-slate-300/60 dark:border-slate-700/60"
                        >
                          {/* Beat 3 Finish Swatches */}
                          {activeSelection.colorOptions.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-mono uppercase text-slate-500 dark:text-slate-400">
                                  {isRtl ? 'اللون:' : 'Color Finish:'}
                                </span>
                                <span className="font-semibold text-[#0F172A] dark:text-white">
                                  {isRtl
                                    ? activeSelection.finishVisual.labelAr
                                    : activeSelection.activeColorName}
                                </span>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {activeSelection.colorOptions.map((opt) => {
                                  const visual =
                                    deviceKind === 'macbook'
                                      ? resolveMacbookFinishVisual(opt.name, opt.hex)
                                      : resolvePhoneFinishVisual(opt.name, opt.hex);
                                  const chosen =
                                    opt.name.toLowerCase() ===
                                    activeSelection.activeColorName.toLowerCase();
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      data-testid={`beat3-color-swatch-${opt.id}`}
                                      aria-label={isRtl ? visual.labelAr : opt.name}
                                      aria-pressed={chosen}
                                      onClick={() => {
                                        handleSelectBeat(2);
                                        onSelectColor(opt.name);
                                      }}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                                        chosen
                                          ? 'bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-[#0F172A] dark:border-white'
                                          : 'bg-white dark:bg-[#0B1120] border-[#CBD5E1] dark:border-[#1E293B] text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <span
                                        className="w-3 h-3 rounded-full border border-white/30"
                                        style={{ backgroundColor: visual.bodyHex }}
                                      />
                                      <span>{isRtl ? visual.labelAr : opt.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Beat 3 Storage Pills */}
                          {activeSelection.capacityVariants.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="block text-xs font-mono uppercase text-slate-500 dark:text-slate-400">
                                {isRtl ? 'خيارات السعة:' : 'Storage Option:'}
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {activeSelection.capacityVariants.map((variant) => {
                                  const chosen =
                                    activeSelection.activeVariant?.id === variant.id;
                                  return (
                                    <button
                                      key={variant.id}
                                      type="button"
                                      data-testid={`beat3-variant-${variant.id}`}
                                      aria-pressed={chosen}
                                      onClick={() => {
                                        handleSelectBeat(2);
                                        onSelectVariant(variant.id);
                                      }}
                                      className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                                        chosen
                                          ? 'bg-[#007AFF] border-[#007AFF] text-white'
                                          : 'bg-white dark:bg-[#0B1120] border-[#CBD5E1] dark:border-[#1E293B] text-slate-700 dark:text-slate-300'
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

                          {/* Beat 3 Lebanon Dispatch + Direct Order CTA */}
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div>
                              <p
                                dir="ltr"
                                className="font-mono text-lg font-bold text-[#0F172A] dark:text-[#38BDF8] tabular-nums"
                              >
                                {formatShowcasePrice(
                                  activeSelection.unitPrice,
                                  currencyMode,
                                  lbpRate
                                )}
                              </p>
                              <p className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                                <Truck className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                                <span>
                                  {isRtl
                                    ? 'توصيل سريع 24–48 ساعة في لبنان'
                                    : '24–48h Fast Dispatch Across Lebanon'}
                                </span>
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={!activeSelection.inStock}
                              data-testid="beat3-order-now-cta"
                              onClick={handleBeatOrder}
                              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap ${
                                beatAddedFlash
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-[#007AFF] hover:bg-[#0062D1] text-white'
                              }`}
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>
                                {beatAddedFlash
                                  ? isRtl
                                    ? 'تمت الإضافة'
                                    : 'Added'
                                  : isRtl
                                  ? 'أضف للسلة'
                                  : 'Order Configuration'}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Sticky ScrollTrigger 3D Hardware Stage */}
          <div className="lg:col-span-7 lg:sticky lg:top-24 space-y-3">
            <ProductStudioCanvas
              modelKey={modelKey}
              finishPreset={activeFinish}
              targetPose={{
                azimuth: interpolated.cameraAzimuth,
                elevation: interpolated.cameraElevation,
                distance: interpolated.cameraDistance,
                explodeAmount: interpolated.explodeAmount,
              }}
              phoneSpec={
                activePhone && activeSelection
                  ? {
                      id: activePhone.id,
                      brand: activePhone.brand,
                      title: activePhone.name,
                      deviceKind,
                      storageLabel: activeSelection.storageLabel,
                      productImageUrl: activeSelection.activeColorImage,
                      model3dUrl: resolvePhoneModel3dUrl(activePhone),
                      cameraStyle: activeSelection.cameraStyle,
                      backHex: activeSelection.finishVisual.backHex,
                    }
                  : undefined
              }
              interactive
              isRtl={isRtl}
              productLabel={activePhone?.name || 'Hardware Inspection 3D Stage'}
              heightClassName="h-[340px] sm:h-[430px] lg:h-[510px]"
            />

            {/* Synchronized Beat Readout Strip */}
            <div className="rounded-xl bg-[#0B1120] border border-[#1E293B] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-slate-200">
              <div className="space-y-0.5">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  {isRtl ? activeBeat.specLabelAr : activeBeat.specLabelEn}
                </p>
                <p
                  dir="ltr"
                  className="font-mono text-sm font-bold text-white tabular-nums text-left rtl:text-right"
                >
                  {interpolated.chapterIndex === 1 && cameraOrPortsSpec
                    ? cameraOrPortsSpec
                    : interpolated.chapterIndex === 2 && activeSelection
                    ? `${activeSelection.activeColorName} · ${activeSelection.storageLabel}`
                    : activeBeat.specValue}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {storyBeats.map((beat, idx) => (
                  <button
                    key={beat.id}
                    type="button"
                    aria-label={isRtl ? beat.titleAr : beat.titleEn}
                    onClick={() => handleSelectBeat(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === interpolated.chapterIndex
                        ? 'w-8 bg-[#38BDF8]'
                        : 'w-3 bg-slate-700 hover:bg-slate-500'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
