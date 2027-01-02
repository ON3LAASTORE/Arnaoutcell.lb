import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ShopProvider, useShop } from './context/ShopContext';
import { AdminProvider } from './context/AdminContext';
import { AnnouncementBar } from './components/AnnouncementBar';
import { Navbar } from './components/Navbar';
import { HomePage } from './pages/HomePage';
import { SpecialOffersColumn } from './components/SpecialOffersColumn';
import { SEOHead } from './components/SEOHead';
import { DeferredSection } from './components/DeferredSection';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary';
import { safeLazy } from './utils/lazyImportHelpers';
import { getDirectionTransitionClass } from './utils/languageToggleHelpers';
import { recordStorefrontTrafficEvent } from './services/trafficAnalyticsService';
import { PermissionDeniedModal } from './components/PermissionDeniedModal';
import { resolveSnowfallThemeColor } from './utils/snowfallHelpers';
import {
  SNOWFALL_PREF_STORAGE_KEY,
  WINTER_THEME_ENABLED,
  parseStoredSnowfallPref,
} from './utils/winterThemeHelpers';
import { PageTransitionShell } from './components/animations/PageTransitionShell';
import {
  playHapticSound,
  shouldPlayClickSoundForTarget,
} from './utils/hapticAudioHelpers';
import { ToastContainer } from './components/ToastContainer';

const EmptyOverlayFallback: React.FC = () => null;
const EmptyScrollLinesFallback: React.FC<{
  showTopIndicator?: boolean;
  showVerticalGuideLines?: boolean;
}> = () => null;
const EmptySnowfallFallback: React.FC<{
  density?: number;
  color?: string;
  speed?: number;
  className?: string;
}> = () => null;
const EmptySmoothScrollFallback: React.FC<{
  enabled?: boolean;
  resetKey?: string;
}> = () => null;

// Lazy-loaded chrome, overlays, animations, and secondary pages (eliminates render-blocking JS from initial bundle)
const Footer = safeLazy(() => import('./components/Footer'), 'Footer');
const MobileBottomNav = safeLazy(() => import('./components/MobileBottomNav'), 'MobileBottomNav', {
  fallbackComponent: EmptyOverlayFallback,
});
const CartDrawer = safeLazy(() => import('./components/CartDrawer'), 'CartDrawer');
const CompareFloatingBar = safeLazy(
  () => import('./components/CompareFloatingBar'),
  'CompareFloatingBar',
  { fallbackComponent: EmptyOverlayFallback }
);
const FloatingWhatsAppButton = safeLazy(
  () => import('./components/FloatingWhatsAppButton'),
  'FloatingWhatsAppButton',
  { fallbackComponent: EmptyOverlayFallback }
);
const GsapScrollLines = safeLazy(
  () => import('./components/animations/GsapScrollLines'),
  'GsapScrollLines',
  { fallbackComponent: EmptyScrollLinesFallback }
);
const SnowfallOverlay = safeLazy(
  () => import('./components/animations/SnowfallOverlay'),
  'SnowfallOverlay',
  { fallbackComponent: EmptySnowfallFallback }
);
const SmoothScrollController = safeLazy(
  () => import('./components/animations/SmoothScrollController'),
  'SmoothScrollController',
  { fallbackComponent: EmptySmoothScrollFallback }
);
const AdminPage = safeLazy(() => import('./pages/AdminPage'), 'AdminPage');
const ProductsPage = safeLazy(() => import('./pages/ProductsPage'), 'ProductsPage');
const Phone3DShowcasePage = safeLazy(
  () => import('./pages/Phone3DShowcasePage'),
  'Phone3DShowcasePage'
);
const ProductDetailPage = safeLazy(
  () => import('./pages/ProductDetailPage'),
  'ProductDetailPage'
);
const CategoriesPage = safeLazy(() => import('./pages/CategoriesPage'), 'CategoriesPage');
const BrandsPage = safeLazy(() => import('./pages/BrandsPage'), 'BrandsPage');
const VideosPage = safeLazy(() => import('./pages/VideosPage'), 'VideosPage');
const CartPage = safeLazy(() => import('./pages/CartPage'), 'CartPage');
const CheckoutPage = safeLazy(() => import('./pages/CheckoutPage'), 'CheckoutPage');
const OrderConfirmationPage = safeLazy(
  () => import('./pages/OrderConfirmationPage'),
  'OrderConfirmationPage'
);
const TrackOrderPage = safeLazy(() => import('./pages/TrackOrderPage'), 'TrackOrderPage');
const WishlistPage = safeLazy(() => import('./pages/WishlistPage'), 'WishlistPage');
const ServicesPage = safeLazy(() => import('./pages/ServicesPage'), 'ServicesPage');
const WarrantyVerificationPage = safeLazy(
  () => import('./pages/WarrantyVerificationPage'),
  'WarrantyVerificationPage'
);
const TradeInPage = safeLazy(() => import('./pages/TradeInPage'), 'TradeInPage');
const ContactPage = safeLazy(() => import('./pages/ContactPage'), 'ContactPage');
const PoliciesPage = safeLazy(() => import('./pages/PoliciesPage'), 'PoliciesPage');
const ProductCompareModal = safeLazy(
  () => import('./components/ProductCompareModal'),
  'ProductCompareModal'
);
const ProductQuickViewModal = safeLazy(
  () => import('./components/ProductQuickViewModal'),
  'ProductQuickViewModal'
);
const ProductQuickSpecsModal = safeLazy(
  () => import('./components/ProductQuickSpecsModal'),
  'ProductQuickSpecsModal'
);
const SmartphoneSpinPreviewModal = safeLazy(
  () => import('./components/SmartphoneSpinPreviewModal'),
  'SmartphoneSpinPreviewModal'
);
const ArRoomPreviewModal = safeLazy(
  () => import('./components/ArRoomPreviewModal'),
  'ArRoomPreviewModal'
);
const ProductQrScannerModal = safeLazy(
  () => import('./components/ProductQrScannerModal'),
  'ProductQrScannerModal',
  { fallbackComponent: EmptyOverlayFallback }
);
const SurpriseMeOverlay = safeLazy(
  () => import('./components/SurpriseMeOverlay'),
  'SurpriseMeOverlay',
  { fallbackComponent: EmptyOverlayFallback }
);

