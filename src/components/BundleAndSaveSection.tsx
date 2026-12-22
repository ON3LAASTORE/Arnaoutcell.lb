import React, { useEffect, useMemo, useState } from 'react';
import { Check, Package, ShoppingBag, Laptop, Smartphone } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  BundleCategory,
  BundleDefinition,
  BundleHeroImageKey,
  ResolvedBundle,
  calculateBundlePricing,
  formatUsdPrice,
  resolveBundlesFromCatalog,
} from '../utils/bundleHelpers';
import {
  BUNDLES_UPDATED_EVENT,
  getInitialBundleDefinitions,
  loadCatalogBundles,
} from '../services/bundleConfigService';
import { resolveFullResolutionImageUrl } from '../utils/imageResolutionHelpers';
import { LazyImage } from './LazyImage';
import { WinterAccent } from './WinterAccent';
import bundleIphonePackImg from '../assets/images/bundle_iphone_pack_1797884018580.jpg';
import bundleMacbookPackImg from '../assets/images/bundle_macbook_pack_1797884018071.jpg';

const BUNDLE_HERO_IMAGES: Record<BundleHeroImageKey, string> = {
  iphone_pack: bundleIphonePackImg,
  macbook_pack: bundleMacbookPackImg,
  galaxy_pack: '/images/flagship_phone_studio_1796822590299.jpg',
  macbook_air_pack: '/images/cat_banner_laptops_1794926015514.jpg',
};

const FILTER_TABS: ReadonlyArray<{
  id: BundleCategory;
  labelEn: string;
  labelAr: string;
}> = [
  { id: 'all', labelEn: 'All Packs', labelAr: 'كل الباقات' },
  { id: 'phones', labelEn: 'Flagship Smartphones', labelAr: 'الهواتف الرائدة' },
  { id: 'macbooks', labelEn: 'MacBooks', labelAr: 'ماك بوك' },
];

interface BundleCardProps {
  bundle: ResolvedBundle;
  lang: 'en' | 'ar';
  lbpRate: number;
  onViewProduct: (productId: string) => void;
  onAddBundle: (
    baseProduct: ResolvedBundle['baseProduct'],
    accessories: Array<{
      product: ResolvedBundle['accessories'][number];
      bundleId: string;
      bundleTitle: string;
      bundleDiscountPct: number;
    }>
  ) => void;
}

