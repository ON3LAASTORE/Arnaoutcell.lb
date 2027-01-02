import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  Product,
  Category,
  Brand,
  MarketingVideo,
  CartItem,
  Order,
  StoreSettings,
  Language,
  ProductVariant,
} from '../types';
import { translations } from '../locales/translations';
import {
  CATALOG_UPDATED_EVENT,
  initStorage,
  getProducts,
  getCategories,
  getBrands,
  getMarketingVideos,
  getStoreSettings,
  createOrder as createOrderStorage,
  saveProducts,
  saveCategories,
} from '../services/storageService';
import { fetchDynamicCategories } from '../services/categoryFirestoreService';
import { initializeStorefrontData } from '../services/storefrontDataService';
import { hydrateProductsWithServerOverlay } from '../services/productFirestoreService';
import { deriveSpecialOfferProducts, storefrontCache } from '../utils/storefrontCacheHelpers';
import {
  validateAddToCompare,
  toggleCompareList,
  assignCompareSlot,
  swapComparePair as swapComparePairHelper,
} from '../utils/compareHelpers';
import {
  RECENTLY_VIEWED_STORAGE_KEY,
  recordRecentlyViewedId,
  parseStoredRecentlyViewedIds,
  resolveRecentlyViewedProducts,
} from '../utils/recentlyViewedHelpers';
import { safeStorageSetItem } from '../utils/storageQuotaHelpers';
import {
  mergeImportedWishlistIds,
  parseStoredWishlistIds,
  toggleWishlistProductId,
} from '../utils/wishlistHelpers';
import {
  LANGUAGE_STORAGE_KEY,
  DIRECTION_TRANSITION_DURATION_MS,
  applyDocumentLanguageDirection,
  normalizeLanguage,
  readStoredLanguage,
  persistStoredLanguage,
  syncLanguageSettingImmediately,
} from '../utils/languageToggleHelpers';
import {
  HAPTIC_AUDIO_STORAGE_KEY,
  parseStoredHapticAudioPref,
  playHapticSound,
  serializeHapticAudioPref,
} from '../utils/hapticAudioHelpers';
import {
  ToastEnqueueInput,
  ToastMessage,
  buildCartToastInput,
  buildCouponRemovedToastInput,
  buildCouponToastInput,
  buildWishlistToastInput,
  dismissToast as dismissToastFromList,
  enqueueToast,
} from '../utils/toastHelpers';
import {
  THEME_STORAGE_KEY,
  THEME_TRANSITION_DURATION_MS,
  ThemeTransitionSource,
  applyDocumentThemeClass,
  createThemeTransitionController,
} from '../utils/themeTransitionHelpers';
import { ProductCollectionPreset } from '../utils/navbarMenuHelpers';
import { extractResetTokenFromLocation } from '../services/authService';
import {
  PromoValidationResult,
  resolveCartItemUnitPrice,
  sanitizeCartQuantity,
  validateAndCalculatePromoDiscount,
} from '../utils/checkoutHelpers';
import type { SearchFilterMode } from '../utils/globalSearchHelpers';
import {
  parseDynamicNavigationLocation,
  parseProductDeepLink,
} from '../utils/seoMetaHelpers';
import { syncDynamicNavigationHistory } from '../utils/seoMetaManager';
import { getApiFetchCredentials, resolveApiUrl } from '../utils/apiUrlHelpers';
import {
  DEFAULT_PARALLEL_LBP_RATE,
  LBP_RATE_PREF_STORAGE_KEY,
  parseStoredLbpRatePref,
  sanitizeLbpRate,
  serializeLbpRatePref,
} from '../utils/currencyRateHelpers';

export interface CatalogFilterOptions {
  categorySlug?: string | null;
  brandName?: string | null;
  searchQuery?: string;
  searchFilterMode?: SearchFilterMode;
  navigate?: boolean;
}

interface ShopContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  isSwitchingLanguage: boolean;
  t: typeof translations.en;
  products: Product[];
  offers: Product[];
  categories: Category[];
  categoriesLoading: boolean;
  categoriesError: string | null;
  refreshCategories: (force?: boolean) => Promise<void>;
  brands: Brand[];
  marketingVideos: MarketingVideo[];
  storeSettings: StoreSettings;
  storefrontLoading: boolean;
  storefrontStale: boolean;
  storefrontError: string | null;
  refreshStorefront: (force?: boolean) => Promise<void>;
  refreshData: () => void;

  // Cart
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    color?: string,
    variant?: ProductVariant,
    colorImage?: string,
    colorPriceAdjustment?: number,
    openDrawer?: boolean
  ) => void;
  addBundleToCart: (
    baseProduct: Product,
    accessories: Array<{
      product: Product;
      bundleId: string;
      bundleTitle: string;
      bundleDiscountPct: number;
    }>,
    openDrawer?: boolean
  ) => void;
  removeFromCart: (productId: string, color?: string, variantId?: string, bundleId?: string) => void;
  updateCartQuantity: (
    productId: string,
    quantity: number,
    color?: string,
    variantId?: string,
    bundleId?: string
  ) => void;
  clearCart: () => void;
  cartCount: number;
  cartActivitySeq: number;
  cartSubtotal: number;
  promoCode: string;
  cartDiscount: number;
  applyPromoCode: (code: string, deliveryFee?: number) => PromoValidationResult;
  clearPromoCode: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;

  // Wishlist
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  importWishlistIds: (productIds: readonly string[]) => number;
  isInWishlist: (productId: string) => boolean;
  sharedWishlistId: string | null;
  sharedWishlistItemsParam: string | null;
  clearSharedWishlistView: () => void;

  // Compare Products (Max 3, with dedicated 2-slot side-by-side actions)
  compareList: Product[];
  addToCompare: (product: Product) => { success: boolean; message?: string };
  removeFromCompare: (productId: string) => void;
  clearCompareList: () => void;
  toggleCompare: (product: Product) => void;
  selectCompareSlot: (slotIndex: 0 | 1, product: Product) => void;
  swapComparePair: () => void;
  setComparePair: (pair: Product[]) => void;
  isInCompare: (productId: string) => boolean;
  isCompareModalOpen: boolean;
  setIsCompareModalOpen: (open: boolean) => void;
  isQrScannerOpen: boolean;
  setIsQrScannerOpen: (open: boolean) => void;
  isQuickSearchOpen: boolean;
  setIsQuickSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isSurpriseMeOpen: boolean;
  setIsSurpriseMeOpen: (open: boolean) => void;

  // Navigation & Filtering
  currentView: string;
  setCurrentView: (view: string) => void;
  selectedProductId: string | null;
  selectedVariantId: string | null;
  setSelectedVariantId: (variantId: string | null) => void;
  selectedProductColor: string | null;
  setSelectedProductColor: (color: string | null) => void;
  activeDetailProductOverride: Product | null;
  setActiveDetailProductOverride: (product: Product | null) => void;
  viewProductDetail: (productId: string, openAsModal?: boolean, variantId?: string) => void;
  selectedCategorySlug: string | null;
  selectCategory: (slug: string | null) => void;
  selectedBrandName: string | null;
  selectBrand: (brandName: string | null) => void;
  productCollectionPreset: ProductCollectionPreset;
  setProductCollectionPreset: (preset: ProductCollectionPreset) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  searchFilterMode: SearchFilterMode;
  setSearchFilterMode: (mode: SearchFilterMode) => void;
  applyCatalogFilters: (options: CatalogFilterOptions) => void;

  // Modals & Active state
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  quickSpecsProduct: Product | null;
  setQuickSpecsProduct: (product: Product | null) => void;
  spinPreviewProduct: Product | null;
  setSpinPreviewProduct: (product: Product | null) => void;
  arPreviewProduct: Product | null;
  setArPreviewProduct: (product: Product | null) => void;
  recentlyViewedProducts: Product[];
  recordProductView: (productId: string) => void;
  removeFromRecentlyViewed: (productId: string) => void;
  clearRecentlyViewed: () => void;
  lastCompletedOrder: Order | null;
  setLastCompletedOrder: (order: Order | null) => void;
  submitOrder: (orderData: Omit<Order, 'id' | 'orderDate' | 'statusHistory'>) => Order;
  generateWhatsAppOrderUrl: (
    order:
      | Partial<Order>
      | {
          items: CartItem[];
          customer?: Partial<Order['customer']>;
          total?: number;
          discount?: number;
          paymentMethod?: Order['paymentMethod'];
        }
  ) => string;

  // Theme / Dark Mode
  isDarkMode: boolean;
  isSwitchingTheme: boolean;
  toggleDarkMode: (source?: ThemeTransitionSource) => void;
  setDarkMode: (dark: boolean, source?: ThemeTransitionSource) => void;

  // Subtle Web Audio Haptic Feedback
  isAudioFeedbackEnabled: boolean;
  setAudioFeedbackEnabled: (enabled: boolean) => void;
  toggleAudioFeedback: () => void;

  // Floating Toast Notifications
  toasts: ToastMessage[];
  pushToast: (input: ToastEnqueueInput) => void;
  dismissToast: (id: string) => void;

  // Live USD to LBP Parallel Market Rate
  lbpRate: number;
  liveLbpRate: number;
  lbpRateSource: 'live' | 'fallback' | 'custom';
  lbpRateFetchedAt: string | null;
  isRefreshingLbpRate: boolean;
  hasCustomLbpRate: boolean;
  refreshLbpRate: (force?: boolean) => Promise<void>;
  setCustomLbpRate: (rate: number | null) => void;
}

