import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Mail,
  Phone,
  TrendingDown,
  User,
  X,
} from 'lucide-react';
import { Language, Product } from '../types';
import { WhatsApp3DIcon } from './icons/ThreeDIcons';
import { LazyImage } from './LazyImage';
import {
  hasConfirmedLocalPriceDropAlert,
  subscribeToPriceDropAlert,
} from '../services/priceDropAlertService';
import { subscribeToWhatsAppPriceAlert } from '../services/whatsappPriceAlertService';
import { formatPriceDropUsd } from '../utils/priceDropAlertHelpers';
import {
  WhatsAppPriceDropAlertPayload,
  buildWhatsAppOptInUrl,
  computeTargetPriceFromPercent,
  validateWhatsAppAlertPhone,
} from '../utils/whatsappPriceAlertHelpers';
import {
  PriceDropAlertChannel,
  computePriceDropTargetOptions,
  formatAlertTriggerLabel,
  resolveCustomOrPresetTargetPrice,
  validateContactForChannel,
} from '../utils/priceDropModalHelpers';

export interface PriceDropAlertModalProps {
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
  initialChannel?: PriceDropAlertChannel;
  source?: 'product_page_modal' | 'quick_view_modal';
  onSubscribed?: (payload: { channel: PriceDropAlertChannel; contact: string }) => void;
}

