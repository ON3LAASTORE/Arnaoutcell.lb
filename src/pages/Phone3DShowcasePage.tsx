import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Box, Laptop, Layers, Smartphone } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { type CurrencyMode } from '../utils/studioShowcaseData';
import {
  buildPhoneFinishPreset,
  resolveActivePhoneSelection,
  type ResolvedPhoneSelection,
} from '../utils/mobilePhoneShowcase';
import {
  type ViewerDeviceCategoryFilter,
  getStandalone3dViewerProducts,
  resolveDeviceCameraPresets,
  resolveMacbookFinishVisual,
  resolveViewerDeviceKind,
  resolveViewerModelKey,
} from '../utils/viewer3dStudioHelpers';
import type { StudioCameraPose } from '../components/three/ProductStudioCanvas';
import { StudioHeroSection } from '../components/studio/StudioHeroSection';
import { ScrollStorySection } from '../components/studio/ScrollStorySection';
import { LebanonDeliveryStrip } from '../components/studio/LebanonDeliveryStrip';

export const Phone3DShowcasePage: React.FC = () => {
  const {
    lang,
    products,
    categories,
    addToCart,
    viewProductDetail,
    selectCategory,
    setCurrentView,
    lbpRate,
  } = useShop();

  const isRtl = lang === 'ar';

  const [deviceFilter, setDeviceFilter] = useState<ViewerDeviceCategoryFilter>(() => {
    if (typeof window === 'undefined') return 'all';
    const raw = new URLSearchParams(window.location.search).get('category')?.trim().toLowerCase();
    if (raw === 'macbooks' || raw === 'laptops') return 'macbooks';
    if (raw === 'smartphones' || raw === 'phones') return 'smartphones';
    return 'all';
  });

  const smartphoneModels = useMemo(
    () => getStandalone3dViewerProducts(products, categories, 'smartphones'),
    [products, categories]
  );

  const macbookModels = useMemo(
    () => getStandalone3dViewerProducts(products, categories, 'macbooks'),
    [products, categories]
  );

  const lineupModels = useMemo(
    () => getStandalone3dViewerProducts(products, categories, deviceFilter),
    [products, categories, deviceFilter]
  );

  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const qsModel = params.get('model')?.trim() || params.get('phone')?.trim();
    return qsModel || null;
  });
  const [selectedColorByDevice, setSelectedColorByDevice] = useState<Record<string, string>>({});
  const [selectedVariantByDevice, setSelectedVariantByDevice] = useState<Record<string, string>>({});

  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('USD');
  const [heroPose, setHeroPose] = useState<StudioCameraPose>(() => {
    const heroPreset = resolveDeviceCameraPresets('smartphone').hero;
    return {
      azimuth: heroPreset.azimuth,
      elevation: heroPreset.elevation,
      distance: heroPreset.distance,
      explodeAmount: 0,
    };
  });

  // Keep selectedDeviceId synchronized with active category filter lineup
  useEffect(() => {
    if (lineupModels.length === 0) return;
    if (!selectedDeviceId || !lineupModels.some((p) => p.id === selectedDeviceId)) {
      const next = lineupModels[0];
      setSelectedDeviceId(next.id);
      const nextKind = resolveViewerDeviceKind(next, categories);
      const heroPreset = resolveDeviceCameraPresets(nextKind).hero;
      setHeroPose({
        azimuth: heroPreset.azimuth,
        elevation: heroPreset.elevation,
        distance: heroPreset.distance,
        explodeAmount: 0,
      });
    }
  }, [lineupModels, selectedDeviceId, categories]);

  const activeDevice = useMemo(() => {
    if (lineupModels.length === 0) return null;
    return lineupModels.find((p) => p.id === selectedDeviceId) || lineupModels[0];
  }, [lineupModels, selectedDeviceId]);

  const activeDeviceKind = useMemo(
    () => resolveViewerDeviceKind(activeDevice, categories),
    [activeDevice, categories]
  );

  const activeModelKey = useMemo(
    () => resolveViewerModelKey(activeDevice, categories),
    [activeDevice, categories]
  );

  const activeSelection = useMemo<ResolvedPhoneSelection | null>(() => {
    if (!activeDevice) return null;
    const baseSelection = resolveActivePhoneSelection(
      activeDevice,
      selectedColorByDevice[activeDevice.id],
      selectedVariantByDevice[activeDevice.id]
    );

    if (activeDeviceKind === 'macbook') {
      const macVisual = resolveMacbookFinishVisual(
        baseSelection.activeColorName || activeDevice.name,
        baseSelection.activeColor?.hex
      );
      return {
        ...baseSelection,
        finishVisual: macVisual,
        finishPreset: buildPhoneFinishPreset(macVisual),
      };
    }

    return baseSelection;
  }, [activeDevice, activeDeviceKind, selectedColorByDevice, selectedVariantByDevice]);

  const handleSelectDevice = useCallback(
    (deviceId: string, preferredColor?: string) => {
      setSelectedDeviceId(deviceId);
      if (preferredColor) {
        setSelectedColorByDevice((prev) => ({
          ...prev,
          [deviceId]: preferredColor,
        }));
      }
      const target = lineupModels.find((p) => p.id === deviceId);
      const nextKind = resolveViewerDeviceKind(target, categories);
      const heroPreset = resolveDeviceCameraPresets(nextKind).hero;
      setHeroPose({
        azimuth: heroPreset.azimuth,
        elevation: heroPreset.elevation,
        distance: heroPreset.distance,
        explodeAmount: 0,
      });
    },
    [lineupModels, categories]
  );

  const handleDeviceFilterChange = useCallback(
    (nextFilter: ViewerDeviceCategoryFilter) => {
      setDeviceFilter(nextFilter);
      const nextPool = getStandalone3dViewerProducts(products, categories, nextFilter);
      if (nextPool.length > 0 && !nextPool.some((p) => p.id === selectedDeviceId)) {
        const first = nextPool[0];
        setSelectedDeviceId(first.id);
        const nextKind = resolveViewerDeviceKind(first, categories);
        const heroPreset = resolveDeviceCameraPresets(nextKind).hero;
        setHeroPose({
          azimuth: heroPreset.azimuth,
          elevation: heroPreset.elevation,
          distance: heroPreset.distance,
          explodeAmount: 0,
        });
      }
    },
    [products, categories, selectedDeviceId]
  );

  const handleSelectColor = useCallback(
    (colorName: string) => {
      if (!activeDevice) return;
      setSelectedColorByDevice((prev) => ({
        ...prev,
        [activeDevice.id]: colorName,
      }));
    },
    [activeDevice]
  );

  const handleSelectVariant = useCallback(
    (variantId: string) => {
      if (!activeDevice) return;
      setSelectedVariantByDevice((prev) => ({
        ...prev,
        [activeDevice.id]: variantId,
      }));
    },
    [activeDevice]
  );

  const handleOrderActiveDevice = useCallback(() => {
    if (!activeSelection || !activeSelection.inStock) return;
    addToCart(
      activeSelection.phone,
      1,
      activeSelection.activeColorName || undefined,
      activeSelection.activeVariant,
      activeSelection.activeColorImage,
      activeSelection.activeColor?.priceAdjustment ?? 0,
      true
    );
  }, [activeSelection, addToCart]);

  const handleOpenDeviceDetail = useCallback(
    (deviceId: string, variantId?: string) => {
      viewProductDetail(deviceId, false, variantId);
    },
    [viewProductDetail]
  );

  const handleInspectCameraAndFrame = useCallback(() => {
    const el = document.getElementById('studio-story');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleExploreLineup = useCallback(() => {
    selectCategory(activeDeviceKind === 'macbook' ? 'laptops' : 'phones');
  }, [selectCategory, activeDeviceKind]);

  return (
    <div
      data-testid="phone-3d-showcase-page"
      data-viewer-device-kind={activeDeviceKind}
      className="phone-3d-showcase min-h-[100dvh] w-full bg-[#F8FAFC] dark:bg-[#050811]"
    >
      {/* Isolated Studio Navigation & Category Switcher Strip */}
      <div className="bg-[#0B1120] border-b border-[#1E293B] text-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="showcase-back-to-store-btn"
              onClick={() => setCurrentView('home')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
              <span>{isRtl ? 'العودة إلى المتجر' : 'Back to Store'}</span>
            </button>

            <div className="inline-flex items-center gap-2 text-xs text-slate-300">
              <Box className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <span className="font-semibold text-white whitespace-nowrap">
                {isRtl ? 'عارض 3D التفاعلي' : '3D Interactive Model Viewer'}
              </span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-slate-400 hidden sm:inline font-mono text-[11px] whitespace-nowrap">
                {smartphoneModels.length} {isRtl ? 'هاتف رائد' : 'Flagships'} ·{' '}
                {macbookModels.length} {isRtl ? 'ماك بوك' : 'MacBooks'}
              </span>
            </div>
          </div>

          {/* Standalone Category Switcher: All / Flagship Smartphones / MacBooks */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label={isRtl ? 'تصنيف الأجهزة 3D' : '3D Device Category Filter'}
              data-testid="viewer-category-filter"
              className="inline-flex items-center rounded-xl bg-[#050811] border border-[#1E293B] p-1 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={deviceFilter === 'all'}
                data-testid="viewer-filter-all"
                onClick={() => handleDeviceFilterChange('all')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  deviceFilter === 'all'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  {isRtl
                    ? `الكل (${smartphoneModels.length + macbookModels.length})`
                    : `All (${smartphoneModels.length + macbookModels.length})`}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={deviceFilter === 'smartphones'}
                data-testid="viewer-filter-smartphones"
                onClick={() => handleDeviceFilterChange('smartphones')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  deviceFilter === 'smartphones'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>
                  {isRtl
                    ? `الهواتف الرائدة (${smartphoneModels.length})`
                    : `Smartphones (${smartphoneModels.length})`}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={deviceFilter === 'macbooks'}
                data-testid="viewer-filter-macbooks"
                onClick={() => handleDeviceFilterChange('macbooks')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  deviceFilter === 'macbooks'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <Laptop className="w-3.5 h-3.5" />
                <span>
                  {isRtl
                    ? `ماك بوك (${macbookModels.length})`
                    : `MacBooks (${macbookModels.length})`}
                </span>
              </button>
            </div>

            <button
              type="button"
              data-testid="showcase-browse-phones-btn"
              onClick={handleExploreLineup}
              className="hidden xl:inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>
                {activeDeviceKind === 'macbook'
                  ? isRtl
                    ? 'تصفح أجهزة اللابتوب'
                    : 'Browse Laptops'
                  : isRtl
                  ? 'تصفح كل الهواتف'
                  : 'Browse Phones'}
              </span>
              <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      <StudioHeroSection
        lang={lang}
        mobilePhones={lineupModels}
        activeSelection={activeSelection}
        deviceKind={activeDeviceKind}
        modelKey={activeModelKey}
        onSelectPhone={(deviceId) => handleSelectDevice(deviceId)}
        onSelectColor={handleSelectColor}
        onSelectVariant={handleSelectVariant}
        onOrderActivePhone={handleOrderActiveDevice}
        onOpenPhoneDetail={handleOpenDeviceDetail}
        currencyMode={currencyMode}
        onCurrencyChange={setCurrencyMode}
        lbpRate={lbpRate}
        heroPose={heroPose}
        onPoseChange={setHeroPose}
        onInspectCameraAndFrame={handleInspectCameraAndFrame}
        onExploreLineup={handleExploreLineup}
      />

      <ScrollStorySection
        lang={lang}
        activeSelection={activeSelection}
        deviceKind={activeDeviceKind}
        modelKey={activeModelKey}
        currencyMode={currencyMode}
        lbpRate={lbpRate}
        onSelectColor={handleSelectColor}
        onSelectVariant={handleSelectVariant}
        onOrderActivePhone={handleOrderActiveDevice}
      />

      <LebanonDeliveryStrip />
    </div>
  );
};

export default Phone3DShowcasePage;
