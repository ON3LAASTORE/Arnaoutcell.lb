import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowUpRight,
  Eye,
  Package,
  ShieldCheck,
  ShoppingCart,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { LazyImage } from './LazyImage';
import { buildProductImageCandidates } from '../utils/localAssetRecovery';
import { resolveDefaultCartSelection } from '../utils/checkoutHelpers';
import {
  ALL_SPECS_GROUP_KEY,
  buildQuickSpecsViewModel,
  filterSpecsByGroup,
  NormalizedSpecRow,
} from '../utils/quickSpecsModalHelpers';

export const ProductQuickSpecsModal: React.FC = () => {
  const {
    lang,
    quickSpecsProduct,
    setQuickSpecsProduct,
    setQuickViewProduct,
    viewProductDetail,
    addToCart,
  } = useShop();

  const prefersReducedMotion = useReducedMotion();
  const [selectedGroup, setSelectedGroup] = useState<string>(ALL_SPECS_GROUP_KEY);
  const [hasImageError, setHasImageError] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastActiveRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!quickSpecsProduct) return;
    lastActiveRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedGroup(ALL_SPECS_GROUP_KEY);
    setHasImageError(false);

    const frame = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setQuickSpecsProduct(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKeyDown);
      if (lastActiveRef.current && document.contains(lastActiveRef.current)) {
        lastActiveRef.current.focus({ preventScroll: true });
      }
    };
  }, [quickSpecsProduct, setQuickSpecsProduct]);

  const vm = useMemo(
    () => (quickSpecsProduct ? buildQuickSpecsViewModel(quickSpecsProduct, lang) : null),
    [quickSpecsProduct, lang]
  );

  if (!quickSpecsProduct || !vm) return null;

  const isAr = lang === 'ar';
  const product = quickSpecsProduct;
  const filteredSpecs = filterSpecsByGroup(vm.technicalSpecs, selectedGroup);

  const groupedSections: Array<{ group: string; rows: NormalizedSpecRow[] }> = [];
  if (filteredSpecs.length > 0) {
    const map = new Map<string, NormalizedSpecRow[]>();
    for (const row of filteredSpecs) {
      const existing = map.get(row.group);
      if (existing) {
        existing.push(row);
      } else {
        map.set(row.group, [row]);
      }
    }
    map.forEach((rows, group) => {
      groupedSections.push({ group, rows });
    });
  }

  const imageCandidates = buildProductImageCandidates(
    product,
    product.images?.[0],
    product.category
  );
  const primaryImage =
    buildProductImageCandidates(product, product.images?.[0], product.category, {
      includeCategoryFallback: false,
    })[0] || product.images?.[0];

  const handleClose = () => setQuickSpecsProduct(null);

  const handleAddToCart = () => {
    if (!vm.inStock) return;
    const defaults = resolveDefaultCartSelection(product);
    addToCart(
      product,
      1,
      defaults.selectedColor,
      defaults.selectedVariant,
      defaults.selectedColorImage,
      defaults.colorPriceAdjustment
    );
    setQuickSpecsProduct(null);
  };

  const handleOpenQuickView = () => {
    setQuickSpecsProduct(null);
    setQuickViewProduct(product);
  };

  const handleOpenFullPage = () => {
    setQuickSpecsProduct(null);
    viewProductDetail(product.id, false);
  };

  return (
    <div
      style={{
        paddingTop: 'max(env(safe-area-inset-top, 0px), 1rem)',
        paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 1rem)',
        paddingLeft: 'max(env(safe-area-inset-left, 0px), 1rem)',
        paddingRight: 'max(env(safe-area-inset-right, 0px), 1rem)',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-specs-modal-title"
      data-testid="quick-specs-modal"
    >
      {/* Backdrop */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
        onClick={handleClose}
        className="fixed inset-0 bg-[#0A0F2C]/50 backdrop-blur-xs"
        data-testid="quick-specs-backdrop"
      />

      {/* Modal Panel */}
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
        }
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl max-h-[88vh] flex flex-col bg-white dark:bg-[#0B1120] border border-[#E2E8F0] dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-10 my-auto"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 pt-4 pb-3.5 border-b border-[#E2E8F0] dark:border-slate-800 flex items-start gap-4 shrink-0">
          <div className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl bg-white border border-[#E2E8F0] dark:border-slate-700/80 p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
            {!hasImageError && primaryImage ? (
              <LazyImage
                src={primaryImage}
                fallbackCandidates={imageCandidates}
                alt={vm.displayTitle}
                width={160}
                height={160}
                loading="eager"
                rootMargin="0px"
                onError={() => setHasImageError(true)}
                wrapperClassName="w-full h-full flex items-center justify-center"
                className="w-full h-full object-contain"
              />
            ) : (
              <Package className="w-7 h-7 text-[#94A3B8]" />
            )}
          </div>

          <div className="flex-1 min-w-0 pr-8 rtl:pr-0 rtl:pl-8">
            <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#0070F3] dark:text-[#38BDF8] truncate">
              {vm.brandLabel}
              {vm.categoryLabel ? ` · ${vm.categoryLabel}` : ''}
            </div>
            <h2
              id="quick-specs-modal-title"
              className="mt-1 text-base sm:text-lg font-bold text-[#0A0F2C] dark:text-white leading-snug line-clamp-2 m-0"
            >
              {vm.displayTitle}
            </h2>

            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
              <div className="inline-flex items-baseline gap-2">
                <span className="text-lg font-extrabold text-[#DC2626] dark:text-[#F87171]">
                  {vm.pricing.formattedSalePrice}
                </span>
                {vm.pricing.formattedRegularPrice && (
                  <span className="text-xs text-[#94A3B8] line-through">
                    {vm.pricing.formattedRegularPrice}
                  </span>
                )}
                {vm.pricing.discountPercent > 0 && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold border border-[#DC2626] text-[#DC2626] dark:border-[#F87171] dark:text-[#F87171] leading-none">
                    -{vm.pricing.discountPercent}%
                  </span>
                )}
              </div>

              <span className="hidden sm:inline text-[#CBD5E1] dark:text-slate-700" aria-hidden="true">
                |
              </span>

              <span className="inline-flex items-center gap-1 font-semibold text-[#1E293B] dark:text-slate-200">
                <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B] shrink-0" />
                <span>{vm.ratingDecimal}</span>
                <span className="font-normal text-[#94A3B8]">({vm.reviewCount})</span>
              </span>

              <span
                className={`font-semibold ${
                  !vm.inStock
                    ? 'text-[#64748B] dark:text-slate-400'
                    : vm.isLowStock
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {vm.stockLabel}
              </span>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={handleClose}
            data-testid="quick-specs-close-btn"
            aria-label={isAr ? 'إغلاق المواصفات السريعة' : 'Close quick specifications'}
            className="absolute top-4 right-4 rtl:right-auto rtl:left-4 w-8 h-8 rounded-lg bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#E2E8F0] dark:border-slate-700 hover:border-[#0A0F2C] dark:hover:border-slate-400 text-[#334155] dark:text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Optional Group Filter Tabs */}
        {vm.showGroupTabs && (
          <div
            role="tablist"
            aria-label={isAr ? 'تصنيف المواصفات' : 'Specification groups'}
            className="px-5 sm:px-6 border-b border-[#E2E8F0] dark:border-slate-800 flex items-center gap-5 overflow-x-auto bg-[#F8FAFC]/60 dark:bg-[#0E1726]/60 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedGroup === ALL_SPECS_GROUP_KEY}
              data-testid="quick-specs-tab-all"
              onClick={() => setSelectedGroup(ALL_SPECS_GROUP_KEY)}
              className={`relative py-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 -mb-[1px] ${
                selectedGroup === ALL_SPECS_GROUP_KEY
                  ? 'border-[#0070F3] dark:border-[#38BDF8] text-[#0A0F2C] dark:text-white font-bold'
                  : 'border-transparent text-[#64748B] dark:text-slate-400 hover:text-[#0A0F2C] dark:hover:text-slate-200 font-medium'
              }`}
            >
              {isAr ? `الكل (${vm.technicalSpecs.length})` : `All (${vm.technicalSpecs.length})`}
            </button>
            {vm.groups.map((group) => {
              const isActive = selectedGroup === group;
              return (
                <button
                  key={group}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`quick-specs-tab-${group.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  onClick={() => setSelectedGroup(group)}
                  className={`relative py-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 -mb-[1px] ${
                    isActive
                      ? 'border-[#0070F3] dark:border-[#38BDF8] text-[#0A0F2C] dark:text-white font-bold'
                      : 'border-transparent text-[#64748B] dark:text-slate-400 hover:text-[#0A0F2C] dark:hover:text-slate-200 font-medium'
                  }`}
                >
                  {group}
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Specifications Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-3.5 space-y-4">
          {/* Technical Specifications */}
          {groupedSections.length > 0 ? (
            <div className="space-y-3" data-testid="quick-specs-table">
              {groupedSections.map((section) => (
                <div key={section.group}>
                  <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B] dark:text-slate-400 mb-1.5 m-0">
                    {section.group}
                  </h3>
                  <dl className="m-0 border-t border-b border-[#E2E8F0] dark:border-slate-800 divide-y divide-[#E2E8F0] dark:divide-slate-800">
                    {section.rows.map((row) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-12 gap-3 py-2 text-xs sm:text-[13px]"
                      >
                        <dt className="col-span-5 sm:col-span-4 font-medium text-[#64748B] dark:text-slate-400 m-0">
                          {row.label}
                        </dt>
                        <dd className="col-span-7 sm:col-span-8 font-semibold text-[#0A0F2C] dark:text-slate-100 m-0 break-words">
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          ) : vm.summarySnippet ? (
            <div className="space-y-1.5" data-testid="quick-specs-summary">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#64748B] dark:text-slate-400 m-0">
                {isAr ? 'نبذة عن المنتج' : 'Overview'}
              </h3>
              <p className="text-xs sm:text-[13px] leading-relaxed text-[#334155] dark:text-slate-300 m-0">
                {vm.summarySnippet}
              </p>
            </div>
          ) : null}

          {/* Core Product Info Metadata */}
          {vm.coreMetaSpecs.length > 0 && (
            <div data-testid="quick-specs-core-info">
              <h3 className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#64748B] dark:text-slate-400 mb-1.5 m-0">
                {isAr ? 'تفاصيل أساسية' : 'Product Details'}
              </h3>
              <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6 border-t border-[#E2E8F0] dark:border-slate-800">
                {vm.coreMetaSpecs.map((meta) => (
                  <div
                    key={meta.id}
                    className="py-2 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-col gap-0.5"
                  >
                    <dt className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 m-0">
                      {meta.label}
                    </dt>
                    <dd className="text-xs font-semibold text-[#0A0F2C] dark:text-slate-100 m-0 break-words tabular-nums">
                      {meta.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* Express Delivery & Warranty Strip */}
          <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] font-medium text-[#475569] dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-[#DC2626] dark:text-[#F87171] shrink-0" />
              <span>
                {isAr
                  ? 'شحن إكسبرس سريع لجميع مناطق لبنان'
                  : 'Express delivery across Lebanon'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{vm.warrantyLabel}</span>
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0E1726] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleOpenFullPage}
              data-testid="quick-specs-full-page-btn"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] dark:hover:border-slate-400 text-xs font-semibold text-[#0A0F2C] dark:text-slate-100 transition-colors cursor-pointer"
            >
              <span>{isAr ? 'الصفحة الكاملة' : 'Full Page'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              onClick={handleOpenQuickView}
              data-testid="quick-specs-open-quickview-btn"
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-[#111A2E] hover:border-[#0A0F2C] dark:hover:border-slate-400 text-xs font-semibold text-[#0A0F2C] dark:text-slate-100 transition-colors cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isAr ? 'معاينة سريعة' : 'Quick View'}</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!vm.inStock}
            onClick={handleAddToCart}
            data-testid="quick-specs-add-to-cart-btn"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0070F3] hover:bg-[#005FCC] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>
              {!vm.inStock
                ? isAr
                  ? 'نفدت الكمية'
                  : 'Out of Stock'
                : isAr
                ? 'أضف إلى السلة'
                : 'Add to Cart'}
            </span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
