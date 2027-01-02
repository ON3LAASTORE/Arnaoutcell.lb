import React, { useMemo, useState } from 'react';
import { ArrowRight, LayoutGrid, PackageOpen } from 'lucide-react';
import { useShop } from '../context/ShopContext';
import { ProductCard } from './ProductCard';
import { ScrollReveal } from './animations/ScrollReveal';
import {
  buildHomeCategoryTabs,
  filterHomeProductsByCategory,
  getPublishedHomeProducts,
} from '../utils/homeProductsHelpers';

export const AllProductsHomeColumn: React.FC = () => {
  const {
    lang,
    products,
    categories,
    storeSettings,
    storefrontLoading,
    setCurrentView,
    selectCategory,
  } = useShop();

  const [activeCategoryKey, setActiveCategoryKey] = useState<string>('all');
  const isArabic = lang === 'ar';

  const publishedProducts = useMemo(
    () => getPublishedHomeProducts(products),
    [products]
  );

  const categoryTabs = useMemo(
    () => buildHomeCategoryTabs(publishedProducts, categories, lang, 5),
    [publishedProducts, categories, lang]
  );

  const filteredProducts = useMemo(
    () => filterHomeProductsByCategory(publishedProducts, activeCategoryKey, categories),
    [publishedProducts, activeCategoryKey, categories]
  );

  const handleOpenFullCatalog = () => {
    selectCategory(null);
    setCurrentView('products');
  };

  return (
    <section
      id="all-products-section"
      data-testid="home-all-products-section"
      className="py-14 md:py-20 bg-white dark:bg-[#0A0F1D] relative border-b border-[#DCE5F0] dark:border-[#1E293B] transition-colors duration-200"
    >
      {/* Subtle Background Accents */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-[#00BAF2]/5 dark:bg-[#00BAF2]/10 blur-[130px] rounded-full pointer-events-none" />
      <div className="absolute bottom-0 right-10 w-80 h-80 bg-[#007AFF]/5 dark:bg-[#007AFF]/10 blur-[120px] rounded-full pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        <ScrollReveal>
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-400/25 text-[#0284C7] dark:text-[#38BDF8] text-xs font-black tracking-wider mb-2">
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{isArabic ? 'الكتالوج الكامل' : 'COMPLETE CATALOG'}</span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-[2.1rem] font-black text-[#172033] dark:text-[#F8FAFC] tracking-tight text-balance leading-tight">
                {isArabic ? (
                  <>
                    جميع المنتجات —{' '}
                    <span className="text-[#007AFF] whitespace-nowrap">
                      {storeSettings.storeNameAr || 'ON ALAA STORE'}
                    </span>
                  </>
                ) : (
                  <>
                    All Products —{' '}
                    <span className="text-[#007AFF] whitespace-nowrap">
                      {storeSettings.storeName || 'ON ALAA STORE'}
                    </span>
                  </>
                )}
              </h2>
              <p className="text-[#64748B] dark:text-slate-300 text-sm sm:text-base mt-1.5 max-w-2xl">
                {isArabic
                  ? `تصفح كافة المنتجات المتوفرة (${publishedProducts.length} منتج) مباشرة من الصفحة الرئيسية مع توصيل لجميع مناطق لبنان.`
                  : `Browse all ${publishedProducts.length} available products directly on the home page with delivery across Lebanon.`}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                data-testid="home-view-all-catalog-btn"
                onClick={handleOpenFullCatalog}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#172033] hover:bg-[#0F172A] dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-white border border-transparent dark:border-white/[0.12] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]"
              >
                <span>{isArabic ? 'تصفح مع الفلاتر' : 'Full Catalog Filters'}</span>
                <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
          </div>

          {categoryTabs.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-6 no-scrollbar">
              {categoryTabs.map((tab) => {
                const isActive = activeCategoryKey === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    data-testid={`home-products-tab-${tab.key}`}
                    onClick={() => setActiveCategoryKey(tab.key)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border ${
                      isActive
                        ? 'bg-[#007AFF] text-white border-[#007AFF] shadow-sm shadow-[#007AFF]/25'
                        : 'bg-[#F5F8FC] dark:bg-[#111A2E] text-[#475569] dark:text-slate-300 border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF]/40 hover:text-[#172033] dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums leading-none ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </ScrollReveal>

        {storefrontLoading && publishedProducts.length === 0 ? (
          <div className="oaa-product-grid" aria-busy="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] h-80 animate-pulse"
              />
            ))}
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="oaa-product-grid" data-testid="home-all-products-grid">
            {filteredProducts.map((product, idx) => (
              <ProductCard
                key={product.id}
                product={product}
                layout="grid"
                priority={idx < 4}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-14 bg-[#F5F8FC] dark:bg-[#0E1726] rounded-3xl border border-dashed border-[#DCE5F0] dark:border-[#1E293B]">
            <PackageOpen className="w-10 h-10 text-[#007AFF] mx-auto mb-3 opacity-60" />
            <h3 className="text-lg font-bold text-[#172033] dark:text-white mb-1">
              {isArabic ? 'لا توجد منتجات في هذا التصنيف حالياً' : 'No products in this category right now'}
            </h3>
            <p className="text-sm text-[#64748B] dark:text-slate-400 mb-4">
              {isArabic ? 'يمكنك عرض جميع المنتجات المتوفرة.' : 'Switch back to see all available products.'}
            </p>
            {activeCategoryKey !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveCategoryKey('all')}
                className="px-4 py-2 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                {isArabic ? 'عرض كافة المنتجات' : 'Show All Products'}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
