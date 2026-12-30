import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowRight, ArrowUpRight, RefreshCw, Sparkles, X } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { Product } from '../types';
import { db } from '../firebase';
import { mapFirestoreDocToProduct } from '../services/productFirestoreService';
import {
  isFirestoreInQuotaCooldown,
  isFirestoreQuotaExceededError,
  markFirestoreQuotaExceeded,
  probeFirestoreAvailability,
  withTimeout,
} from '../utils/firestoreQuotaHelpers';
import { probeWebGLCapabilities } from './three/glDetection';
import {
  EligibleGiftCategory,
  SURPRISE_REVEAL_PAUSE_MS,
  SurpriseOverlayPhase,
  buildEditorialCardDisplay,
  buildEligibleGiftCategories,
  filterInStockGiftProducts,
  getSurpriseCopy,
  pickRandomEligibleCategory,
  selectGlobeTileProducts,
  shouldBypassSurpriseGlobe,
} from '../utils/surpriseMeHelpers';
import { getLocalProductFallbackByCategory } from '../utils/localAssetRecovery';

const LazySurpriseGlobeScene = React.lazy(() =>
  import('./three/SurpriseGlobeScene').then((m) => ({ default: m.SurpriseGlobeScene }))
);

function detectPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

class GlobeErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export const SurpriseMeOverlay: React.FC = () => {
  const {
    lang,
    categories,
    products: contextProducts,
    lbpRate,
    setIsSurpriseMeOpen,
    viewProductDetail,
    selectCategory,
    setCurrentView,
  } = useShop();

  const isAr = lang === 'ar';
  const copy = useMemo(() => getSurpriseCopy(lang), [lang]);

