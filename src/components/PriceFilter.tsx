import React, { useEffect, useId, useRef, useState } from 'react';
import {
  BUDGET_TIERS,
  BudgetTier,
  clampMaxPriceUpdate,
  clampMinPriceUpdate,
  computeSliderRangePercentages,
  computeThumbCenterOffsetCss,
  DEFAULT_MAX_PRICE,
  DEFAULT_MIN_PRICE,
  formatUsdCounterValue,
  getPriceSliderTicks,
  interpolateAnimatedPrice,
  isActiveTrackPulseVisible,
  isThumbRippleActive,
  MIN_PRICE_RANGE_GAP,
  PRICE_BADGE_HIGHLIGHT_MS,
  PRICE_COUNT_ANIMATION_MS,
  PRICE_SLIDER_STEP,
  PriceThumbBound,
  SLIDER_RIPPLE_PULSE_MS,
} from '../utils/priceFilterHelpers';
import { DollarSign, RotateCcw } from 'lucide-react';

function useAnimatedUsdCounter(targetValue: number, boundValue: number) {
  const [displayValue, setDisplayValue] = useState<number>(targetValue);
  const [highlighted, setHighlighted] = useState<boolean>(false);

  const displayRef = useRef<number>(targetValue);
  const prevTargetRef = useRef<number>(targetValue);
  const prevBoundRef = useRef<number>(boundValue);
  const rafRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    displayRef.current = displayValue;
  }, [displayValue]);

  useEffect(() => {
    const boundChanged = prevBoundRef.current !== boundValue;
    prevBoundRef.current = boundValue;

    if (prevTargetRef.current === targetValue) {
      return;
    }

    const fromValue = displayRef.current;
    prevTargetRef.current = targetValue;

    if (boundChanged && targetValue === boundValue) {
      setDisplayValue(targetValue);
      displayRef.current = targetValue;
      return;
    }

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlighted(true);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlighted(false);
      highlightTimerRef.current = null;
    }, PRICE_BADGE_HIGHLIGHT_MS);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || typeof window.requestAnimationFrame !== 'function') {
      setDisplayValue(targetValue);
      displayRef.current = targetValue;
      return;
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / PRICE_COUNT_ANIMATION_MS);
      const nextVal = interpolateAnimatedPrice(fromValue, targetValue, progress);
      displayRef.current = nextVal;
      setDisplayValue(nextVal);
      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [targetValue, boundValue]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  return { displayValue, highlighted };
}

interface PriceFilterProps {
  priceMin: number;
  setPriceMin: (val: number) => void;
  priceMax: number;
  setPriceMax: (val: number) => void;
  selectedBudgetTiers: string[];
  toggleBudgetTier: (tierId: string) => void;
  tierCounts: Record<string, number>;
  lang: 'en' | 'ar';
  compact?: boolean;
  minBound?: number;
  maxBound?: number;
  hideTiers?: boolean;
}

