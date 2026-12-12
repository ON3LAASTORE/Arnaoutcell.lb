import React, { useMemo, useState } from 'react';
import { ArrowRight, Box, Eye, ShoppingBag } from 'lucide-react';
import type { Product, ProductColorEntry } from '../../types';
import {
  SHOWCASE_CATEGORIES,
  type CurrencyMode,
  type ShowcaseCategoryId,
  formatShowcasePrice,
  resolveProductsForShowcaseCategory,
} from '../../utils/studioShowcaseData';
import {
  getMobilePhoneProducts,
  isMobilePhoneProduct,
  resolvePhoneFinishVisual,
} from '../../utils/mobilePhoneShowcase';
import { resolveProductImageForColor } from '../../utils/colorVariantHelpers';
import { useShop } from '../../context/ShopContext';

export interface InteractiveCatalogStudioProps {
  activeCategoryId: ShowcaseCategoryId;
  onSelectCategory: (categoryId: ShowcaseCategoryId) => void;
  activePhoneId: string | null;
  currencyMode: CurrencyMode;
  onCurrencyChange: (mode: CurrencyMode) => void;
  lbpRate: number;
  onInspectPhoneIn3D: (phoneId: string, colorName?: string) => void;
}

interface NormalizedColorOption {
  label: string;
  hex?: string;
  imageUrl?: string;
  priceAdjustment: number;
}

function normalizeColorEntry(
  entry: ProductColorEntry,
  product: Product
): NormalizedColorOption {
  const label = typeof entry === 'string' ? entry.trim() : entry.name.trim();
  const hex = typeof entry === 'string' ? undefined : entry.hex;
  const priceAdjustment =
    typeof entry === 'string' || typeof entry.priceAdjustment !== 'number'
      ? 0
      : entry.priceAdjustment;
  const imageUrl =
    (typeof entry !== 'string' && entry.imageUrl) ||
    resolveProductImageForColor(product, label);
  return {
    label,
    hex: hex || resolvePhoneFinishVisual(label).bodyHex,
    imageUrl,
    priceAdjustment,
  };
}

