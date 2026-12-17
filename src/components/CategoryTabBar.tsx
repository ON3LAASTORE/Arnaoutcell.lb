import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Language } from '../types';
import {
  getNextCategoryTabIndex,
  InventoryCategoryTab,
  toCategoryTabSlug,
} from '../utils/productCategoryTabsHelpers';

export interface CategoryTabBarProps {
  tabs: readonly InventoryCategoryTab[];
  selectedCategorySlug: string | null;
  onSelectCategory: (slug: string | null) => void;
  lang: Language;
  className?: string;
}

export const CategoryTabBar: React.FC<CategoryTabBarProps> = ({
  tabs,
  selectedCategorySlug,
  onSelectCategory,
  lang,
  className = 'relative mb-6 sm:mb-8',
}) => {
  const isRtl = lang === 'ar';
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [scrollState, setScrollState] = useState<{ canPrev: boolean; canNext: boolean }>({
    canPrev: false,
    canNext: false,
  });

  const normalizedSelectedSlug = selectedCategorySlug
    ? toCategoryTabSlug(selectedCategorySlug)
    : null;

  const isTabActive = useCallback(
    (tab: InventoryCategoryTab): boolean => {
      if (tab.slug === null) {
        return !normalizedSelectedSlug;
      }
      return normalizedSelectedSlug === toCategoryTabSlug(tab.slug);
    },
    [normalizedSelectedSlug]
  );

  const updateScrollButtons = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setScrollState({ canPrev: false, canNext: false });
      return;
    }

    if (isRtl) {
      const offset = Math.abs(el.scrollLeft);
      setScrollState({
        canPrev: offset > 4,
        canNext: offset < maxScroll - 4,
      });
    } else {
      setScrollState({
        canPrev: el.scrollLeft > 4,
        canNext: el.scrollLeft < maxScroll - 4,
      });
    }
  }, [isRtl]);

  useEffect(() => {
    updateScrollButtons();
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      updateScrollButtons();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [tabs, updateScrollButtons]);

  // Keep externally selected category tab visible inside horizontal rail
  useEffect(() => {
    const activeIndex = tabs.findIndex((tab) => isTabActive(tab));
    if (activeIndex < 0) return;
    const activeEl = tabButtonRefs.current[activeIndex];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [tabs, isTabActive]);

  const handleScrollByStep = (direction: 'prev' | 'next') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.55));
    const delta = isRtl
      ? direction === 'next'
        ? -step
        : step
      : direction === 'next'
      ? step
      : -step;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const nextIndex = getNextCategoryTabIndex(currentIndex, e.key, tabs.length, isRtl);
    if (nextIndex === null) return;
    e.preventDefault();
    const targetTab = tabs[nextIndex];
    const targetBtn = tabButtonRefs.current[nextIndex];
    if (targetTab) {
      onSelectCategory(targetTab.slug);
    }
    if (targetBtn) {
      targetBtn.focus();
      targetBtn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  };

  if (tabs.length <= 1) return null;

  return (
    <div
      data-testid="products-category-tabbar"
      className={className}
    >
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#F5F8FC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs">
        {scrollState.canPrev && (
          <button
            type="button"
            onClick={() => handleScrollByStep('prev')}
            aria-label={isRtl ? 'التمرير للأقسام السابقة' : 'Scroll categories backward'}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200 hover:border-[#007AFF] hover:text-[#0066D6] dark:hover:text-[#38BDF8] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
          >
            {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}

        <div className="relative flex-1 min-w-0">
          {scrollState.canPrev && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 start-0 z-10 w-7 ${
                isRtl
                  ? 'bg-gradient-to-l from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
                  : 'bg-gradient-to-r from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
              }`}
            />
          )}

          <div
            ref={scrollContainerRef}
            onScroll={updateScrollButtons}
            role="tablist"
            aria-label={isRtl ? 'تصفية المنتجات حسب القسم' : 'Filter inventory by category'}
            className="flex items-center gap-1.5 overflow-x-auto scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {tabs.map((tab, index) => {
              const active = isTabActive(tab);
              const label = isRtl ? tab.labelAr || tab.labelEn : tab.labelEn;
              const testId = tab.slug ? `products-cat-tab-${tab.slug}` : 'products-cat-tab-all';

              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabButtonRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  id={testId}
                  data-testid={testId}
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onSelectCategory(tab.slug)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={`whitespace-nowrap shrink-0 inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl text-xs sm:text-[13px] font-semibold transition-colors duration-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#111A2E] ${
                    active
                      ? 'bg-[#0066D6] text-white shadow-xs'
                      : 'bg-transparent text-[#475569] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white hover:bg-white dark:hover:bg-[#152033]'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`tabular-nums text-[11px] font-bold ${
                      active ? 'text-white/90' : 'text-[#64748B] dark:text-slate-400'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {scrollState.canNext && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 end-0 z-10 w-8 ${
                isRtl
                  ? 'bg-gradient-to-r from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
                  : 'bg-gradient-to-l from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
              }`}
            />
          )}
        </div>

        {scrollState.canNext && (
          <button
            type="button"
            onClick={() => handleScrollByStep('next')}
            aria-label={isRtl ? 'التمرير للأقسام التالية' : 'Scroll categories forward'}
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200 hover:border-[#007AFF] hover:text-[#0066D6] dark:hover:text-[#38BDF8] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
          >
            {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
};
