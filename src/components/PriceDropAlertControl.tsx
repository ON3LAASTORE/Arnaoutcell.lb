import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Loader2, Mail, TrendingDown } from 'lucide-react';
import { Language, Product } from '../types';
import {
  hasConfirmedLocalPriceDropAlert,
  subscribeToPriceDropAlert,
} from '../services/priceDropAlertService';
import {
  formatPriceDropUsd,
  formatVariantSummary,
} from '../utils/priceDropAlertHelpers';

interface PriceDropAlertControlProps {
  product: Product;
  activePrice: number;
  selectedVariantId?: string;
  selectedColor?: string;
  selectedCapacityLabel?: string;
  variantName?: string;
  activeSku?: string;
  activeImageUrl?: string;
  lang: Language;
  source?: 'product_page' | 'quick_view';
}

export const PriceDropAlertControl: React.FC<PriceDropAlertControlProps> = ({
  product,
  activePrice,
  selectedVariantId,
  selectedColor,
  selectedCapacityLabel,
  variantName,
  activeSku,
  activeImageUrl,
  lang,
  source = 'product_page',
}) => {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setStatus('idle');
    setFeedback('');
  }, [product.id, activePrice, selectedVariantId]);

  const productTitle = lang === 'ar' ? product.nameAr || product.name : product.name;
  const priceLabel = formatPriceDropUsd(activePrice);
  const variantLabel = formatVariantSummary({
    selectedColor,
    selectedCapacity: selectedCapacityLabel,
    variantName,
  });
  const inputId = `price-drop-email-${product.id}`;

  const isAlreadyTrackedLocally = Boolean(
    email.trim() &&
      hasConfirmedLocalPriceDropAlert({
        productId: product.id,
        email,
        activePrice,
        variantId: selectedVariantId,
      })
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    setIsSubmitting(true);
    setStatus('idle');
    setFeedback('');

    try {
      const result = await subscribeToPriceDropAlert({
        product,
        email,
        lang,
        activePrice,
        selectedVariantId,
        selectedVariantLabel: variantLabel,
        activeSku,
        activeImageUrl,
        source,
      });

      if (result.success) {
        setStatus('success');
        setFeedback(lang === 'ar' ? result.messageAr : result.messageEn);
        if (!result.alreadySubscribed) {
          setEmail('');
        }
      } else {
        setStatus('error');
        setFeedback(lang === 'ar' ? result.messageAr : result.messageEn);
      }
    } catch (err) {
      setStatus('error');
      setFeedback(
        lang === 'ar'
          ? 'تعذر حفظ تنبيه انخفاض السعر حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not register your price alert right now. Please try again.'
      );
      console.error('Price drop alert error:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby={`price-drop-heading-${product.id}`}
      data-testid="pdp-price-drop-card"
      className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#111A2E] p-4 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[#EAF3FF] dark:bg-blue-950/60 text-[#0070F3] dark:text-[#38BDF8] flex items-center justify-center shrink-0 mt-0.5">
          <TrendingDown className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id={`price-drop-heading-${product.id}`}
              className="text-xs sm:text-[13px] font-bold text-[#0A0F2C] dark:text-[#F8FAFC] m-0"
            >
              {lang === 'ar' ? 'أعلمني عند انخفاض السعر' : 'Notify Me on Price Drop'}
            </h2>
            <span className="text-[11px] font-semibold text-[#0070F3] dark:text-[#38BDF8] tabular-nums">
              {lang === 'ar' ? `السعر الحالي: ${priceLabel}` : `Watching below ${priceLabel}`}
            </span>
          </div>
          <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 mb-0 leading-relaxed">
            {lang === 'ar'
              ? `أدخل بريدك الإلكتروني وسنرسل لك إشعاراً فورياً إذا انخفض سعر ${productTitle} عن ${priceLabel}.`
              : `Enter your email to be notified automatically when ${productTitle} drops below ${priceLabel}.`}
          </p>
        </div>
      </div>

      {status === 'success' ? (
        <div
          role="status"
          data-testid="pdp-price-drop-success"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setStatus('idle');
              setFeedback('');
            }}
            className="text-[11px] font-bold underline underline-offset-2 text-emerald-700 dark:text-emerald-300 shrink-0 cursor-pointer"
          >
            {lang === 'ar' ? 'إضافة بريد آخر' : 'Add another'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-2">
          <label htmlFor={inputId} className="sr-only">
            {lang === 'ar'
              ? `البريد الإلكتروني لتنبيه انخفاض سعر ${productTitle}`
              : `Email address for ${productTitle} price drop alerts`}
          </label>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Mail className="w-3.5 h-3.5 text-[#64748B] absolute left-3 rtl:left-auto rtl:right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id={inputId}
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                data-testid="pdp-price-drop-email-input"
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (status === 'error') {
                    setStatus('idle');
                    setFeedback('');
                  }
                }}
                placeholder={
                  lang === 'ar' ? 'name@example.com' : 'Enter email for price drop alert...'
                }
                className="w-full h-10 bg-white dark:bg-[#0B1120] border border-[#DCE5F0] dark:border-slate-700 rounded-xl pl-8 pr-3 rtl:pl-3 rtl:pr-8 text-xs text-[#0A0F2C] dark:text-[#F8FAFC] placeholder-[#64748B] focus:outline-none focus:border-[#0070F3]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              data-testid="pdp-price-drop-submit-btn"
              aria-label={
                lang === 'ar'
                  ? `تفعيل تنبيه انخفاض السعر لـ ${productTitle}`
                  : `Notify me on price drop for ${productTitle}`
              }
              className="h-10 px-4 rounded-xl bg-[#0070F3] hover:bg-[#005CC5] disabled:opacity-60 text-white text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              <span>{lang === 'ar' ? 'أعلمني بالسعر' : 'Set Price Alert'}</span>
            </button>
          </div>

          {status === 'error' && feedback && (
            <p
              role="alert"
              data-testid="pdp-price-drop-error"
              className="text-[11px] font-semibold text-[#DC2626] dark:text-red-400 m-0"
            >
              {feedback}
            </p>
          )}

          {isAlreadyTrackedLocally && status === 'idle' && (
            <p className="text-[11px] font-medium text-[#0070F3] dark:text-[#38BDF8] m-0">
              {lang === 'ar'
                ? 'هذا البريد مسجل بالفعل لتنبيه انخفاض السعر لهذا المنتج.'
                : 'This email is already tracking price drops for this configuration.'}
            </p>
          )}
        </form>
      )}
    </section>
  );
};
