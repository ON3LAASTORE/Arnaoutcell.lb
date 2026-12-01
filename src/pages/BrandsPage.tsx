import React, { useMemo, useState } from 'react';
import { useShop } from '../context/ShopContext';
import { ShieldCheck, Search, Store, ArrowRight, RotateCcw } from 'lucide-react';
import {
  buildBrandShowcaseBanners,
  buildBrandsEmptyStateCopy,
} from '../utils/brandShowcaseHelpers';
import { BrandBannerCard } from '../components/BrandBannerCard';

export const BrandsPage: React.FC = () => {
  const { lang, brands, selectBrand, products, setCurrentView } = useShop();
  const [search, setSearch] = useState('');

  const filteredBrands = useMemo(
    () =>
      brands.filter((b) =>
        b.name.toLowerCase().includes(search.trim().toLowerCase())
      ),
    [brands, search]
  );

  const showcaseItems = useMemo(
    () =>
      buildBrandShowcaseBanners(filteredBrands, products, {
        featuredOnly: false,
        visualsPerBrand: 3,
        lang,
      }),
    [filteredBrands, products, lang]
  );

  const emptyStateCopy = useMemo(
    () =>
      buildBrandsEmptyStateCopy({
        lang,
        searchQuery: search,
        totalBrandsCount: brands.length,
      }),
    [lang, search, brands.length]
  );

  const handleBrowseAllProducts = () => {
    setCurrentView('products');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="py-12 md:py-20 bg-[#F8FAFC] dark:bg-[#0A0F1D] min-h-[100dvh] w-full transition-colors duration-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-10 pb-6 border-b border-[#DCE5F0] dark:border-[#1E293B]">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EAF3FF] dark:bg-[#1E293B] border border-[#BAE6FD] dark:border-[#007AFF]/40 text-[#007AFF] dark:text-[#38BDF8] text-xs font-bold tracking-wider mb-2">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'الماركات الأصلية 100%' : 'AUTHORIZED BRANDS'}</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black text-[#0F172A] dark:text-[#F8FAFC]">
              {lang === 'ar' ? 'دليل الماركات والشركات العالمية' : 'Brand Directory & Manufacturers'}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-300 mt-1">
              {lang === 'ar'
                ? 'تصفح أحدث أجهزة أبل، سامسونج، شاومي، أنكر، ايس فاست، فونينغ، يسيدو، دوجي، ليتو وسائر الماركات العالمية.'
                : 'Browse original products from Apple, Samsung, Xiaomi, Anker, ACEFAST, FONENG, YESIDO, DOOGEE, LITO, and more.'}
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#64748B] dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 rtl:left-auto rtl:right-3.5" />
            <input
              type="text"
              aria-label={lang === 'ar' ? 'بحث عن ماركة' : 'Search brand name'}
              placeholder={lang === 'ar' ? 'بحث عن ماركة...' : 'Search brand name...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] rounded-xl pl-10 pr-3 rtl:pl-3 rtl:pr-10 py-2.5 text-xs text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF] dark:focus:border-[#38BDF8] shadow-xs"
            />
          </div>
        </div>

        {showcaseItems.length > 0 ? (
          <div className="oaa-brand-grid">
            {showcaseItems.map((item, idx) => (
              <BrandBannerCard
                key={item.brand.id}
                item={item}
                onSelect={selectBrand}
                priority={idx < 4}
                lang={lang}
                enableSpringHover={true}
              />
            ))}
          </div>
        ) : (
          <div
            data-testid="brands-empty-state"
            role="status"
            aria-live="polite"
            className="py-16 px-6 sm:px-10 text-center bg-white dark:bg-[#0E1726] rounded-3xl border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs max-w-lg mx-auto space-y-5"
          >
            <div className="w-16 h-16 rounded-2xl bg-[#EAF3FF] dark:bg-[#111A2E] border border-[#BAE6FD] dark:border-[#1E293B] flex items-center justify-center mx-auto text-[#007AFF] dark:text-[#38BDF8]">
              <Store className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-lg sm:text-xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                {emptyStateCopy.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-300 leading-relaxed max-w-md mx-auto">
                {emptyStateCopy.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                data-testid="brands-browse-all-products-btn"
                onClick={handleBrowseAllProducts}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#007AFF] hover:bg-[#0066D6] text-white font-bold text-xs sm:text-sm transition-colors cursor-pointer shadow-xs whitespace-nowrap shrink-0"
              >
                <span>{emptyStateCopy.browseProductsLabel}</span>
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              </button>

              {emptyStateCopy.showClearSearch && (
                <button
                  type="button"
                  data-testid="brands-clear-search-btn"
                  onClick={() => setSearch('')}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl bg-[#F8FAFC] dark:bg-[#111A2E] hover:bg-[#EAF3FF] dark:hover:bg-[#1E293B] text-[#0F172A] dark:text-[#F8FAFC] border border-[#DCE5F0] dark:border-[#1E293B] font-semibold text-xs sm:text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{emptyStateCopy.clearSearchLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