export const PriceFilter: React.FC<PriceFilterProps> = ({
  priceMin,
  setPriceMin,
  priceMax,
  setPriceMax,
  selectedBudgetTiers,
  toggleBudgetTier,
  tierCounts,
  lang,
  compact = false,
  minBound = DEFAULT_MIN_PRICE,
  maxBound = DEFAULT_MAX_PRICE,
  hideTiers = false,
}) => {
  const minInputId = useId();
  const maxInputId = useId();

  const [activeThumb, setActiveThumb] = useState<'min' | 'max' | null>(null);
  const [draggingThumb, setDraggingThumb] = useState<PriceThumbBound | null>(null);
  const [pulsingThumb, setPulsingThumb] = useState<PriceThumbBound | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const [focusedField, setFocusedField] = useState<'min' | 'max' | null>(null);
  const [minDraft, setMinDraft] = useState<string>(String(priceMin));
  const [maxDraft, setMaxDraft] = useState<string>(String(priceMax));

  const minCounter = useAnimatedUsdCounter(priceMin, minBound);
  const maxCounter = useAnimatedUsdCounter(priceMax, maxBound);

  useEffect(() => {
    if (!draggingThumb) return;
    const stopDragging = () => setDraggingThumb(null);
    window.addEventListener('pointerup', stopDragging);
    window.addEventListener('pointercancel', stopDragging);
    window.addEventListener('blur', stopDragging);
    return () => {
      window.removeEventListener('pointerup', stopDragging);
      window.removeEventListener('pointercancel', stopDragging);
      window.removeEventListener('blur', stopDragging);
    };
  }, [draggingThumb]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  const triggerThumbPulse = (bound: PriceThumbBound) => {
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    setPulsingThumb(bound);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingThumb(null);
      pulseTimerRef.current = null;
    }, SLIDER_RIPPLE_PULSE_MS);
  };

  useEffect(() => {
    if (focusedField !== 'min') {
      setMinDraft(String(priceMin));
    }
  }, [priceMin, focusedField]);

  useEffect(() => {
    if (focusedField !== 'max') {
      setMaxDraft(String(priceMax));
    }
  }, [priceMax, focusedField]);

  const isCustomRange = priceMin > minBound || priceMax < maxBound;
  const hasActivePriceFilters = isCustomRange || selectedBudgetTiers.length > 0;

  const { startPercent, endPercent, widthPercent } = computeSliderRangePercentages(
    priceMin,
    priceMax,
    minBound,
    maxBound
  );
  const scaleTicks = getPriceSliderTicks(minBound, maxBound);

  const handleReset = () => {
    setPriceMin(minBound);
    setPriceMax(maxBound);
    setMinDraft(String(minBound));
    setMaxDraft(String(maxBound));
    if (selectedBudgetTiers.length > 0) {
      selectedBudgetTiers.forEach((id) => toggleBudgetTier(id));
    }
  };

  const handleQuickPreset = (max: number) => {
    const clampedMax = clampMaxPriceUpdate(max, minBound, maxBound, MIN_PRICE_RANGE_GAP);
    setPriceMin(minBound);
    setPriceMax(clampedMax);
  };

  const handleMinSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextMin = clampMinPriceUpdate(
      Number(e.target.value),
      priceMax,
      minBound,
      MIN_PRICE_RANGE_GAP
    );
    setActiveThumb('min');
    if (draggingThumb !== 'min') {
      triggerThumbPulse('min');
    }
    setPriceMin(nextMin);
  };

  const handleMaxSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextMax = clampMaxPriceUpdate(
      Number(e.target.value),
      priceMin,
      maxBound,
      MIN_PRICE_RANGE_GAP
    );
    setActiveThumb('max');
    if (draggingThumb !== 'max') {
      triggerThumbPulse('max');
    }
    setPriceMax(nextMax);
  };

  const handleMinInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setMinDraft(raw);
    if (raw.trim() === '') {
      setPriceMin(minBound);
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed <= priceMax - 1) {
      setPriceMin(clampMinPriceUpdate(parsed, priceMax, minBound, 1));
    }
  };

  const commitMinInput = () => {
    setFocusedField(null);
    const parsed = minDraft.trim() === '' ? minBound : Number(minDraft);
    const nextMin = clampMinPriceUpdate(parsed, priceMax, minBound, 1);
    setPriceMin(nextMin);
    setMinDraft(String(nextMin));
  };

  const handleMaxInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setMaxDraft(raw);
    if (raw.trim() === '') {
      return;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= priceMin + 1) {
      setPriceMax(clampMaxPriceUpdate(parsed, priceMin, maxBound, 1));
    }
  };

  const commitMaxInput = () => {
    setFocusedField(null);
    const parsed = maxDraft.trim() === '' ? maxBound : Number(maxDraft);
    const nextMax = clampMaxPriceUpdate(parsed, priceMin, maxBound, 1);
    setPriceMax(nextMax);
    setMaxDraft(String(nextMax));
  };

  const minZIndexClass =
    activeThumb === 'min' || priceMin >= maxBound - PRICE_SLIDER_STEP * 3 ? 'z-30' : 'z-20';
  const maxZIndexClass = activeThumb === 'max' ? 'z-30' : 'z-20';
  const minRippleActive = isThumbRippleActive('min', draggingThumb, pulsingThumb);
  const maxRippleActive = isThumbRippleActive('max', draggingThumb, pulsingThumb);
  const trackPulseActive = isActiveTrackPulseVisible(draggingThumb, pulsingThumb);

  return (
    <div className="space-y-4" data-testid="usd-price-filter">
      {/* Section Header */}
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-1.5 uppercase tracking-wider">
          <DollarSign className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
          <span>{lang === 'ar' ? 'السعر (دولار أمريكي)' : 'Price Range (USD)'}</span>
        </span>
        {hasActivePriceFilters && (
          <button
            type="button"
            onClick={handleReset}
            data-testid="price-filter-reset-btn"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#DC2626] dark:text-red-400 hover:underline transition-colors cursor-pointer"
            title={lang === 'ar' ? 'إعادة تعيين السعر' : 'Reset price filters'}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{lang === 'ar' ? 'إعادة ضبط' : 'Reset'}</span>
          </button>
        )}
      </div>

      {/* Interactive Dual-Thumb USD Range Slider & Min/Max Display */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] space-y-3">
        <div className="flex items-center justify-between gap-1.5 text-[11px]">
          <span className="text-[#64748B] dark:text-slate-400 font-semibold shrink-0">
            {lang === 'ar' ? 'النطاق:' : 'Selected:'}
          </span>
          <div
            dir="ltr"
            data-testid="price-range-summary"
            aria-live="polite"
            className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-[11px] sm:text-xs whitespace-nowrap"
          >
            <span
              data-testid="price-counter-min"
              data-highlighted={minCounter.highlighted ? 'true' : 'false'}
              className={`oaa-price-counter-badge ${
                minCounter.highlighted ? 'oaa-price-counter-badge--active' : ''
              }`}
            >
              {formatUsdCounterValue(minCounter.displayValue)}
            </span>
            <span aria-hidden="true" className="text-[#64748B] dark:text-slate-400 font-semibold">
              –
            </span>
            <span
              data-testid="price-counter-max"
              data-highlighted={maxCounter.highlighted ? 'true' : 'false'}
              className={`oaa-price-counter-badge ${
                maxCounter.highlighted ? 'oaa-price-counter-badge--active' : ''
              }`}
            >
              {formatUsdCounterValue(maxCounter.displayValue)}
            </span>
            <span className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 ps-0.5">
              USD
            </span>
          </div>
        </div>

        {/* Dual-Thumb Range Slider */}
        <div className="pt-1">
          <div className="relative h-7 flex items-center select-none">
            {/* Ambient Glowing Gradient Pulse Behind Active Track */}
            <div
              aria-hidden="true"
              data-testid="price-range-active-track-aura"
              data-dragging={trackPulseActive ? 'true' : 'false'}
              className={`oaa-range-active-track-aura ${
                trackPulseActive ? 'oaa-range-active-track-aura--dragging' : ''
              }`}
              style={{
                insetInlineStart: `${startPercent}%`,
                width: `${widthPercent}%`,
              }}
            />

            <div className="relative z-[1] w-full h-1.5 rounded-full bg-[#DCE5F0] dark:bg-slate-700 overflow-hidden">
              <div
                data-testid="price-range-active-track"
                data-dragging={trackPulseActive ? 'true' : 'false'}
                className={`oaa-range-active-track ${
                  trackPulseActive ? 'oaa-range-active-track--dragging' : ''
                }`}
                style={{
                  insetInlineStart: `${startPercent}%`,
                  width: `${widthPercent}%`,
                }}
              >
                <span aria-hidden="true" className="oaa-range-active-track__sheen" />
              </div>
            </div>

            {/* Glowing Ripple Halo Anchored to Min Thumb */}
            <span
              aria-hidden="true"
              data-testid="price-slider-min-ripple"
              data-active={minRippleActive ? 'true' : 'false'}
              className={`oaa-slider-thumb-ripple ${
                minRippleActive ? 'oaa-slider-thumb-ripple--active' : ''
              }`}
              style={{ insetInlineStart: computeThumbCenterOffsetCss(startPercent) }}
            >
              <span className="oaa-slider-thumb-ripple__glow" />
              <span className="oaa-slider-thumb-ripple__wave" />
              <span className="oaa-slider-thumb-ripple__wave oaa-slider-thumb-ripple__wave--delayed" />
            </span>

            {/* Glowing Ripple Halo Anchored to Max Thumb */}
            <span
              aria-hidden="true"
              data-testid="price-slider-max-ripple"
              data-active={maxRippleActive ? 'true' : 'false'}
              className={`oaa-slider-thumb-ripple ${
                maxRippleActive ? 'oaa-slider-thumb-ripple--active' : ''
              }`}
              style={{ insetInlineStart: computeThumbCenterOffsetCss(endPercent) }}
            >
              <span className="oaa-slider-thumb-ripple__glow" />
              <span className="oaa-slider-thumb-ripple__wave" />
              <span className="oaa-slider-thumb-ripple__wave oaa-slider-thumb-ripple__wave--delayed" />
            </span>

            <input
              type="range"
              min={minBound}
              max={maxBound}
              step={PRICE_SLIDER_STEP}
              value={priceMin}
              onPointerDown={() => {
                setActiveThumb('min');
                setDraggingThumb('min');
              }}
              onPointerUp={() => setDraggingThumb(null)}
              onPointerCancel={() => setDraggingThumb(null)}
              onFocus={() => setActiveThumb('min')}
              onBlur={() => {
                if (draggingThumb === 'min') setDraggingThumb(null);
              }}
              onChange={handleMinSliderChange}
              aria-label={lang === 'ar' ? 'الحد الأدنى للسعر بالدولار' : 'Minimum price in USD'}
              aria-valuetext={`$${priceMin} USD`}
              data-testid="price-range-min-slider"
              className={`oaa-dual-range-input ${minZIndexClass} ${
                minRippleActive ? 'oaa-dual-range-input--dragging' : ''
              }`}
            />

            <input
              type="range"
              min={minBound}
              max={maxBound}
              step={PRICE_SLIDER_STEP}
              value={priceMax}
              onPointerDown={() => {
                setActiveThumb('max');
                setDraggingThumb('max');
              }}
              onPointerUp={() => setDraggingThumb(null)}
              onPointerCancel={() => setDraggingThumb(null)}
              onFocus={() => setActiveThumb('max')}
              onBlur={() => {
                if (draggingThumb === 'max') setDraggingThumb(null);
              }}
              onChange={handleMaxSliderChange}
              aria-label={lang === 'ar' ? 'الحد الأقصى للسعر بالدولار' : 'Maximum price in USD'}
              aria-valuetext={`$${priceMax} USD`}
              data-testid="price-range-max-slider"
              className={`oaa-dual-range-input ${maxZIndexClass} ${
                maxRippleActive ? 'oaa-dual-range-input--dragging' : ''
              }`}
            />
          </div>

          <div className="flex justify-between text-[10px] text-[#64748B] dark:text-slate-400 font-mono tabular-nums mt-1">
            {scaleTicks.map((tick, idx) => (
              <span key={tick}>
                ${tick.toLocaleString('en-US')}
                {idx === scaleTicks.length - 1 ? '+' : ''}
              </span>
            ))}
          </div>
        </div>

        {/* Synchronized Min / Max USD Inputs */}
        <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
          <div>
            <label
              htmlFor={minInputId}
              className={`text-[11px] font-semibold block mb-1 transition-colors duration-200 ${
                minCounter.highlighted
                  ? 'text-[#0066D6] dark:text-[#38BDF8]'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            >
              {lang === 'ar' ? 'الحد الأدنى (USD)' : 'Min (USD)'}
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 start-2.5 flex items-center text-slate-400 text-xs pointer-events-none"
              >
                $
              </span>
              <input
                id={minInputId}
                data-testid="price-range-min-input"
                type="number"
                inputMode="numeric"
                min={minBound}
                max={Math.max(minBound, priceMax - 1)}
                value={minDraft}
                onFocus={() => setFocusedField('min')}
                onChange={handleMinInputChange}
                onBlur={commitMinInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitMinInput();
                  }
                }}
                className={`w-full ps-6 pe-2 py-1.5 min-h-[36px] text-xs rounded-lg font-mono tabular-nums transition-colors duration-200 focus:outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF] ${
                  minCounter.highlighted
                    ? 'bg-[#EFF6FF] dark:bg-[#0F294A] border border-[#3B82F6] dark:border-[#38BDF8] text-[#0051B3] dark:text-[#E0F2FE]'
                    : 'bg-[#F8FAFC] dark:bg-[#0A0F1D] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-white'
                }`}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor={maxInputId}
              className={`text-[11px] font-semibold block mb-1 transition-colors duration-200 ${
                maxCounter.highlighted
                  ? 'text-[#0066D6] dark:text-[#38BDF8]'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            >
              {lang === 'ar' ? 'الحد الأقصى (USD)' : 'Max (USD)'}
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 start-2.5 flex items-center text-slate-400 text-xs pointer-events-none"
              >
                $
              </span>
              <input
                id={maxInputId}
                data-testid="price-range-max-input"
                type="number"
                inputMode="numeric"
                min={Math.min(maxBound, priceMin + 1)}
                max={maxBound}
                value={maxDraft}
                onFocus={() => setFocusedField('max')}
                onChange={handleMaxInputChange}
                onBlur={commitMaxInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitMaxInput();
                  }
                }}
                className={`w-full ps-6 pe-2 py-1.5 min-h-[36px] text-xs rounded-lg font-mono tabular-nums transition-colors duration-200 focus:outline-none focus:border-[#007AFF] focus:ring-1 focus:ring-[#007AFF] ${
                  maxCounter.highlighted
                    ? 'bg-[#EFF6FF] dark:bg-[#0F294A] border border-[#3B82F6] dark:border-[#38BDF8] text-[#0051B3] dark:text-[#E0F2FE]'
                    : 'bg-[#F8FAFC] dark:bg-[#0A0F1D] border border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-white'
                }`}
              />
            </div>
          </div>
        </div>

        {/* Quick Budget Presets */}
        <div className="pt-2 border-t border-[#DCE5F0]/70 dark:border-[#1E293B] flex flex-wrap gap-1.5">
          {[100, 400, 800, 1500].map((presetMax) => {
            const active = priceMin === minBound && priceMax === presetMax;
            const label = presetMax >= 1000 ? `< $${presetMax / 1000}k` : `< $${presetMax}`;
            return (
              <button
                key={presetMax}
                type="button"
                onClick={() => handleQuickPreset(presetMax)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#0066D6] text-white'
                    : 'bg-[#F8FAFC] dark:bg-[#0A0F1D] text-[#475569] dark:text-slate-300 border border-[#DCE5F0] dark:border-[#1E293B] hover:border-[#007AFF] hover:text-[#172033] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Specific Budget Range Checkboxes */}
      {!hideTiers && (
        <div className="pt-1">
          <span className="text-[11px] font-bold text-[#64748B] dark:text-slate-400 uppercase tracking-wider block mb-2">
            {lang === 'ar' ? 'فئات الميزانية المحددة' : 'Budget Ranges'}
          </span>
          <div className={`space-y-1.5 ${compact ? 'max-h-48' : 'max-h-56'} overflow-y-auto pe-0.5`}>
            {BUDGET_TIERS.map((tier: BudgetTier) => {
              const isSelected = selectedBudgetTiers.includes(tier.id);
              const count = tierCounts[tier.id] || 0;

              return (
                <label
                  key={tier.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border transition-colors cursor-pointer select-none text-xs ${
                    isSelected
                      ? 'bg-[#EAF3FF] dark:bg-[#007AFF]/15 border-[#007AFF] text-[#0066D6] dark:text-[#38BDF8] font-bold'
                      : 'bg-white dark:bg-[#0E1726] hover:bg-slate-50 dark:hover:bg-[#1E293B]/40 border-[#DCE5F0] dark:border-[#1E293B] text-[#172033] dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleBudgetTier(tier.id)}
                      className="w-4 h-4 rounded border-slate-300 text-[#007AFF] accent-[#007AFF] focus:ring-[#007AFF] cursor-pointer"
                    />
                    <span>{lang === 'ar' ? tier.labelAr : tier.labelEn}</span>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-semibold ${
                      isSelected
                        ? 'text-[#0066D6] dark:text-[#38BDF8]'
                        : 'text-[#64748B] dark:text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