export const PriceDropAlertModal: React.FC<PriceDropAlertModalProps> = ({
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
  initialChannel = 'email',
  source = 'product_page_modal',
  onSubscribed,
}) => {
  const isAr = lang === 'ar';
  const titleId = useId();
  const emailInputId = useId();
  const phoneInputId = useId();
  const nameInputId = useId();
  const customTargetInputId = useId();

  const [channel, setChannel] = useState<PriceDropAlertChannel>(initialChannel);
  const [email, setEmail] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [selectedDiscountPct, setSelectedDiscountPct] = useState<number>(0);
  const [customTargetPrice, setCustomTargetPrice] = useState('');
  const [isCustomMode, setIsCustomMode] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [feedback, setFeedback] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [suggestedSwitchChannel, setSuggestedSwitchChannel] =
    useState<PriceDropAlertChannel | null>(null);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [savedPhonePayload, setSavedPhonePayload] =
    useState<WhatsAppPriceDropAlertPayload | null>(null);
  const [isQueuedLocally, setIsQueuedLocally] = useState(false);
  const [alreadySubscribed, setAlreadySubscribed] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resetFormState = () => {
    setStatus('idle');
    setFeedback('');
    setErrorCode(null);
    setSuggestedSwitchChannel(null);
    setSavedEmail(null);
    setSavedPhonePayload(null);
    setIsQueuedLocally(false);
    setAlreadySubscribed(false);
  };

  useEffect(() => {
    if (!isOpen) {
      resetFormState();
      return;
    }
    setChannel(initialChannel);
    resetFormState();
  }, [isOpen, initialChannel, product.id, activePrice, selectedVariantId]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || status === 'success') return;
    const timer = window.setTimeout(() => {
      if (channel === 'email') {
        emailRef.current?.focus();
      } else {
        phoneRef.current?.focus();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, channel, status]);

  const targetOptions = useMemo(
    () => computePriceDropTargetOptions(activePrice),
    [activePrice]
  );

  const productTitle = isAr ? product.nameAr || product.name : product.name;
  const currentPriceLabel = formatPriceDropUsd(activePrice);

  const livePhoneValidation = whatsappPhone.trim()
    ? validateWhatsAppAlertPhone(whatsappPhone)
    : null;

  const computedTargetPrice = resolveCustomOrPresetTargetPrice({
    activePrice,
    isCustomMode,
    customTargetPrice,
    selectedDiscountPercent: selectedDiscountPct,
  });

  const isEmailAlreadyTracked =
    channel === 'email' &&
    Boolean(
      email.trim() &&
        hasConfirmedLocalPriceDropAlert({
          productId: product.id,
          email,
          activePrice,
          variantId: selectedVariantId,
        })
    );

  const handleChannelChange = (nextChannel: PriceDropAlertChannel, carryValue?: string) => {
    setChannel(nextChannel);
    setStatus('idle');
    setFeedback('');
    setErrorCode(null);
    setSuggestedSwitchChannel(null);
    if (carryValue !== undefined) {
      if (nextChannel === 'email') {
        setEmail(carryValue);
      } else {
        setWhatsappPhone(carryValue);
      }
    }
  };

  const handleEmailSubmit = async () => {
    const check = validateContactForChannel('email', email);
    if (!check.valid) {
      setStatus('error');
      setErrorCode('invalid-email');
      setSuggestedSwitchChannel(check.suggestedChannel || null);
      setFeedback(
        isAr
          ? check.errorAr || 'يرجى إدخال بريد إلكتروني صحيح.'
          : check.errorEn || 'Please enter a valid email address.'
      );
      return;
    }

    const result = await subscribeToPriceDropAlert({
      product,
      email: check.normalizedValue,
      lang,
      activePrice,
      selectedVariantId,
      selectedVariantLabel,
      activeSku,
      activeImageUrl,
      source: source === 'quick_view_modal' ? 'quick_view' : 'product_page',
    });

    if (result.success) {
      setStatus('success');
      setFeedback(isAr ? result.messageAr : result.messageEn);
      setSavedEmail(result.email || check.normalizedValue);
      setAlreadySubscribed(Boolean(result.alreadySubscribed));
      setIsQueuedLocally(false);
      onSubscribed?.({ channel: 'email', contact: result.email || check.normalizedValue });
    } else {
      setStatus('error');
      setErrorCode(result.errorCode || 'write-failed');
      setFeedback(isAr ? result.messageAr : result.messageEn);
    }
  };

  const handlePhoneSubmit = async () => {
    const check = validateContactForChannel('phone', whatsappPhone);
    if (!check.valid) {
      setStatus('error');
      setErrorCode('invalid-phone');
      setSuggestedSwitchChannel(check.suggestedChannel || null);
      setFeedback(
        isAr
          ? check.errorAr || 'يرجى إدخال رقم هاتف صحيح.'
          : check.errorEn || 'Please enter a valid phone number.'
      );
      return;
    }

    if (isCustomMode && customTargetPrice.trim() && Number.isNaN(computedTargetPrice)) {
      setStatus('error');
      setErrorCode('invalid-target-price');
      setFeedback(
        isAr
          ? 'يرجى إدخال سعر مستهدف صحيح بالدولار.'
          : 'Please enter a valid target price in USD.'
      );
      return;
    }

    const result = await subscribeToWhatsAppPriceAlert({
      product,
      whatsappPhone: check.normalizedValue,
      customerName: customerName.trim() || undefined,
      lang,
      activePrice,
      targetPrice:
        computedTargetPrice !== undefined && Number.isFinite(computedTargetPrice)
          ? computedTargetPrice
          : undefined,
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
      setSavedPhonePayload(result.payload || null);
      setIsQueuedLocally(Boolean(result.queuedLocally));
      setAlreadySubscribed(Boolean(result.alreadySubscribed));
      onSubscribed?.({
        channel: 'phone',
        contact: result.payload?.whatsappPhone || check.normalizedValue,
      });
    } else {
      setStatus('error');
      setErrorCode(result.errorCode || 'write-failed');
      setFeedback(isAr ? result.messageAr : result.messageEn);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    setIsSubmitting(true);
    setStatus('idle');
    setFeedback('');
    setErrorCode(null);
    setSuggestedSwitchChannel(null);

    try {
      if (channel === 'email') {
        await handleEmailSubmit();
      } else {
        await handlePhoneSubmit();
      }
    } catch (err) {
      console.error('Price drop alert modal submission error:', err);
      setStatus('error');
      setErrorCode('write-failed');
      setFeedback(
        isAr
          ? 'تعذر حفظ تنبيه انخفاض السعر حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not register your price alert right now. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const optInUrl = savedPhonePayload
    ? buildWhatsAppOptInUrl(storeWhatsapp, savedPhonePayload, lang)
    : null;

  const isSuccessEmail = status === 'success' && channel === 'email' && savedEmail;
  const isSuccessPhone = status === 'success' && channel === 'phone' && savedPhonePayload;

  if (typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="price-drop-alert-modal"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 overflow-y-auto"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#0A0F2C]/70"
        data-testid="price-drop-modal-backdrop"
      />

      {/* Dialog Surface */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-lg rounded-3xl bg-white dark:bg-[#0E1726] border border-[#DCE5F0] dark:border-[#1E293B] shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto"
      >
            {/* Header */}
            <div className="px-5 sm:px-6 py-4 bg-[#F5F8FC] dark:bg-[#111A2E] border-b border-[#DCE5F0] dark:border-[#1E293B] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FF] dark:bg-sky-950/60 border border-[#BFDBFE] dark:border-sky-800/70 text-[#0070F3] dark:text-[#38BDF8] flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC] truncate m-0"
                  >
                    {isAr ? 'تنبيه انخفاض السعر' : 'Price Drop Alert'}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-[#64748B] dark:text-slate-400 m-0 truncate">
                    {isAr
                      ? 'سنبلغك فور توفر خصم أو انخفاض على هذا المنتج.'
                      : 'Get notified the moment this item goes on sale.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                data-testid="price-drop-modal-close-btn"
                aria-label={isAr ? 'إغلاق نافذة تنبيه السعر' : 'Close price drop alert modal'}
                className="w-10 h-10 rounded-xl text-[#64748B] hover:text-[#172033] dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              {/* Product Snapshot */}
              <div className="p-3.5 rounded-2xl bg-[#F8FAFC] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B] flex items-center gap-3.5 min-w-0">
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
                  <p className="text-[11px] font-bold text-[#0070F3] dark:text-[#38BDF8] truncate m-0">
                    {product.brand}
                    {selectedVariantLabel ? ` · ${selectedVariantLabel}` : ''}
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-[#172033] dark:text-[#F8FAFC] line-clamp-2 leading-snug m-0">
                    {productTitle}
                  </p>
                </div>
                <div className="text-right rtl:text-left shrink-0">
                  <span className="block text-[10px] font-semibold text-[#64748B] dark:text-slate-400">
                    {isAr ? 'السعر الحالي' : 'Current'}
                  </span>
                  <span
                    dir="ltr"
                    className="text-sm sm:text-base font-black text-[#172033] dark:text-[#F8FAFC] tabular-nums"
                  >
                    {currentPriceLabel}
                  </span>
                </div>
              </div>

              {/* Success State */}
              {isSuccessEmail || isSuccessPhone ? (
                <div
                  role="status"
                  data-testid="price-drop-modal-success"
                  className="space-y-4"
                >
                  <div className="p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 space-y-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-[#16A34A] dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 min-w-0">
                        <p className="text-sm font-black text-emerald-900 dark:text-emerald-200 m-0">
                          {isQueuedLocally
                            ? isAr
                              ? 'تم حفظ التنبيه على هذا الجهاز'
                              : 'Sale Alert Saved on This Device'
                            : alreadySubscribed
                            ? isAr
                              ? 'التنبيه مفعّل مسبقاً'
                              : 'Alert Already Active'
                            : isAr
                            ? 'تم تفعيل تنبيه السعر بنجاح'
                            : 'Price Drop Alert Activated'}
                        </p>
                        <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed m-0">
                          {feedback}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-emerald-200/80 dark:border-emerald-800/50 grid grid-cols-2 gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                          {isSuccessEmail
                            ? isAr
                              ? 'البريد الإلكتروني'
                              : 'Email Address'
                            : isAr
                            ? 'رقم الهاتف / واتساب'
                            : 'Phone / WhatsApp'}
                        </span>
                        <span
                          dir="ltr"
                          className="block font-mono font-bold text-[#172033] dark:text-[#F8FAFC] truncate tabular-nums"
                        >
                          {isSuccessEmail ? savedEmail : savedPhonePayload?.whatsappPhone}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                          {isAr ? 'شرط التنبيه' : 'Alert Trigger'}
                        </span>
                        <span
                          dir="ltr"
                          className="block font-bold text-[#172033] dark:text-[#F8FAFC] tabular-nums"
                        >
                          {formatAlertTriggerLabel({
                            subscribedPrice: isSuccessPhone
                              ? savedPhonePayload!.subscribedPrice
                              : activePrice,
                            targetPrice: isSuccessPhone
                              ? savedPhonePayload!.targetPrice
                              : undefined,
                            lang,
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    {isSuccessPhone && optInUrl && (
                      <a
                        href={optInUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="price-drop-whatsapp-optin-link"
                        className="w-full sm:flex-1 h-11 px-4 rounded-xl bg-[#16A34A] hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        <WhatsApp3DIcon size={18} />
                        <span>
                          {isAr ? 'تأكيد فوري عبر واتساب' : 'Confirm via WhatsApp'}
                        </span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        handleChannelChange(channel === 'email' ? 'phone' : 'email')
                      }
                      data-testid="price-drop-add-other-channel-btn"
                      className="w-full sm:w-auto h-11 px-4 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#111A2E] hover:border-[#007AFF] text-[#172033] dark:text-[#F8FAFC] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                    >
                      {channel === 'email'
                        ? isAr
                          ? 'أضف رقم هاتف أيضاً'
                          : 'Also add phone'
                        : isAr
                        ? 'أضف بريداً أيضاً'
                        : 'Also add email'}
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      data-testid="price-drop-done-btn"
                      className={`w-full ${
                        isSuccessPhone && optInUrl ? 'sm:w-auto' : 'sm:flex-1'
                      } h-11 px-5 rounded-xl bg-[#0A0F2C] dark:bg-[#007AFF] hover:bg-[#1E293B] dark:hover:bg-[#005CC5] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]`}
                    >
                      {isAr ? 'تم' : 'Done'}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  {/* Channel Segmented Selector */}
                  <div
                    role="tablist"
                    aria-label={isAr ? 'طريقة استلام التنبيه' : 'Notification channel'}
                    className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F1F5F9] dark:bg-[#111A2E] border border-[#DCE5F0] dark:border-[#1E293B]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={channel === 'email'}
                      data-testid="price-drop-tab-email"
                      onClick={() => handleChannelChange('email')}
                      className={`h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                        channel === 'email'
                          ? 'bg-white dark:bg-[#0E1726] text-[#0070F3] dark:text-[#38BDF8] shadow-xs border border-[#DCE5F0] dark:border-slate-700'
                          : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white border border-transparent'
                      }`}
                    >
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'البريد الإلكتروني' : 'Email'}</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={channel === 'phone'}
                      data-testid="price-drop-tab-phone"
                      onClick={() => handleChannelChange('phone')}
                      className={`h-11 px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] ${
                        channel === 'phone'
                          ? 'bg-white dark:bg-[#0E1726] text-[#15803D] dark:text-emerald-400 shadow-xs border border-[#DCE5F0] dark:border-slate-700'
                          : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-white border border-transparent'
                      }`}
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>{isAr ? 'الهاتف / واتساب' : 'Phone / WhatsApp'}</span>
                    </button>
                  </div>

                  {channel === 'email' ? (
                    <div className="space-y-4">
                      <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed m-0 flex items-start gap-2">
                        <TrendingDown className="w-4 h-4 text-[#0070F3] dark:text-[#38BDF8] shrink-0 mt-0.5" />
                        <span>
                          {isAr
                            ? `سنرسل لك بريداً إلكترونياً تلقائياً بمجرد انخفاض سعر ${productTitle} عن ${currentPriceLabel}.`
                            : `We will email you automatically as soon as ${productTitle} drops below ${currentPriceLabel}.`}
                        </span>
                      </p>

                      <div className="space-y-1.5">
                        <label
                          htmlFor={emailInputId}
                          className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                        >
                          {isAr ? 'البريد الإلكتروني *' : 'Email Address *'}
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            ref={emailRef}
                            id={emailInputId}
                            data-testid="price-drop-email-input"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            required
                            dir="ltr"
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (status === 'error') {
                                setStatus('idle');
                                setFeedback('');
                                setErrorCode(null);
                                setSuggestedSwitchChannel(null);
                              }
                            }}
                            placeholder="name@example.com"
                            className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-sm text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#0070F3] focus-visible:ring-2 focus-visible:ring-[#007AFF]/25"
                          />
                        </div>
                        {isEmailAlreadyTracked && status === 'idle' && (
                          <p className="text-[11px] font-medium text-[#0070F3] dark:text-[#38BDF8] m-0">
                            {isAr
                              ? 'هذا البريد مسجل بالفعل لتنبيه انخفاض السعر لهذا الخيار.'
                              : 'This email is already tracking price drops for this configuration.'}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Target Discount / Price Selector */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#172033] dark:text-[#F8FAFC] flex items-center gap-1.5">
                            <TrendingDown className="w-3.5 h-3.5 text-[#0070F3] dark:text-[#38BDF8]" />
                            <span>
                              {isAr ? 'متى نرسل لك التنبيه؟' : 'Notify me when price drops'}
                            </span>
                          </span>
                          {computedTargetPrice !== undefined &&
                            Number.isFinite(computedTargetPrice) &&
                            computedTargetPrice > 0 && (
                              <span
                                dir="ltr"
                                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums"
                              >
                                {isAr
                                  ? `الهدف: ≤ ${formatPriceDropUsd(computedTargetPrice)}`
                                  : `Target: ≤ ${formatPriceDropUsd(computedTargetPrice)}`}
                              </span>
                            )}
                        </div>

                        <div
                          role="group"
                          aria-label={
                            isAr ? 'نسبة الخصم المستهدفة' : 'Target discount percentage'
                          }
                          className="flex flex-wrap gap-2"
                        >
                          {targetOptions.map((opt) => {
                            const active = !isCustomMode && selectedDiscountPct === opt.percent;
                            return (
                              <button
                                key={opt.percent}
                                type="button"
                                aria-pressed={active}
                                data-testid={`price-drop-pct-${opt.percent}`}
                                onClick={() => {
                                  setIsCustomMode(false);
                                  setSelectedDiscountPct(opt.percent);
                                  if (status === 'error') {
                                    setStatus('idle');
                                    setFeedback('');
                                    setErrorCode(null);
                                  }
                                }}
                                className={`h-9 px-3 rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                                  active
                                    ? 'bg-[#0070F3] border-[#0070F3] text-white'
                                    : 'bg-white dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#475569] dark:text-slate-300 hover:border-[#0070F3]'
                                }`}
                              >
                                {isAr ? opt.labelAr : opt.labelEn}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            aria-pressed={isCustomMode}
                            data-testid="price-drop-custom-btn"
                            onClick={() => {
                              setIsCustomMode(true);
                              if (!customTargetPrice && activePrice > 10) {
                                setCustomTargetPrice(
                                  String(
                                    Math.floor(computeTargetPriceFromPercent(activePrice, 10))
                                  )
                                );
                              }
                            }}
                            className={`h-9 px-3 rounded-lg border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF] ${
                              isCustomMode
                                ? 'bg-[#0070F3] border-[#0070F3] text-white'
                                : 'bg-white dark:bg-[#111A2E] border-[#DCE5F0] dark:border-[#1E293B] text-[#475569] dark:text-slate-300 hover:border-[#0070F3]'
                            }`}
                          >
                            {isAr ? 'سعر مخصص' : 'Custom $'}
                          </button>
                        </div>

                        {isCustomMode && (
                          <div className="pt-1">
                            <label htmlFor={customTargetInputId} className="sr-only">
                              {isAr ? 'السعر المستهدف بالدولار' : 'Target price in USD'}
                            </label>
                            <input
                              id={customTargetInputId}
                              data-testid="price-drop-custom-input"
                              type="number"
                              min="1"
                              step="0.01"
                              dir="ltr"
                              value={customTargetPrice}
                              onChange={(e) => {
                                setCustomTargetPrice(e.target.value);
                                if (status === 'error') {
                                  setStatus('idle');
                                  setFeedback('');
                                  setErrorCode(null);
                                }
                              }}
                              placeholder={
                                isAr
                                  ? `أقل من ${currentPriceLabel}`
                                  : `Enter USD target below ${currentPriceLabel}`
                              }
                              className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] px-3.5 text-sm font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] focus:outline-none focus:border-[#0070F3] focus-visible:ring-2 focus-visible:ring-[#007AFF]/25"
                            />
                          </div>
                        )}
                      </div>

                      {/* Phone Number Input */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor={phoneInputId}
                            className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                          >
                            {isAr ? 'رقم الهاتف / واتساب *' : 'Phone / WhatsApp Number *'}
                          </label>
                          {livePhoneValidation && (
                            <span
                              dir="ltr"
                              className={`text-[11px] font-semibold tabular-nums ${
                                livePhoneValidation.valid
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {livePhoneValidation.valid
                                ? livePhoneValidation.normalizedPhone
                                : isAr
                                ? 'تحقق من الرقم'
                                : 'Check format'}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            ref={phoneRef}
                            id={phoneInputId}
                            data-testid="price-drop-phone-input"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            required
                            dir="ltr"
                            value={whatsappPhone}
                            onChange={(e) => {
                              setWhatsappPhone(e.target.value);
                              if (status === 'error') {
                                setStatus('idle');
                                setFeedback('');
                                setErrorCode(null);
                                setSuggestedSwitchChannel(null);
                              }
                            }}
                            placeholder="+961 70 773 067"
                            className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-sm font-mono tabular-nums text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#16A34A] focus-visible:ring-2 focus-visible:ring-emerald-500/25"
                          />
                        </div>
                      </div>

                      {/* Optional Customer Name */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={nameInputId}
                          className="block text-xs font-bold text-[#172033] dark:text-[#F8FAFC]"
                        >
                          {isAr ? 'الاسم (اختياري)' : 'Your Name (Optional)'}
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-[#64748B] absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id={nameInputId}
                            data-testid="price-drop-name-input"
                            type="text"
                            autoComplete="name"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder={isAr ? 'مثال: رامي خوري' : 'e.g. Rami Khoury'}
                            className="w-full h-11 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-white dark:bg-[#111A2E] pl-10 pr-3.5 rtl:pl-3.5 rtl:pr-10 text-sm text-[#172033] dark:text-[#F8FAFC] placeholder-[#94A3B8] focus:outline-none focus:border-[#0070F3] focus-visible:ring-2 focus-visible:ring-[#007AFF]/25"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Error Banner + Helpful Channel Switch */}
                  {status === 'error' && feedback && (
                    <div
                      role="alert"
                      data-testid="price-drop-modal-error"
                      className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 space-y-1.5"
                    >
                      <p className="text-xs font-semibold text-[#DC2626] dark:text-red-300 m-0 leading-relaxed">
                        {feedback}
                      </p>
                      {suggestedSwitchChannel && (
                        <button
                          type="button"
                          onClick={() =>
                            handleChannelChange(
                              suggestedSwitchChannel,
                              suggestedSwitchChannel === 'phone' ? email : whatsappPhone
                            )
                          }
                          data-testid="price-drop-switch-channel-suggestion"
                          className="text-xs font-bold text-[#0070F3] dark:text-[#38BDF8] underline underline-offset-2 cursor-pointer"
                        >
                          {suggestedSwitchChannel === 'phone'
                            ? isAr
                              ? 'التبديل إلى الهاتف / واتساب'
                              : 'Switch to Phone / WhatsApp'
                            : isAr
                            ? 'التبديل إلى البريد الإلكتروني'
                            : 'Switch to Email'}
                        </button>
                      )}
                      {channel === 'email' && errorCode === 'quota-exceeded' && (
                        <button
                          type="button"
                          onClick={() => handleChannelChange('phone')}
                          className="block text-xs font-bold text-[#15803D] dark:text-emerald-400 underline underline-offset-2 cursor-pointer"
                        >
                          {isAr
                            ? 'احفظ التنبيه عبر الهاتف / واتساب بدلاً من ذلك'
                            : 'Save your alert via Phone / WhatsApp instead'}
                        </button>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-[#64748B] dark:text-slate-400 leading-relaxed m-0">
                    {isAr
                      ? 'نستخدم بياناتك فقط لإرسال تنبيهات انخفاض سعر هذا المنتج. بدون أي رسائل مزعجة.'
                      : 'We only use your contact info for sale & price-drop alerts on this item. No spam.'}
                  </p>

                  {/* Submit Actions */}
                  <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      data-testid="price-drop-submit-btn"
                      className={`w-full sm:flex-1 h-11 px-5 rounded-xl disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 ${
                        channel === 'phone'
                          ? 'bg-[#16A34A] hover:bg-emerald-700 focus-visible:ring-emerald-500'
                          : 'bg-[#0070F3] hover:bg-[#005CC5] focus-visible:ring-[#007AFF]'
                      }`}
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <BellRing className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {channel === 'phone'
                          ? isAr
                            ? 'تفعيل تنبيه الهاتف'
                            : 'Notify Me on Sale'
                          : isAr
                          ? 'تفعيل تنبيه البريد'
                          : 'Notify Me via Email'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full sm:w-auto h-11 px-4 rounded-xl border border-[#DCE5F0] dark:border-[#1E293B] bg-transparent hover:border-[#0070F3] text-[#475569] dark:text-slate-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]"
                    >
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                </form>
              )}
            </div>
      </motion.div>
    </div>,
    document.body
  );
};

export default PriceDropAlertModal;