const FastSpinner: React.FC = () => (
  <div className="flex items-center justify-center min-h-[35vh] w-full py-12">
    <div className="w-8 h-8 rounded-full border-3 border-[#007AFF] border-t-transparent animate-spin" />
  </div>
);

const AppContent: React.FC = () => {
  const {
    currentView,
    lang,
    isDarkMode,
    isAudioFeedbackEnabled,
    isSwitchingLanguage,
    isCartOpen,
    compareList,
    isCompareModalOpen,
    isQrScannerOpen,
    isSurpriseMeOpen,
    quickViewProduct,
    quickSpecsProduct,
    spinPreviewProduct,
    setSpinPreviewProduct,
    arPreviewProduct,
    setArPreviewProduct,
  } = useShop();
  const dirClass = lang === 'ar' ? 'rtl' : 'ltr';
  const transitionClass = getDirectionTransitionClass(lang, isSwitchingLanguage);
  const [mountScrollLines, setMountScrollLines] = useState(false);
  const [hasOpenedQrScanner, setHasOpenedQrScanner] = useState(false);
  const [snowfallEnabled] = useState<boolean>(() => {
    try {
      return parseStoredSnowfallPref(window.localStorage.getItem(SNOWFALL_PREF_STORAGE_KEY));
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (isQrScannerOpen) {
      setHasOpenedQrScanner(true);
    }
  }, [isQrScannerOpen]);

  // Subtle Web Audio click synthesis delegated across interactive buttons & links
  useEffect(() => {
    if (!isAudioFeedbackEnabled || typeof document === 'undefined') return;

    const handleDocumentClick = (event: MouseEvent) => {
      const rawTarget = event.target;
      if (!(rawTarget instanceof Element)) return;
      const interactiveEl = rawTarget.closest('button, a[href], [role="button"], [role="tab"], [role="menuitem"]');
      if (!interactiveEl) return;

      const isDisabled =
        interactiveEl instanceof HTMLButtonElement ? interactiveEl.disabled : false;

      const shouldPlay = shouldPlayClickSoundForTarget({
        tagName: interactiveEl.tagName,
        role: interactiveEl.getAttribute('role'),
        disabled: isDisabled,
        ariaDisabled: interactiveEl.getAttribute('aria-disabled'),
        dataSound: interactiveEl.getAttribute('data-sound'),
        href: interactiveEl.getAttribute('href'),
      });

      if (shouldPlay) {
        playHapticSound('click', { enabled: true });
      }
    };

    document.addEventListener('click', handleDocumentClick, false);
    return () => {
      document.removeEventListener('click', handleDocumentClick, false);
    };
  }, [isAudioFeedbackEnabled]);

  // Instant scroll-to-top and record storefront traffic on page or view transition
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    if (currentView !== 'admin') {
      recordStorefrontTrafficEvent(currentView === 'product-detail' ? 'product_view' : 'page_view');
    }
  }, [currentView]);

  useEffect(() => {
    if (quickViewProduct) {
      recordStorefrontTrafficEvent('product_view');
    }
  }, [quickViewProduct]);

  // Defer decorative scroll-lines module load until after first paint settles
  useEffect(() => {
    let cancelled = false;
    const schedule = () => {
      if (!cancelled) setMountScrollLines(true);
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(schedule, { timeout: 600 });
      return () => {
        cancelled = true;
        win.cancelIdleCallback?.(id);
      };
    }

    const timer = window.setTimeout(schedule, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  // If in admin view, AdminPage has its own dedicated dashboard shell
  if (currentView === 'admin') {
    return (
      <div
        dir={dirClass}
        data-layout-dir={dirClass}
        data-audio-feedback={isAudioFeedbackEnabled ? 'on' : 'off'}
        data-direction-transitioning={isSwitchingLanguage ? 'true' : 'false'}
        className={`${dirClass} ${transitionClass}`.trim()}
      >
        <SEOHead />
        <ChunkErrorBoundary resetKey={currentView} label="admin-page">
          <React.Suspense fallback={<FastSpinner />}>
            <AdminPage />
          </React.Suspense>
        </ChunkErrorBoundary>
      </div>
    );
  }

  return (
    <div
      dir={dirClass}
      data-layout-dir={dirClass}
      data-audio-feedback={isAudioFeedbackEnabled ? 'on' : 'off'}
      data-direction-transitioning={isSwitchingLanguage ? 'true' : 'false'}
      className={`${dirClass} ${transitionClass} flex flex-col min-h-[100dvh] w-full overflow-x-hidden bg-[#FFFFFF] dark:bg-[#0A0F1D] text-[#172033] dark:text-[#F8FAFC] selection:bg-[#007AFF] selection:text-white transition-colors duration-200`}
    >
      <SEOHead />
      {mountScrollLines && (
        <>
          <ChunkErrorBoundary silent label="scroll-lines">
            <React.Suspense fallback={null}>
              <GsapScrollLines
                showTopIndicator={true}
                showVerticalGuideLines={currentView !== 'product-detail'}
              />
            </React.Suspense>
          </ChunkErrorBoundary>
          {WINTER_THEME_ENABLED && snowfallEnabled && (
            <ChunkErrorBoundary silent label="snowfall-overlay">
              <React.Suspense fallback={null}>
                <SnowfallOverlay
                  density={typeof window !== 'undefined' && window.innerWidth < 768 ? 22 : 48}
                  color={resolveSnowfallThemeColor(isDarkMode)}
                  speed={0.9}
                />
              </React.Suspense>
            </ChunkErrorBoundary>
          )}
          <ChunkErrorBoundary silent label="smooth-scroll">
            <React.Suspense fallback={null}>
              <SmoothScrollController enabled={!isCartOpen && !quickViewProduct && !quickSpecsProduct && !isCompareModalOpen && !isQrScannerOpen && !isSurpriseMeOpen} resetKey={currentView} />
            </React.Suspense>
          </ChunkErrorBoundary>
        </>
      )}
      <AnnouncementBar />
      <Navbar />

      <main className="flex-1 pb-16 md:pb-0">
        <PageTransitionShell viewKey={currentView}>
          {currentView === 'home' ? (
            <ChunkErrorBoundary resetKey={currentView} label="home-page">
              <HomePage />
            </ChunkErrorBoundary>
          ) : (
            <ChunkErrorBoundary resetKey={currentView} label={`route-${currentView}`}>
              <React.Suspense fallback={<FastSpinner />}>
                {currentView === 'products' && <ProductsPage />}
                {currentView === '3d-showcase' && <Phone3DShowcasePage />}
                {currentView === 'product-detail' && <ProductDetailPage />}
                {currentView === 'categories' && <CategoriesPage />}
                {currentView === 'brands' && <BrandsPage />}
                {currentView === 'offers' && (
                  <div className="py-8">
                    <SpecialOffersColumn isStandalonePage />
                  </div>
                )}
                {currentView === 'videos' && <VideosPage />}
                {currentView === 'cart' && <CartPage />}
                {currentView === 'checkout' && <CheckoutPage />}
                {currentView === 'order-confirmation' && <OrderConfirmationPage />}
                {currentView === 'track-order' && <TrackOrderPage />}
                {currentView === 'wishlist' && <WishlistPage />}
                {currentView === 'services' && <ServicesPage />}
                {currentView === 'warranty' && <WarrantyVerificationPage />}
                {currentView === 'trade-in' && <TradeInPage />}
                {currentView === 'contact' && <ContactPage />}
                {currentView.startsWith('policy') && <PoliciesPage initialTab={currentView} />}
              </React.Suspense>
            </ChunkErrorBoundary>
          )}
        </PageTransitionShell>
      </main>

      <DeferredSection minHeight={400} rootMargin="1200px 0px">
        <Footer />
      </DeferredSection>

      <ChunkErrorBoundary silent label="overlays">
        <React.Suspense fallback={null}>
          <MobileBottomNav />
          {isCartOpen && (
            <ChunkErrorBoundary label="cart-drawer">
              <CartDrawer />
            </ChunkErrorBoundary>
          )}
          {quickViewProduct && <ProductQuickViewModal />}
          {quickSpecsProduct && (
            <ChunkErrorBoundary resetKey={quickSpecsProduct.id} label="quick-specs-modal">
              <ProductQuickSpecsModal />
            </ChunkErrorBoundary>
          )}
          {spinPreviewProduct && (
            <ChunkErrorBoundary resetKey={spinPreviewProduct.id} label="spin-preview-modal">
              <React.Suspense
                fallback={
                  <div
                    role="status"
                    aria-label={
                      lang === 'ar'
                        ? 'جاري تحميل المعاينة التفاعلية 360 درجة'
                        : 'Loading 360° interactive preview'
                    }
                    onClick={() => setSpinPreviewProduct(null)}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="px-5 py-4 rounded-2xl bg-white dark:bg-[#0B1120] border border-[#DCE5F0] dark:border-slate-700 shadow-xl flex items-center gap-3"
                    >
                      <div className="w-5 h-5 rounded-full border-2 border-[#007AFF] border-t-transparent animate-spin shrink-0" />
                      <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                        {lang === 'ar' ? 'جاري تحميل المعاينة 360°...' : 'Loading 360° preview...'}
                      </span>
                    </div>
                  </div>
                }
              >
                <SmartphoneSpinPreviewModal />
              </React.Suspense>
            </ChunkErrorBoundary>
          )}
          {arPreviewProduct && (
            <ChunkErrorBoundary resetKey={arPreviewProduct.id} label="ar-room-preview-modal">
              <React.Suspense
                fallback={
                  <div
                    role="status"
                    aria-label={
                      lang === 'ar'
                        ? 'جاري تحميل معاينة الواقع المعزز'
                        : 'Loading AR desk preview'
                    }
                    onClick={() => setArPreviewProduct(null)}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
                  >
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="px-5 py-4 rounded-2xl bg-white dark:bg-[#0B1120] border border-[#DCE5F0] dark:border-slate-700 shadow-xl flex items-center gap-3"
                    >
                      <div className="w-5 h-5 rounded-full border-2 border-[#007AFF] border-t-transparent animate-spin shrink-0" />
                      <span className="text-xs font-bold text-[#0F172A] dark:text-white">
                        {lang === 'ar' ? 'جاري تحميل معاينة AR...' : 'Loading AR preview...'}
                      </span>
                    </div>
                  </div>
                }
              >
                <ArRoomPreviewModal />
              </React.Suspense>
            </ChunkErrorBoundary>
          )}
          {compareList.length > 0 && <CompareFloatingBar />}
          {isCompareModalOpen && <ProductCompareModal />}
          {(isQrScannerOpen || hasOpenedQrScanner) && (
            <ChunkErrorBoundary label="qr-scanner-modal">
              <ProductQrScannerModal />
            </ChunkErrorBoundary>
          )}
          {isSurpriseMeOpen && (
            <ChunkErrorBoundary label="surprise-me-overlay">
              <React.Suspense fallback={null}>
                <SurpriseMeOverlay />
              </React.Suspense>
            </ChunkErrorBoundary>
          )}
          {currentView !== 'product-detail' && currentView !== 'trade-in' && !quickViewProduct && !quickSpecsProduct && !spinPreviewProduct && !arPreviewProduct && !isSurpriseMeOpen && (
            <FloatingWhatsAppButton />
          )}
        </React.Suspense>
      </ChunkErrorBoundary>
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ShopProvider>
        <AdminProvider>
          <AppContent />
          <PermissionDeniedModal />
        </AdminProvider>
      </ShopProvider>
    </MotionConfig>
  );
}