const BundleCard: React.FC<BundleCardProps> = ({
  bundle,
  lang,
  lbpRate,
  onViewProduct,
  onAddBundle,
}) => {
  const { definition, baseProduct, accessories } = bundle;
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    accessories.map((acc) => acc.id)
  );
  const [heroError, setHeroError] = useState(false);
  const [justAdded, setJustAdded] = useState(false);

  const activeSelectedIds = useMemo(() => {
    const valid = new Set(accessories.map((acc) => acc.id));
    return selectedIds.filter((id) => valid.has(id));
  }, [accessories, selectedIds]);

  const pricing = useMemo(
    () => calculateBundlePricing(bundle, activeSelectedIds),
    [bundle, activeSelectedIds]
  );

  const toggleAccessory = (accessoryId: string) => {
    setSelectedIds((prev) =>
      prev.includes(accessoryId)
        ? prev.filter((id) => id !== accessoryId)
        : [...prev, accessoryId]
    );
  };

  const handleAdd = () => {
    const bundleTitle = lang === 'ar' ? definition.titleAr : definition.titleEn;
    onAddBundle(
      baseProduct,
      pricing.selectedLines.map((line) => ({
        product: line.product,
        bundleId: definition.id,
        bundleTitle,
        bundleDiscountPct: pricing.accessoryDiscountPct,
      }))
    );
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 2400);
  };

  const customHeroSrc = definition.customHeroImageUrl
    ? resolveFullResolutionImageUrl(definition.customHeroImageUrl)
    : '';
  const heroSrc =
    customHeroSrc || BUNDLE_HERO_IMAGES[definition.heroImageKey] || baseProduct.images?.[0] || '';
  const deviceTitle =
    lang === 'ar' ? baseProduct.nameAr || baseProduct.name : baseProduct.name;
  const bundleTitle = lang === 'ar' ? definition.titleAr : definition.titleEn;
  const bundleSubtitle = lang === 'ar' ? definition.subtitleAr : definition.subtitleEn;
  const categoryLabel =
    definition.category === 'macbooks'
      ? lang === 'ar'
        ? 'ماك بوك'
        : 'MacBook'
      : lang === 'ar'
        ? 'هاتف رائد'
        : 'Flagship Smartphone';

  const lineById = useMemo(
    () => new Map(pricing.selectedLines.map((line) => [line.product.id, line])),
    [pricing.selectedLines]
  );

  const lbpTotal =
    Number.isFinite(lbpRate) && lbpRate > 0
      ? Math.round(pricing.bundleTotal * lbpRate).toLocaleString('en-US')
      : null;

  return (
    <article className="flex flex-col h-full bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] rounded-2xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {/* Uniform 16:10 studio image header */}
      <div className="relative aspect-[16/10] w-full bg-[#F1F5F9] dark:bg-[#0A0F1D] overflow-hidden border-b border-[#DCE5F0] dark:border-[#1E293B]">
        {!heroError && heroSrc ? (
          <img
            src={heroSrc}
            alt={bundleTitle}
            width={640}
            height={400}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F1F5F9] to-[#E2E8F0] dark:from-[#0E1726] dark:to-[#1E293B] text-[#64748B] dark:text-slate-400 px-6 text-center">
            {definition.category === 'macbooks' ? (
              <Laptop className="w-8 h-8 opacity-70" />
            ) : (
              <Smartphone className="w-8 h-8 opacity-70" />
            )}
            <span className="text-xs font-medium">{bundleTitle}</span>
          </div>
        )}
      </div>

      {/* Card body */}
      <div className="flex flex-col flex-1 p-5 sm:p-6">
        {/* Quiet unboxed metadata line (zero pills) */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#64748B] dark:text-slate-400 mb-2">
          <span className="font-semibold text-[#172033] dark:text-slate-200">
            {baseProduct.brand}
          </span>
          <span aria-hidden="true">·</span>
          <span>{categoryLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[#007AFF] dark:text-[#38BDF8] font-semibold tabular-nums">
            {lang === 'ar'
              ? `خصم حتى ${definition.maxAccessoryDiscountPct}% على الإكسسوارات`
              : `Up to ${definition.maxAccessoryDiscountPct}% off accessories`}
          </span>
        </div>

        <h3 className="text-lg sm:text-xl font-bold text-[#172033] dark:text-[#F8FAFC] leading-snug tracking-tight">
          {bundleTitle}
        </h3>
        <p className="text-sm text-[#64748B] dark:text-slate-300 mt-1 leading-relaxed">
          {bundleSubtitle}
        </p>

        {/* Included base device row */}
        <div className="mt-5 pt-4 border-t border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[11px] text-[#64748B] dark:text-slate-400">
              {lang === 'ar' ? 'الجهاز الأساسي' : 'Base device'}
            </span>
            <button
              type="button"
              onClick={() => onViewProduct(baseProduct.id)}
              className="text-sm font-semibold text-[#172033] dark:text-[#F8FAFC] hover:text-[#007AFF] dark:hover:text-[#38BDF8] transition-colors text-left rtl:text-right truncate max-w-full block cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
            >
              {deviceTitle}
            </button>
          </div>
          <span className="text-sm font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums shrink-0">
            {formatUsdPrice(pricing.devicePrice)}
          </span>
        </div>

        {/* Hairline-divided interactive accessory checklist */}
        <div className="mt-4 pt-3 border-t border-[#DCE5F0] dark:border-[#1E293B]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-semibold text-[#172033] dark:text-slate-200">
              {lang === 'ar'
                ? 'اختر إكسسوارات الباقة'
                : 'Select pack accessories'}
            </span>
            <span className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
              {pricing.accessoryDiscountPct > 0
                ? lang === 'ar'
                  ? `${pricing.accessoryDiscountPct}% خصم مطبق`
                  : `${pricing.accessoryDiscountPct}% pack discount active`
                : lang === 'ar'
                  ? 'اختر إكسسواراً للخصم'
                  : 'Select to unlock savings'}
            </span>
          </div>

          <div className="divide-y divide-[#DCE5F0] dark:divide-[#1E293B]">
            {accessories.map((acc) => {
              const checked = activeSelectedIds.includes(acc.id);
              const line = lineById.get(acc.id);
              const regularPrice = Number(acc.price) || 0;
              const previewDiscountPct =
                pricing.accessoryDiscountPct > 0
                  ? pricing.accessoryDiscountPct
                  : Math.min(10, definition.maxAccessoryDiscountPct);
              const displayPrice = line
                ? line.discountedPrice
                : Math.round(regularPrice * (1 - previewDiscountPct / 100) * 100) / 100;
              const accName = lang === 'ar' ? acc.nameAr || acc.name : acc.name;

              return (
                <label
                  key={acc.id}
                  className="flex items-center gap-3 py-2.5 min-h-[52px] cursor-pointer select-none group"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAccessory(acc.id)}
                    className="w-4 h-4 rounded border-[#CBD5E1] dark:border-slate-600 text-[#007AFF] focus:ring-[#007AFF] focus:ring-offset-0 shrink-0 cursor-pointer accent-[#007AFF]"
                  />
                  <LazyImage
                    src={acc.images?.[0] || ''}
                    alt={accName}
                    width={40}
                    height={40}
                    responsiveSizes="40px"
                    wrapperClassName="w-10 h-10 rounded-lg overflow-hidden bg-[#F5F8FC] dark:bg-[#0A0F1D] border border-[#DCE5F0] dark:border-[#1E293B] shrink-0"
                    className="w-full h-full object-cover"
                  />
                  <div className="flex-1 min-w-0">
                    <span
                      className={`block text-xs sm:text-[13px] leading-snug line-clamp-1 transition-colors ${
                        checked
                          ? 'font-medium text-[#172033] dark:text-slate-100 group-hover:text-[#007AFF] dark:group-hover:text-[#38BDF8]'
                          : 'text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {accName}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5 tabular-nums shrink-0">
                    <span className="text-xs text-[#64748B] dark:text-slate-400 line-through">
                      {formatUsdPrice(regularPrice)}
                    </span>
                    <span
                      className={`text-xs sm:text-[13px] font-bold ${
                        checked
                          ? 'text-[#007AFF] dark:text-[#38BDF8]'
                          : 'text-[#64748B] dark:text-slate-400'
                      }`}
                    >
                      {formatUsdPrice(displayPrice)}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>

          {(pricing.nextTierHintEn || pricing.nextTierHintAr) && (
            <p className="text-xs text-[#007AFF] dark:text-[#38BDF8] font-medium mt-2">
              {lang === 'ar' ? pricing.nextTierHintAr : pricing.nextTierHintEn}
            </p>
          )}
        </div>

        {/* Contiguous bottom pricing & CTA bar */}
        <div className="mt-auto pt-5 border-t border-[#DCE5F0] dark:border-[#1E293B] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="tabular-nums">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="text-2xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tracking-tight">
                {formatUsdPrice(pricing.bundleTotal)}
              </span>
              {pricing.savings > 0 && (
                <span className="text-sm text-[#64748B] dark:text-slate-400 line-through">
                  {formatUsdPrice(pricing.regularTotal)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
              {pricing.savings > 0 ? (
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {lang === 'ar'
                    ? `توفير ${formatUsdPrice(pricing.savings)}`
                    : `Save ${formatUsdPrice(pricing.savings)}`}
                </span>
              ) : (
                <span className="text-[#64748B] dark:text-slate-400">
                  {lang === 'ar' ? 'سعر الجهاز وحده' : 'Base device only'}
                </span>
              )}
              {lbpTotal && (
                <>
                  <span aria-hidden="true" className="text-[#94A3B8]">
                    ·
                  </span>
                  <span className="text-[#64748B] dark:text-slate-400">
                    {lbpTotal} LBP
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAdd}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-semibold transition-colors duration-150 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF]"
          >
            {justAdded ? (
              <>
                <Check className="w-4 h-4 shrink-0" />
                <span>{lang === 'ar' ? 'تمت الإضافة' : 'Added to Cart'}</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>
                  {pricing.selectedCount > 0
                    ? lang === 'ar'
                      ? 'أضف الباقة للسلة'
                      : 'Add Bundle to Cart'
                    : lang === 'ar'
                      ? 'أضف الجهاز فقط'
                      : 'Add Device Only'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
};

export const BundleAndSaveSection: React.FC = () => {
  const { lang, products, lbpRate, addBundleToCart, viewProductDetail } = useShop();
  const [activeCategory, setActiveCategory] = useState<BundleCategory>('all');
  const [bundleDefs, setBundleDefs] = useState<BundleDefinition[]>(() =>
    getInitialBundleDefinitions()
  );

  useEffect(() => {
    let active = true;
    void loadCatalogBundles().then((loaded) => {
      if (active) {
        setBundleDefs(loaded);
      }
    });

    const handleUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ bundles?: BundleDefinition[] }>).detail;
      if (Array.isArray(detail?.bundles)) {
        setBundleDefs(detail.bundles);
      } else {
        void loadCatalogBundles().then((loaded) => {
          if (active) setBundleDefs(loaded);
        });
      }
    };

    window.addEventListener(BUNDLES_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(BUNDLES_UPDATED_EVENT, handleUpdated);
    };
  }, []);

  const allBundles = useMemo(
    () => resolveBundlesFromCatalog(products, 'all', bundleDefs),
    [products, bundleDefs]
  );

  const visibleBundles = useMemo(
    () =>
      activeCategory === 'all'
        ? allBundles
        : allBundles.filter((b) => b.definition.category === activeCategory),
    [allBundles, activeCategory]
  );

  if (allBundles.length === 0) {
    return null;
  }

  return (
    <section
      id="bundle-and-save-section"
      aria-labelledby="bundle-and-save-heading"
      className="py-14 md:py-20 bg-white dark:bg-[#0B1220] border-b border-[#DCE5F0] dark:border-[#1E293B] transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header & functional segmented filter */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B] dark:text-slate-400 mb-2">
              <Package className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" aria-hidden="true" />
              <span>{lang === 'ar' ? 'باقات التوفير' : 'Bundle & Save'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {lang === 'ar'
                  ? 'هواتف رائدة وماك بوك'
                  : 'Flagship smartphones & MacBooks'}
              </span>
              <WinterAccent size="xs" />
            </div>

            <h2
              id="bundle-and-save-heading"
              className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#172033] dark:text-[#F8FAFC] tracking-tight [text-wrap:balance]"
            >
              {lang === 'ar'
                ? 'اجمع إكسسواراتك ووفّر حتى 25%'
                : 'Bundle & Save on Essential Accessories'}
            </h2>
            <p className="text-sm sm:text-base text-[#64748B] dark:text-slate-300 mt-2 leading-relaxed">
              {lang === 'ar'
                ? 'اختر الإكسسوارات المناسبة عند شراء هاتف رائد أو ماك بوك واحصل على خصم فوري يُحسب تلقائياً داخل السلة.'
                : 'Pair original chargers, power banks, audio gear, and protection with flagship phones or MacBooks. Customize each pack below—discounts apply automatically in your cart.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={lang === 'ar' ? 'تصفية باقات التوفير' : 'Filter bundle packs'}
            className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#111A2E] rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] overflow-x-auto max-w-full shrink-0"
          >
            {FILTER_TABS.map((tab) => {
              const isActive = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategory(tab.id)}
                  className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] ${
                    isActive
                      ? 'bg-white dark:bg-[#0E1726] text-[#172033] dark:text-[#F8FAFC] shadow-xs'
                      : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  {lang === 'ar' ? tab.labelAr : tab.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* 2-column bundle grid */}
        {visibleBundles.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 xl:gap-8 items-stretch">
            {visibleBundles.map((bundle) => (
              <BundleCard
                key={bundle.definition.id}
                bundle={bundle}
                lang={lang}
                lbpRate={lbpRate}
                onViewProduct={viewProductDetail}
                onAddBundle={(baseProduct, accessories) =>
                  addBundleToCart(baseProduct, accessories, true)
                }
              />
            ))}
          </div>
        ) : (
          <div className="py-12 px-6 text-center rounded-2xl border border-dashed border-[#DCE5F0] dark:border-[#1E293B] text-sm text-[#64748B] dark:text-slate-400">
            {lang === 'ar'
              ? 'لا توجد باقات متوفرة حالياً في هذا القسم.'
              : 'No bundles are currently available in this category.'}
          </div>
        )}
      </div>
    </section>
  );
};
