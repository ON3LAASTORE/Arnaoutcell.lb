import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { motion, useAnimationControls, useReducedMotion } from 'motion/react';
import { useShop } from '../context/ShopContext';
import {
  Search,
  ShoppingCart,
  Menu,
  X,
  ChevronDown,
  Heart,
  Sun,
  Moon,
  ShieldCheck,
  MapPin,
  Phone,
  Flame,
  Video,
  Scale,
  QrCode,
  Box,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { StoreLogo } from './StoreLogo';
import { GlobalSearch } from './GlobalSearch';
import { QuickSearchOverlay } from './QuickSearchOverlay';
import { HeaderCurrencyConverter } from './HeaderCurrencyConverter';
import {
  getHeaderSubNavLinks,
  isHeaderSubNavActive,
  SubNavLinkItem,
} from '../utils/headerSearchHelpers';
import { getHamburgerMenuItems, HamburgerMenuItem } from '../utils/navbarMenuHelpers';
import {
  CartActivitySnapshot,
  isCartCountIncrease,
  resolveCartBadgePulseKeyframes,
  resolveCartBadgeRemovalPulseKeyframes,
  resolveCartBadgeSpringConfig,
  shouldTriggerCartBadgeBounce,
} from '../utils/cartBadgeMotionHelpers';
import { getHapticAudioToggleCopy } from '../utils/hapticAudioHelpers';

export const Navbar: React.FC = () => {
  const {
    lang,
    t,
    setLang,
    cartCount,
    cartActivitySeq,
    setIsCartOpen,
    wishlist,
    currentView,
    setCurrentView,
    selectCategory,
    selectBrand,
    productCollectionPreset,
    setProductCollectionPreset,
    categories,
    isDarkMode,
    toggleDarkMode,
    isAudioFeedbackEnabled,
    toggleAudioFeedback,
    compareList,
    setIsCompareModalOpen,
    setIsQrScannerOpen,
    isQuickSearchOpen,
    setIsQuickSearchOpen,
  } = useShop();

  const toggleLanguage = () => setLang(lang === 'ar' ? 'en' : 'ar');

  const isArabic = lang === 'ar';

  const [categoriesDropdownOpen, setCategoriesDropdownOpen] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [cartBounceSeq, setCartBounceSeq] = useState<number>(0);
  const [isCartBouncing, setIsCartBouncing] = useState<boolean>(false);
  const [isCartPulsing, setIsCartPulsing] = useState<boolean>(false);
  const [isWishlistBouncing, setIsWishlistBouncing] = useState<boolean>(false);

  const categoriesDropdownRef = useRef<HTMLDivElement>(null);
  const prevCartSnapshotRef = useRef<CartActivitySnapshot | null>(null);
  const cartBounceTimerRef = useRef<number | null>(null);
  const prevWishlistCountRef = useRef<number | null>(null);
  const wishlistBounceTimerRef = useRef<number | null>(null);
  const prefersReducedMotion = useReducedMotion();
  const cartIconControls = useAnimationControls();
  const cartBadgeControls = useAnimationControls();
  const cartRingControls = useAnimationControls();
  const cartSecondaryRingControls = useAnimationControls();
  const wishlistIconControls = useAnimationControls();
  const wishlistBadgeControls = useAnimationControls();
  const wishlistRingControls = useAnimationControls();

  // Trigger bouncy Framer Motion spring animation on the header cart icon + badge whenever items are added or updated
  useEffect(() => {
    const prevSnapshot = prevCartSnapshotRef.current;
    const nextSnapshot: CartActivitySnapshot = {
      cartCount,
      activitySeq: cartActivitySeq,
    };

    const shouldBounce = shouldTriggerCartBadgeBounce(prevSnapshot, nextSnapshot);
    const shouldDoublePulse = isCartCountIncrease(prevSnapshot, nextSnapshot);
    prevCartSnapshotRef.current = nextSnapshot;

    if (!shouldBounce) {
      return;
    }

    const springConfig = resolveCartBadgeSpringConfig(prefersReducedMotion);
    const pulseConfig = shouldDoublePulse
      ? resolveCartBadgePulseKeyframes(prefersReducedMotion)
      : resolveCartBadgeRemovalPulseKeyframes(prefersReducedMotion);
    setCartBounceSeq((seq) => seq + 1);

    if (!springConfig.enabled || !pulseConfig.enabled) {
      return;
    }

    setIsCartBouncing(true);
    setIsCartPulsing(true);
    if (cartBounceTimerRef.current !== null) {
      window.clearTimeout(cartBounceTimerRef.current);
    }

    cartIconControls.stop();
    cartBadgeControls.stop();
    cartRingControls.stop();
    cartSecondaryRingControls.stop();

    cartIconControls.set(
      shouldDoublePulse
        ? springConfig.iconInitial
        : { y: 1.5, scale: 0.88, rotate: 6 }
    );
    void cartIconControls.start({
      ...springConfig.iconTarget,
      transition: springConfig.iconTransition,
    });

    cartBadgeControls.set(
      shouldDoublePulse
        ? springConfig.badgeInitial
        : { y: 2, scale: 0.8, rotate: 7 }
    );
    void cartBadgeControls.start({
      ...springConfig.badgeTarget,
      transition: springConfig.badgeTransition,
    });

    cartRingControls.set({
      scale: pulseConfig.primaryRing.scale[0],
      opacity: pulseConfig.primaryRing.opacity[0],
    });
    void cartRingControls.start({
      scale: pulseConfig.primaryRing.scale,
      opacity: pulseConfig.primaryRing.opacity,
      transition: {
        duration: pulseConfig.primaryRing.duration,
        times: pulseConfig.primaryRing.times,
        delay: pulseConfig.primaryRing.delay,
        ease: 'easeOut',
      },
    });

    if (shouldDoublePulse) {
      cartSecondaryRingControls.set({
        scale: pulseConfig.secondaryRing.scale[0],
        opacity: pulseConfig.secondaryRing.opacity[0],
      });
      void cartSecondaryRingControls.start({
        scale: pulseConfig.secondaryRing.scale,
        opacity: pulseConfig.secondaryRing.opacity,
        transition: {
          duration: pulseConfig.secondaryRing.duration,
          times: pulseConfig.secondaryRing.times,
          delay: pulseConfig.secondaryRing.delay,
          ease: 'easeOut',
        },
      });
    } else {
      cartSecondaryRingControls.set({ scale: 1, opacity: 0 });
    }

    cartBounceTimerRef.current = window.setTimeout(() => {
      setIsCartBouncing(false);
      setIsCartPulsing(false);
      cartBounceTimerRef.current = null;
    }, Math.max(springConfig.durationMs, pulseConfig.durationMs));
  }, [
    cartCount,
    cartActivitySeq,
    prefersReducedMotion,
    cartIconControls,
    cartBadgeControls,
    cartRingControls,
    cartSecondaryRingControls,
  ]);

  // Trigger bouncing spring animation on the header wishlist icon + badge on live count changes
  useEffect(() => {
    const prevCount = prevWishlistCountRef.current;
    prevWishlistCountRef.current = wishlist.length;

    if (prevCount === null || wishlist.length === prevCount) {
      return;
    }

    const springConfig = resolveCartBadgeSpringConfig(prefersReducedMotion);
    if (!springConfig.enabled) {
      return;
    }

    setIsWishlistBouncing(true);
    if (wishlistBounceTimerRef.current !== null) {
      window.clearTimeout(wishlistBounceTimerRef.current);
    }

    wishlistIconControls.set(springConfig.iconInitial);
    void wishlistIconControls.start({
      ...springConfig.iconTarget,
      transition: springConfig.iconTransition,
    });

    wishlistBadgeControls.set(springConfig.badgeInitial);
    void wishlistBadgeControls.start({
      ...springConfig.badgeTarget,
      transition: springConfig.badgeTransition,
    });

    wishlistRingControls.set({
      scale: springConfig.ring.initialScale,
      opacity: springConfig.ring.initialOpacity,
    });
    void wishlistRingControls.start({
      scale: springConfig.ring.targetScale,
      opacity: springConfig.ring.targetOpacity,
      transition: {
        duration: springConfig.ring.duration,
        ease: [0.16, 1, 0.3, 1],
      },
    });

    wishlistBounceTimerRef.current = window.setTimeout(() => {
      setIsWishlistBouncing(false);
      wishlistBounceTimerRef.current = null;
    }, springConfig.durationMs);
  }, [wishlist.length, prefersReducedMotion, wishlistIconControls, wishlistBadgeControls, wishlistRingControls]);

  useEffect(() => {
    return () => {
      if (cartBounceTimerRef.current !== null) {
        window.clearTimeout(cartBounceTimerRef.current);
      }
      if (wishlistBounceTimerRef.current !== null) {
        window.clearTimeout(wishlistBounceTimerRef.current);
      }
    };
  }, []);

  const subNavLinks = useMemo(() => getHeaderSubNavLinks(lang), [lang]);
  const mobileDrawerItems = useMemo(() => getHamburgerMenuItems(lang), [lang]);

  const handleNavigateSubLink = useCallback(
    (item: SubNavLinkItem) => {
      if (item.view === 'products') {
        selectCategory(null);
        selectBrand(null);
        setProductCollectionPreset(item.filterPreset || 'all');
      } else {
        setProductCollectionPreset('all');
        setCurrentView(item.view);
      }
      setCategoriesDropdownOpen(false);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectCategory, selectBrand, setProductCollectionPreset, setCurrentView]
  );

  const handleNavigateMobileItem = useCallback(
    (item: HamburgerMenuItem) => {
      if (item.view === 'products') {
        selectCategory(null);
        selectBrand(null);
        setProductCollectionPreset(item.filterPreset || 'all');
      } else {
        setProductCollectionPreset('all');
        setCurrentView(item.view);
      }
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [selectCategory, selectBrand, setProductCollectionPreset, setCurrentView]
  );

  // Close dropdowns on outside click or Escape
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (categoriesDropdownRef.current && !categoriesDropdownRef.current.contains(target)) {
        setCategoriesDropdownOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCategoriesDropdownOpen(false);
        setMobileMenuOpen(false);
        setIsQuickSearchOpen((prev) => !prev);
        return;
      }
      if (event.key === 'Escape') {
        setCategoriesDropdownOpen(false);
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [setIsQuickSearchOpen]);

  return (
    <header
      style={{
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 0px)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 0px)',
      }}
      className="relative md:sticky md:top-0 z-40 w-full max-w-full bg-[#161A1D] text-white border-b border-white/[0.08] shadow-[0_8px_28px_rgba(0,0,0,0.28)]"
    >
      {/* Top Main Header Row */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 lg:gap-8 py-3.5 sm:py-4">
          {/* Left Side: Brand Logo & Name */}
          <StoreLogo
            size="md"
            inverted={true}
            showTagline={false}
            onClick={() => {
              setProductCollectionPreset('all');
              setCurrentView('home');
              setMobileMenuOpen(false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />

          {/* Center: Global Search Component (Desktop & Tablet) */}
          <GlobalSearch
            variant="navbar"
            className="hidden md:block flex-1 max-w-xl"
            onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
          />

          {/* Right Side: Streamlined Actions (USD/LBP Converter + Quick Search + Cart + Mobile Menu Trigger) */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <HeaderCurrencyConverter variant="desktop" className="hidden md:block" />
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setIsQuickSearchOpen(true);
              }}
              data-testid="mobile-overlay-search-btn"
              aria-label={isArabic ? 'فتح نافذة البحث السريع' : 'Open Quick Search Overlay'}
              className="md:hidden p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/[0.08] border border-white/10 transition-colors cursor-pointer"
            >
              <Search className="w-5 h-5 text-[#00BAF2]" />
            </button>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              data-testid="header-cart-button"
              aria-label={isArabic ? `سلة التسوق (${cartCount})` : `Shopping Cart (${cartCount})`}
              className="group relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-white hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]"
            >
              <div className="relative flex items-center justify-center">
                <motion.span
                  animate={cartIconControls}
                  className="inline-flex items-center justify-center will-change-transform"
                >
                  <ShoppingCart className="w-5 h-5 text-white group-hover:text-[#00BAF2] transition-colors" />
                </motion.span>
                <span className="relative ml-2 rtl:ml-0 rtl:mr-2 inline-flex items-center justify-center">
                  <motion.span
                    aria-hidden="true"
                    data-testid="header-cart-pulse-ring"
                    initial={{ scale: 1, opacity: 0 }}
                    animate={cartRingControls}
                    className="pointer-events-none absolute inset-0 origin-center rounded-full border-2 border-[#00BAF2] shadow-[0_0_10px_rgba(0,186,242,0.55)] will-change-transform"
                  />
                  <motion.span
                    aria-hidden="true"
                    data-testid="header-cart-pulse-ring-echo"
                    initial={{ scale: 1, opacity: 0 }}
                    animate={cartSecondaryRingControls}
                    className="pointer-events-none absolute inset-0 origin-center rounded-full border border-[#38BDF8] will-change-transform"
                  />
                  <motion.span
                    data-testid="header-cart-count"
                    data-cart-bouncing={isCartBouncing ? 'true' : 'false'}
                    data-cart-pulsing={isCartPulsing ? 'true' : 'false'}
                    data-cart-bounce-seq={cartBounceSeq}
                    data-cart-motion="spring"
                    animate={cartBadgeControls}
                    className={`relative origin-center inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#00BAF2] text-[#0B1117] text-[11px] font-bold tabular-nums leading-none will-change-transform transition-shadow duration-300 ${
                      isCartPulsing
                        ? 'shadow-[0_0_0_4px_rgba(0,186,242,0.45),0_4px_18px_rgba(0,186,242,0.85)]'
                        : 'shadow-[0_2px_8px_rgba(0,186,242,0.35)]'
                    }`}
                  >
                    {cartCount}
                  </motion.span>
                </span>
              </div>
            </button>

            {/* Mobile Hamburger Menu Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden p-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/[0.08] border border-white/10 transition-colors cursor-pointer"
              aria-label={isArabic ? 'فتح القائمة' : 'Toggle navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Global Search Bar + Compact Live USD/LBP Converter */}
        <div className="relative md:hidden pb-3.5 flex items-center gap-2">
          <GlobalSearch
            isMobile={true}
            variant="navbar"
            className="flex-1 min-w-0"
            onOpenQuickSearch={() => setIsQuickSearchOpen(true)}
            onCloseMobileMenu={() => setMobileMenuOpen(false)}
          />
          <HeaderCurrencyConverter variant="mobile" />
        </div>
      </div>

      {/* Sub-Navbar / Horizontal Navigation Links (Desktop) */}
      <nav
        aria-label={isArabic ? 'التنقل الرئيسي' : 'Main Navigation'}
        className="hidden md:block border-t border-white/[0.08] bg-[#161A1D]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-11 gap-4">
            {/* Primary Horizontal Nav Links */}
            <div className="flex items-center gap-4 lg:gap-6 min-w-0">
              {subNavLinks.map((item) => {
                const isActive = isHeaderSubNavActive(item, currentView, productCollectionPreset);

                if (item.hasCategoriesDropdown) {
                  return (
                    <div
                      key={item.id}
                      ref={categoriesDropdownRef}
                      className="relative shrink-0"
                      onMouseEnter={() => setCategoriesDropdownOpen(true)}
                      onMouseLeave={() => setCategoriesDropdownOpen(false)}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleNavigateSubLink(item);
                        }}
                        aria-expanded={categoriesDropdownOpen}
                        aria-haspopup="menu"
                        className={`inline-flex items-center gap-1 py-2 text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'text-[#00BAF2]'
                            : 'text-[#CBD5E1] hover:text-white'
                        }`}
                      >
                        <span>{item.label}</span>
                        <ChevronDown className="w-3.5 h-3.5 opacity-80" />
                      </button>

                      {categoriesDropdownOpen && (
                        <div className="absolute top-full left-0 rtl:left-auto rtl:right-0 w-72 bg-[#1E2328] border border-white/10 rounded-xl shadow-2xl p-2 z-50">
                          <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#00BAF2] border-b border-white/[0.08] mb-1 flex items-center justify-between">
                            <span>{isArabic ? 'الأقسام الرئيسية' : 'Departments'}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentView('categories');
                                setCategoriesDropdownOpen(false);
                              }}
                              className="text-xs font-medium text-slate-300 hover:text-white underline cursor-pointer"
                            >
                              {isArabic ? 'عرض الكل' : 'View all'}
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-0.5 max-h-80 overflow-y-auto">
                            <button
                              type="button"
                              data-testid="nav-3d-showcase-link"
                              onClick={() => {
                                setCurrentView('3d-showcase');
                                setCategoriesDropdownOpen(false);
                              }}
                              className="w-full text-left rtl:text-right px-3 py-2 rounded-lg text-[13px] font-semibold text-[#38BDF8] bg-[#007AFF]/10 hover:bg-[#007AFF]/20 transition-colors cursor-pointer flex items-center justify-between mb-1"
                            >
                              <span className="truncate">
                                {isArabic ? 'عارض 3D للهواتف والماك بوك' : '3D Smartphones & MacBooks'}
                              </span>
                              <span className="text-[11px] font-mono">3D →</span>
                            </button>
                            <button
                              type="button"
                              data-testid="nav-warranty-check-link"
                              onClick={() => {
                                setCurrentView('warranty');
                                setCategoriesDropdownOpen(false);
                              }}
                              className="w-full text-left rtl:text-right px-3 py-2 rounded-lg text-[13px] font-medium text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors cursor-pointer flex items-center justify-between mb-1"
                            >
                              <span className="truncate">
                                {isArabic ? 'التحقق من الكفالة (IMEI)' : 'Warranty Check (IMEI)'}
                              </span>
                              <span className="text-[11px] font-mono rtl:rotate-180">→</span>
                            </button>
                            <button
                              type="button"
                              data-testid="nav-trade-in-link"
                              onClick={() => {
                                setCurrentView('trade-in');
                                setCategoriesDropdownOpen(false);
                              }}
                              className="w-full text-left rtl:text-right px-3 py-2 rounded-lg text-[13px] font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 transition-colors cursor-pointer flex items-center justify-between mb-1"
                            >
                              <span className="truncate">
                                {isArabic ? 'حاسبة استبدال الهاتف' : 'Trade-In Estimator'}
                              </span>
                              <span className="text-[11px] font-mono rtl:rotate-180">→</span>
                            </button>
                            {categories.slice(0, 10).map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => {
                                  selectCategory(cat.slug);
                                  setCategoriesDropdownOpen(false);
                                }}
                                className="w-full text-left rtl:text-right px-3 py-2 rounded-lg text-[13px] font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer flex items-center justify-between"
                              >
                                <span className="truncate">{isArabic ? cat.nameAr : cat.name}</span>
                                <span className="text-[11px] text-slate-400 rtl:rotate-180">→</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`nav-sublink-${item.id}`}
                    onClick={() => handleNavigateSubLink(item)}
                    className={`py-2 text-[13px] lg:text-[13.5px] font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 relative ${
                      isActive
                        ? 'text-[#00BAF2]'
                        : item.isAccent
                        ? 'text-[#38BDF8] hover:text-[#7DD3FC]'
                        : 'text-[#CBD5E1] hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Clean Text Utility Links (No Pills) */}
            <div className="flex items-center gap-3.5 lg:gap-5 shrink-0 text-[12.5px] font-medium text-[#9CA3AF]">
              <button
                type="button"
                data-testid="navbar-overlay-search-btn"
                onClick={() => setIsQuickSearchOpen(true)}
                aria-label={isArabic ? 'بحث سريع فوري' : 'Open Quick Search Overlay (Cmd/Ctrl+K)'}
                title={isArabic ? 'البحث السريع (⌘K)' : 'Quick Search Overlay (⌘K)'}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-[#00BAF2]" />
                <span>{isArabic ? 'بحث فوري' : 'Quick Search'}</span>
                <kbd className="hidden lg:inline-block text-[10px] font-mono text-slate-400 border border-white/15 rounded px-1 py-0.2">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                data-testid="navbar-qr-scanner-button"
                onClick={() => setIsQrScannerOpen(true)}
                aria-label={isArabic ? 'مسح رمز QR للبحث عن منتج' : 'Scan Product QR Code'}
                title={isArabic ? 'مسح رمز QR للبحث عن منتج' : 'Scan Product QR Code'}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <QrCode className="w-3.5 h-3.5 text-[#00BAF2]" />
                <span>{isArabic ? 'مسح QR' : 'Scan QR'}</span>
              </button>

              <button
                type="button"
                data-testid="navbar-compare-button"
                onClick={() => setIsCompareModalOpen(true)}
                aria-label={
                  isArabic
                    ? `مقارنة المنتجات (${compareList.length})`
                    : `Compare Products (${compareList.length})`
                }
                title={isArabic ? 'مقارنة المنتجات جنباً إلى جنب' : 'Compare Products Side-by-Side'}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Scale className="w-3.5 h-3.5 text-[#00BAF2]" />
                <span>{isArabic ? 'مقارنة' : 'Compare'}</span>
                {compareList.length > 0 && (
                  <span className="tabular-nums text-[#00BAF2] font-bold">({compareList.length})</span>
                )}
              </button>

              <button
                type="button"
                data-testid="navbar-wishlist-btn"
                onClick={() => setCurrentView('wishlist')}
                aria-label={`${t.wishlist} (${wishlist.length})`}
                title={`${t.wishlist} (${wishlist.length})`}
                className={`group relative inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentView === 'wishlist' ? 'text-white' : 'hover:text-white'
                }`}
              >
                <motion.span
                  animate={wishlistIconControls}
                  className="inline-flex items-center justify-center will-change-transform"
                >
                  <Heart
                    className={`w-3.5 h-3.5 transition-colors ${
                      wishlist.length > 0
                        ? 'text-rose-400 fill-current'
                        : 'group-hover:text-rose-300'
                    }`}
                  />
                </motion.span>
                <span className="relative inline-flex items-center justify-center">
                  <motion.span
                    aria-hidden="true"
                    initial={{ scale: 1, opacity: 0 }}
                    animate={wishlistRingControls}
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-rose-400 will-change-transform"
                  />
                  <motion.span
                    data-testid="navbar-wishlist-count"
                    data-wishlist-bouncing={isWishlistBouncing ? 'true' : 'false'}
                    animate={wishlistBadgeControls}
                    className={`relative inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold tabular-nums leading-none will-change-transform transition-colors ${
                      wishlist.length > 0
                        ? 'bg-rose-500 text-white shadow-[0_2px_8px_rgba(244,63,94,0.4)]'
                        : 'bg-white/10 text-slate-300 group-hover:bg-white/20 group-hover:text-white'
                    }`}
                  >
                    {wishlist.length}
                  </motion.span>
                </span>
              </button>

              <button
                type="button"
                onClick={toggleLanguage}
                aria-label={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
                className="hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {isArabic ? 'EN' : 'عربي'}
              </button>

              <button
                type="button"
                data-testid="theme-toggle-button"
                onClick={(e) => toggleDarkMode(e.currentTarget)}
                aria-label={isDarkMode ? t.lightMode : t.darkMode}
                aria-pressed={isDarkMode}
                title={isDarkMode ? t.lightMode : t.darkMode}
                className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.08] active:scale-90 transition-all duration-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]"
              >
                <span key={isDarkMode ? 'sun' : 'moon'} className="oaa-theme-icon-pop">
                  {isDarkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
                </span>
              </button>

              {(() => {
                const audioCopy = getHapticAudioToggleCopy(lang, isAudioFeedbackEnabled);
                return (
                  <button
                    type="button"
                    data-testid="audio-feedback-toggle"
                    data-sound="toggle"
                    onClick={toggleAudioFeedback}
                    aria-label={audioCopy.ariaLabel}
                    aria-pressed={isAudioFeedbackEnabled}
                    title={audioCopy.title}
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-md active:scale-90 transition-all duration-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2] ${
                      isAudioFeedbackEnabled
                        ? 'text-[#38BDF8] bg-white/[0.08] hover:bg-white/[0.14]'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {isAudioFeedbackEnabled ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => setCurrentView('admin')}
                aria-label={t.adminPortal}
                title={t.adminPortal}
                className="hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden w-full bg-[#161A1D] border-t border-white/[0.08] px-4 pt-3 pb-24 space-y-3 shadow-xl">
          <div className="flex flex-col gap-0.5">
            {mobileDrawerItems.map((item) => {
              const isSpecialOffer = Boolean(item.isHighlighted);
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`mobile-menu-item-${item.id}`}
                  onClick={() => handleNavigateMobileItem(item)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm transition-colors cursor-pointer text-left rtl:text-right ${
                    isSpecialOffer
                      ? 'text-[#38BDF8] font-semibold bg-white/[0.05] hover:bg-white/[0.08]'
                      : 'text-slate-200 font-medium hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.iconType === 'flame' && <Flame className="w-4 h-4 text-[#00BAF2] shrink-0" />}
                    {item.iconType === 'box' && <Box className="w-4 h-4 text-[#00BAF2] shrink-0" />}
                    {item.iconType === 'video' && <Video className="w-4 h-4 text-[#00BAF2] shrink-0" />}
                    <span>{item.label}</span>
                  </span>
                  <span className="text-xs text-slate-400 rtl:rotate-180">→</span>
                </button>
              );
            })}
            <button
              type="button"
              data-testid="mobile-menu-trade-in-link"
              onClick={() => {
                setCurrentView('trade-in');
                setMobileMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 transition-colors cursor-pointer text-left rtl:text-right mt-1"
            >
              <span>{isArabic ? 'حاسبة استبدال الهاتف' : 'Trade-In Estimator'}</span>
              <span className="text-xs text-sky-300/80 rtl:rotate-180">→</span>
            </button>
          </div>

          <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-3 text-xs text-slate-300">
            <div className="flex items-center justify-between gap-3">
              <a
                href="tel:70773067"
                className="inline-flex items-center gap-1.5 text-[#00BAF2] font-semibold whitespace-nowrap shrink-0"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span dir="ltr">70 773 067</span>
              </a>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleLanguage}
                  className="px-2 py-1 rounded-md text-slate-200 hover:text-white hover:bg-white/[0.08] font-semibold whitespace-nowrap cursor-pointer"
                >
                  {isArabic ? 'English' : 'العربية'}
                </button>
                <button
                  type="button"
                  data-testid="mobile-theme-toggle-button"
                  onClick={(e) => toggleDarkMode(e.currentTarget)}
                  aria-label={isDarkMode ? t.lightMode : t.darkMode}
                  aria-pressed={isDarkMode}
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-200 hover:text-white hover:bg-white/[0.08] active:scale-90 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]"
                >
                  <span key={isDarkMode ? 'mobile-sun' : 'mobile-moon'} className="oaa-theme-icon-pop">
                    {isDarkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                  </span>
                </button>
                {(() => {
                  const audioCopy = getHapticAudioToggleCopy(lang, isAudioFeedbackEnabled);
                  return (
                    <button
                      type="button"
                      data-testid="mobile-audio-feedback-toggle"
                      data-sound="toggle"
                      onClick={toggleAudioFeedback}
                      aria-label={audioCopy.ariaLabel}
                      aria-pressed={isAudioFeedbackEnabled}
                      title={audioCopy.title}
                      className={`inline-flex items-center justify-center w-7 h-7 rounded-md active:scale-90 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2] ${
                        isAudioFeedbackEnabled
                          ? 'text-[#38BDF8] bg-white/[0.08] hover:bg-white/[0.14]'
                          : 'text-slate-200 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      {isAudioFeedbackEnabled ? (
                        <Volume2 className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                data-testid="mobile-menu-qr-scanner-button"
                onClick={() => {
                  setIsQrScannerOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="text-[#00BAF2] hover:text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 shrink-0" />
                <span>{isArabic ? 'مسح QR' : 'Scan QR'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCompareModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="text-[#00BAF2] hover:text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isArabic ? 'مقارنة' : 'Compare'}
                  {compareList.length > 0 ? ` (${compareList.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCurrentView('admin');
                  setMobileMenuOpen(false);
                }}
                className="text-slate-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t.adminPortal}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCurrentView('contact');
              setMobileMenuOpen(false);
            }}
            className="w-full flex items-center gap-2 pt-2 text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            <MapPin className="w-3.5 h-3.5 text-[#00BAF2] shrink-0" />
            <span>{t.saidaStore}</span>
          </button>
        </div>
      )}

      {/* Full-Screen Voice & Quick Search Overlay */}
      <QuickSearchOverlay
        isOpen={isQuickSearchOpen}
        onClose={() => setIsQuickSearchOpen(false)}
      />
    </header>
  );
};
