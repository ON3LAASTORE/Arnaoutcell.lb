import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  Copy,
  Edit3,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import { useShop } from '../context/ShopContext';
import {
  convertLbpToUsd,
  convertUsdToLbp,
  formatCompactRateLabel,
  formatLbpNumber,
  formatShortMobileRateLabel,
  formatUsdInputValue,
  parsePositiveAmount,
  sanitizeLbpRate,
  sanitizeNumericInput,
} from '../utils/currencyRateHelpers';
import { copyTextToClipboard } from '../utils/wishlistHelpers';

interface HeaderCurrencyConverterProps {
  variant?: 'desktop' | 'mobile';
  className?: string;
}

const USD_QUICK_AMOUNTS = [1, 20, 50, 100, 500] as const;

export const HeaderCurrencyConverter: React.FC<HeaderCurrencyConverterProps> = ({
  variant = 'desktop',
  className = '',
}) => {
  const {
    lang,
    cartSubtotal,
    lbpRate,
    liveLbpRate,
    lbpRateSource,
    lbpRateFetchedAt,
    isRefreshingLbpRate,
    hasCustomLbpRate,
    refreshLbpRate,
    setCustomLbpRate,
  } = useShop();

  const isArabic = lang === 'ar';
  const dialogTitleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const usdInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [usdText, setUsdText] = useState<string>('100');
  const [lbpText, setLbpText] = useState<string>(() =>
    formatLbpNumber(convertUsdToLbp(100, lbpRate))
  );
  const [primaryDirection, setPrimaryDirection] = useState<'USD_TO_LBP' | 'LBP_TO_USD'>(
    'USD_TO_LBP'
  );
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [customRateDraft, setCustomRateDraft] = useState<string>(() => String(lbpRate));
  const [copiedResult, setCopiedResult] = useState(false);

  // Recalculate target currency whenever the active parallel market rate updates
  useEffect(() => {
    setCustomRateDraft(String(lbpRate));
    if (primaryDirection === 'USD_TO_LBP') {
      const usdVal = parsePositiveAmount(usdText);
      const nextLbp = convertUsdToLbp(usdVal, lbpRate);
      setLbpText(usdVal === 0 && usdText === '' ? '' : formatLbpNumber(nextLbp));
    } else {
      const lbpVal = parsePositiveAmount(lbpText);
      const nextUsd = convertLbpToUsd(lbpVal, lbpRate);
      setUsdText(lbpVal === 0 && lbpText === '' ? '' : formatUsdInputValue(nextUsd));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lbpRate]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsEditingRate(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setIsEditingRate(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleUsdChange = (rawValue: string) => {
    const clean = sanitizeNumericInput(rawValue, true);
    setUsdText(clean);
    if (!clean) {
      setLbpText('');
      return;
    }
    const usdNum = parsePositiveAmount(clean);
    setLbpText(formatLbpNumber(convertUsdToLbp(usdNum, lbpRate)));
  };

  const handleLbpChange = (rawValue: string) => {
    const clean = sanitizeNumericInput(rawValue, false);
    if (!clean) {
      setLbpText('');
      setUsdText('');
      return;
    }
    const numericLbp = parsePositiveAmount(clean);
    setLbpText(formatLbpNumber(numericLbp));
    setUsdText(formatUsdInputValue(convertLbpToUsd(numericLbp, lbpRate)));
  };

  const handleSelectQuickUsd = (amount: number) => {
    const formatted = formatUsdInputValue(amount);
    setUsdText(formatted);
    setLbpText(formatLbpNumber(convertUsdToLbp(amount, lbpRate)));
  };

  const handleSwapDirection = () => {
    setPrimaryDirection((prev) => (prev === 'USD_TO_LBP' ? 'LBP_TO_USD' : 'USD_TO_LBP'));
  };

  const handleApplyCustomRate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRate = sanitizeLbpRate(customRateDraft, lbpRate);
    setCustomLbpRate(cleanRate);
    setCustomRateDraft(String(cleanRate));
    setIsEditingRate(false);
  };

  const handleResetToLiveRate = () => {
    setCustomLbpRate(null);
    setIsEditingRate(false);
    void refreshLbpRate(true);
  };

  const handleCopyConverted = async () => {
    const textToCopy =
      primaryDirection === 'USD_TO_LBP'
        ? `${lbpText || '0'} ${isArabic ? 'ل.ل' : 'L.L.'}`
        : `$${usdText || '0'} USD`;
    const copied = await copyTextToClipboard(textToCopy);
    if (copied) {
      setCopiedResult(true);
      window.setTimeout(() => setCopiedResult(false), 1600);
    }
  };

  const compactDesktopLabel = formatCompactRateLabel(lbpRate, lang);
  const compactMobileLabel = formatShortMobileRateLabel(lbpRate, lang);
  const testIdSuffix = variant === 'mobile' ? '-mobile' : '';

  const usdBlock = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
        <label htmlFor={`usd-conv-input-${variant}`}>
          {isArabic ? 'المبلغ بالدولار الأمريكي (USD)' : 'US Dollar Amount (USD)'}
        </label>
        <span className="font-mono text-slate-400">$ USD</span>
      </div>
      <div className="relative flex items-center bg-[#14181C] border border-white/12 focus-within:border-[#00BAF2] rounded-lg transition-colors">
        <span className="pl-3 pr-1.5 rtl:pl-1.5 rtl:pr-3 text-sm font-bold text-[#00BAF2] select-none">
          $
        </span>
        <input
          ref={usdInputRef}
          id={`usd-conv-input-${variant}`}
          data-testid={`currency-usd-input${testIdSuffix}`}
          type="text"
          inputMode="decimal"
          dir="ltr"
          value={usdText}
          onChange={(e) => handleUsdChange(e.target.value)}
          placeholder="0"
          aria-label={isArabic ? 'المبلغ بالدولار' : 'USD amount'}
          className="w-full bg-transparent py-2 pr-3 rtl:pr-1 rtl:pl-3 text-sm font-bold text-white tabular-nums focus:outline-none placeholder:text-slate-500"
        />
      </div>
    </div>
  );

  const lbpBlock = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
        <label htmlFor={`lbp-conv-input-${variant}`}>
          {isArabic ? 'المعادل بالليرة اللبنانية (LBP)' : 'Lebanese Pound Equivalent (LBP)'}
        </label>
        <button
          type="button"
          onClick={handleCopyConverted}
          data-testid={`currency-copy-btn${testIdSuffix}`}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#00BAF2] hover:text-white transition-colors cursor-pointer"
        >
          {copiedResult ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">{isArabic ? 'تم النسخ' : 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>{isArabic ? 'نسخ' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>
      <div className="relative flex items-center bg-[#14181C] border border-white/12 focus-within:border-[#00BAF2] rounded-lg transition-colors">
        <input
          id={`lbp-conv-input-${variant}`}
          data-testid={`currency-lbp-input${testIdSuffix}`}
          type="text"
          inputMode="numeric"
          dir="ltr"
          value={lbpText}
          onChange={(e) => handleLbpChange(e.target.value)}
          placeholder="0"
          aria-label={isArabic ? 'المبلغ بالليرة اللبنانية' : 'LBP amount'}
          className="w-full bg-transparent py-2 pl-3 pr-2 text-sm font-bold text-white tabular-nums focus:outline-none placeholder:text-slate-500"
        />
        <span className="pr-3 pl-1.5 text-xs font-bold text-slate-400 select-none shrink-0">
          {isArabic ? 'ل.ل' : 'L.L.'}
        </span>
      </div>
    </div>
  );

  const formattedUpdatedTime = lbpRateFetchedAt
    ? new Date(lbpRateFetchedAt).toLocaleTimeString(isArabic ? 'ar-LB' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      {/* Header Navigation Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        data-testid={`header-currency-trigger${testIdSuffix}`}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={
          isArabic
            ? `محوّل الدولار إلى الليرة اللبنانية (${compactDesktopLabel})`
            : `USD to LBP parallel market rate converter (${compactDesktopLabel})`
        }
        title={
          isArabic
            ? 'محوّل الدولار إلى الليرة حسب سعر السوق الموازي'
            : 'Live USD to LBP Parallel Market Rate Converter'
        }
        className={
          variant === 'mobile'
            ? 'inline-flex items-center gap-1.5 h-10 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]'
            : 'inline-flex items-center gap-2 px-3 py-2 rounded-lg text-slate-200 hover:text-white hover:bg-white/[0.08] border border-white/10 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00BAF2]'
        }
      >
        <ArrowLeftRight className="w-3.5 h-3.5 text-[#00BAF2] shrink-0" />
        <span
          dir="ltr"
          className={`text-xs font-bold tabular-nums ${
            variant === 'mobile' ? 'tracking-normal' : 'tracking-tight'
          }`}
        >
          {variant === 'mobile' ? compactMobileLabel : compactDesktopLabel}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#00BAF2]' : ''
          }`}
        />
      </button>

      {/* Interactive Parallel Market Rate Converter Popover */}
      {isOpen && (
        <div
          role="dialog"
          aria-labelledby={dialogTitleId}
          data-testid={`header-currency-popover${testIdSuffix}`}
          className="absolute right-0 rtl:right-auto rtl:left-0 top-full mt-2 w-[min(calc(100vw-2rem),340px)] bg-[#1E2328] border border-white/12 rounded-xl shadow-2xl p-4 z-50 text-white"
        >
          {/* Header Row */}
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div className="min-w-0">
              <h3 id={dialogTitleId} className="text-xs font-bold text-white tracking-tight">
                {isArabic
                  ? 'محوّل الدولار ↔ الليرة (السوق الموازي)'
                  : 'USD ↔ LBP Parallel Market Rate'}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                <span dir="ltr" className="font-semibold text-[#00BAF2] tabular-nums">
                  {compactDesktopLabel}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {hasCustomLbpRate
                    ? isArabic
                      ? 'سعر مخصص'
                      : 'Custom rate'
                    : lbpRateSource === 'live'
                    ? isArabic
                      ? 'سعر السوق المباشر'
                      : 'Live market rate'
                    : isArabic
                    ? 'السعر المرجعي'
                    : 'Market reference'}
                </span>
                {formattedUpdatedTime && !hasCustomLbpRate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr">{formattedUpdatedTime}</span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setIsEditingRate(false);
              }}
              aria-label={isArabic ? 'إغلاق المحوّل' : 'Close converter'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Rate Controls Strip: Live Refresh + Custom Parallel Market Rate Override */}
          <div className="pt-3 pb-3 border-b border-white/[0.08] space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshLbpRate(true)}
                  disabled={isRefreshingLbpRate}
                  data-testid={`currency-refresh-btn${testIdSuffix}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 hover:text-white font-medium transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RotateCw
                    className={`w-3 h-3 text-[#00BAF2] ${
                      isRefreshingLbpRate ? 'animate-spin' : ''
                    }`}
                  />
                  <span>{isArabic ? 'تحديث السعر' : 'Refresh rate'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingRate((prev) => !prev)}
                  data-testid={`currency-edit-rate-btn${testIdSuffix}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 hover:text-white font-medium transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3 text-[#00BAF2]" />
                  <span>{isArabic ? 'تعديل السعر' : 'Set rate'}</span>
                </button>
              </div>

              {hasCustomLbpRate && (
                <button
                  type="button"
                  onClick={handleResetToLiveRate}
                  data-testid={`currency-reset-rate-btn${testIdSuffix}`}
                  className="inline-flex items-center gap-1 text-[#38BDF8] hover:text-white font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>
                    {isArabic
                      ? `المباشر (${liveLbpRate.toLocaleString('en-US')})`
                      : `Reset (${liveLbpRate.toLocaleString('en-US')})`}
                  </span>
                </button>
              )}
            </div>

            {isEditingRate && (
              <form onSubmit={handleApplyCustomRate} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  data-testid={`currency-custom-rate-input${testIdSuffix}`}
                  value={customRateDraft}
                  onChange={(e) => setCustomRateDraft(sanitizeNumericInput(e.target.value, false))}
                  placeholder="89500"
                  aria-label={isArabic ? 'سعر الصرف المخصص بالليرة' : 'Custom LBP rate per USD'}
                  className="flex-1 min-w-0 bg-[#14181C] border border-white/15 focus:border-[#00BAF2] rounded-lg px-2.5 py-1.5 text-xs font-bold text-white tabular-nums focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid={`currency-custom-rate-apply${testIdSuffix}`}
                  className="px-3 py-1.5 rounded-lg bg-[#00BAF2] hover:bg-[#38BDF8] text-[#0B1117] text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  {isArabic ? 'تطبيق' : 'Apply'}
                </button>
              </form>
            )}
          </div>

          {/* Two-Way Conversion Inputs */}
          <div className="pt-3 space-y-2.5">
            {primaryDirection === 'USD_TO_LBP' ? usdBlock : lbpBlock}

            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {USD_QUICK_AMOUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectQuickUsd(preset)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                      usdText === String(preset)
                        ? 'bg-[#00BAF2] text-[#0B1117]'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white'
                    }`}
                  >
                    ${preset}
                  </button>
                ))}
                {cartSubtotal > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSelectQuickUsd(cartSubtotal)}
                    data-testid={`currency-cart-total-btn${testIdSuffix}`}
                    className="px-2 py-1 rounded-md text-[11px] font-semibold tabular-nums bg-[#007AFF]/20 text-[#38BDF8] hover:bg-[#007AFF]/35 transition-colors cursor-pointer"
                  >
                    {isArabic
                      ? `السلة ($${formatUsdInputValue(cartSubtotal)})`
                      : `Cart ($${formatUsdInputValue(cartSubtotal)})`}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleSwapDirection}
                data-testid={`currency-swap-btn${testIdSuffix}`}
                aria-label={isArabic ? 'تبديل اتجاه التحويل' : 'Swap conversion direction'}
                title={isArabic ? 'تبديل العملات' : 'Swap USD / LBP'}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#00BAF2] hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            </div>

            {primaryDirection === 'USD_TO_LBP' ? lbpBlock : usdBlock}
          </div>

          {/* Clean Single-Row Quick Reference Strip */}
          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10.5px] text-slate-400 tabular-nums whitespace-nowrap">
            <span dir="ltr">$10 = {formatLbpNumber(convertUsdToLbp(10, lbpRate))}</span>
            <span dir="ltr">$50 = {formatLbpNumber(convertUsdToLbp(50, lbpRate))}</span>
            <span dir="ltr">$100 = {formatLbpNumber(convertUsdToLbp(100, lbpRate))}</span>
            <span className="text-slate-500 font-semibold">{isArabic ? 'ل.ل' : 'L.L.'}</span>
          </div>
        </div>
      )}
    </div>
  );
};
