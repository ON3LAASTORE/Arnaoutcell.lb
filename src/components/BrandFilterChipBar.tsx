import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Tag } from 'lucide-react';
import type { Language } from '../types';
import {
  BrandFilterChip,
  isBrandChipActive,
} from '../utils/brandFilterChipsHelpers';
import { getNextCategoryTabIndex } from '../utils/productCategoryTabsHelpers';

export interface BrandFilterChipBarProps {
  chips: readonly BrandFilterChip[];
  selectedBrandName: string | null;
  onSelectBrand: (brandName: string | null) => void;
  lang: Language;
}

export const BrandFilterChipBar: React.FC<BrandFilterChipBarProps> = ({
  chips,
  selectedBrandName,
  onSelectBrand,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const chipButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [scrollState, setScrollState] = useState<{ canPrev: boolean; canNext: boolean }>({
    canPrev: false,
    canNext: false,
  });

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
  }, [chips, updateScrollButtons]);

  // Keep selected brand chip scrolled into view cleanly
  useEffect(() => {
    const activeIndex = chips.findIndex((chip) =>
      isBrandChipActive(chip.brandName, selectedBrandName)
    );
    if (activeIndex < 0) return;
    const activeEl = chipButtonRefs.current[activeIndex];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [chips, selectedBrandName]);

  const handleScrollByStep = (direction: 'prev' | 'next') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(200, Math.round(el.clientWidth * 0.5));
    const delta = isRtl
      ? direction === 'next'
        ? -step
        : step
      : direction === 'next'
      ? step
      : -step;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleChipKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const nextIndex = getNextCategoryTabIndex(currentIndex, e.key, chips.length, isRtl);
    if (nextIndex === null) return;
    e.preventDefault();
    const targetBtn = chipButtonRefs.current[nextIndex];
    if (targetBtn) {
      targetBtn.focus();
      targetBtn.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  };

  if (chips.length <= 1) return null;

  return (
    <div
      data-testid="products-brand-chipbar"
      role="region"
      aria-label={isRtl ? 'التصفية السريعة حسب الماركة' : 'Quick filter by brand'}
      className="relative mb-6 sm:mb-8"
    >
      <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-[#F5F8FC]/85 dark:bg-[#111A2E]/90 border border-[#DCE5F0] dark:border-[#1E293B] shadow-xs">
        <div className="hidden sm:inline-flex items-center gap-1.5 px-2 text-xs font-bold text-[#64748B] dark:text-slate-400 whitespace-nowrap shrink-0">
          <Tag className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
          <span>{isRtl ? 'الماركات:' : 'Brands:'}</span>
        </div>

        {scrollState.canPrev && (
          <button
            type="button"
            onClick={() => handleScrollByStep('prev')}
            aria-label={isRtl ? 'التمرير للماركات السابقة' : 'Scroll brands backward'}
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200 hover:border-[#007AFF] hover:text-[#0066D6] dark:hover:text-[#38BDF8] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
          >
            {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}

        <div className="relative flex-1 min-w-0">
          {scrollState.canPrev && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 start-0 z-10 w-6 ${
                isRtl
                  ? 'bg-gradient-to-l from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
                  : 'bg-gradient-to-r from-[#F5F8FC] dark:from-[#111A2E] to-transparent'
              }`}
            />
          )}

          <div
            ref={scrollContainerRef}
            onScroll={updateScrollButtons}
            role="group"
            aria-label={isRtl ? 'خيارات الماركات' : 'Brand filter options'}
            className="flex items-center gap-1.5 overflow-x-auto scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {chips.map((chip, index) => {
              const active = isBrandChipActive(chip.brandName, selectedBrandName);
              const label = isRtl ? chip.labelAr : chip.labelEn;
              const testId = `products-brand-chip-${chip.slug}`;

              return (
                <button
                  key={chip.id}
                  ref={(el) => {
                    chipButtonRefs.current[index] = el;
                  }}
                  type="button"
                  id={testId}
                  data-testid={testId}
                  aria-pressed={active}
                  onClick={() => onSelectBrand(chip.brandName)}
                  onKeyDown={(e) => handleChipKeyDown(e, index)}
                  className={`whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[40px] sm:min-h-[36px] rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#111A2E] active:scale-[0.98] ${
                    active
                      ? 'bg-[#172033] dark:bg-[#007AFF] text-white border border-[#172033] dark:border-[#007AFF] shadow-xs'
                      : 'bg-white dark:bg-[#152033] text-[#475569] dark:text-slate-300 border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] hover:text-[#172033] dark:hover:text-white'
                  }`}
                >
                  <span>{label}</span>
                  <span
                    className={`tabular-nums text-[11px] font-bold ${
                      active ? 'text-white/85' : 'text-[#64748B] dark:text-slate-400'
                    }`}
                  >
                    {chip.count}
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
            aria-label={isRtl ? 'التمرير للماركات التالية' : 'Scroll brands forward'}
            className="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white dark:bg-[#152033] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200 hover:border-[#007AFF] hover:text-[#0066D6] dark:hover:text-[#38BDF8] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
          >
            {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        )}
      </div>
    </div>
  );
};
