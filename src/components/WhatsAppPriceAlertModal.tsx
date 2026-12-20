import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle2,
  Loader2,
  BellRing,
  TrendingDown,
  Phone,
  User,
} from 'lucide-react';
import { Language, Product } from '../types';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import { LazyImage } from './LazyImage';
import { subscribeToWhatsAppPriceAlert } from '../services/whatsappPriceAlertService';
import {
  WhatsAppPriceDropAlertPayload,
  buildWhatsAppOptInUrl,
  computeTargetPriceFromPercent,
  validateWhatsAppAlertPhone,
} from '../utils/whatsappPriceAlertHelpers';
import { formatPriceDropUsd } from '../utils/priceDropAlertHelpers';

export interface WhatsAppPriceAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product;
  activePrice: number;
  selectedVariantId?: string;
  selectedVariantLabel?: string;
  activeSku?: string;
  activeImageUrl?: string;
  storeWhatsapp?: string;
  lang: Language;
  source?: 'product_page_modal' | 'quick_view_modal';
}

const DISCOUNT_PRESETS = [0, 5, 10, 15, 20] as const;

export const WhatsAppPriceAlertModal: React.FC<WhatsAppPriceAlertModalProps> = ({
  isOpen,
  onClose,
  product,
  activePrice,
  selectedVariantId,
  selectedVariantLabel,
  activeSku,
  activeImageUrl,
  storeWhatsapp,
  lang,
  source = 'product_page_modal',
}) => {
  const isAr = lang === 'ar';
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [selectedDiscountPct, setSelectedDiscountPct] = useState<number>(10);
  const [customTargetPrice, setCustomTargetPrice] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');
  const [savedPayload, setSavedPayload] = useState<WhatsAppPriceDropAlertPayload | null>(null);
  const [isQueuedLocally, setIsQueuedLocally] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStatus('idle');
    setFeedback('');
    setSavedPayload(null);
    setIsQueuedLocally(false);
  }, [isOpen, product.id, activePrice, selectedVariantId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const productTitle = isAr ? product.nameAr || product.name : product.name;
  const currentPriceLabel = formatPriceDropUsd(activePrice);
  const livePhoneValidation = whatsappPhone.trim()
    ? validateWhatsAppAlertPhone(whatsappPhone)
    : null;

  const computedTargetPrice: number | undefined = isCustomMode
    ? customTargetPrice.trim()
      ? Number(customTargetPrice)
      : undefined
    : selectedDiscountPct > 0
    ? computeTargetPriceFromPercent(activePrice, selectedDiscountPct)
    : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setStatus('idle');
    setFeedback('');

    try {
      const result = await subscribeToWhatsAppPriceAlert({
        product,
        whatsappPhone,
        customerName: customerName.trim() || undefined,
        lang,
        activePrice,
        targetPrice: computedTargetPrice,
        discountThresholdPercent:
          !isCustomMode && selectedDiscountPct > 0 ? selectedDiscountPct : undefined,
        selectedVariantId,
        selectedVariantLabel,
        activeSku,
        activeImageUrl,
        source,
      });

      if (result.success) {
        setStatus('success');
        setFeedback(isAr ? result.messageAr : result.messageEn);
        setSavedPayload(result.payload || null);
        setIsQueuedLocally(Boolean(result.queuedLocally));
      } else {
        setStatus('error');
        setFeedback(isAr ? result.messageAr : result.messageEn);
      }
    } catch (err) {
      console.error('WhatsApp price alert error:', err);
      setStatus('error');
      setFeedback(
        isAr
          ? 'تعذر تفعيل تنبيه واتساب حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not activate your WhatsApp alert right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const optInUrl = savedPayload
    ? buildWhatsAppOptInUrl(storeWhatsapp, savedPayload, lang)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-price-alert-modal-title"
      data-testid="whatsapp-price-alert-modal"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#F5F8FC] dark:bg-[#111A2E] border-b border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
              <WhatsApp3DIcon size={22} />
            </div>
            <div className="min-w-0">
              <h2
                id="wa-price-alert-modal-title"
                className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC] truncate"
              >
                {isAr
                  ? 'تنبيهات واتساب للتخفيضات'
                  : 'WhatsApp Sale Alerts'}
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                {isAr
                  ? 'سنراسلك مباشرة فور توفر عرض أو خصم على هذا المنتج.'
                  : 'Get an instant WhatsApp alert when this item goes on sale.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق نافذة التنبيه' : 'Close WhatsApp alert modal'}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#172033] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Active Product Snapshot */}
          <div className="p-3.5 rounded-2xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex items-center gap-3.5">
            {(activeImageUrl || product.images?.[0]) && (
              <LazyImage
                src={activeImageUrl || product.images[0]}
                alt={productTitle}
                width={56}
                height={56}
                responsiveSizes="56px"
                loading="lazy"
                wrapperClassName="w-14 h-14 rounded-xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] p-1 shrink-0 overflow-hidden"
                className="w-full h-full object-contain"
              />
            )}
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-[11px] font-bold text-[#007AFF] dark:text-[#38BDF8] truncate">
                {product.brand}
                {selectedVariantLabel ? ` · ${selectedVariantLabel}` : ''}
              </p>
              <p className="text-xs sm:text-sm font-bold text-[#172033] dark:text-[#F8FAFC] line-clamp-2 leading-snug">
                {productTitle}
              </p>
            </div>
            <div className="text-right rtl:text-left shrink-0">
              <span className="block text-[10px] font-semibold text-[#64748B] dark:text-slate-400">
                {isAr ? 'السعر الحالي' : 'Current'}
              </span>
              <span className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                {currentPriceLabel}
              </span>
            </div>
          </div>

          {status === 'success' && savedPayload ? (
            <div
              role="status"
              data-testid="whatsapp-alert-success"
              className="space-y-4"
            >
              <div className="p-4 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2.5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-black text-emerald-900 dark:text-emerald-200">
                      {isQueuedLocally
                        ? isAr
                          ? 'تم حفظ طلب التنبيه محلياً'
                          : 'Sale Alert Saved on This Device'
                        : isAr
                        ? 'تم تفعيل تنبيه واتساب بنجاح'
                        : 'WhatsApp Sale Alert Activated'}
                    </p>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                      {feedback}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-emerald-200/80 dark:border-emerald-800/50 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                      {isAr ? 'رقم واتساب' : 'WhatsApp Number'}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums"
                    >
                      {savedPayload.whatsappPhone}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                      {isAr ? 'شرط التنبيه' : 'Alert Trigger'}
                    </span>
                    <span className="font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums">
                      {savedPayload.targetPrice
                        ? isAr
                          ? `≤ ${formatPriceDropUsd(savedPayload.targetPrice)}`
                          : `≤ ${formatPriceDropUsd(savedPayload.targetPrice)}`
                        : isAr
                        ? 'أي انخفاض أو عرض'
                        : 'Any price drop'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                {optInUrl && (
                  <a
                    href={optInUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="whatsapp-alert-optin-link"
                    className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <WhatsApp3DIcon size={18} />
                    <span>
                      {isAr ? 'تأكيد فوري عبر واتساب' : 'Send Opt-In via WhatsApp'}
                    </span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto h-11 shrink-0 px-5 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isAr ? 'تم' : 'Done'}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Target Discount / Price Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#38BDF8]" />
                    <span>
                      {isAr ? 'متى نرسل لك التنبيه؟' : 'Notify me when price drops'}
                    </span>
                  </span>
                  {computedTargetPrice !== undefined && Number.isFinite(computedTargetPrice) && computedTargetPrice > 0 && (
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {isAr
                        ? `الهدف: ${formatPriceDropUsd(computedTargetPrice)}`
                        : `Target: ≤ ${formatPriceDropUsd(computedTargetPrice)}`}
                    </span>
                  )}
                </div>

                <div
                  role="group"
                  aria-label={isAr ? 'نسبة الخصم المستهدفة' : 'Target discount percentage'}
                  className="flex flex-wrap gap-2"
                >
                  {DISCOUNT_PRESETS.map((pct) => {
                    const active = !isCustomMode && selectedDiscountPct === pct;
                    return (
                      <button
                        key={pct}
                        type="button"
                        aria-pressed={active}
                        data-testid={`wa-alert-pct-${pct}`}
                        onClick={() => {
                          setIsCustomMode(false);
                          setSelectedDiscountPct(pct);
                          if (status === 'error') {
                            setStatus('idle');
                            setFeedback('');
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#007AFF] border-[#007AFF] text-white'
                            : 'bg-white dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#475569] dark:text-slate-300 hover:border-[#007AFF]'
                        }`}
                      >
                        {pct === 0
                          ? isAr
                            ? 'أي خصم'
                            : 'Any drop'
                          : `-${pct}%`}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={isCustomMode}
                    data-testid="wa-alert-custom-btn"
                    onClick={() => {
                      setIsCustomMode(true);
                      if (!customTargetPrice && activePrice > 10) {
                        setCustomTargetPrice(
                          String(Math.floor(computeTargetPriceFromPercent(activePrice, 10)))
                        );
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      isCustomMode
                        ? 'bg-[#007AFF] border-[#007AFF] text-white'
                        : 'bg-white dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#475569] dark:text-slate-300 hover:border-[#007AFF]'
                    }`}
                  >
                    {isAr ? 'سعر مخصص' : 'Custom $'}
                  </button>
                </div>

                {isCustomMode && (
                  <div className="pt-1">
                    <label htmlFor="wa-custom-target-price" className="sr-only">
                      {isAr ? 'السعر المستهدف بالدولار' : 'Target price in USD'}
                    </label>
                    <input
                      id="wa-custom-target-price"
                      type="number"
                      min="1"
                      step="0.01"
                      value={customTargetPrice}
                      onChange={(e) => {
                        setCustomTargetPrice(e.target.value);
                        if (status === 'error') {
                          setStatus('idle');
                          setFeedback('');
                        }
                      }}
                      dir="ltr"
                      data-testid="wa-alert-custom-input"
                      placeholder={
                        isAr
                          ? `أقل من ${currentPriceLabel}`
                          : `Enter USD target below ${currentPriceLabel}`
                      }
                      className="w-full h-10 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] px-3.5 text-xs font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#007AFF]"
                    />
                  </div>
                )}
              </div>

              {/* WhatsApp Phone Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="wa-alert-phone-input"
                    className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                  >
                    {isAr ? 'رقم واتساب *' : 'WhatsApp Number *'}
                  </label>
                  {livePhoneValidation && (
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        livePhoneValidation.valid
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {livePhoneValidation.valid
                        ? livePhoneValidation.normalizedPhone
                        : isAr
                        ? 'رقم غير مكتمل'
                        : 'Check number format'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="wa-alert-phone-input"
                    data-testid="wa-alert-phone-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    value={whatsappPhone}
                    onChange={(e) => {
                      setWhatsappPhone(e.target.value);
                      if (status === 'error') {
                        setStatus('idle');
                        setFeedback('');
                      }
                    }}
                    dir="ltr"
                    placeholder="+961 70 773 067"
                    className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-xs sm:text-sm font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#16A34A]"
                  />
                </div>
              </div>

              {/* Optional Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="wa-alert-name-input"
                  className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                >
                  {isAr ? 'الاسم (اختياري)' : 'Your Name (Optional)'}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="wa-alert-name-input"
                    data-testid="wa-alert-name-input"
                    type="text"
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={isAr ? 'مثال: رامي خوري' : 'e.g. Rami Khoury'}
                    className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-xs sm:text-sm text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#007AFF]"
                  />
                </div>
              </div>

              {status === 'error' && feedback && (
                <p
                  role="alert"
                  data-testid="whatsapp-alert-error"
                  className="text-xs font-semibold text-[#DC2626] dark:text-red-400"
                >
                  {feedback}
                </p>
              )}

              <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed">
                {isAr
                  ? 'نستخدم رقمك فقط لإرسال تنبيهات انخفاض سعر هذا المنتج. لا رسائل مزعجة.'
                  : 'We only use your number to send sale & price-drop alerts for this product. No spam.'}
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="wa-alert-submit-btn"
                  className="w-full sm:w-auto sm:flex-1 h-11 shrink-0 px-5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                  <span>
                    {isAr ? 'تفعيل تنبيه واتساب' : 'Activate WhatsApp Alert'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto h-11 shrink-0 px-4 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-transparent hover:border-[#007AFF] text-[#475569] dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default WhatsAppPriceAlertModal;
