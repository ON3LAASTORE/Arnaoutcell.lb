import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useShop } from '../context/ShopContext';
import { ProductCard } from '../components/ProductCard';
import {
  Filter,
  SlidersHorizontal,
  X,
  LayoutGrid,
  List,
  Sparkles,
  ArrowUpDown,
  Check,
  Scale,
  ChevronDown,
  ChevronUp,
  DollarSign,
  RotateCcw,
} from 'lucide-react';
import { sortProducts } from '../utils/sortingHelpers';
import { PriceFilter } from '../components/PriceFilter';
import {
  matchesPriceFilter,
  countProductsPerTier,
  BUDGET_TIERS,
  computeCatalogPriceBounds,
  DEFAULT_MAX_PRICE,
  DEFAULT_MIN_PRICE,
  formatUsdPriceRangeLabel,
} from '../utils/priceFilterHelpers';
import {
  matchesProductSearchQuery,
  filterProductsByCategorySlug,
  getFilterModeLabels,
} from '../utils/globalSearchHelpers';
import { CategoryTabBar } from '../components/CategoryTabBar';
import {
  buildInventoryCategoryTabs,
  resolveActiveCategoryTabLabel,
  toCategoryTabSlug,
} from '../utils/productCategoryTabsHelpers';
import {
  buildFilteredResultsSignature,
  countActiveCatalogFilters,
  FILTER_COUNT_PULSE_DURATION_MS,
  formatActiveFilterCountBadgeLabel,
  formatFilteredProductCountLabel,
  formatResetAllFiltersLabel,
  shouldPulseFilterCountBadge,
} from '../utils/productFilterCountHelpers';
import { BrandFilterChipBar } from '../components/BrandFilterChipBar';
import {
  buildInventoryBrandChips,
  formatCatalogPageTitle,
  resolveNextBrandFilterSelection,
} from '../utils/brandFilterChipsHelpers';