  const [phase, setPhase] = useState<SurpriseOverlayPhase>('loading');
  const [eligibleCategories, setEligibleCategories] = useState<EligibleGiftCategory[]>([]);
  const [tileProducts, setTileProducts] = useState<Product[]>([]);
  const [activeCategory, setActiveCategory] = useState<EligibleGiftCategory | null>(null);
  const [gridVisible, setGridVisible] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [webglSupported] = useState<boolean>(() => {
    try {
      return probeWebGLCapabilities().supported;
    } catch {
      return false;
    }
  });
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    detectPrefersReducedMotion()
  );

  const bypassGlobe = shouldBypassSurpriseGlobe({
    webglSupported,
    prefersReducedMotion,
    contextLost,
  });

  const previousSlugRef = useRef<string | null>(null);
  const pendingNextCategoryRef = useRef<EligibleGiftCategory | null>(null);
  const autoDiveTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  const cachedEligibleCategories = useMemo(
    () => buildEligibleGiftCategories(contextProducts, categories),
    [contextProducts, categories]
  );

  const closeOverlay = useCallback(() => {
    setIsSurpriseMeOpen(false);
  }, [setIsSurpriseMeOpen]);

  // Listen for live reduced-motion preference changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);

  // Lock page scroll, save/restore focus, and close on Escape
  useEffect(() => {
    lastFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeOverlay();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (autoDiveTimerRef.current !== null) window.clearTimeout(autoDiveTimerRef.current);
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
      lastFocusedRef.current?.focus?.();
    };
  }, [closeOverlay]);

  const applyCatalogProducts = useCallback(
    (rawProducts: readonly Product[]) => {
      const inStock = filterInStockGiftProducts(rawProducts);
      const nextEligible = buildEligibleGiftCategories(inStock, categories);
      setEligibleCategories(nextEligible);
      setTileProducts(selectGlobeTileProducts(inStock));

      if (nextEligible.length === 0) {
        setActiveCategory(null);
        setGridVisible(false);
        setPhase('empty');
        return;
      }

      const initialCategory = pickRandomEligibleCategory(nextEligible, previousSlugRef.current);
      setActiveCategory(initialCategory);
      previousSlugRef.current = initialCategory?.slug ?? null;

      if (bypassGlobe) {
        setGridVisible(true);
        setPhase('revealed');
      } else {
        setGridVisible(false);
        setPhase('globe');
      }
    },
    [bypassGlobe, categories]
  );

  // Fetch live in-stock products from Firestore `products` collection
  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      setPhase('loading');
      setErrorDetail(null);
      setGridVisible(false);

      // Avoid hammering Firestore when project daily read quota is known to be exhausted
      if (isFirestoreInQuotaCooldown()) {
        if (!cancelled) {
          if (cachedEligibleCategories.length > 0) {
            applyCatalogProducts(contextProducts);
          } else {
            setErrorDetail(copy.errorSubtitle);
            setPhase('error');
          }
        }
        return;
      }

      try {
        const availability = await probeFirestoreAvailability({ timeoutMs: 1800 });
        if (cancelled) return;

        if (!availability.available && availability.quotaExceeded) {
          if (cachedEligibleCategories.length > 0) {
            applyCatalogProducts(contextProducts);
          } else {
            setErrorDetail(copy.errorSubtitle);
            setPhase('error');
          }
          return;
        }

        const q = query(collection(db, 'products'), where('stock', '>', 0), limit(250));
        const snap = await withTimeout(
          getDocs(q),
          4000,
          'Timed out loading in-stock gift catalog.'
        );
        if (cancelled) return;

        if (!snap.empty) {
          const firestoreProducts: Product[] = [];
          snap.forEach((docSnap) => {
            firestoreProducts.push(
              mapFirestoreDocToProduct(docSnap.id, docSnap.data() as Record<string, unknown>)
            );
          });
          applyCatalogProducts(firestoreProducts);
        } else {
          // Empty snapshot fallback to storefront context catalog (still strictly filtered to in-stock)
          applyCatalogProducts(contextProducts);
        }
      } catch (err) {
        if (cancelled) return;
        if (isFirestoreQuotaExceededError(err)) {
          markFirestoreQuotaExceeded();
          if (cachedEligibleCategories.length > 0) {
            applyCatalogProducts(contextProducts);
            return;
          }
        }
        const message = err instanceof Error ? err.message : copy.errorSubtitle;
        setErrorDetail(message);
        setPhase('error');
      }
    }

    loadProducts();

    return () => {
      cancelled = true;
    };
    // Intentionally rerun only on explicit retry (loadAttempt)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAttempt]);

  // If WebGL context is lost or reduced motion flips true mid-globe, transition smoothly straight to the grid
  useEffect(() => {
    if (bypassGlobe && (phase === 'globe' || phase === 'diving' || phase === 'resetting')) {
      if (autoDiveTimerRef.current !== null) window.clearTimeout(autoDiveTimerRef.current);
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
      if (activeCategory) {
        setGridVisible(true);
        setPhase('revealed');
      } else if (eligibleCategories.length > 0) {
        const nextCat = pickRandomEligibleCategory(eligibleCategories, previousSlugRef.current);
        setActiveCategory(nextCat);
        previousSlugRef.current = nextCat?.slug ?? null;
        setGridVisible(true);
        setPhase('revealed');
      }
    }
  }, [activeCategory, bypassGlobe, eligibleCategories, phase]);

  const handleStartDive = useCallback(() => {
    if (phase !== 'globe' || eligibleCategories.length === 0) return;

    const chosen =
      activeCategory ?? pickRandomEligibleCategory(eligibleCategories, previousSlugRef.current);
    if (!chosen) {
      setPhase('empty');
      return;
    }
    setActiveCategory(chosen);
    previousSlugRef.current = chosen.slug;

    if (bypassGlobe) {
      setGridVisible(true);
      setPhase('revealed');
      return;
    }

    setGridVisible(false);
    setPhase('diving');
  }, [activeCategory, bypassGlobe, eligibleCategories, phase]);

  const handleDiveProgress = useCallback((progress: number) => {
    if (phase === 'diving' && progress >= 0.72) {
      setGridVisible(true);
    }
  }, [phase]);

  const handleDiveComplete = useCallback(() => {
    setGridVisible(true);
    setPhase('revealed');
  }, []);

  const handleResetComplete = useCallback(() => {
    const nextCat = pendingNextCategoryRef.current;
    pendingNextCategoryRef.current = null;
    if (nextCat) {
      setActiveCategory(nextCat);
      previousSlugRef.current = nextCat.slug;
    }

    if (autoDiveTimerRef.current !== null) window.clearTimeout(autoDiveTimerRef.current);
    autoDiveTimerRef.current = window.setTimeout(() => {
      autoDiveTimerRef.current = null;
      setGridVisible(false);
      setPhase('diving');
    }, SURPRISE_REVEAL_PAUSE_MS);
  }, []);

  const handleSurpriseAgain = useCallback(() => {
    if (eligibleCategories.length === 0) return;

    const nextCat = pickRandomEligibleCategory(eligibleCategories, previousSlugRef.current);
    if (!nextCat) return;

    if (bypassGlobe) {
      setGridVisible(false);
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = window.setTimeout(() => {
        fadeTimerRef.current = null;
        setActiveCategory(nextCat);
        previousSlugRef.current = nextCat.slug;
        setGridVisible(true);
        setPhase('revealed');
      }, 190);
      return;
    }

    pendingNextCategoryRef.current = nextCat;
    setGridVisible(false);

    if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setPhase('resetting');
    }, 200);
  }, [bypassGlobe, eligibleCategories]);

  const handleContextLost = useCallback(() => {
    setContextLost(true);
  }, []);

  const handleProductClick = useCallback(
    (productId: string) => {
      closeOverlay();
      viewProductDetail(productId, false);
    },
    [closeOverlay, viewProductDetail]
  );

  const handleExploreCategory = useCallback(() => {
    if (!activeCategory) return;
    const slug = activeCategory.slug;
    closeOverlay();
    selectCategory(slug);
  }, [activeCategory, closeOverlay, selectCategory]);

  const handleBrowseAll = useCallback(() => {
    closeOverlay();
    setCurrentView('products');
  }, [closeOverlay, setCurrentView]);

  const editorialCards = useMemo(() => {
    if (!activeCategory) return [];
    return activeCategory.products.map((product) => buildEditorialCardDisplay(product, lang, lbpRate));
  }, [activeCategory, lang, lbpRate]);

  const showGlobeCanvas =
    !bypassGlobe &&
    tileProducts.length > 0 &&
    (phase === 'globe' || phase === 'diving' || phase === 'revealed' || phase === 'resetting');

  const showEditorialGrid = gridVisible && activeCategory !== null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={copy.eyebrow}
      dir={isAr ? 'rtl' : 'ltr'}
      data-testid="surprise-me-overlay"
      data-phase={phase}
      data-dir={isAr ? 'rtl' : 'ltr'}
      data-fallback={bypassGlobe ? 'true' : 'false'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.16 : 0.3, ease: 'easeInOut' }}
      className={`fixed inset-0 z-50 flex flex-col overflow-hidden text-[#F8FAFC] ${
        isAr ? 'font-[var(--font-arabic)]' : ''
      }`}
      style={{
        backgroundColor: '#060913',
        backgroundImage:
          'radial-gradient(ellipse 75% 58% at 50% 42%, rgba(30, 48, 86, 0.56) 0%, rgba(10, 16, 32, 0.94) 62%, #050811 100%)',
      }}
    >
      {/* Subtle champagne ambient hairline rim at top */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#D8B97A]/45 to-transparent z-30" />

      {/* 3D Crystal Snow Globe Layer (lazy-loaded & completely isolated from DOM backdrop filters) */}
      {showGlobeCanvas && (
        <div
          className={`absolute inset-0 z-0 transition-opacity duration-300 ${
            showEditorialGrid ? 'opacity-15 pointer-events-none' : 'opacity-100'
          }`}
        >
          <GlobeErrorBoundary onError={handleContextLost}>
            <Suspense fallback={null}>
              <LazySurpriseGlobeScene
                tileProducts={tileProducts}
                phase={phase}
                onGlobeClick={handleStartDive}
                onDiveProgress={handleDiveProgress}
                onDiveComplete={handleDiveComplete}
                onResetComplete={handleResetComplete}
                onContextLost={handleContextLost}
                ariaLabel={copy.globeHint}
              />
            </Suspense>
          </GlobeErrorBoundary>
        </div>
      )}

      {/* Minimal Calm Top Editorial Header (solid rgba surface — never backdrop-blur over WebGL) */}
      <header className="pointer-events-none relative z-20 flex items-center justify-between gap-4 px-5 sm:px-8 pt-5 pb-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-[#D8B97A] font-semibold">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{copy.eyebrow}</span>
          </div>
          {phase === 'globe' && (
            <h2
              className="text-lg sm:text-2xl font-bold text-white tracking-tight mt-0.5 truncate"
              style={!isAr ? { fontFamily: 'var(--font-heading)' } : undefined}
            >
              {copy.globeTitle}
            </h2>
          )}
        </div>

        <button
          ref={closeButtonRef}
          type="button"
          onClick={closeOverlay}
          aria-label={copy.closeLabel}
          data-testid="surprise-me-close-btn"
          className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#0F172A]/90 hover:bg-[#1E293B] border border-[#D8B97A]/25 hover:border-[#D8B97A]/55 text-slate-100 text-xs font-semibold transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B97A]"
        >
          <span className="hidden sm:inline">{copy.closeLabel}</span>
          <X className="w-4 h-4" />
        </button>
      </header>

      {/* Center Stage: Loading / Error / Empty / Globe Controls / Editorial Product Grid */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col pointer-events-none">
        {/* LOADING STATE */}
        {phase === 'loading' && (
          <div
            data-testid="surprise-state-loading"
            className="pointer-events-auto flex-1 flex flex-col items-center justify-center px-6 text-center gap-5"
          >
            <div className="w-14 h-14 rounded-full border border-[#D8B97A]/35 flex items-center justify-center bg-[#0C1426]">
              <div className="w-7 h-7 rounded-full border-2 border-[#D8B97A] border-t-transparent animate-spin" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h2 className="text-lg sm:text-xl font-bold text-white">{copy.loadingTitle}</h2>
              <p className="text-sm text-slate-300/85">{copy.loadingSubtitle}</p>
            </div>
          </div>
        )}

        {/* ERROR STATE */}
        {phase === 'error' && (
          <div
            data-testid="surprise-state-error"
            className="pointer-events-auto flex-1 flex flex-col items-center justify-center px-6 text-center gap-6"
          >
            <div className="max-w-md space-y-2.5">
              <p className="text-xs uppercase tracking-[0.2em] text-[#D8B97A] font-semibold">
                ON ALAA STORE
              </p>
              <h2 className="text-2xl font-bold text-white">{copy.errorTitle}</h2>
              <p className="text-sm text-slate-300/90 leading-relaxed">
                {errorDetail || copy.errorSubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setLoadAttempt((n) => n + 1)}
                data-testid="surprise-retry-btn"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#D8B97A] hover:bg-[#E5CFA0] text-[#090E1A] text-sm font-bold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{copy.retryCta}</span>
              </button>
              {cachedEligibleCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyCatalogProducts(contextProducts)}
                  data-testid="surprise-use-cached-btn"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#0F172A] hover:bg-[#1E293B] border border-white/20 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <span>{copy.useCachedCta}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* EMPTY STATE (No category has >= 4 in-stock products) */}
        {phase === 'empty' && (
          <div
            data-testid="surprise-state-empty"
            className="pointer-events-auto flex-1 flex flex-col items-center justify-center px-6 text-center gap-6"
          >
            <div className="max-w-md space-y-2.5">
              <p className="text-xs uppercase tracking-[0.2em] text-[#D8B97A] font-semibold">
                {copy.eyebrow}
              </p>
              <h2 className="text-2xl font-bold text-white">{copy.emptyTitle}</h2>
              <p className="text-sm text-slate-300/90 leading-relaxed">{copy.emptySubtitle}</p>
            </div>
            <button
              type="button"
              onClick={handleBrowseAll}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#D8B97A] hover:bg-[#E5CFA0] text-[#090E1A] text-sm font-bold transition-colors cursor-pointer"
            >
              <span>{copy.browseAllCta}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
            </button>
          </div>
        )}

        {/* GLOBE IDLE BOTTOM PROMPT BAR */}
        <AnimatePresence>
          {phase === 'globe' && !bypassGlobe && (
            <motion.div
              key="globe-bottom-cta"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.25 }}
              className="pointer-events-none mt-auto pb-8 sm:pb-10 px-6 flex flex-col items-center gap-3 text-center"
            >
              <p className="text-xs sm:text-sm text-slate-200/90 max-w-sm leading-relaxed">
                {copy.globeHint}
              </p>
              <button
                type="button"
                onClick={handleStartDive}
                data-testid="surprise-reveal-btn"
                className="pointer-events-auto inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-[#D8B97A] hover:bg-[#E5CFA0] text-[#090E1A] text-sm font-extrabold tracking-wide shadow-[0_10px_32px_rgba(216,185,122,0.28)] transition-colors cursor-pointer active:scale-[0.98]"
              >
                <Sparkles className="w-4 h-4" />
                <span>{copy.openCta}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* EDITORIAL PRODUCT GRID (Revealed after zoom/unroll OR directly in WebGL/reduced-motion fallback) */}
        <AnimatePresence mode="wait">
          {showEditorialGrid && activeCategory && (
            <motion.section
              key={activeCategory.slug}
              data-testid="surprise-editorial-grid"
              data-category-slug={activeCategory.slug}
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 18, scale: prefersReducedMotion ? 1 : 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 12, scale: prefersReducedMotion ? 1 : 0.985 }}
              transition={{ duration: prefersReducedMotion ? 0.18 : 0.36, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-auto flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-8 pb-10 pt-2"
            >
              <div className="max-w-6xl mx-auto">
                {/* Editorial Category Header */}
                <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 pb-6 mb-6 border-b border-white/12">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                      <span className="text-[#D8B97A] font-semibold">
                        {copy.formatInStockCount(activeCategory.products.length)}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        /
                      </span>
                      <span>{copy.formatCurrencyNote}</span>
                      {bypassGlobe && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            /
                          </span>
                          <span className="text-slate-400">{copy.reducedMotionHint}</span>
                        </>
                      )}
                    </div>
                    <h2
                      data-testid="surprise-category-title"
                      className="text-3xl sm:text-4xl lg:text-5xl font-bold text-white tracking-tight leading-[1.08]"
                      style={!isAr ? { fontFamily: 'var(--font-heading)' } : undefined}
                    >
                      {isAr ? activeCategory.nameAr : activeCategory.nameEn}
                    </h2>
                    {eligibleCategories.length === 1 && (
                      <p className="text-xs text-slate-400 pt-0.5">{copy.singleCategoryNote}</p>
                    )}
                  </div>

                  {/* Primary Action Bar: Surprise me again & Explore Category */}
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleSurpriseAgain}
                      data-testid="surprise-again-btn"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-[#D8B97A] hover:bg-[#E5CFA0] text-[#090E1A] text-xs sm:text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>{copy.rerollCta}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExploreCategory}
                      data-testid="surprise-explore-category-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full bg-[#0F172A] hover:bg-[#1E293B] border border-white/20 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{copy.browseCategoryCta}</span>
                      <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                    </button>
                  </div>
                </div>

                {/* Responsive Editorial Product Grid (clean 2-column mobile, zero overflow) */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                  {editorialCards.map((card, index) => (
                    <motion.button
                      key={card.id}
                      type="button"
                      data-testid="surprise-product-card"
                      onClick={() => handleProductClick(card.id)}
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: prefersReducedMotion ? 0.14 : 0.34,
                        delay: prefersReducedMotion ? 0 : Math.min(index * 0.045, 0.32),
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="group flex flex-col text-start bg-[#0C1324] hover:bg-[#101A31] border border-white/10 hover:border-[#D8B97A]/45 rounded-2xl overflow-hidden transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B97A]"
                    >
                      {/* Clean White Studio Frame matching storefront product photography */}
                      <div className="relative aspect-square w-full bg-white flex items-center justify-center p-3 sm:p-5 overflow-hidden">
                        <img
                          src={card.imageUrl}
                          alt={card.title}
                          loading="lazy"
                          onError={(e) => {
                            const fallback = getLocalProductFallbackByCategory(
                              activeCategory.nameEn
                            );
                            if (e.currentTarget.src !== fallback) {
                              e.currentTarget.src = fallback;
                            }
                          }}
                          className="w-full h-full object-contain transition-transform duration-500 ease-out group-hover:scale-105"
                        />
                        {card.discountPercent > 0 && (
                          <span className="absolute top-2.5 start-2.5 px-2 py-0.5 rounded-md bg-[#090E1A] text-[#E5CFA0] text-[10px] sm:text-[11px] font-bold tabular-nums">
                            <span dir="ltr">-{card.discountPercent}%</span>
                          </span>
                        )}
                      </div>

                      {/* Editorial Metadata & Formatted USD/LBP Price */}
                      <div className="flex-1 flex flex-col justify-between p-3 sm:p-4 gap-3 min-w-0">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] uppercase tracking-[0.16em] text-[#D8B97A] font-semibold truncate">
                              {card.brand}
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#D8B97A] shrink-0 transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 rtl:scale-x-[-1]" />
                          </div>
                          <h3 className="text-[13px] sm:text-sm font-semibold text-white leading-snug line-clamp-2">
                            {card.title}
                          </h3>
                          {card.variantSummary && (
                            <p className="text-[11px] text-slate-400 truncate">
                              {card.variantSummary}
                            </p>
                          )}
                        </div>

                        <div className="pt-2 border-t border-white/8 flex flex-col gap-0.5 text-start">
                          <div className="flex items-baseline gap-2 flex-wrap justify-start">
                            <span
                              dir="ltr"
                              className="text-sm sm:text-base font-bold text-white tabular-nums"
                            >
                              {card.formattedPrice}
                            </span>
                            {card.formattedOriginalPrice && (
                              <span
                                dir="ltr"
                                className="text-[11px] text-slate-500 line-through tabular-nums"
                              >
                                {card.formattedOriginalPrice}
                              </span>
                            )}
                          </div>
                          {card.formattedLbpPrice && (
                            <span className="text-[11px] text-slate-400 tabular-nums truncate">
                              {card.formattedLbpPrice}
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.button>
                  ))}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};

export default SurpriseMeOverlay;