export const InteractiveCatalogStudio: React.FC<InteractiveCatalogStudioProps> = ({
  activeCategoryId,
  onSelectCategory,
  activePhoneId,
  currencyMode,
  onCurrencyChange,
  lbpRate,
  onInspectPhoneIn3D,
}) => {
  const {
    lang,
    products,
    categories,
    addToCart,
    setQuickViewProduct,
    viewProductDetail,
    setCurrentView,
  } = useShop();
  const isRtl = lang === 'ar';

  const [selectedColorByProduct, setSelectedColorByProduct] = useState<Record<string, string>>({});
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);

  const activeCategoryConfig =
    SHOWCASE_CATEGORIES.find((c) => c.id === activeCategoryId) || SHOWCASE_CATEGORIES[0];

  const displayedProducts = useMemo(() => {
    if (activeCategoryId === 'smartphones-tablets') {
      const phones = getMobilePhoneProducts(products, categories);
      if (phones.length > 0) return phones;
    }
    return resolveProductsForShowcaseCategory(products, activeCategoryId, 4);
  }, [products, categories, activeCategoryId]);

  const handleAddToCart = (product: Product, chosenColor?: NormalizedColorOption) => {
    const firstCapVariant = Array.isArray(product.variants)
      ? product.variants.find((v) => !v.id.startsWith('var-color-') && !v.color)
      : undefined;

    addToCart(
      product,
      1,
      chosenColor?.label || undefined,
      firstCapVariant,
      chosenColor?.imageUrl,
      chosenColor?.priceAdjustment ?? 0,
      true
    );
    setRecentlyAddedId(product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === product.id ? null : prev));
    }, 1500);
  };

  return (
    <section
      id="studio-catalog"
      aria-labelledby="studio-catalog-heading"
      className="bg-[#F8FAFC] dark:bg-[#050811] text-[#0F172A] dark:text-[#F8FAFC] border-b border-[#E2E8F0] dark:border-[#1E293B]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#007AFF] dark:text-[#38BDF8]">
              {activeCategoryId === 'smartphones-tablets'
                ? isRtl
                  ? 'مخزون الهواتف المتزامن مع استوديو 3D'
                  : 'Live Mobile Phones · Synced with 3D Stage'
                : isRtl
                ? 'المخزون المتوفر حالياً'
                : 'Live Studio Lineup'}
            </p>
            <h2
              id="studio-catalog-heading"
              style={{ fontFamily: 'var(--font-heading)' }}
              className="text-2xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]"
            >
              {activeCategoryId === 'smartphones-tablets'
                ? isRtl
                  ? 'الهواتف الذكية المتوفرة'
                  : 'Mobile Phones Collection'
                : isRtl
                ? activeCategoryConfig.labelAr
                : activeCategoryConfig.labelEn}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              {activeCategoryId === 'smartphones-tablets'
                ? isRtl
                  ? 'اضغط على أي هاتف لمعاينته فوراً على منصة 3D مع ألوانه وسعاته الأصلية.'
                  : 'Select any smartphone to preview it live in the 3D Hero stage with real finish shaders and stock options.'
                : isRtl
                ? activeCategoryConfig.taglineAr
                : activeCategoryConfig.taglineEn}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label={isRtl ? 'عرض السعر بالعملة' : 'Currency Toggle'}
              className="inline-flex rounded-xl border border-[#CBD5E1] dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-1 text-xs font-mono"
            >
              <button
                type="button"
                data-testid="catalog-currency-usd"
                onClick={() => onCurrencyChange('USD')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  currencyMode === 'USD'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                $ USD
              </button>
              <button
                type="button"
                data-testid="catalog-currency-lbp"
                onClick={() => onCurrencyChange('LBP')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  currencyMode === 'LBP'
                    ? 'bg-[#007AFF] text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                L.L.
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCurrentView('products')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#CBD5E1] dark:border-[#334155] bg-white dark:bg-[#0B1120] hover:border-[#007AFF] dark:hover:border-[#38BDF8] text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>{isRtl ? 'كل المنتجات' : 'All Products'}</span>
              <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div
          role="tablist"
          aria-label={isRtl ? 'فئات المتجر' : 'Hardware Categories'}
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {SHOWCASE_CATEGORIES.map((cat) => {
            const active = cat.id === activeCategoryId;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`catalog-tab-${cat.id}`}
                onClick={() => onSelectCategory(cat.id)}
                className={`p-3.5 sm:p-4 rounded-xl border text-start transition-all cursor-pointer ${
                  active
                    ? 'bg-[#007AFF] border-[#007AFF] text-white shadow-lg shadow-[#007AFF]/20'
                    : 'bg-white dark:bg-[#0B1120] border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#007AFF]/60 dark:hover:border-[#38BDF8]/60 text-[#0F172A] dark:text-slate-200'
                }`}
              >
                <span className="block text-sm font-bold leading-snug">
                  {cat.id === 'smartphones-tablets'
                    ? isRtl
                      ? 'الهواتف الذكية'
                      : 'Mobile Phones'
                    : isRtl
                    ? cat.labelAr
                    : cat.labelEn}
                </span>
                <span
                  className={`mt-1 block text-xs line-clamp-1 ${
                    active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isRtl ? cat.taglineAr : cat.taglineEn}
                </span>
              </button>
            );
          })}
        </div>

        {/* Live Product Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {displayedProducts.map((product) => {
            const colorOptions = (product.colors || []).map((c) =>
              normalizeColorEntry(c, product)
            );
            const selectedColorLabel =
              selectedColorByProduct[product.id] ||
              (colorOptions.length > 0 ? colorOptions[0].label : '');
            const activeColorOption = colorOptions.find((c) => c.label === selectedColorLabel);

            const basePrice =
              Array.isArray(product.variants) && product.variants.length > 0
                ? product.variants[0].price || product.price
                : product.price;
            const activePrice = basePrice + (activeColorOption?.priceAdjustment ?? 0);
            const hasDiscount =
              typeof product.originalPrice === 'number' &&
              product.originalPrice > product.price;
            const displayImage =
              activeColorOption?.imageUrl || product.images[0] || '/on-alaa-store-profile.png';
            const inStock = product.stock > 0;
            const justAdded = recentlyAddedId === product.id;
            const isPhoneCategoryItem = isMobilePhoneProduct(product, categories);
            const isActiveIn3D = activePhoneId === product.id;

            return (
              <article
                key={product.id}
                data-testid={`studio-product-card-${product.id}`}
                className={`group flex flex-col rounded-2xl bg-white dark:bg-[#0B1120] border overflow-hidden transition-colors ${
                  isActiveIn3D
                    ? 'border-[#007AFF] dark:border-[#38BDF8] ring-1 ring-[#007AFF]/30'
                    : 'border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#007AFF] dark:hover:border-[#38BDF8]'
                }`}
              >
                <div className="relative aspect-[4/3] bg-white p-5 border-b border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-center overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      if (isPhoneCategoryItem) {
                        onInspectPhoneIn3D(product.id, selectedColorLabel || undefined);
                      } else {
                        viewProductDetail(product.id, false);
                      }
                    }}
                    aria-label={
                      isPhoneCategoryItem
                        ? isRtl
                          ? `معاينة ${product.name} ثلاثية الأبعاد`
                          : `Inspect ${product.name} in 3D`
                        : product.name
                    }
                    className="w-full h-full flex items-center justify-center cursor-pointer"
                  >
                    <img
                      src={displayImage}
                      alt={product.name}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>

                  <div
                    className={`absolute top-3 ${
                      isRtl ? 'left-3' : 'right-3'
                    } flex items-center gap-1.5`}
                  >
                    {isPhoneCategoryItem && (
                      <button
                        type="button"
                        data-testid={`catalog-inspect-3d-${product.id}`}
                        onClick={() =>
                          onInspectPhoneIn3D(product.id, selectedColorLabel || undefined)
                        }
                        title={isRtl ? 'عرض على منصة 3D' : 'Show in 3D Stage'}
                        aria-label={
                          isRtl
                            ? `عرض ${product.name} في استوديو 3D`
                            : `Show ${product.name} in 3D Stage`
                        }
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors shadow-sm ${
                          isActiveIn3D
                            ? 'bg-[#007AFF] border-[#007AFF] text-white'
                            : 'bg-slate-900/90 border-slate-700 text-slate-200 hover:text-[#38BDF8]'
                        }`}
                      >
                        <Box className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setQuickViewProduct(product)}
                      title={isRtl ? 'معاينة سريعة' : 'Quick View'}
                      aria-label={isRtl ? 'معاينة سريعة' : 'Quick View'}
                      className="w-8 h-8 rounded-lg bg-slate-900/90 border border-slate-700 text-slate-200 hover:text-[#38BDF8] flex items-center justify-center cursor-pointer transition-colors shadow-sm"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 flex flex-col p-4 sm:p-5 space-y-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-[#007AFF] dark:text-[#38BDF8] font-semibold">
                        {product.brand}
                      </p>
                      {isActiveIn3D && (
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#007AFF] dark:text-[#38BDF8]">
                          {isRtl ? 'قيد العرض 3D' : 'In 3D Stage'}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => viewProductDetail(product.id, false)}
                      className="text-start text-sm font-bold text-[#0F172A] dark:text-white hover:text-[#007AFF] dark:hover:text-[#38BDF8] line-clamp-2 min-h-[2.5rem] transition-colors cursor-pointer"
                    >
                      {isRtl && product.nameAr ? product.nameAr : product.name}
                    </button>
                  </div>

                  {colorOptions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {colorOptions.slice(0, 4).map((opt) => {
                        const chosen = opt.label === selectedColorLabel;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => {
                              setSelectedColorByProduct((prev) => ({
                                ...prev,
                                [product.id]: opt.label,
                              }));
                              if (isPhoneCategoryItem && isActiveIn3D) {
                                onInspectPhoneIn3D(product.id, opt.label);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                              chosen
                                ? 'bg-[#0F172A] dark:bg-white text-white dark:text-[#0F172A] border-[#0F172A] dark:border-white'
                                : 'bg-transparent border-[#E2E8F0] dark:border-[#1E293B] text-slate-600 dark:text-slate-400 hover:border-slate-400'
                            }`}
                          >
                            {opt.hex && (
                              <span
                                className="w-2 h-2 rounded-full border border-white/30"
                                style={{ backgroundColor: opt.hex }}
                              />
                            )}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-auto pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        data-testid={`studio-price-${product.id}`}
                        className={`font-mono font-bold text-[#0F172A] dark:text-white tabular-nums whitespace-nowrap ${
                          currencyMode === 'LBP' ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'
                        }`}
                      >
                        {formatShowcasePrice(activePrice, currencyMode, lbpRate)}
                      </p>
                      {hasDiscount && (
                        <p className="font-mono text-[11px] text-slate-400 line-through tabular-nums whitespace-nowrap">
                          {formatShowcasePrice(product.originalPrice, currencyMode, lbpRate)}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!inStock}
                      data-testid={`studio-add-to-cart-${product.id}`}
                      onClick={() => handleAddToCart(product, activeColorOption)}
                      className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        justAdded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#007AFF] hover:bg-[#0062D1] text-white'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>
                        {!inStock
                          ? isRtl
                            ? 'نفد'
                            : 'Sold Out'
                          : justAdded
                          ? isRtl
                            ? 'تمت الإضافة'
                            : 'Added'
                          : isRtl
                          ? 'أضف للسلة'
                          : 'Add'}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
