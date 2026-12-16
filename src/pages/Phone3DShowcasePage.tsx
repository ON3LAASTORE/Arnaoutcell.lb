import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Box, Smartphone } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  CAMERA_ANGLE_PRESETS,
  DEFAULT_LBP_MARKET_RATE,
  type CurrencyMode,
} from '../utils/studioShowcaseData';
import {
  getMobilePhoneProducts,
  resolveActivePhoneSelection,
} from '../utils/mobilePhoneShowcase';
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
  } = useShop();

  const isRtl = lang === 'ar';

  const mobilePhones = useMemo(
    () => getMobilePhoneProducts(products, categories),
    [products, categories]
  );

  const [selectedPhoneId, setSelectedPhoneId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const qsPhone = new URLSearchParams(window.location.search).get('phone')?.trim();
    return qsPhone || null;
  });
  const [selectedColorByPhone, setSelectedColorByPhone] = useState<Record<string, string>>({});
  const [selectedVariantByPhone, setSelectedVariantByPhone] = useState<Record<string, string>>({});

  const [currencyMode, setCurrencyMode] = useState<CurrencyMode>('USD');
  const [heroPose, setHeroPose] = useState<StudioCameraPose>({
    azimuth: CAMERA_ANGLE_PRESETS.hero.azimuth,
    elevation: CAMERA_ANGLE_PRESETS.hero.elevation,
    distance: CAMERA_ANGLE_PRESETS.hero.distance,
    explodeAmount: 0,
  });

  // Ensure selectedPhoneId always resolves to an active product inside Mobile Phones
  useEffect(() => {
    if (mobilePhones.length === 0) return;
    if (!selectedPhoneId || !mobilePhones.some((p) => p.id === selectedPhoneId)) {
      setSelectedPhoneId(mobilePhones[0].id);
    }
  }, [mobilePhones, selectedPhoneId]);

  const activePhone = useMemo(() => {
    if (mobilePhones.length === 0) return null;
    return mobilePhones.find((p) => p.id === selectedPhoneId) || mobilePhones[0];
  }, [mobilePhones, selectedPhoneId]);

  const activeSelection = useMemo(() => {
    if (!activePhone) return null;
    return resolveActivePhoneSelection(
      activePhone,
      selectedColorByPhone[activePhone.id],
      selectedVariantByPhone[activePhone.id]
    );
  }, [activePhone, selectedColorByPhone, selectedVariantByPhone]);

  const lbpRate = DEFAULT_LBP_MARKET_RATE;

  const handleSelectPhone = useCallback((phoneId: string, preferredColor?: string) => {
    setSelectedPhoneId(phoneId);
    if (preferredColor) {
      setSelectedColorByPhone((prev) => ({
        ...prev,
        [phoneId]: preferredColor,
      }));
    }
    setHeroPose({
      azimuth: CAMERA_ANGLE_PRESETS.hero.azimuth,
      elevation: CAMERA_ANGLE_PRESETS.hero.elevation,
      distance: CAMERA_ANGLE_PRESETS.hero.distance,
      explodeAmount: 0,
    });
  }, []);

  const handleSelectColor = useCallback(
    (colorName: string) => {
      if (!activePhone) return;
      setSelectedColorByPhone((prev) => ({
        ...prev,
        [activePhone.id]: colorName,
      }));
    },
    [activePhone]
  );

  const handleSelectVariant = useCallback(
    (variantId: string) => {
      if (!activePhone) return;
      setSelectedVariantByPhone((prev) => ({
        ...prev,
        [activePhone.id]: variantId,
      }));
    },
    [activePhone]
  );

  const handleOrderActivePhone = useCallback(() => {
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

  const handleOpenPhoneDetail = useCallback(
    (phoneId: string, variantId?: string) => {
      viewProductDetail(phoneId, false, variantId);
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
    selectCategory('phones');
  }, [selectCategory]);

  return (
    <div
      data-testid="phone-3d-showcase-page"
      className="phone-3d-showcase min-h-[100dvh] w-full bg-[#F8FAFC] dark:bg-[#050811]"
    >
      {/* Isolated Studio Navigation & Context Strip */}
      <div className="bg-[#0B1120] border-b border-[#1E293B] text-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="showcase-back-to-store-btn"
              onClick={() => setCurrentView('home')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
              <span>{isRtl ? 'العودة إلى المتجر' : 'Back to Store'}</span>
            </button>

            <div className="inline-flex items-center gap-2 text-xs text-slate-300">
              <Box className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span className="font-semibold text-white">
                {isRtl ? 'استوديو الهواتف الذكية 3D' : 'Mobile Phones 3D Showcase'}
              </span>
              <span className="text-slate-500 hidden sm:inline">·</span>
              <span className="text-slate-400 hidden sm:inline font-mono text-[11px]">
                {mobilePhones.length}{' '}
                {isRtl ? 'موديل متوفر في قسم الهواتف' : 'Live Models from Mobile Phones'}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="showcase-browse-phones-btn"
            onClick={() => selectCategory('phones')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#38BDF8] hover:text-white transition-colors cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{isRtl ? 'تصفح كل الهواتف في الكتالوج' : 'Browse All Mobile Phones'}</span>
            <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      <StudioHeroSection
        lang={lang}
        mobilePhones={mobilePhones}
        activeSelection={activeSelection}
        onSelectPhone={(phoneId) => handleSelectPhone(phoneId)}
        onSelectColor={handleSelectColor}
        onSelectVariant={handleSelectVariant}
        onOrderActivePhone={handleOrderActivePhone}
        onOpenPhoneDetail={handleOpenPhoneDetail}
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
        currencyMode={currencyMode}
        lbpRate={lbpRate}
        onSelectColor={handleSelectColor}
        onSelectVariant={handleSelectVariant}
        onOrderActivePhone={handleOrderActivePhone}
      />

      <LebanonDeliveryStrip />
    </div>
  );
};

export default Phone3DShowcasePage;