export const ProductsPage: React.FC = () => {
  const {
    lang,
    t,
    products,
    categories,
    brands,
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
    compareList,
    setIsCompareModalOpen,
  } = useShop();

  const catalogPriceBounds = useMemo(
    () => computeCatalogPriceBounds(products),
    [products]
  );

  const [sortOption, setSortOption] = useState<string>('recommended');
  const [priceMin, setPriceMin] = useState<number>(DEFAULT_MIN_PRICE);
  const [priceMax, setPriceMax] = useState<number>(DEFAULT_MAX_PRICE);
  const prevMaxBoundRef = useRef<number>(DEFAULT_MAX_PRICE);
  const [selectedBudgetTiers, setSelectedBudgetTiers] = useState<string[]>([]);
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [onlyOffers, setOnlyOffers] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'grid' | 'column'>('grid');
  const [mobileFilterOpen, setMobileFilterOpen] = useState<boolean>(false);
  const [mobilePriceOpen, setMobilePriceOpen] = useState<boolean>(false);
  const [isCountPulsing, setIsCountPulsing] = useState<boolean>(false);
  const [countPulseTick, setCountPulseTick] = useState<number>(0);
  const prevResultsSignatureRef = useRef<string | null>(null);
  const countPulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (catalogPriceBounds.maxBound !== prevMaxBoundRef.current) {
      setPriceMax((current) =>
        current === prevMaxBoundRef.current ? catalogPriceBounds.maxBound : current
      );
      prevMaxBoundRef.current = catalogPriceBounds.maxBound;
    }
  }, [catalogPriceBounds.maxBound]);

  useEffect(() => {
    if (!mobileFilterOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileFilterOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileFilterOpen]);

  const toggleBudgetTier = (tierId: string) => {
    setSelectedBudgetTiers((prev) =>
      prev.includes(tierId) ? prev.filter((id) => id !== tierId) : [...prev, tierId]
    );
  };

  const tierCounts = useMemo(() => countProductsPerTier(products), [products]);

  // Sorting configurations with clear descriptive labels
  const SORT_OPTIONS = [
    {
      value: 'recommended',
      labelEn: 'Recommended (Best Rated)',
      labelAr: 'المقترح (الأعلى تقييماً)',
      icon: '⭐',
    },
    {
      value: 'price_asc',
      labelEn: 'Price: Low to High ($ → $$$)',
      labelAr: 'السعر: من الأقل للأعلى ($)',
      icon: '💵',
    },
    {
      value: 'price_desc',
      labelEn: 'Price: High to Low ($$$ → $)',
      labelAr: 'السعر: من الأعلى للأقل ($$$)',
      icon: '💎',
    },
    {
      value: 'newest',
      labelEn: 'Newest Arrivals (Latest Tech)',
      labelAr: 'الأحدث أولاً (أحدث المنتجات)',
      icon: '✨',
    },
    {
      value: 'discount',
      labelEn: 'Biggest Discounts (% OFF)',
      labelAr: 'أكبر نسبة تخفيض (% خصم)',
      icon: '🔥',
    },
  ];

  // Category tabs derived from current published inventory
  const categoryTabs = useMemo(
    () => buildInventoryCategoryTabs(products, categories, selectedCategorySlug),
    [products, categories, selectedCategorySlug]
  );

  // Active Category name lookup (supports both catalog categories and inventory-derived categories)
  const activeCategory = selectedCategorySlug
    ? categories.find((c) => toCategoryTabSlug(c.slug) === toCategoryTabSlug(selectedCategorySlug))
    : null;
  const activeCategoryLabel = resolveActiveCategoryTabLabel(
    categoryTabs,
    selectedCategorySlug,
    lang
  );
  const resolvedCategoryTitle =
    activeCategoryLabel ||
    (activeCategory ? (lang === 'ar' ? activeCategory.nameAr : activeCategory.name) : null);

  // Instant one-tap brand chips derived from published inventory (scoped to active category when chosen)
  const brandChips = useMemo(
    () =>
      buildInventoryBrandChips(products, brands, {
        categories,
        selectedCategorySlug,
        selectedBrandName,
      }),
    [products, brands, categories, selectedCategorySlug, selectedBrandName]
  );

  const handleQuickBrandChipSelect = (clickedBrandName: string | null) => {
    const nextBrand = resolveNextBrandFilterSelection(selectedBrandName, clickedBrandName);
    applyCatalogFilters({
      categorySlug: selectedCategorySlug,
      brandName: nextBrand,
      searchQuery,
      searchFilterMode,
      navigate: false,
    });
  };

  // Filtered and sorted products
  const filteredProducts = useMemo(() => {
    const filtered = products
      .filter((p) => p.isPublished)
      .filter((p) => {
        // Search filter (name EN/AR, brand, category EN/AR/slug, subcategory, SKU, or active scope)
        if (searchQuery.trim()) {
          if (!matchesProductSearchQuery(p, searchQuery, categories, searchFilterMode)) {
            return false;
          }
        }

        // Category filter
        if (selectedCategorySlug) {
          if (filterProductsByCategorySlug([p], categories, selectedCategorySlug).length === 0) {
            return false;
          }
        }

        // Brand filter
        if (selectedBrandName) {
          if (p.brand.toLowerCase() !== selectedBrandName.toLowerCase()) return false;
        }

        // Price & Budget filter (slider and/or budget range checkboxes)
        if (!matchesPriceFilter(p.price, priceMin, priceMax, selectedBudgetTiers)) {
          return false;
        }

        // Stock filter
        if (onlyInStock && p.stock <= 0) return false;

        // Offers filter
        if (onlyOffers && !p.isSpecialOffer) return false;

        // Collection preset filter (New Arrivals / Best Sellers)
        if (productCollectionPreset === 'new' && !p.isNewArrival) return false;
        if (productCollectionPreset === 'bestseller' && !p.isBestSeller) return false;

        return true;
      });

    const effectiveSort =
      productCollectionPreset === 'new' && sortOption === 'recommended' ? 'newest' : sortOption;
    return sortProducts(filtered, effectiveSort);
  }, [
    products,
    categories,
    searchQuery,
    searchFilterMode,
    selectedCategorySlug,
    selectedBrandName,
    priceMin,
    priceMax,
    selectedBudgetTiers,
    onlyInStock,
    onlyOffers,
    productCollectionPreset,
    sortOption,
  ]);

  const filteredResultsSignature = useMemo(
    () => buildFilteredResultsSignature(filteredProducts),
    [filteredProducts]
  );

  useEffect(() => {
    const previousSignature = prevResultsSignatureRef.current;
    prevResultsSignatureRef.current = filteredResultsSignature;

    if (!shouldPulseFilterCountBadge(previousSignature, filteredResultsSignature)) {
      return;
    }

    if (countPulseTimerRef.current !== null) {
      window.clearTimeout(countPulseTimerRef.current);
    }
    setIsCountPulsing(true);
    setCountPulseTick((prev) => prev + 1);
    countPulseTimerRef.current = window.setTimeout(() => {
      setIsCountPulsing(false);
      countPulseTimerRef.current = null;
    }, FILTER_COUNT_PULSE_DURATION_MS);
  }, [filteredResultsSignature]);

  useEffect(() => {
    return () => {
      if (countPulseTimerRef.current !== null) {
        window.clearTimeout(countPulseTimerRef.current);
      }
    };
  }, []);

  const formattedCountBadgeLabel = useMemo(
    () => formatFilteredProductCountLabel(filteredProducts.length, lang),
    [filteredProducts.length, lang]
  );

  const activeScopeLabel = useMemo(() => {
    if (searchFilterMode === 'all') return null;
    const match = getFilterModeLabels(lang).find((item) => item.mode === searchFilterMode);
    return match?.label || null;
  }, [lang, searchFilterMode]);

  const clearAllFilters = () => {
    selectCategory(null);
    selectBrand(null);
    setProductCollectionPreset('all');
    setSearchQuery('');
    setSearchFilterMode('all');
    setPriceMin(catalogPriceBounds.minBound);
    setPriceMax(catalogPriceBounds.maxBound);
    setSelectedBudgetTiers([]);
    setOnlyInStock(false);
    setOnlyOffers(false);
    setSortOption('recommended');
  };

  const hasCustomPriceRange =
    priceMin > catalogPriceBounds.minBound || priceMax < catalogPriceBounds.maxBound;

  const activeFilterCount = useMemo(
    () =>
      countActiveCatalogFilters({
        selectedCategorySlug,
        selectedBrandName,
        searchQuery,
        productCollectionPreset,
        hasCustomPriceRange,
        selectedBudgetTiers,
        onlyInStock,
        onlyOffers,
      }),
    [
      selectedCategorySlug,
      selectedBrandName,
      searchQuery,
      productCollectionPreset,
      hasCustomPriceRange,
      selectedBudgetTiers,
      onlyInStock,
      onlyOffers,
    ]
  );

  const hasActiveFilters = activeFilterCount > 0;

  return (
    <div className="py-8 md:py-14 bg-white dark:bg-[#0A0F1D] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Page Title & Breadcrumb Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-6 border-b border-[#DCE5F0] dark:border-[#1E293B]">
          <div>
            <h1 className="text-2xl sm:text-4xl font-black text-[#172033] dark:text-[#F8FAFC] tracking-tight">
              {formatCatalogPageTitle({
                resolvedCategoryTitle,
                selectedBrandName,
                searchQuery,
                activeScopeLabel,
                lang,
              })}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <p
                data-testid="filtered-product-count-indicator"
                aria-live="polite"
                aria-atomic="true"
                className="text-[#64748B] dark:text-slate-400 text-xs sm:text-sm flex flex-wrap items-center gap-x-1.5 gap-y-1"
              >
                <span>{lang === 'ar' ? 'عرض' : 'Showing'}</span>
                <span
                  data-testid="filtered-product-count-badge"
                  data-count={filteredProducts.length}
                  data-pulsing={isCountPulsing ? 'true' : 'false'}
                  data-pulse-tick={countPulseTick}
                  className={`oaa-filter-count-badge ${
                    isCountPulsing
                      ? countPulseTick % 2 === 1
                        ? 'oaa-filter-count-badge--pulse-a'
                        : 'oaa-filter-count-badge--pulse-b'
                      : ''
                  }`}
                >
                  {countPulseTick > 0 && isCountPulsing && (
                    <span
                      key={countPulseTick}
                      aria-hidden="true"
                      className="oaa-filter-count-badge__halo"
                    />
                  )}
                  <span className="relative z-[1] tabular-nums">{formattedCountBadgeLabel}</span>
                </span>
                {hasActiveFilters && (
                  <span
                    data-testid="active-filter-count-badge"
                    data-count={activeFilterCount}
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums bg-[#F5F8FC] text-[#475569] border border-[#DCE5F0] dark:bg-[#111A2E] dark:text-slate-300 dark:border-[#1E293B] whitespace-nowrap"
                  >
                    {formatActiveFilterCountBadgeLabel(activeFilterCount, lang)}
                  </span>
                )}
              </p>

              {hasActiveFilters && (
                <button
                  type="button"
                  data-testid="header-reset-filters-pill"
                  onClick={clearAllFilters}
                  aria-label={
                    lang === 'ar'
                      ? `مسح وإعادة ضبط جميع التصفيات (${activeFilterCount})`
                      : `Clear and reset all active filters (${activeFilterCount})`
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#FEF2F2] hover:bg-[#FEE2E2] active:scale-[0.98] text-[#DC2626] border border-[#FECACA] dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:text-red-300 dark:border-red-400/35 transition-all cursor-pointer whitespace-nowrap shrink-0 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{formatResetAllFiltersLabel(activeFilterCount, lang)}</span>
                </button>
              )}

              <span className="text-[#64748B] dark:text-slate-400 text-xs sm:text-sm">
                {lang === 'ar'
                  ? 'متوفر للتوصيل لجميع مناطق لبنان من متجرنا في الشوف.'
                  : 'from our Chouf online store — Delivery available to all Lebanon.'}
              </span>
            </div>
          </div>

          {/* Controls: View toggle, Sort, Mobile filter button */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto self-start sm:self-auto">
            {/* Mobile Filter Trigger */}
            <button
              onClick={() => setMobileFilterOpen(true)}
              className="lg:hidden px-3.5 py-2 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0"
            >
              <Filter className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" />
              <span>{t.filterBy}</span>
            </button>

            {/* Enhanced Sort Dropdown */}
            <div className="flex items-center gap-2 bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#007AFF] rounded-2xl px-3.5 py-2 text-xs transition-colors shadow-xs group max-w-full min-w-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#007AFF] shrink-0 group-hover:scale-110 transition-transform" />
              <span className="text-[#64748B] dark:text-slate-400 font-semibold hidden md:inline">{t.sortBy}:</span>
              <select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                aria-label={t.sortBy}
                className="bg-transparent text-[#172033] dark:text-[#F8FAFC] font-extrabold focus:outline-none cursor-pointer pr-1 min-w-0 max-w-[190px] sm:max-w-none truncate"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    className="bg-white dark:bg-[#111A2E] text-[#172033] dark:text-[#F8FAFC]"
                  >
                    {opt.icon} {lang === 'ar' ? opt.labelAr : opt.labelEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Compare Trigger Button */}
            <button
              type="button"
              data-testid="products-compare-button"
              onClick={() => setIsCompareModalOpen(true)}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                compareList.length > 0
                  ? 'bg-[#007AFF] hover:bg-[#0066D6] text-white shadow-sm'
                  : 'bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200 hover:border-[#007AFF]'
              }`}
            >
              <Scale className="w-3.5 h-3.5 text-current" />
              <span>
                {compareList.length > 0
                  ? lang === 'ar'
                    ? `المقارنة (${compareList.length})`
                    : `Compare (${compareList.length})`
                  : lang === 'ar'
                  ? 'مقارنة منتجات'
                  : 'Compare'}
              </span>
            </button>

            {/* Layout Toggle */}
            <div className="hidden sm:flex items-center bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl p-1 gap-1">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'grid' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white'
                }`}
                title="Grid View"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('column')}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  viewMode === 'column' ? 'bg-[#007AFF] text-white shadow-xs' : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white'
                }`}
                title="Column View"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Horizontal Category Filter Tab Bar */}
        <CategoryTabBar
          tabs={categoryTabs}
          selectedCategorySlug={selectedCategorySlug}
          onSelectCategory={selectCategory}
          lang={lang}
          className="relative mb-2.5 sm:mb-3"
        />

        {/* Instant One-Tap Brand Filter Chips */}
        <BrandFilterChipBar
          chips={brandChips}
          selectedBrandName={selectedBrandName}
          onSelectBrand={handleQuickBrandChipSelect}
          lang={lang}
        />

        {/* Layout: Sidebar Filter + Product Catalog */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Desktop Filter Sidebar */}
          <aside className="hidden lg:block lg:col-span-1 space-y-6">
            <div className="p-5 rounded-2xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] space-y-6 sticky top-28 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
                <div className="flex items-center gap-2 font-bold text-[#172033] dark:text-[#F8FAFC] text-sm">
                  <SlidersHorizontal className="w-4 h-4 text-[#007AFF] dark:text-[#38BDF8]" />
                  <span>{t.filterBy}</span>
                </div>
                {hasActiveFilters && (
                  <button
                    onClick={clearAllFilters}
                    className="text-xs text-[#DC2626] dark:text-red-400 hover:underline cursor-pointer font-semibold"
                  >
                    {t.clearFilters}
                  </button>
                )}
              </div>

              {/* Price Range Slider & Budget Range Checkboxes */}
              <PriceFilter
                priceMin={priceMin}
                setPriceMin={setPriceMin}
                priceMax={priceMax}
                setPriceMax={setPriceMax}
                selectedBudgetTiers={selectedBudgetTiers}
                toggleBudgetTier={toggleBudgetTier}
                tierCounts={tierCounts}
                lang={lang}
                minBound={catalogPriceBounds.minBound}
                maxBound={catalogPriceBounds.maxBound}
              />

              {/* Toggles */}
              <div className="space-y-3 pt-2 border-t border-[#DCE5F0] dark:border-[#1E293B] text-xs">
                <label className="flex items-center gap-2.5 cursor-pointer text-[#172033] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={onlyInStock}
                    onChange={(e) => setOnlyInStock(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>{lang === 'ar' ? 'متوفر في المخزون فقط' : 'In-Stock Only'}</span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-[#172033] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={onlyOffers}
                    onChange={(e) => setOnlyOffers(e.target.checked)}
                    className="rounded accent-[#007AFF] w-4 h-4"
                  />
                  <span>{lang === 'ar' ? 'عروض وتخفيضات خاصة فقط' : 'Special Offers & Deals Only'}</span>
                </label>
              </div>

              {/* Brands Filter */}
              <div className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B]">
                <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] uppercase tracking-wider block mb-2.5">
                  {t.brands}
                </span>
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                  <button
                    onClick={() => selectBrand(null)}
                    className={`w-full text-left rtl:text-right px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      !selectedBrandName
                        ? 'bg-[#EAF3FF] dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#38BDF8] font-bold'
                        : 'text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-white dark:hover:bg-[#0E1726]'
                    }`}
                  >
                    {lang === 'ar' ? 'كافة الماركات' : 'All Brands'}
                  </button>
                  {brands.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => selectBrand(b.name === selectedBrandName ? null : b.name)}
                      className={`w-full text-left rtl:text-right px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex justify-between ${
                        selectedBrandName === b.name
                          ? 'bg-[#EAF3FF] dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#38BDF8] font-bold'
                          : 'text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-white dark:hover:bg-[#0E1726]'
                      }`}
                    >
                      <span>{b.name}</span>
                      {b.productCount ? <span className="text-slate-400">({b.productCount})</span> : null}
                    </button>
                  ))}
                </div>
              </div>

              {/* Categories Filter */}
              <div className="pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B]">
                <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] uppercase tracking-wider block mb-2.5">
                  {t.allCategories}
                </span>
                <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
                  <button
                    onClick={() => selectCategory(null)}
                    className={`w-full text-left rtl:text-right px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      !selectedCategorySlug
                        ? 'bg-[#EAF3FF] dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#38BDF8] font-bold'
                        : 'text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-white dark:hover:bg-[#0E1726]'
                    }`}
                  >
                    {lang === 'ar' ? 'كافة الأقسام' : 'All Categories'}
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => selectCategory(c.slug === selectedCategorySlug ? null : c.slug)}
                      className={`w-full text-left rtl:text-right px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        selectedCategorySlug === c.slug
                          ? 'bg-[#EAF3FF] dark:bg-[#007AFF]/20 text-[#007AFF] dark:text-[#38BDF8] font-bold'
                          : 'text-[#64748B] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-white dark:hover:bg-[#0E1726]'
                      }`}
                    >
                      {lang === 'ar' ? c.nameAr : c.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Product Listing Grid / Column */}
          <section
            aria-label={lang === 'ar' ? 'قائمة المنتجات' : 'Product catalog'}
            className="lg:col-span-3"
          >
            {/* Mobile Quick USD Price Range Slider Bar */}
            <div className="lg:hidden mb-4">
              <button
                type="button"
                data-testid="mobile-price-range-toggle"
                aria-expanded={mobilePriceOpen}
                onClick={() => setMobilePriceOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-semibold transition-colors cursor-pointer ${
                  hasCustomPriceRange || mobilePriceOpen
                    ? 'bg-[#EAF3FF] dark:bg-[#111A2E] border-[#007AFF] text-[#0066D6] dark:text-[#38BDF8]'
                    : 'bg-[#F5F8FC] dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-[#F8FAFC]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                  <span>{lang === 'ar' ? 'نطاق السعر (USD):' : 'Price Range:'}</span>
                  <span dir="ltr" className="font-mono tabular-nums font-bold">
                    {formatUsdPriceRangeLabel(priceMin, priceMax)}
                  </span>
                </span>
                {mobilePriceOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {mobilePriceOpen && (
                <div className="mt-2 p-3.5 rounded-2xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B]">
                  <PriceFilter
                    priceMin={priceMin}
                    setPriceMin={setPriceMin}
                    priceMax={priceMax}
                    setPriceMax={setPriceMax}
                    selectedBudgetTiers={selectedBudgetTiers}
                    toggleBudgetTier={toggleBudgetTier}
                    tierCounts={tierCounts}
                    lang={lang}
                    minBound={catalogPriceBounds.minBound}
                    maxBound={catalogPriceBounds.maxBound}
                    hideTiers={true}
                  />
                </div>
              )}
            </div>

            {/* Active filters pill list */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center gap-2 mb-6">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#64748B] dark:text-slate-400">
                  <span>{lang === 'ar' ? 'التصفيات النشطة:' : 'Active Filters:'}</span>
                  <span
                    data-testid="active-filters-bar-count"
                    className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums bg-[#EAF3FF] text-[#0066D6] border border-[#BAE6FD] dark:bg-[#007AFF]/20 dark:text-[#38BDF8] dark:border-[#38BDF8]/30"
                  >
                    {activeFilterCount}
                  </span>
                </span>
                {selectedCategorySlug && resolvedCategoryTitle && (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#EAF3FF] dark:bg-[#111A2E] text-[#0066D6] dark:text-[#38BDF8] border border-[#BAE6FD] dark:border-[#1E293B] text-xs font-semibold">
                    <span>{resolvedCategoryTitle}</span>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'إزالة تصفية القسم' : 'Remove category filter'}
                      onClick={() => selectCategory(null)}
                      className="inline-flex items-center justify-center rounded-full hover:text-[#172033] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {selectedBrandName && (
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#EAF3FF] dark:bg-[#111A2E] text-[#0066D6] dark:text-[#38BDF8] border border-[#BAE6FD] dark:border-[#1E293B] text-xs font-semibold">
                    <span>{selectedBrandName}</span>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'إزالة تصفية الماركة' : 'Remove brand filter'}
                      onClick={() => selectBrand(null)}
                      className="inline-flex items-center justify-center rounded-full hover:text-[#172033] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {searchQuery && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F5F8FC] dark:bg-[#111A2E] text-[#172033] dark:text-[#F8FAFC] border border-[#DCE5F0] dark:border-[#1E293B] text-xs font-semibold">
                    {activeScopeLabel && (
                      <span className="text-[#007AFF] dark:text-[#38BDF8] font-bold">
                        {activeScopeLabel}:
                      </span>
                    )}
                    <span>"{searchQuery}"</span>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'إزالة تصفية البحث' : 'Clear search filter'}
                      onClick={() => {
                        setSearchQuery('');
                        setSearchFilterMode('all');
                      }}
                      className="inline-flex items-center justify-center rounded-full hover:text-[#007AFF] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {hasCustomPriceRange && (
                  <span
                    data-testid="active-price-filter-chip"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#EAF3FF] dark:bg-[#111A2E] text-[#0066D6] dark:text-[#38BDF8] border border-[#BAE6FD] dark:border-[#1E293B] text-xs font-semibold tabular-nums"
                  >
                    <span dir="ltr">{formatUsdPriceRangeLabel(priceMin, priceMax)}</span>
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'إزالة تصفية السعر' : 'Remove price range filter'}
                      onClick={() => {
                        setPriceMin(catalogPriceBounds.minBound);
                        setPriceMax(catalogPriceBounds.maxBound);
                      }}
                      className="inline-flex items-center justify-center rounded-full hover:text-[#172033] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {selectedBudgetTiers.map((tierId) => {
                  const tier = BUDGET_TIERS.find((t) => t.id === tierId);
                  if (!tier) return null;
                  return (
                    <span
                      key={tierId}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50 dark:bg-[#111A2E] text-[#0066D6] dark:text-[#38BDF8] border border-blue-200 dark:border-[#1E293B] text-xs font-semibold"
                    >
                      <span>{lang === 'ar' ? tier.labelAr : tier.labelEn}</span>
                      <button
                        type="button"
                        aria-label={lang === 'ar' ? 'إزالة فئة الميزانية' : 'Remove budget tier'}
                        onClick={() => toggleBudgetTier(tierId)}
                        className="inline-flex items-center justify-center rounded-full hover:text-[#172033] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
                <button
                  type="button"
                  data-testid="active-filters-reset-pill"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#FEF2F2] hover:bg-[#FEE2E2] active:scale-[0.98] text-[#DC2626] border border-[#FECACA] dark:bg-red-500/15 dark:hover:bg-red-500/25 dark:text-red-300 dark:border-red-400/35 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626]/40"
                >
                  <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{t.clearFilters}</span>
                </button>
              </div>
            )}

            {/* Quick Sorting Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 mb-6 p-2 rounded-2xl bg-[#F8FAFC] dark:bg-[#111A2E]/60 border border-[#DCE5F0] dark:border-[#1E293B]">
              <span className="text-xs font-bold text-[#64748B] dark:text-slate-400 flex items-center gap-1.5 px-2">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#007AFF]" />
                {lang === 'ar' ? 'ترتيب سريع:' : 'Quick Sort:'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {SORT_OPTIONS.map((opt) => {
                  const isActive = sortOption === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => setSortOption(opt.value)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? 'bg-[#007AFF] text-white shadow-sm shadow-[#007AFF]/30 scale-102 ring-2 ring-[#007AFF]/25'
                          : 'bg-white dark:bg-[#152033] hover:bg-[#EAF3FF] dark:hover:bg-[#1E293B] text-[#172033] dark:text-slate-300 border border-[#DCE5F0] dark:border-[#1E293B]'
                      }`}
                    >
                      <span>{opt.icon}</span>
                      <span>{lang === 'ar' ? opt.labelAr : opt.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredProducts.length > 0 ? (
              <div
                className={
                  viewMode === 'grid'
                    ? 'oaa-product-grid'
                    : 'grid grid-cols-1 gap-4'
                }
              >
                {filteredProducts.map((product, idx) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    layout={viewMode === 'grid' ? 'grid' : 'column'}
                    priority={idx < 4}
                  />
                ))}
              </div>
            ) : (
              <div className="py-20 text-center bg-[#F5F8FC] dark:bg-[#111A2E] rounded-3xl border border-dashed border-[#DCE5F0] dark:border-[#1E293B] p-8">
                <Sparkles className="w-12 h-12 text-[#64748B] dark:text-slate-400 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-[#172033] dark:text-[#F8FAFC] mb-1">
                  {lang === 'ar' ? 'لم نجد منتجات مطابقة لخياراتك' : 'No products matched your criteria'}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400 max-w-sm mx-auto mb-6">
                  {lang === 'ar'
                    ? 'جرب تقليل شروط التصفية أو البحث عن مسمى آخر أو تواصل معنا عبر واتساب على الرقم 70 773 067 للمساعدة.'
                    : 'Try broadening your filters or contact ON ALAA STORE directly at 70 773 067.'}
                </p>
                <button
                  onClick={clearAllFilters}
                  className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-bold text-xs hover:bg-[#0066D6] transition-colors cursor-pointer shadow-sm"
                >
                  {t.clearFilters}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Filters Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden animate-in fade-in duration-200">
          <div
            onClick={() => setMobileFilterOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.filterBy}
            className="relative ml-auto rtl:ml-0 rtl:mr-auto w-full max-w-xs bg-white dark:bg-[#0E1726] border-l dark:border-[#1E293B] h-full p-6 overflow-y-auto space-y-6 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DCE5F0] dark:border-[#1E293B]">
              <h3 className="font-bold text-[#172033] dark:text-[#F8FAFC] text-base">{t.filterBy}</h3>
              <button
                type="button"
                aria-label={lang === 'ar' ? 'إغلاق الفلاتر' : 'Close filters'}
                onClick={() => setMobileFilterOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-[#111A2E] text-[#64748B] dark:text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mobile Sort Options */}
            <div>
              <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] block mb-2.5 flex items-center gap-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                {t.sortBy}
              </span>
              <div className="space-y-1.5">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setSortOption(opt.value);
                      setMobileFilterOpen(false);
                    }}
                    className={`w-full text-left rtl:text-right px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                      sortOption === opt.value
                        ? 'bg-[#007AFF] text-white shadow-xs'
                        : 'bg-slate-50 dark:bg-[#111A2E] hover:bg-slate-100 dark:hover:bg-[#152033] text-[#172033] dark:text-slate-200 border border-transparent dark:border-[#1E293B]'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span>{opt.icon}</span>
                      <span>{lang === 'ar' ? opt.labelAr : opt.labelEn}</span>
                    </span>
                    {sortOption === opt.value && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Price Range Slider & Budget Range Checkboxes */}
            <PriceFilter
              priceMin={priceMin}
              setPriceMin={setPriceMin}
              priceMax={priceMax}
              setPriceMax={setPriceMax}
              selectedBudgetTiers={selectedBudgetTiers}
              toggleBudgetTier={toggleBudgetTier}
              tierCounts={tierCounts}
              lang={lang}
              compact={true}
              minBound={catalogPriceBounds.minBound}
              maxBound={catalogPriceBounds.maxBound}
            />

            {/* Brands */}
            <div>
              <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] block mb-2">{t.brands}</span>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {brands.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => {
                      selectBrand(b.name === selectedBrandName ? null : b.name);
                      setMobileFilterOpen(false);
                    }}
                    className={`w-full text-left rtl:text-right px-2 py-1 rounded text-xs cursor-pointer ${
                      selectedBrandName === b.name ? 'text-[#007AFF] dark:text-[#38BDF8] font-bold' : 'text-[#64748B] dark:text-slate-300'
                    }`}
                  >
                    {b.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Clear button */}
            <div className="pt-4 border-t border-[#DCE5F0] dark:border-[#1E293B]">
              <button
                onClick={() => {
                  clearAllFilters();
                  setMobileFilterOpen(false);
                }}
                className="w-full py-2.5 rounded-xl bg-[#F5F8FC] dark:bg-[#111A2E] text-[#DC2626] dark:text-red-400 font-bold text-xs border border-[#DCE5F0] dark:border-[#1E293B] cursor-pointer"
              >
                {t.clearFilters}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