const ShopContext = createContext<ShopContextType | undefined>(undefined);

export const ShopProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window !== 'undefined') {
      const initial = readStoredLanguage(window.localStorage);
      if (typeof document !== 'undefined') {
        applyDocumentLanguageDirection(initial, document.documentElement, document.body);
      }
      return initial;
    }
    return 'en';
  });
  const [isSwitchingLanguage, setIsSwitchingLanguage] = useState<boolean>(false);
  const langTransitionTimerRef = useRef<number | null>(null);

  // Dark Mode Theme State & Persistence
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        if (saved) return saved === 'dark';
        return true;
      } catch {
        return true;
      }
    }
    return true;
  });
  const [isSwitchingTheme, setIsSwitchingTheme] = useState<boolean>(false);
  const isDarkModeRef = useRef<boolean>(isDarkMode);
  isDarkModeRef.current = isDarkMode;
  const themeTransitionControllerRef = useRef(
    createThemeTransitionController(THEME_TRANSITION_DURATION_MS)
  );

  // Subtle Web Audio Haptic Feedback preference (default off until user opts in)
  const [isAudioFeedbackEnabled, setIsAudioFeedbackEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      try {
        return parseStoredHapticAudioPref(window.localStorage.getItem(HAPTIC_AUDIO_STORAGE_KEY));
      } catch {
        return false;
      }
    }
    return false;
  });
  const isAudioFeedbackEnabledRef = useRef<boolean>(isAudioFeedbackEnabled);
  isAudioFeedbackEnabledRef.current = isAudioFeedbackEnabled;

  const setAudioFeedbackEnabled = useCallback((enabled: boolean) => {
    const next = Boolean(enabled);
    const wasEnabled = isAudioFeedbackEnabledRef.current;
    isAudioFeedbackEnabledRef.current = next;
    setIsAudioFeedbackEnabled(next);
    if (typeof window !== 'undefined') {
      safeStorageSetItem(
        window.localStorage,
        HAPTIC_AUDIO_STORAGE_KEY,
        serializeHapticAudioPref(next)
      );
    }
    if (next && !wasEnabled) {
      playHapticSound('toggleOn', { force: true });
    }
  }, []);

  const toggleAudioFeedback = useCallback(() => {
    setAudioFeedbackEnabled(!isAudioFeedbackEnabledRef.current);
  }, [setAudioFeedbackEnabled]);

  // Floating Toast Notifications state (wishlist, cart, coupon feedback)
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastSeqRef = useRef<number>(0);

  const pushToast = useCallback((input: ToastEnqueueInput) => {
    toastSeqRef.current += 1;
    const id = `toast-${toastSeqRef.current}-${Date.now()}`;
    setToasts((prev) => enqueueToast(prev, input, Date.now(), id));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => dismissToastFromList(prev, id));
  }, []);

  const langRef = useRef<Language>(lang);
  langRef.current = lang;

  // Synchronize document.documentElement 'dark' class on mount / state updates
  useEffect(() => {
    if (typeof document !== 'undefined') {
      applyDocumentThemeClass(
        isDarkMode,
        document.documentElement,
        typeof window !== 'undefined' ? window.localStorage : null
      );
    }
  }, [isDarkMode]);

  useEffect(() => {
    const controller = themeTransitionControllerRef.current;
    return () => {
      if (typeof document !== 'undefined' && typeof window !== 'undefined') {
        controller.cleanup(document, window);
      }
    };
  }, []);

  const setDarkMode = useCallback((dark: boolean, source?: ThemeTransitionSource) => {
    const nextDark = Boolean(dark);
    if (nextDark === isDarkModeRef.current) {
      if (typeof document !== 'undefined') {
        applyDocumentThemeClass(
          nextDark,
          document.documentElement,
          typeof window !== 'undefined' ? window.localStorage : null
        );
      }
      return;
    }

    isDarkModeRef.current = nextDark;

    if (typeof document === 'undefined' || typeof window === 'undefined') {
      setIsDarkMode(nextDark);
      return;
    }

    themeTransitionControllerRef.current.run({
      nextIsDark: nextDark,
      source,
      doc: document,
      win: window,
      storage: window.localStorage,
      applyUpdate: () => {
        try {
          flushSync(() => {
            setIsDarkMode(nextDark);
            setIsSwitchingTheme(true);
          });
        } catch {
          setIsDarkMode(nextDark);
          setIsSwitchingTheme(true);
        }
      },
      onSettled: () => {
        setIsSwitchingTheme(false);
      },
    });
  }, []);

  const toggleDarkMode = useCallback(
    (source?: ThemeTransitionSource) => {
      setDarkMode(!isDarkModeRef.current, source);
    },
    [setDarkMode]
  );

  const [products, setProducts] = useState<Product[]>([]);
  const [offers, setOffers] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState<boolean>(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [marketingVideos, setMarketingVideos] = useState<MarketingVideo[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(() => getStoreSettings());
  const [storefrontLoading, setStorefrontLoading] = useState<boolean>(true);
  const [storefrontStale, setStorefrontStale] = useState<boolean>(false);
  const [storefrontError, setStorefrontError] = useState<string | null>(null);

  // Views & Routing state (supports /product/:id, /category/:slug, /brand/:name, /offers, /categories, etc.)
  const initialRoute =
    typeof window !== 'undefined'
      ? parseDynamicNavigationLocation(window.location)
      : {
          view: 'home',
          productId: null,
          variantId: null,
          color: null,
          categorySlug: null,
          brandName: null,
          searchQuery: '',
          collectionPreset: 'all' as ProductCollectionPreset,
        };

  const [currentView, setCurrentViewState] = useState<string>(() => {
    if (extractResetTokenFromLocation()) return 'admin';
    return initialRoute.view || 'home';
  });
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    () => initialRoute.productId
  );
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => initialRoute.variantId
  );
  const [selectedProductColor, setSelectedProductColor] = useState<string | null>(
    () => initialRoute.color
  );
  const [activeDetailProductOverride, setActiveDetailProductOverride] = useState<Product | null>(
    null
  );

  const [sharedWishlistId, setSharedWishlistId] = useState<string | null>(
    () => initialRoute.sharedWishlistId || null
  );
  const [sharedWishlistItemsParam, setSharedWishlistItemsParam] = useState<string | null>(
    () => initialRoute.sharedWishlistItems || null
  );

  const isPopstateNavRef = useRef<boolean>(false);
  const hasMountedRouteSyncRef = useRef<boolean>(false);
  const lastBaseRouteKeyRef = useRef<string>('');

  const setCurrentView = useCallback((view: string) => {
    setCurrentViewState(view);
    setQuickViewProductState(null);
    setQuickSpecsProductState(null);
    setSpinPreviewProductState(null);
    setArPreviewProductState(null);
    setIsCartOpen(false);
    setIsCompareModalOpen(false);
    setIsQrScannerOpen(false);
    setIsQuickSearchOpen(false);
    setIsSurpriseMeOpen(false);
    if (view !== 'product-detail') {
      setSelectedProductColor(null);
      setActiveDetailProductOverride(null);
    }
    if (view !== 'wishlist') {
      setSharedWishlistId(null);
      setSharedWishlistItemsParam(null);
    }
  }, []);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string | null>(
    () => initialRoute.categorySlug
  );
  const [selectedBrandName, setSelectedBrandName] = useState<string | null>(
    () => initialRoute.brandName
  );
  const [productCollectionPreset, setProductCollectionPreset] = useState<ProductCollectionPreset>(
    () => initialRoute.collectionPreset || 'all'
  );
  const [searchQuery, setSearchQueryState] = useState<string>(
    () => initialRoute.searchQuery || ''
  );
  const [searchFilterMode, setSearchFilterMode] = useState<SearchFilterMode>('all');

  const setSearchQuery = useCallback((query: string) => {
    setSearchQueryState(query);
    if (!query.trim()) {
      setSearchFilterMode('all');
    }
  }, []);

  // Cart & Wishlist
  const [cart, setCart] = useState<CartItem[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('arnaout_cart');
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    }
    return [];
  });
  const [cartActivitySeq, setCartActivitySeq] = useState<number>(0);
  const [promoCode, setPromoCode] = useState<string>('');
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [wishlist, setWishlist] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        return parseStoredWishlistIds(localStorage.getItem('arnaout_wishlist'));
      } catch {
        return [];
      }
    }
    return [];
  });

  const [quickViewProduct, setQuickViewProductState] = useState<Product | null>(null);
  const [quickSpecsProduct, setQuickSpecsProductState] = useState<Product | null>(null);
  const [spinPreviewProduct, setSpinPreviewProductState] = useState<Product | null>(null);
  const [arPreviewProduct, setArPreviewProductState] = useState<Product | null>(null);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        return parseStoredRecentlyViewedIds(localStorage.getItem(RECENTLY_VIEWED_STORAGE_KEY));
      } catch {
        return [];
      }
    }
    return [];
  });
  const [lastCompletedOrder, setLastCompletedOrder] = useState<Order | null>(null);

  // Compare Products State & Persistence (up to 3 products)
  const [compareList, setCompareList] = useState<Product[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('arnaout_compare_list');
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    }
    return [];
  });
  const [isCompareModalOpen, setIsCompareModalOpen] = useState<boolean>(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState<boolean>(false);
  const [isQuickSearchOpen, setIsQuickSearchOpen] = useState<boolean>(false);
  const [isSurpriseMeOpen, setIsSurpriseMeOpen] = useState<boolean>(false);

  // Live USD to LBP Parallel Market Rate State
  const [liveLbpRate, setLiveLbpRate] = useState<number>(DEFAULT_PARALLEL_LBP_RATE);
  const [lbpRateFeedSource, setLbpRateFeedSource] = useState<'live' | 'fallback'>('fallback');
  const [lbpRateFetchedAt, setLbpRateFetchedAt] = useState<string | null>(null);
  const [isRefreshingLbpRate, setIsRefreshingLbpRate] = useState<boolean>(false);
  const [customLbpRate, setCustomLbpRateState] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return parseStoredLbpRatePref(window.localStorage.getItem(LBP_RATE_PREF_STORAGE_KEY)).customRate;
    } catch {
      return null;
    }
  });

  const refreshLbpRate = useCallback(async (force: boolean = false) => {
    if (typeof fetch !== 'function') return;
    setIsRefreshingLbpRate(true);
    try {
      const url = resolveApiUrl(force ? '/api/rates/lbp?refresh=1' : '/api/rates/lbp');
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        credentials: getApiFetchCredentials(url),
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        rate?: unknown;
        source?: 'live' | 'fallback';
        fetchedAt?: string;
      } | null;
      if (data && typeof data.rate === 'number' && Number.isFinite(data.rate)) {
        setLiveLbpRate(sanitizeLbpRate(data.rate));
        setLbpRateFeedSource(data.source === 'live' ? 'live' : 'fallback');
        if (typeof data.fetchedAt === 'string') {
          setLbpRateFetchedAt(data.fetchedAt);
        }
      }
    } catch {
      // Keep fallback or cached rate cleanly offline
    } finally {
      setIsRefreshingLbpRate(false);
    }
  }, []);

  const setCustomLbpRate = useCallback((nextRate: number | null) => {
    const resolved = nextRate === null ? null : sanitizeLbpRate(nextRate);
    setCustomLbpRateState(resolved);
    if (typeof window !== 'undefined') {
      try {
        const existing = parseStoredLbpRatePref(
          window.localStorage.getItem(LBP_RATE_PREF_STORAGE_KEY)
        );
        safeStorageSetItem(
          window.localStorage,
          LBP_RATE_PREF_STORAGE_KEY,
          serializeLbpRatePref({
            ...existing,
            customRate: resolved,
          })
        );
      } catch {
        // Ignore storage error
      }
    }
  }, []);

  useEffect(() => {
    void refreshLbpRate(false);
  }, [refreshLbpRate]);

  const hasCustomLbpRate = customLbpRate !== null;
  const lbpRate = customLbpRate !== null ? customLbpRate : liveLbpRate;
  const lbpRateSource: 'live' | 'fallback' | 'custom' = hasCustomLbpRate
    ? 'custom'
    : lbpRateFeedSource;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        safeStorageSetItem(window.localStorage, 'arnaout_compare_list', JSON.stringify(compareList));
      } catch {
        // storage fallback
      }
    }
  }, [compareList]);

  const addToCompare = (product: Product) => {
    const validation = validateAddToCompare(compareList, product);
    if (!validation.canAdd) {
      return {
        success: false,
        message: lang === 'ar' ? validation.messageAr : validation.messageEn,
      };
    }
    setCompareList((prev) => [...prev, product]);
    return { success: true };
  };

  const removeFromCompare = (productId: string) => {
    setCompareList((prev) => prev.filter((p) => p.id !== productId));
  };

  const clearCompareList = () => {
    setCompareList([]);
  };

  const toggleCompare = (product: Product) => {
    const res = toggleCompareList(compareList, product);
    setCompareList(res.updatedList);
  };

  const selectCompareSlot = (slotIndex: 0 | 1, product: Product) => {
    setCompareList((prev) => assignCompareSlot(prev, slotIndex, product));
  };

  const swapComparePair = () => {
    setCompareList((prev) => swapComparePairHelper(prev));
  };

  const setComparePair = (pair: Product[]) => {
    setCompareList(pair.slice(0, 2));
  };

  const isInCompare = (productId: string) => {
    return compareList.some((p) => p.id === productId);
  };

  const refreshData = useCallback(() => {
    const cachedProducts = storefrontCache.readEntry<Product[]>('products')?.data;
    const latestProducts = cachedProducts && cachedProducts.length > 0 ? cachedProducts : getProducts();
    const latestOffers = deriveSpecialOfferProducts(latestProducts);
    storefrontCache.writeEntry('offers', latestOffers, 'local');
    const cachedCategories = storefrontCache.readEntry<Category[]>('categories')?.data;
    const latestCategories =
      cachedCategories && cachedCategories.length > 0 ? cachedCategories : getCategories();
    const cachedBrands = storefrontCache.readEntry<Brand[]>('brands')?.data;
    const latestBrands = cachedBrands && cachedBrands.length > 0 ? cachedBrands : getBrands();

    setProducts(latestProducts);
    setOffers(latestOffers);
    setCategories(latestCategories);
    setBrands(latestBrands);
    setMarketingVideos(getMarketingVideos());
    setStoreSettings(getStoreSettings());
  }, []);

  const refreshCategories = useCallback(async (force = false) => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      const liveCategories = await fetchDynamicCategories({ forceRefresh: force });
      if (liveCategories.length > 0) {
        setCategories(liveCategories);
        saveCategories(liveCategories);
      }
    } catch (err) {
      setCategoriesError(err instanceof Error ? err.message : 'Unable to load categories.');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  const refreshStorefront = useCallback(async (force = false) => {
    setStorefrontLoading(true);
    setCategoriesLoading(true);
    setStorefrontError(null);
    setCategoriesError(null);
    try {
      const snapshot = await initializeStorefrontData({ forceRefresh: force });
      if (snapshot.products.length > 0) {
        setProducts(snapshot.products);
        setOffers(snapshot.offers);
        saveProducts(snapshot.products);
      }
      if (snapshot.categories.length > 0) {
        setCategories(snapshot.categories);
        saveCategories(snapshot.categories);
      }
      if (snapshot.brands.length > 0) {
        setBrands(snapshot.brands);
      }
      setStorefrontStale(snapshot.isStale);
      if (snapshot.error) {
        setStorefrontError(snapshot.error);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load storefront catalog.';
      setStorefrontError(msg);
      setCategoriesError(msg);
      setStorefrontStale(true);
    } finally {
      setStorefrontLoading(false);
      setCategoriesLoading(false);
    }
  }, []);

  // Batched storefront initialization on mount using cache-first TTL + deduplicated getDocs
  // (avoids multiple concurrent cold queries and open-ended storefront onSnapshot listeners)
  useEffect(() => {
    initStorage();
    refreshData();

    let cleanupLocationListeners: (() => void) | undefined;
    if (typeof window !== 'undefined') {
      const syncFromLocation = (isBrowserPop = false) => {
        if (extractResetTokenFromLocation()) {
          setCurrentViewState('admin');
          return;
        }
        const parsed = parseDynamicNavigationLocation(window.location);
        const deepLink = parseProductDeepLink(window.location);

        if (isBrowserPop) {
          isPopstateNavRef.current = true;
        }

        if (deepLink.productId || parsed.view === 'product-detail') {
          setSelectedProductId(parsed.productId);
          setSelectedVariantId(parsed.variantId);
          setSelectedProductColor(parsed.color);
          setActiveDetailProductOverride(null);
          setQuickViewProductState(null);
          setQuickSpecsProductState(null);
          setSharedWishlistId(null);
          setSharedWishlistItemsParam(null);
          setCurrentViewState('product-detail');
        } else {
          setSelectedProductId(null);
          setSelectedVariantId(null);
          setSelectedProductColor(null);
          setActiveDetailProductOverride(null);
          setQuickViewProductState(null);
          setQuickSpecsProductState(null);
          setIsCartOpen(false);
          setIsCompareModalOpen(false);
          setIsQrScannerOpen(false);
          setIsQuickSearchOpen(false);
          setIsSurpriseMeOpen(false);
          setSelectedCategorySlug(parsed.categorySlug);
          setSelectedBrandName(parsed.brandName);
          setSearchQueryState(parsed.searchQuery || '');
          setProductCollectionPreset(parsed.collectionPreset || 'all');
          setSharedWishlistId(parsed.sharedWishlistId || null);
          setSharedWishlistItemsParam(parsed.sharedWishlistItems || null);
          setCurrentViewState(parsed.view || 'home');
        }

        if (parsed.lang) {
          const nextLang = parsed.lang;
          setLangState((prev) => (nextLang !== prev ? nextLang : prev));
        }
      };

      const handlePopOrHash = () => syncFromLocation(true);
      syncFromLocation(false);
      window.addEventListener('popstate', handlePopOrHash);
      window.addEventListener('hashchange', handlePopOrHash);

      cleanupLocationListeners = () => {
        window.removeEventListener('popstate', handlePopOrHash);
        window.removeEventListener('hashchange', handlePopOrHash);
      };
    }

    let isMounted = true;
    setStorefrontLoading(true);
    setCategoriesLoading(true);

    // Coordinate server catalog overlay hydration BEFORE storefront init completes so
    // cold/refreshed browsers never flash or overwrite local/server additions with stale cache.
    const cachedBootProducts = storefrontCache.readEntry<Product[]>('products')?.data;
    const bootProducts =
      cachedBootProducts && cachedBootProducts.length > 0 ? cachedBootProducts : getProducts();
    hydrateProductsWithServerOverlay(bootProducts, true, false)
      .then((hydrated) => {
        if (!isMounted) return;
        if (hydrated.changed) {
          setProducts(hydrated.products);
          setOffers(deriveSpecialOfferProducts(hydrated.products));
          saveProducts(hydrated.products);
        }
        return initializeStorefrontData();
      })
      .then((snapshot) => {
        if (!isMounted || !snapshot) return;
        if (snapshot.products.length > 0) {
          setProducts(snapshot.products);
          setOffers(snapshot.offers);
          if (!snapshot.fromCache || snapshot.products.length !== bootProducts.length) {
            saveProducts(snapshot.products);
          }
        }
        if (snapshot.categories.length > 0) {
          setCategories(snapshot.categories);
          if (!snapshot.fromCache) {
            saveCategories(snapshot.categories);
          }
        }
        if (snapshot.brands.length > 0) {
          setBrands(snapshot.brands);
        }
        setStorefrontStale(snapshot.isStale);
        setStorefrontError(snapshot.error);
        setCategoriesError(null);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = err instanceof Error ? err.message : 'Unable to load storefront catalog.';
        setStorefrontError(msg);
        setCategoriesError(msg);
        setStorefrontStale(true);
      })
      .finally(() => {
        if (isMounted) {
          setStorefrontLoading(false);
          setCategoriesLoading(false);
        }
      });

    return () => {
      isMounted = false;
      cleanupLocationListeners?.();
    };
  }, [refreshData]);

  // Keep HTML lang, dir, .rtl/.dir-transitioning classes, and localStorage synchronized globally
  useEffect(() => {
    if (typeof document !== 'undefined') {
      applyDocumentLanguageDirection(lang, document.documentElement, document.body, {
        isTransitioning: isSwitchingLanguage,
      });
    }
    persistStoredLanguage(typeof window !== 'undefined' ? window.localStorage : null, lang);
  }, [lang, isSwitchingLanguage]);

  // Synchronize language setting and catalog updates across views and tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleCatalogUpdate = () => {
      refreshData();
    };
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === LANGUAGE_STORAGE_KEY && event.newValue) {
        const synced = normalizeLanguage(event.newValue);
        setLangState(synced);
        if (typeof document !== 'undefined') {
          applyDocumentLanguageDirection(synced, document.documentElement, document.body);
        }
      }
      if (
        event.key === 'arnaout_cell_products_v2' ||
        event.key === 'arnaout_storefront_cache_v1_products'
      ) {
        refreshData();
      }
    };
    window.addEventListener(CATALOG_UPDATED_EVENT, handleCatalogUpdate);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener(CATALOG_UPDATED_EVENT, handleCatalogUpdate);
      window.removeEventListener('storage', handleStorageChange);
      if (langTransitionTimerRef.current !== null) {
        window.clearTimeout(langTransitionTimerRef.current);
      }
    };
  }, [refreshData]);

  // Persist cart & reset promo code if cart becomes empty
  useEffect(() => {
    safeStorageSetItem(typeof window !== 'undefined' ? window.localStorage : null, 'arnaout_cart', JSON.stringify(cart));
    if (cart.length === 0 && promoCode) {
      setPromoCode('');
    }
  }, [cart, promoCode]);

  // Persist wishlist
  useEffect(() => {
    safeStorageSetItem(typeof window !== 'undefined' ? window.localStorage : null, 'arnaout_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  // Persist recently viewed product IDs (max 5)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      safeStorageSetItem(window.localStorage, RECENTLY_VIEWED_STORAGE_KEY, JSON.stringify(recentlyViewedIds));
    }
  }, [recentlyViewedIds]);

  const recordProductView = (productId: string) => {
    const normalized = typeof productId === 'string' ? productId.trim() : '';
    if (!normalized) return;
    setRecentlyViewedIds((prev) => (prev[0] === normalized ? prev : recordRecentlyViewedId(prev, normalized)));
  };

  const removeFromRecentlyViewed = (productId: string) => {
    setRecentlyViewedIds((prev) => prev.filter((id) => id !== productId));
  };

  const clearRecentlyViewed = () => {
    setRecentlyViewedIds([]);
  };

  const setQuickViewProduct = (product: Product | null) => {
    setSelectedVariantId(null);
    if (product) {
      setQuickSpecsProductState(null);
      setSpinPreviewProductState(null);
      setArPreviewProductState(null);
    }
    if (product?.id) {
      recordProductView(product.id);
    }
    setQuickViewProductState(product);
  };

  const setQuickSpecsProduct = (product: Product | null) => {
    if (product) {
      setQuickViewProductState(null);
      setSpinPreviewProductState(null);
      setArPreviewProductState(null);
    }
    if (product?.id) {
      recordProductView(product.id);
    }
    setQuickSpecsProductState(product);
  };

  const setSpinPreviewProduct = (product: Product | null) => {
    if (product) {
      setQuickViewProductState(null);
      setQuickSpecsProductState(null);
      setArPreviewProductState(null);
    }
    if (product?.id) {
      recordProductView(product.id);
    }
    setSpinPreviewProductState(product);
  };

  const setArPreviewProduct = (product: Product | null) => {
    if (product) {
      setQuickViewProductState(null);
      setQuickSpecsProductState(null);
      setSpinPreviewProductState(null);
    }
    if (product?.id) {
      recordProductView(product.id);
    }
    setArPreviewProductState(product);
  };

  const recentlyViewedProducts = resolveRecentlyViewedProducts(recentlyViewedIds, products);

  const setLang = (newLang: Language) => {
    const normalized = normalizeLanguage(newLang);
    if (normalized === lang) {
      // Still guarantee storage and document lang remain in sync if externally modified
      syncLanguageSettingImmediately({
        nextLang: normalized,
        storage: typeof window !== 'undefined' ? window.localStorage : null,
        htmlEl: typeof document !== 'undefined' ? document.documentElement : null,
        bodyEl: typeof document !== 'undefined' ? document.body : null,
      });
      return;
    }

    // Persist in localStorage and update html[lang], dir, and .rtl immediately upon toggle
    syncLanguageSettingImmediately({
      nextLang: normalized,
      storage: typeof window !== 'undefined' ? window.localStorage : null,
      htmlEl: typeof document !== 'undefined' ? document.documentElement : null,
      bodyEl: typeof document !== 'undefined' ? document.body : null,
      isTransitioning: true,
    });

    setIsSwitchingLanguage(true);
    setLangState(normalized);

    if (typeof window !== 'undefined') {
      if (langTransitionTimerRef.current !== null) {
        window.clearTimeout(langTransitionTimerRef.current);
      }
      langTransitionTimerRef.current = window.setTimeout(() => {
        setIsSwitchingLanguage(false);
        langTransitionTimerRef.current = null;
      }, DIRECTION_TRANSITION_DURATION_MS);
    } else {
      setIsSwitchingLanguage(false);
    }
  };

  // State refresh handler lives above initialization effect so effects keep stable reference

  const addToCart = (
    product: Product,
    quantity = 1,
    color?: string,
    variant?: ProductVariant,
    colorImage?: string,
    colorPriceAdjustment?: number,
    openDrawer = true
  ) => {
    const maxStock = variant ? variant.stock : product.stock;
    const boundedInitialQty = sanitizeCartQuantity(quantity, maxStock);
    if (boundedInitialQty <= 0) {
      return;
    }

    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (item) =>
          item.product.id === product.id &&
          item.selectedColor === color &&
          item.selectedVariant?.id === variant?.id &&
          !item.bundleId
      );

      const hasAdj =
        typeof colorPriceAdjustment === 'number' &&
        Number.isFinite(colorPriceAdjustment) &&
        colorPriceAdjustment !== 0;

      if (existingIndex > -1) {
        const updated = [...prev];
        const nextQty = sanitizeCartQuantity(updated[existingIndex].quantity + boundedInitialQty, maxStock);
        if (nextQty <= 0) {
          return prev;
        }
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: nextQty,
          ...(colorImage ? { selectedColorImage: colorImage } : {}),
          ...(hasAdj ? { colorPriceAdjustment } : {}),
        };
        return updated;
      } else {
        return [
          ...prev,
          {
            product,
            quantity: boundedInitialQty,
            selectedColor: color,
            selectedVariant: variant,
            ...(colorImage ? { selectedColorImage: colorImage } : {}),
            ...(hasAdj ? { colorPriceAdjustment } : {}),
          },
        ];
      }
    });
    setCartActivitySeq((seq) => seq + 1);
    playHapticSound('cartAdd', { enabled: isAudioFeedbackEnabledRef.current });
    const activeLang = langRef.current;
    const productTitle = activeLang === 'ar' ? product.nameAr || product.name : product.name;
    const thumb = colorImage || variant?.image || product.images?.[0];
    pushToast(
      buildCartToastInput('added', activeLang, {
        productTitle,
        thumbnailUrl: thumb,
        quantity: boundedInitialQty,
        variantLabel: variant?.name,
        color,
        dedupeKey: `cart-item:${product.id}:${variant?.id || ''}:${color || ''}`,
        showViewCartAction: !openDrawer,
      })
    );
    if (openDrawer) {
      setIsCartOpen(true);
    }
  };

  const addBundleToCart = (
    baseProduct: Product,
    accessories: Array<{
      product: Product;
      bundleId: string;
      bundleTitle: string;
      bundleDiscountPct: number;
    }>,
    openDrawer = true
  ) => {
    const safeBaseQty = sanitizeCartQuantity(1, baseProduct.stock);
    if (safeBaseQty <= 0) {
      return;
    }

    setCart((prev) => {
      const updated = [...prev];

      const baseIndex = updated.findIndex(
        (item) =>
          item.product.id === baseProduct.id &&
          !item.selectedColor &&
          !item.selectedVariant?.id &&
          !item.bundleId
      );

      if (baseIndex > -1) {
        const nextQty = sanitizeCartQuantity(updated[baseIndex].quantity + 1, baseProduct.stock);
        if (nextQty > 0) {
          updated[baseIndex] = { ...updated[baseIndex], quantity: nextQty };
        }
      } else {
        updated.push({
          product: baseProduct,
          quantity: safeBaseQty,
        });
      }

      for (const acc of accessories) {
        const safeAccQty = sanitizeCartQuantity(1, acc.product.stock);
        if (safeAccQty <= 0) continue;
        const accIndex = updated.findIndex(
          (item) =>
            item.product.id === acc.product.id &&
            !item.selectedColor &&
            !item.selectedVariant?.id &&
            item.bundleId === acc.bundleId
        );
        if (accIndex > -1) {
          const nextQty = sanitizeCartQuantity(updated[accIndex].quantity + 1, acc.product.stock);
          if (nextQty > 0) {
            updated[accIndex] = {
              ...updated[accIndex],
              quantity: nextQty,
              bundleDiscountPct: acc.bundleDiscountPct,
              bundleTitle: acc.bundleTitle,
            };
          }
        } else {
          updated.push({
            product: acc.product,
            quantity: safeAccQty,
            bundleId: acc.bundleId,
            bundleTitle: acc.bundleTitle,
            bundleDiscountPct: acc.bundleDiscountPct,
          });
        }
      }

      return updated;
    });

    setCartActivitySeq((seq) => seq + 1);
    playHapticSound('cartAdd', { enabled: isAudioFeedbackEnabledRef.current });
    const activeLang = langRef.current;
    const baseTitle = activeLang === 'ar' ? baseProduct.nameAr || baseProduct.name : baseProduct.name;
    pushToast(
      buildCartToastInput('bundleAdded', activeLang, {
        productTitle: baseTitle,
        thumbnailUrl: baseProduct.images?.[0],
        accessoryCount: accessories.length,
        dedupeKey: `cart-bundle:${baseProduct.id}`,
        showViewCartAction: !openDrawer,
      })
    );
    if (openDrawer) {
      setIsCartOpen(true);
    }
  };

  const removeFromCart = (
    productId: string,
    color?: string,
    variantId?: string,
    bundleId?: string
  ) => {
    const existingItem = cart.find(
      (item) =>
        item.product.id === productId &&
        item.selectedColor === color &&
        item.selectedVariant?.id === variantId &&
        item.bundleId === bundleId
    );
    setCart((prev) =>
      prev.filter(
        (item) =>
          !(
            item.product.id === productId &&
            item.selectedColor === color &&
            item.selectedVariant?.id === variantId &&
            item.bundleId === bundleId
          )
      )
    );
    setCartActivitySeq((seq) => seq + 1);
    if (existingItem) {
      const activeLang = langRef.current;
      const productTitle =
        activeLang === 'ar'
          ? existingItem.product.nameAr || existingItem.product.name
          : existingItem.product.name;
      pushToast(
        buildCartToastInput('removed', activeLang, {
          productTitle,
          thumbnailUrl:
            existingItem.selectedColorImage ||
            existingItem.selectedVariant?.image ||
            existingItem.product.images?.[0],
          dedupeKey: `cart-item:${productId}:${variantId || ''}:${color || ''}:${bundleId || ''}`,
        })
      );
    }
  };

  const updateCartQuantity = (
    productId: string,
    quantity: number,
    color?: string,
    variantId?: string,
    bundleId?: string
  ) => {
    const existingTarget = cart.find(
      (item) =>
        item.product.id === productId &&
        item.selectedColor === color &&
        item.selectedVariant?.id === variantId &&
        item.bundleId === bundleId
    );
    if (!existingTarget) return;

    const maxStock = existingTarget.selectedVariant
      ? existingTarget.selectedVariant.stock
      : existingTarget.product.stock;
    const clampedQty = sanitizeCartQuantity(quantity, maxStock);
    const didChange = clampedQty !== existingTarget.quantity;

    setCart((prev) => {
      const target = prev.find(
        (item) =>
          item.product.id === productId &&
          item.selectedColor === color &&
          item.selectedVariant?.id === variantId &&
          item.bundleId === bundleId
      );
      if (!target) return prev;
      if (clampedQty <= 0) {
        return prev.filter(
          (item) =>
            !(
              item.product.id === productId &&
              item.selectedColor === color &&
              item.selectedVariant?.id === variantId &&
              item.bundleId === bundleId
            )
        );
      }
      return prev.map((item) => {
        if (
          item.product.id === productId &&
          item.selectedColor === color &&
          item.selectedVariant?.id === variantId &&
          item.bundleId === bundleId
        ) {
          return { ...item, quantity: clampedQty };
        }
        return item;
      });
    });
    setCartActivitySeq((seq) => seq + 1);

    if (didChange) {
      const activeLang = langRef.current;
      const productTitle =
        activeLang === 'ar'
          ? existingTarget.product.nameAr || existingTarget.product.name
          : existingTarget.product.name;
      const thumb =
        existingTarget.selectedColorImage ||
        existingTarget.selectedVariant?.image ||
        existingTarget.product.images?.[0];
      const dedupeKey = `cart-item:${productId}:${variantId || ''}:${color || ''}:${bundleId || ''}`;
      if (clampedQty <= 0) {
        pushToast(
          buildCartToastInput('removed', activeLang, {
            productTitle,
            thumbnailUrl: thumb,
            dedupeKey,
          })
        );
      } else {
        pushToast(
          buildCartToastInput('quantityUpdated', activeLang, {
            productTitle,
            thumbnailUrl: thumb,
            quantity: clampedQty,
            dedupeKey,
            showViewCartAction: false,
          })
        );
      }
    }
  };

  const clearCart = () => {
    const hadItems = cart.length > 0;
    setCart([]);
    setPromoCode('');
    setCartActivitySeq((seq) => seq + 1);
    if (hadItems) {
      pushToast(buildCartToastInput('cleared', langRef.current));
    }
  };

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartSubtotal = cart.reduce((sum, item) => {
    const itemPrice = resolveCartItemUnitPrice(item);
    return Number((sum + itemPrice * item.quantity).toFixed(2));
  }, 0);

  const promoResult = promoCode
    ? validateAndCalculatePromoDiscount(promoCode, cartSubtotal)
    : null;
  const cartDiscount = promoResult && promoResult.isValid ? promoResult.discount : 0;

  const applyPromoCode = (code: string, deliveryFee?: number): PromoValidationResult => {
    const result = validateAndCalculatePromoDiscount(code, cartSubtotal, deliveryFee);
    if (result.isValid) {
      setPromoCode(result.normalizedCode);
      pushToast(buildCouponToastInput(result, langRef.current));
    }
    return result;
  };

  const clearPromoCode = () => {
    const prevCode = promoCode;
    setPromoCode('');
    if (prevCode) {
      pushToast(buildCouponRemovedToastInput(prevCode, langRef.current));
    }
  };

  const toggleWishlist = (productId: string) => {
    const wasInWishlist = wishlist.includes(productId);
    setWishlist((prev) => toggleWishlistProductId(prev, productId));
    const product = products.find((p) => p.id === productId);
    const activeLang = langRef.current;
    const productTitle = product
      ? activeLang === 'ar'
        ? product.nameAr || product.name
        : product.name
      : undefined;
    pushToast(
      buildWishlistToastInput(wasInWishlist ? 'removed' : 'added', activeLang, {
        productId,
        productTitle,
        thumbnailUrl: product?.images?.[0],
      })
    );
  };

  const importWishlistIds = (productIds: readonly string[]): number => {
    const merged = mergeImportedWishlistIds(wishlist, productIds);
    if (merged.addedCount > 0) {
      setWishlist(merged.nextIds);
      pushToast(
        buildWishlistToastInput('imported', langRef.current, {
          addedCount: merged.addedCount,
        })
      );
    }
    return merged.addedCount;
  };

  const clearSharedWishlistView = useCallback(() => {
    setSharedWishlistId(null);
    setSharedWishlistItemsParam(null);
  }, []);

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  // Synchronize dynamic navigation state to clean crawler-indexable browser URLs
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const baseKey = `${currentView}::${selectedProductId || ''}::${selectedCategorySlug || ''}::${selectedBrandName || ''}::${productCollectionPreset}::${sharedWishlistId || ''}::${sharedWishlistItemsParam || ''}`;
    if (!hasMountedRouteSyncRef.current) {
      hasMountedRouteSyncRef.current = true;
      lastBaseRouteKeyRef.current = baseKey;
      // Upgrade legacy `#/...` URLs in-place without adding an extra history entry
      if (window.location.hash && window.location.hash.startsWith('#/')) {
        syncDynamicNavigationHistory(
          {
            currentView,
            productId: selectedProductId,
            variantId: selectedVariantId,
            color: selectedProductColor,
            categorySlug: selectedCategorySlug,
            brandName: selectedBrandName,
            searchQuery,
            collectionPreset: productCollectionPreset,
            sharedWishlistId,
            sharedWishlistItems: sharedWishlistItemsParam,
          },
          { replace: true }
        );
      }
      return;
    }

    if (isPopstateNavRef.current) {
      isPopstateNavRef.current = false;
      lastBaseRouteKeyRef.current = baseKey;
      return;
    }

    const isSameBaseRoute = lastBaseRouteKeyRef.current === baseKey;
    lastBaseRouteKeyRef.current = baseKey;

    syncDynamicNavigationHistory(
      {
        currentView,
        productId: selectedProductId,
        variantId: selectedVariantId,
        color: selectedProductColor,
        categorySlug: selectedCategorySlug,
        brandName: selectedBrandName,
        searchQuery,
        collectionPreset: productCollectionPreset,
        sharedWishlistId,
        sharedWishlistItems: sharedWishlistItemsParam,
      },
      { replace: isSameBaseRoute }
    );
  }, [
    currentView,
    selectedProductId,
    selectedVariantId,
    selectedProductColor,
    selectedCategorySlug,
    selectedBrandName,
    searchQuery,
    productCollectionPreset,
    sharedWishlistId,
    sharedWishlistItemsParam,
  ]);

  const viewProductDetail = (productId: string, openAsModal = true, variantId?: string) => {
    if (productId) {
      recordProductView(productId);
    }
    setSelectedProductId(productId);
    setSelectedVariantId(variantId || null);
    setSelectedProductColor(null);
    setActiveDetailProductOverride(null);
    const p = products.find((item) => item.id === productId);
    if (openAsModal && p) {
      setQuickSpecsProductState(null);
      setQuickViewProductState(p);
    } else {
      setQuickViewProductState(null);
      setQuickSpecsProductState(null);
      setCurrentViewState('product-detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const selectCategory = (slug: string | null) => {
    setSelectedCategorySlug(slug);
    setSelectedBrandName(null);
    setProductCollectionPreset('all');
    if (slug) {
      setSearchQuery('');
      setSearchFilterMode('all');
    }
    setCurrentView('products');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectBrand = (brandName: string | null) => {
    setSelectedBrandName(brandName);
    setSelectedCategorySlug(null);
    setProductCollectionPreset('all');
    if (brandName) {
      setSearchQuery('');
      setSearchFilterMode('all');
    }
    setCurrentView('products');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const applyCatalogFilters = useCallback(
    ({
      categorySlug = null,
      brandName = null,
      searchQuery: nextQuery = '',
      searchFilterMode: nextMode = 'all',
      navigate = true,
    }: CatalogFilterOptions) => {
      const normalizedQuery = nextQuery.trim();
      setSelectedCategorySlug(categorySlug || null);
      setSelectedBrandName(brandName || null);
      setProductCollectionPreset('all');
      setSearchQueryState(nextQuery);
      setSearchFilterMode(normalizedQuery ? nextMode : 'all');
      if (navigate) {
        setCurrentView('products');
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    []
  );

  const submitOrder = (orderData: Omit<Order, 'id' | 'orderDate' | 'statusHistory'>): Order => {
    const order = createOrderStorage(orderData, products);
    setLastCompletedOrder(order);
    clearCart();
    refreshData(); // Refresh product stocks
    return order;
  };

  // Generate WhatsApp Order link for store
  const generateWhatsAppOrderUrl = (
    order:
      | Partial<Order>
      | {
          items: CartItem[];
          customer?: Partial<Order['customer']>;
          total?: number;
          discount?: number;
          paymentMethod?: Order['paymentMethod'];
        }
  ): string => {
    const phone = storeSettings.whatsapp || '96170773067';
    let text = `*New Order Inquiry - ${storeSettings.storeName || 'ON ALAA STORE'} (${storeSettings.phone || '70 773 067'})* 🏠\n\n`;

    if ('id' in order && order.id) {
      text += `*Order Reference:* ${order.id}\n`;
    }
    if (order.customer?.fullName) {
      text += `*Customer:* ${order.customer.fullName}\n`;
      text += `*Phone:* ${order.customer.phone || ''}\n`;
      text += `*Area:* ${order.customer.cityArea || ''}\n`;
      text += `*Address:* ${order.customer.addressLine || ''}\n\n`;
    }

    text += `*Ordered Items:*\n`;
    const items: Array<CartItem | Order['items'][number]> = order.items || cart;
    items.forEach((item, idx: number) => {
      const isOrderItem = 'productName' in item;
      const name = isOrderItem ? item.productName : item.product?.name || 'Item';
      const price = isOrderItem ? item.price : resolveCartItemUnitPrice(item);
      const itemColor = isOrderItem ? item.color : item.selectedColor;
      const itemVariant = isOrderItem ? item.variantName : item.selectedVariant?.name;
      const variantDistinct =
        itemVariant &&
        itemVariant.trim().toLowerCase() !== (itemColor || '').trim().toLowerCase()
          ? itemVariant
          : undefined;
      const detailsList = [itemColor, variantDistinct].filter(Boolean);
      const detailsText = detailsList.length > 0 ? ` (${detailsList.join(' • ')})` : '';
      const lineTotal = Number((price * item.quantity).toFixed(2));
      text += `${idx + 1}. ${name}${detailsText} x${item.quantity} - $${lineTotal}\n`;
    });

    const discount = Number(order.discount) || 0;
    if (discount > 0) {
      text += `\n*Promo Discount:* -$${discount} USD`;
    }
    const total = order.total !== undefined ? order.total : Math.max(0, cartSubtotal - cartDiscount);
    text += `\n*Total Amount:* $${total} USD`;
    if ('paymentMethod' in order && order.paymentMethod) {
      text += `\n*Payment Method:* ${order.paymentMethod.toUpperCase()}`;
    }
    text += `\n\n_Thank you for contacting ${storeSettings.storeName || 'ON ALAA STORE'} (Chouf • All Lebanon Delivery)!_`;

    return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  };

  const t = translations[lang];

  return (
    <ShopContext.Provider
      value={{
        lang,
        setLang,
        isSwitchingLanguage,
        t,
        products,
        offers,
        categories,
        categoriesLoading,
        categoriesError,
        refreshCategories,
        brands,
        marketingVideos,
        storeSettings,
        storefrontLoading,
        storefrontStale,
        storefrontError,
        refreshStorefront,
        refreshData,
        cart,
        addToCart,
        addBundleToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        cartCount,
        cartActivitySeq,
        cartSubtotal,
        promoCode,
        cartDiscount,
        applyPromoCode,
        clearPromoCode,
        isCartOpen,
        setIsCartOpen,
        wishlist,
        toggleWishlist,
        importWishlistIds,
        isInWishlist,
        sharedWishlistId,
        sharedWishlistItemsParam,
        clearSharedWishlistView,
        compareList,
        addToCompare,
        removeFromCompare,
        clearCompareList,
        toggleCompare,
        selectCompareSlot,
        swapComparePair,
        setComparePair,
        isInCompare,
        isCompareModalOpen,
        setIsCompareModalOpen,
        isQrScannerOpen,
        setIsQrScannerOpen,
        isQuickSearchOpen,
        setIsQuickSearchOpen,
        isSurpriseMeOpen,
        setIsSurpriseMeOpen,
        currentView,
        setCurrentView,
        selectedProductId,
        selectedVariantId,
        setSelectedVariantId,
        selectedProductColor,
        setSelectedProductColor,
        activeDetailProductOverride,
        setActiveDetailProductOverride,
        viewProductDetail,
        selectedCategorySlug,
        selectCategory,
        selectedBrandName,
        selectBrand,
        productCollectionPreset,
        setProductCollectionPreset,
        searchQuery,
        setSearchQuery,
        searchFilterMode,
        setSearchFilterMode,
        applyCatalogFilters,
        quickViewProduct,
        setQuickViewProduct,
        quickSpecsProduct,
        setQuickSpecsProduct,
        spinPreviewProduct,
        setSpinPreviewProduct,
        arPreviewProduct,
        setArPreviewProduct,
        recentlyViewedProducts,
        recordProductView,
        removeFromRecentlyViewed,
        clearRecentlyViewed,
        lastCompletedOrder,
        setLastCompletedOrder,
        submitOrder,
        generateWhatsAppOrderUrl,
        isDarkMode,
        isSwitchingTheme,
        toggleDarkMode,
        setDarkMode,
        isAudioFeedbackEnabled,
        setAudioFeedbackEnabled,
        toggleAudioFeedback,
        toasts,
        pushToast,
        dismissToast,
        lbpRate,
        liveLbpRate,
        lbpRateSource,
        lbpRateFetchedAt,
        isRefreshingLbpRate,
        hasCustomLbpRate,
        refreshLbpRate,
        setCustomLbpRate,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
};

export const useShop = () => {
  const context = useContext(ShopContext);
  if (!context) {
    throw new Error('useShop must be used within a ShopProvider');
  }
  return context;
};
